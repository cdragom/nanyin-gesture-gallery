const chains = [[0,1,2,3,4],[0,5,6,7,8],[0,9,10,11,12],[0,13,14,15,16],[0,17,18,19,20],[5,9,13,17]];
const fingers = [[5,6,8],[9,10,12],[13,14,16],[17,18,20]];
const clamp = (n) => Math.max(-1, Math.min(1, n));

export function gestureFor(points, aspect) {
  const distance = (a, b) => Math.hypot((points[a].x - points[b].x) * aspect, points[a].y - points[b].y);
  const palm = Math.max(.035, (distance(0,9) + distance(5,17)) / 2);
  const curl = fingers.map(([mcp,pip,tip]) => distance(0,tip) < distance(0,pip) * 1.04 && distance(mcp,tip) < palm * .87);
  const longFingersClosed = curl.slice(1).every(Boolean);
  const pinchDistance = distance(4,8) / palm;
  return {
    x: clamp((.5 - points[9].x) * 3.5),
    y: clamp((points[9].y - .50) * 3.55),
    fist: longFingersClosed && curl[0],
    open: curl.every(value => !value) && pinchDistance > .46,
    pinch: !longFingersClosed && pinchDistance < .30,
    released: pinchDistance > .46 || longFingersClosed,
  };
}

export function createHandController({ video, overlay, onStatus, onTilt, onPinch, onBurst }) {
  let detector, stream, generation = 0, frame = 0;
  const ctx = overlay.getContext('2d');
  const clear = () => ctx.clearRect(0, 0, overlay.width, overlay.height);
  function draw(points) {
    clear();
    ctx.strokeStyle = '#bce6bb';
    ctx.lineWidth = 2;
    for (const chain of chains) {
      ctx.beginPath();
      chain.forEach((id, index) => {
        const {x,y} = points[id];
        if (index) ctx.lineTo(x * overlay.width, y * overlay.height);
        else ctx.moveTo(x * overlay.width, y * overlay.height);
      });
      ctx.stroke();
    }
    ctx.fillStyle = '#e5f1ca';
    for (const {x,y} of points) {
      ctx.beginPath();
      ctx.arc(x * overlay.width, y * overlay.height, 2, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  function stop() {
    generation++;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach(track => track.stop());
    stream = undefined;
    video.pause();
    video.srcObject = null;
    clear();
    onTilt(0,0);
  }
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('请从本机地址或 HTTPS 网页使用摄像头。');
    const ticket = ++generation;
    const cameraStream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 }, facingMode: 'user' }, audio: false });
    if (ticket !== generation) { cameraStream.getTracks().forEach(track => track.stop()); return false; }
    stream = cameraStream;
    video.srcObject = stream;
    await video.play();
    if (ticket !== generation) return false;
    if (!detector) {
      onStatus('正在加载手势模型…');
      const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
      const directory = new URL(`${import.meta.env.BASE_URL}vision`, location.href).href;
      const wasm = await FilesetResolver.forVisionTasks(directory);
      const model = await HandLandmarker.createFromOptions(wasm, {
        baseOptions: { modelAssetPath: `${directory}/hand_landmarker.task`, delegate: 'CPU' },
        runningMode: 'VIDEO', numHands: 1,
        minHandDetectionConfidence: .54, minHandPresenceConfidence: .52, minTrackingConfidence: .55,
      });
      if (ticket !== generation) { model.close(); return false; }
      detector = model;
    }
    if (ticket !== generation) return false;
    overlay.width = video.videoWidth || 320;
    overlay.height = video.videoHeight || 240;
    stream.getVideoTracks()[0]?.addEventListener('ended', () => {
      if (ticket === generation) { stop(); onStatus('摄像头已断开', true); }
    });
    let lastScan = 0, lastVideo = -1, lastHand = 0, latch = false, lastAction = -Infinity;
    let candidate = '', since = 0, mode = '', awaitingRelease = false;
    onStatus('寻找手掌');
    function tick(timestamp) {
      if (ticket !== generation) return;
      frame = requestAnimationFrame(tick);
      if (timestamp - lastScan < 55 || video.readyState < 2 || video.currentTime === lastVideo) return;
      lastScan = timestamp;
      lastVideo = video.currentTime;
      let points;
      try { points = detector.detectForVideo(video, timestamp).landmarks[0]; }
      catch {
        stop(); detector.close(); detector = undefined;
        onStatus('手势识别中断，请重新开启。', true);
        return;
      }
      if (!points) {
        clear();
        if (timestamp - lastHand > 240) {
          onTilt(0,0); candidate = ''; mode = '';
          onStatus('寻找手掌');
        }
        if (timestamp - lastHand > 900 && latch) awaitingRelease = true;
        return;
      }
      lastHand = timestamp;
      draw(points);
      const hand = gestureFor(points, overlay.width / overlay.height);
      onTilt(hand.x,hand.y);
      if (hand.released) { latch = false; awaitingRelease = false; }
      const nextMode = hand.fist ? 'fist' : hand.pinch ? 'pinch' : hand.open ? 'open' : '';
      if (nextMode !== candidate) { candidate = nextMode; since = timestamp; }
      if (timestamp - since >= 78) {
        if (candidate === 'pinch' && !latch && !awaitingRelease && timestamp - lastAction >= 640) {
          latch = true; lastAction = timestamp; onPinch();
        }
        if (mode !== candidate) {
          if (candidate === 'fist') onBurst(true);
          if (candidate === 'open') onBurst(false);
          mode = candidate;
        }
      }
      const label = { pinch:'捏合 · 下一曲', fist:'握拳 · 爆散', open:'张掌 · 聚合' }[mode];
      onStatus(label || '已识别 · 慢移倾斜');
    }
    frame = requestAnimationFrame(tick);
    return true;
  }
  return { start, stop };
}
