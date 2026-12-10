import {
  createIcons, ScanLine, Maximize, Minimize, Play, Pause, SkipBack, SkipForward,
  Volume2, VolumeX, Sparkles, Move, Pointer, Hand,
} from 'lucide';
import { tracks, asset } from './tracks.js';
import { createVisual } from './scene.js';
import { createHandController } from './hand.js';
import './style.css';

const $ = (id) => document.getElementById(id);
const icons = {ScanLine, Maximize, Minimize, Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Sparkles, Move, Pointer, Hand};
const initIcons = () => createIcons({icons, attrs:{'aria-hidden':'true'}});
const icon = (button, name) => {
  if (button.dataset.icon === name) return;
  button.dataset.icon = name;
  button.innerHTML = `<i data-lucide="${name}"></i>`;
  initIcons();
};
const fmt = (n) => {
  const seconds = Number.isFinite(n) ? Math.floor(n) : 0;
  return `${String(Math.floor(seconds / 60)).padStart(2,'0')}:${String(seconds % 60).padStart(2,'0')}`;
};
const audio = $('audio'), seek = $('seek'), volume = $('volume'), viewport = $('viewport');
const cameraButton = $('camera-toggle'), burstButton = $('burst');
const trackList = $('tracks');
const fallback = $('fallback'), thumbnail = $('now-thumb');
let trackIndex = 0, selectedVersion = 0, activeBurst = false;
let context, analyser, bins;
let visual, visualReady = false;
let handActive = false, handLoading = false;
let energy = 0, soundLabel = '';
let lastClock = -1;
const waves = new Map();

audio.volume = .8;
audio.loop = true;
function makeTracks() {
  tracks.forEach((track, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'track';
    button.setAttribute('aria-label', `播放${track.instrument}独奏《${track.title}》`);
    button.innerHTML = '<span class="track-number"></span><img alt=""><span><strong></strong><small></small></span><span class="track-time"></span>';
    button.querySelector('.track-number').textContent = String(index + 1).padStart(2,'0');
    button.querySelector('img').src = asset(track.poster);
    button.querySelector('strong').textContent = track.title;
    button.querySelector('small').textContent = `${track.instrument}独奏`;
    button.querySelector('.track-time').textContent = fmt(track.length);
    button.addEventListener('click', () => pick(index, true));
    trackList.append(button);
  });
}
makeTracks();
initIcons();
try { visual = createVisual($('visual-canvas')); }
catch (error) { console.warn('WebGL preview unavailable', error.message); burstButton.hidden = true; }

function setStatus(label) {
  if (soundLabel === label) return;
  soundLabel = label;
  $('visual-state').textContent = label;
}
function visualPlayback() {
  const playing = !audio.paused && !audio.ended;
  viewport.dataset.playing = playing;
  if (!visual) setStatus(playing ? '正在播放 · 海报预览' : '海报预览');
  else setStatus(playing ? '声纹响应中' : audio.currentTime > 0 ? '已暂停' : '等待播放');
  $('play').setAttribute('aria-label', playing ? '暂停' : '播放');
  icon($('play'), playing ? 'pause' : 'play');
}
function trackClock() {
  const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
  const position = duration ? audio.currentTime : 0;
  seek.max = duration || 1;
  seek.disabled = !duration;
  seek.value = position;
  seek.style.setProperty('--progress', `${duration ? position / duration * 100 : 0}%`);
  $('elapsed').textContent = fmt(position);
  $('duration').textContent = fmt(duration);
}
function onVolume() {
  volume.value = audio.volume;
  volume.style.setProperty('--progress', `${(audio.muted ? 0 : audio.volume) * 100}%`);
  const muted = audio.muted || audio.volume === 0;
  $('mute').setAttribute('aria-label', muted ? '取消静音' : '静音');
  icon($('mute'), muted ? 'volume-x' : 'volume-2');
}
function ensureAudioContext() {
  if (context) return;
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  if (!AudioEngine) return;
  context = new AudioEngine();
  analyser = context.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = .74;
  bins = new Uint8Array(analyser.fftSize);
  const media = context.createMediaElementSource(audio);
  media.connect(analyser);
  analyser.connect(context.destination);
}
function analyseTrack(track) {
  if (!context || !visual || !track) return;
  const id = track.audio;
  if (!waves.has(id)) {
    waves.set(id, (async () => {
      const response = await fetch(asset(id));
      if (!response.ok) throw new Error(`Audio HTTP ${response.status}`);
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      const samples = buffer.getChannelData(0);
      const count = 384;
      const pattern = Array.from({ length: count }, (_, i) => {
        const start = Math.floor(i * samples.length / count);
        const end = Math.floor((i + 1) * samples.length / count);
        let energy = 0;
        for (let j = start; j < end; j += 3) energy += samples[j] ** 2;
        return Math.sqrt(energy / Math.max(1, Math.ceil((end - start) / 3)));
      });
      const peak = Math.max(.02, ...pattern);
      return pattern.map(value => Math.pow(value / peak, .58));
    })().catch(error => { waves.delete(id); throw error; }));
  }
  waves.get(id).then(pattern => {
    if (tracks[trackIndex].audio === id) visual.setWaveform(pattern);
  }).catch(error => console.warn('Unable to analyse track', error.message));
}
async function play() {
  ensureAudioContext();
  context?.resume().catch(() => {});
  const version = selectedVersion;
  try {
    await audio.play();
    if (version === selectedVersion) analyseTrack(tracks[trackIndex]);
  } catch (error) {
    if (version === selectedVersion && error.name !== 'AbortError') setStatus('请点击播放重试');
  }
}
function updateBurst(active) {
  if (active === activeBurst) return;
  activeBurst = active;
  visual?.burst(active);
  burstButton.setAttribute('aria-pressed', String(active));
  burstButton.querySelector('span').textContent = active ? '聚合' : '爆散';
}
function pick(index, shouldPlay = false, initial = false) {
  const next = (index + tracks.length) % tracks.length;
  if (!initial && next === trackIndex) { if (shouldPlay && audio.paused) play(); return; }
  trackIndex = next;
  const version = ++selectedVersion;
  const track = tracks[trackIndex];
  audio.src = asset(track.audio);
  audio.load();
  lastClock = -1;
  updateBurst(false);
  $('exhibit').style.setProperty('--accent', track.accent);
  $('instrument-en').textContent = track.latin;
  $('instrument-name').textContent = track.instrument;
  $('piece-name').textContent = track.title;
  $('now-title').textContent = track.title;
  $('now-name').textContent = `${track.instrument}独奏`;
  thumbnail.src = asset(track.poster);
  fallback.src = asset(track.poster);
  if (!visualReady) fallback.hidden = false;
  for (const [i, item] of [...trackList.children].entries()) {
    if (i === trackIndex) item.setAttribute('aria-current', 'true');
    else item.removeAttribute('aria-current');
  }
  visual?.select(track).then(applied => {
    if (applied && version === selectedVersion) {
      visualReady = true;
      fallback.hidden = true;
      viewport.dataset.render = 'particles';
    }
  }).catch(() => { if (version === selectedVersion) fallback.hidden = false; });
  trackClock();
  visualPlayback();
  if (shouldPlay) play();
}
$('play').addEventListener('click', () => audio.paused ? play() : audio.pause());
$('previous').addEventListener('click', () => pick(trackIndex - 1, true));
$('next').addEventListener('click', () => pick(trackIndex + 1, true));
seek.addEventListener('input', () => { if (Number.isFinite(audio.duration)) { audio.currentTime = +seek.value; trackClock(); } });
volume.addEventListener('input', () => { audio.volume = +volume.value; audio.muted = false; });
$('mute').addEventListener('click', () => {
  if (!audio.volume) { audio.volume = .8; audio.muted = false; }
  else audio.muted = !audio.muted;
});
audio.addEventListener('volumechange', onVolume);
for (const event of ['loadedmetadata','durationchange','seeked','timeupdate']) audio.addEventListener(event, trackClock);
for (const event of ['play','pause','ended','playing']) audio.addEventListener(event, visualPlayback);
audio.addEventListener('error', () => setStatus('音频读取失败'));
burstButton.addEventListener('click', () => updateBurst(!activeBurst));

let dragId = null;
viewport.addEventListener('pointerdown', event => {
  if (handActive || event.button !== 0 || event.target.closest('button')) return;
  dragId = event.pointerId;
  viewport.setPointerCapture(dragId);
  viewport.classList.add('dragging');
  tiltAt(event);
});
function tiltAt(event) {
  const rect = viewport.getBoundingClientRect();
  const clamp = (n) => Math.max(-1, Math.min(1,n));
  visual?.tilt(clamp(((event.clientX - rect.left) / rect.width - .5) * 2.4), clamp(((event.clientY - rect.top) / rect.height - .5) * 2.2));
}
viewport.addEventListener('pointermove', event => { if (dragId === event.pointerId) tiltAt(event); });
viewport.addEventListener('lostpointercapture', event => {
  if (dragId !== event.pointerId) return;
  dragId = null;
  viewport.classList.remove('dragging');
  if (!handActive) visual?.tilt(0,0);
});

const handStatus = $('hand-status'), cameraMessage = $('camera-message');
function setCameraMessage(message) {
  if (cameraMessage.textContent !== message) cameraMessage.textContent = message;
}
function cameraUI(active, loading = false) {
  handActive = active;
  handLoading = loading;
  cameraButton.setAttribute('aria-pressed', String(active));
  cameraButton.disabled = loading;
  $('camera-label').textContent = loading ? '正在开启…' : active ? '关闭手势' : '开启手势';
  $('camera-mini').hidden = !active;
}
const hand = createHandController({
  video: $('camera-video'), overlay: $('camera-overlay'),
  onStatus: (label, stopped) => {
    if (stopped) { cameraUI(false); setCameraMessage(label); return; }
    if (handStatus.textContent !== label) handStatus.textContent = label;
    if (handLoading) setCameraMessage(label);
  },
  onTilt: (x,y) => visual?.tilt(x,y),
  onPinch: () => pick(trackIndex + 1, true),
  onBurst: updateBurst,
});
cameraButton.addEventListener('click', async () => {
  if (handLoading) return;
  if (handActive) {
    hand.stop();
    cameraUI(false);
    setCameraMessage('手势已关闭，也可用鼠标拖动声纹。');
    return;
  }
  cameraUI(false, true);
  setCameraMessage('请允许浏览器使用摄像头。');
  // Resume the audio engine from the click so a subsequent pinch can start playback.
  ensureAudioContext();
  context?.resume().catch(() => {});
  try {
    if (await hand.start()) { cameraUI(true); setCameraMessage('将一只手放在摄像头取景范围内。'); }
    else cameraUI(false);
  } catch (error) {
    hand.stop();
    cameraUI(false);
    const messages = {
      NotAllowedError: '请在浏览器站点设置中允许摄像头。',
      NotFoundError: '没有检测到摄像头。',
      NotReadableError: '摄像头可能正被其他软件占用，请关闭占用后重试。',
    };
    setCameraMessage(messages[error.name] || (navigator.mediaDevices ? '手势加载失败，请重试。' : '请使用本机地址或 HTTPS 开启手势。'));
    if (!messages[error.name]) console.warn('Hand tracking unavailable', error.message);
  }
});
window.addEventListener('pagehide', () => {
  hand.stop();
  cameraUI(false);
  setCameraMessage('也可用鼠标拖动声纹。');
});
const full = $('fullscreen');
if (!document.fullscreenEnabled) full.hidden = true;
full.addEventListener('click', () => {
  (document.fullscreenElement ? document.exitFullscreen() : $('exhibit').requestFullscreen()).catch(() => {});
});
document.addEventListener('fullscreenchange', () => {
  const label = document.fullscreenElement ? '退出全屏' : '全屏';
  full.setAttribute('aria-label', label);
  full.title = label;
  icon(full, document.fullscreenElement ? 'minimize' : 'maximize');
});
document.addEventListener('keydown', event => {
  if (event.code !== 'Space' || event.repeat || /^(BUTTON|INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
  event.preventDefault();
  if (audio.paused) play();
  else audio.pause();
});
function frame(time) {
  if (analyser && !audio.paused) {
    analyser.getByteTimeDomainData(bins);
    let sum = 0;
    for (const bin of bins) sum += ((bin - 128) / 128) ** 2;
    const target = Math.min(1, Math.sqrt(sum / bins.length) * 6.2);
    energy += (target - energy) * .22;
  } else energy *= .87;
  const progress = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.currentTime / audio.duration : 0;
  if (time - lastClock > 85 && !audio.paused) { trackClock(); lastClock = time; }
  visual?.animate(time / 1000, energy, progress);
  requestAnimationFrame(frame);
}
pick(0, false, true);
onVolume();
requestAnimationFrame(frame);
