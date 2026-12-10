import * as THREE from 'three';
import { asset } from './tracks.js';

const tau = Math.PI * 2;
const vertex = `
  uniform float uTime, uEnergy, uBurst, uScale;
  attribute vec3 tint, drift;
  attribute float seed, opacity;
  varying vec3 vTint;
  varying float vOpacity;
  void main() {
    vec3 point = position;
    float jump = pow(max(0.0, sin(uTime * (3.0 + seed * 2.0) + seed * 127.0)), 5.0);
    point.z += jump * (0.009 + uEnergy * 0.065);
    point.y += jump * uEnergy * 0.014;
    point += drift * uBurst * (0.65 + seed * 0.55);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 1.0);
    gl_PointSize = max(1.0, uScale * (0.86 + seed * 0.43 + uEnergy * 0.16));
    vTint = tint;
    vOpacity = opacity * (1.0 - uBurst * 0.14);
  }
`;
const fragment = `
  varying vec3 vTint;
  varying float vOpacity;
  void main() {
    float edge = 1.0 - smoothstep(0.22, 0.50, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(vTint, vOpacity * edge);
  }
`;
const wheelVertex = `
  attribute float phase;
  varying float vPhase;
  void main() {
    vPhase = phase;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const wheelFragment = `
  uniform float uProgress;
  uniform vec3 uTint;
  varying float vPhase;
  void main() {
    float played = step(vPhase, uProgress);
    gl_FragColor = vec4(uTint, mix(0.22, 0.82, played));
  }
`;

function createStars() {
  const positions = new Float32Array(1550 * 3);
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = (Math.random() - 0.5) * 5;
    positions[i + 1] = (Math.random() - 0.5) * 2.9;
    positions[i + 2] = -0.46 - Math.random() * 1.5;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xa7b6b2, size: .0034, transparent: true, opacity: .45, depthWrite: false }));
}

async function posterGeometry(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const width = 380;
  const height = Math.round(width * image.naturalHeight / image.naturalWidth);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const points = [], drift = [], tints = [], seeds = [], opacity = [];
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const pixel = (y * width + x) * 4;
      const alpha = pixels[pixel + 3] / 255;
      const light = Math.max(pixels[pixel], pixels[pixel + 1], pixels[pixel + 2]) / 255;
      if (alpha < .14 || light < .13) continue;
      const px = (x - width / 2 + (Math.random() - .5) * .65) / height * 1.56;
      const py = (height / 2 - y + (Math.random() - .5) * .65) / height * 1.56;
      const angle = Math.atan2(py,px) + (Math.random() - .5) * 1.75;
      const distance = .27 + Math.pow(Math.random(), 1.15) * 2.25;
      points.push(px, py, (light - .48) * .036);
      drift.push(Math.cos(angle) * distance, Math.sin(angle) * distance, (Math.random() - .52) * .72);
      for (let channel = 0; channel < 3; channel++) tints.push(Math.min(1, pixels[pixel + channel] / 255 * 1.15 + .045));
      seeds.push(Math.random());
      opacity.push(Math.min(1, alpha * 1.24));
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [key, value, size] of [['position', points, 3], ['tint', tints, 3], ['drift', drift, 3], ['seed', seeds, 1], ['opacity', opacity, 1]]) {
    geometry.setAttribute(key, new THREE.Float32BufferAttribute(value, size));
  }
  return geometry;
}

function createWheel() {
  const group = new THREE.Group();
  group.position.z = -.085;
  for (const radius of [.592, .625, .704, .754, .827]) {
    const points = Array.from({length: 270}, (_, i) => new THREE.Vector3(Math.cos(i / 270 * tau) * radius, Math.sin(i / 270 * tau) * radius, 0));
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineBasicMaterial({ color: 0x7d8884, transparent: true, opacity: radius === .827 ? .24 : .18 });
    group.add(new THREE.LineLoop(geometry, material));
  }
  for (const radius of [.773, .847]) {
    const border = [];
    for (let i=0; i<180; i++) {
      const a = i / 180 * tau;
      border.push(Math.cos(a)*radius, Math.sin(a)*radius, 0, Math.cos(a)*(radius + (i % 15 === 0 ? .026 : .005)), Math.sin(a)*(radius + (i % 15 === 0 ? .026 : .005)), 0);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(border, 3));
    group.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x84928b, transparent: true, opacity: .31 })));
  }
  const count = 384;
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(count * 6), 3);
  const phases = new Float32Array(count * 2);
  for (let i=0; i<count; i++) phases[i*2] = phases[i*2+1] = i / count;
  geometry.setAttribute('position', positions);
  geometry.setAttribute('phase', new THREE.BufferAttribute(phases,1));
  const uniforms = {uProgress: {value:-1}, uTint: {value:new THREE.Vector3(.72,.81,.72)}};
  const bars = new THREE.LineSegments(geometry, new THREE.ShaderMaterial({ vertexShader: wheelVertex, fragmentShader: wheelFragment, uniforms, transparent: true, depthWrite:false }));
  bars.frustumCulled = false;
  group.add(bars);
  const cursor = new THREE.Mesh(new THREE.CircleGeometry(.010, 16), new THREE.MeshBasicMaterial({ color:0xd8e5d6 }));
  group.add(cursor);
  function setWaveform(values = []) {
    for (let i=0; i<count; i++) {
      const theta = Math.PI / 2 - i / count * tau;
      const extent = values[i] ?? .045;
      const radius = .641 + extent * .119;
      positions.setXYZ(i * 2, Math.cos(theta) * .630, Math.sin(theta) * .630, 0);
      positions.setXYZ(i * 2 + 1, Math.cos(theta) * radius, Math.sin(theta) * radius, 0);
    }
    positions.needsUpdate = true;
  }
  setWaveform();
  return { group, uniforms, cursor, setWaveform };
}

export function createVisual(host) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x080a0d, 0);
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, .1, 20);
  camera.position.z = 3.43;
  const stars = createStars();
  scene.add(stars);
  const assembly = new THREE.Group();
  scene.add(assembly);
  const wheel = createWheel();
  assembly.add(wheel.group);
  const uniforms = { uTime: {value:0}, uEnergy: {value:0}, uBurst: {value:0}, uScale: {value:2.3} };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader:vertex, fragmentShader:fragment, transparent:true, depthWrite:false });
  const poster = new THREE.Points(new THREE.BufferGeometry(), material);
  poster.visible = false;
  poster.frustumCulled = false;
  poster.renderOrder = 5;
  assembly.add(poster);
  const cache = new Map();
  let currentURL = '';
  let burst = 0, burstTarget = 0, starPush = 0;
  let x = 0, y = 0, px = 0, py = 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const resize = new ResizeObserver(() => {
    const {clientWidth: width, clientHeight: height} = host;
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio, 1.6);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width/height;
    camera.position.z = width/height < 1.15 ? 3.62 * Math.max(1, .88 / (width/height)) : 3.25;
    camera.updateProjectionMatrix();
    uniforms.uScale.value = Math.max(1.4, Math.min(2.95, height / 265)) * ratio;
  });
  resize.observe(host);
  function animate(time, energy, progress) {
    x += (px - x) * .10;
    y += (py - y) * .10;
    assembly.rotation.set(-y * .37 - .035, x * .46 - .09, x * .11);
    burst += (burstTarget - burst) * (burstTarget > burst ? .103 : .072);
    starPush *= .925;
    stars.scale.setScalar(1 + starPush * .40);
    uniforms.uTime.value = time;
    uniforms.uEnergy.value = reduce ? 0 : energy;
    uniforms.uBurst.value = reduce ? Math.min(.34,burst) : burst;
    wheel.uniforms.uProgress.value = progress > 0 ? progress : -1;
    const angle = Math.PI / 2 - progress * tau;
    wheel.cursor.position.set(Math.cos(angle) * .785, Math.sin(angle) * .785, .001);
    renderer.render(scene, camera);
  }
  function select(track) {
    const url = asset(track.poster);
    currentURL = url;
    poster.visible = false;
    if (!cache.has(url)) cache.set(url, posterGeometry(url).catch(error => {cache.delete(url); throw error;}));
    const color = parseInt(track.accent.slice(1), 16);
    wheel.uniforms.uTint.value.set((color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255);
    wheel.cursor.material.color.set(track.accent);
    wheel.setWaveform();
    return cache.get(url).then(geometry => {
      if (currentURL !== url) return false;
      poster.geometry = geometry;
      poster.visible = true;
      return true;
    });
  }
  return {
    animate, select, setWaveform: wheel.setWaveform,
    tilt: (tx, ty) => { px = tx; py = ty; },
    burst: active => { if (active && !burstTarget) starPush = 1; burstTarget = active ? 1 : 0; },
  };
}
