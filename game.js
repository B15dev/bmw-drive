import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildCar } from './car.js?v=18';
import { buildWorld, MAP } from './world.js?v=18';

/* ================= params ================= */
const q = new URLSearchParams(location.search);
const SHOT = q.get('shot');           // hero | chase | drive | city
const PAINT = parseInt(q.get('paint') || '1b4f8f', 16);

const P = {
  m: 1750, Iz: 2650, a: 1.435, b: 1.435, L: 2.87, h: 0.47, R: 0.35,
  Cf: 96000, Cr: 108000, mu: 1.42, brakeMax: 19000,
  gears: [3.30, 2.15, 1.60, 1.28, 1.05, 0.86], final: 3.46, eff: 0.92,
  redline: 7200, idle: 820,
};

function torqueAt(rpm) {
  const t = [[800, 320], [1500, 470], [2000, 560], [3000, 640], [4200, 660], [5200, 640], [6200, 590], [7000, 520], [7300, 470]];
  if (rpm <= t[0][0]) return t[0][1];
  for (let i = 0; i < t.length - 1; i++) {
    if (rpm <= t[i + 1][0]) {
      const k = (rpm - t[i][0]) / (t[i + 1][0] - t[i][0]);
      return t[i][1] + k * (t[i + 1][1] - t[i][1]);
    }
  }
  return t[t.length - 1][1];
}

/* ================= renderer ================= */
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
const SHADOWS = q.get('shadows') !== '0';
renderer.shadowMap.enabled = SHADOWS;
renderer.shadowMap.type = THREE.PCFShadowMap;   // cheaper filter than PCFSoft, fine at phone size
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.2, 2000);

const world = buildWorld(renderer, scene);

// shadow map: a phone screen does not need a 2048 map
const shadowRes = Math.min(window.innerWidth, window.innerHeight) < 760 ? 1024 : 2048;
scene.traverse((o) => {
  if (o.isDirectionalLight && o.shadow) {
    o.shadow.mapSize.set(shadowRes, shadowRes);
    if (o.shadow.map) { o.shadow.map.dispose(); o.shadow.map = null; }
  }
});
const car = buildCar({ color: PAINT });
scene.add(car.group);

// progressive hero model: procedural car drives immediately, licensed M4 fades in when it arrives
const modelHolder = new THREE.Group();
car.group.add(modelHolder);
const modelState = { loading: true, loaded: false, progress: 0, startedAt: performance.now(), ms: 0, error: null };
const loadBar = document.getElementById('loadbar');
const loadWrap = document.getElementById('loadwrap');
function setProgress(p) {
  modelState.progress = p;
  if (loadBar) loadBar.style.transform = `scaleX(${Math.max(0.02, Math.min(1, p))})`;
}
setProgress(0.02);

// phone-sized screens do not need 2K maps: rebuild the model's textures at a fraction of the size
function downscaleTextures(root, factor) {
  const seen = new Set();
  root.traverse((n) => {
    if (!n.isMesh || !n.material) return;
    const mats = Array.isArray(n.material) ? n.material : [n.material];
    for (const m of mats) {
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) {
        const t = m[key];
        if (!t || !t.image || seen.has(t)) continue;
        const img = t.image;
        const iw = img.width || img.naturalWidth || 0;
        const ih = img.height || img.naturalHeight || 0;
        if (!iw || !ih) continue;
        const w = Math.max(1, Math.round(iw * factor));
        const h = Math.max(1, Math.round(ih * factor));
        if (w >= iw) continue;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const nt = new THREE.CanvasTexture(c);
        nt.colorSpace = t.colorSpace;
        nt.flipY = t.flipY;
        nt.wrapS = t.wrapS;
        nt.wrapT = t.wrapT;
        nt.repeat.copy(t.repeat);
        nt.offset.copy(t.offset);
        nt.anisotropy = t.anisotropy;
        nt.needsUpdate = true;
        m[key] = nt;
        m.needsUpdate = true;
        seen.add(t);
      }
    }
  });
}
new GLTFLoader().load('./m4s.glb', (gltf) => {
  const inner = gltf.scene;
  inner.rotation.y = Math.PI / 2;               // model faces +z, game forward is +x
  const box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3());
  const s = 4.72 / size.x;
  inner.scale.setScalar(s);
  const box2 = new THREE.Box3().setFromObject(inner);
  const c = box2.getCenter(new THREE.Vector3());
  inner.position.set(-c.x, -box2.min.y, -c.z);
  inner.traverse((n) => {
    if (n.isMesh) {
      n.castShadow = true;
      n.receiveShadow = true;
      if (n.material) { n.material.envMapIntensity = 1.0; n.material.needsUpdate = true; }
    }
  });
  const TEXQ = Math.min(1, Math.max(0.25, parseFloat(q.get('texq') || '0.5')));
  if (TEXQ < 1) downscaleTextures(inner, TEXQ);
  let triCount = 0;
  inner.traverse((n) => {
    if (n.isMesh && n.geometry) {
      const gg = n.geometry;
      triCount += (gg.index ? gg.index.count : gg.attributes.position.count) / 3;
    }
  });
  modelState.tris = Math.round(triCount);
  modelState.texq = TEXQ;
  modelHolder.add(inner);
  modelHolder.visible = true;
  car.body.visible = false;
  for (const w of car.wheels) w.pivot.visible = false;
  modelState.loaded = true;
  const creditEl = document.getElementById('credit');
  if (creditEl) creditEl.style.visibility = 'visible';
  modelState.loading = false;
  modelState.ms = Math.round(performance.now() - modelState.startedAt);
  if (loadWrap) { loadWrap.classList.add('done'); setTimeout(() => loadWrap.remove(), 400); }
}, (e) => {
  if (e && e.total) setProgress(e.loaded / e.total);
}, (err) => {
  modelState.loading = false;
  modelState.error = String((err && err.message) || err || 'load failed');
  if (loadWrap) loadWrap.remove();
});

/* ================= state ================= */
const START_AT = (q.get('at') || '').split(',').map(Number);
const S = {
  x: START_AT.length === 2 && isFinite(START_AT[0]) ? START_AT[0] : 0,
  z: START_AT.length === 2 && isFinite(START_AT[1]) ? START_AT[1] : 330,
  yaw: parseFloat(q.get('yaw') || '0') || 0, vx: 0, vy: 0, r: 0, steer: 0, steerCmd: 0,
  gear: 1, rpm: P.idle, shift: 0, throttle: 0, brake: 0, hand: 0,
  ax: 0, ay: 0, revHold: 0, running: false, speedKmh: 0,
};
if (SHOT === 'drive') { S.x = -60; S.z = 0; S.yaw = 0; S.vx = 26; S.gear = 3; }
if (SHOT === 'hero') { S.x = 0; S.z = 330; S.yaw = 0; }

/* ================= input ================= */
const keys = new Set();
const touch = { steerId: null, steerStart: 0, steerVal: 0, gasId: null, brakeId: null, handId: null };
const input = { steer: 0, gas: 0, brake: 0, hand: 0 };

addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));

function bindHold(el, on, off) {
  if (!el) return;
  const start = (e) => { e.preventDefault(); el.classList.add('on'); on(); };
  const end = (e) => { e.preventDefault(); el.classList.remove('on'); off(); };
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('pointerleave', end);
}

const steerPad = document.getElementById('steerPad');
const knob = document.getElementById('knob');
let padRect = null;
const knobX = { v: 0, target: 0, vel: 0 };

function padStart(e) {
  if (!S.running) return;
  padRect = steerPad.getBoundingClientRect();
  touch.steerId = e.pointerId;
  touch.steerStart = e.clientX;
  steerPad.setPointerCapture?.(e.pointerId);
  steerPad.classList.add('active');
}
function padMove(e) {
  if (touch.steerId !== e.pointerId) return;
  const range = Math.max(64, padRect.width * 0.30);
  const dx = e.clientX - touch.steerStart;
  touch.steerVal = Math.max(-1, Math.min(1, dx / range));
  knobX.v = touch.steerVal;
}
function padEnd(e) {
  if (touch.steerId !== e.pointerId) return;
  touch.steerId = null;
  touch.steerVal = 0;
  steerPad.classList.remove('active');
}
if (steerPad) {
  steerPad.addEventListener('pointerdown', padStart);
  steerPad.addEventListener('pointermove', padMove);
  steerPad.addEventListener('pointerup', padEnd);
  steerPad.addEventListener('pointercancel', padEnd);
}

bindHold(document.getElementById('gas'), () => { touch.gasId = 1; }, () => { touch.gasId = null; });
bindHold(document.getElementById('brk'), () => { touch.brakeId = 1; }, () => { touch.brakeId = null; });
bindHold(document.getElementById('hbrk'), () => { touch.handId = 1; }, () => { touch.handId = null; });

function readInput(dt) {
  let steer = touch.steerVal;
  let gas = touch.gasId ? 1 : 0;
  let brake = touch.brakeId ? 1 : 0;
  let hand = touch.handId ? 1 : 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) steer -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) steer += 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) gas = 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) brake = 1;
  if (keys.has('Space')) hand = 1;
  steer = Math.max(-1, Math.min(1, steer));

  // spring the knob back when the finger is up (no easing while it is down: 1:1)
  if (touch.steerId === null) {
    const k = 220, c = 26;
    knobX.vel += (-k * (knobX.v - 0) - c * knobX.vel) * dt;
    knobX.v += knobX.vel * dt;
    if (Math.abs(knobX.v) < 0.002 && Math.abs(knobX.vel) < 0.02) { knobX.v = 0; knobX.vel = 0; }
  } else {
    knobX.vel = 0;
  }
  if (knob) knob.style.transform = `translateX(${(touch.steerId === null ? knobX.v : touch.steerVal) * 46}px)`;

  input.steer = steer;
  input.gas = gas;
  input.brake = brake;
  input.hand = hand;
}

/* ================= physics ================= */
function physics(dt) {
  const surface = world.onRoad(S.x, S.z) ? 1 : 0.60;
  const muF = P.mu * surface, muR = P.mu * surface;

  // steering: speed sensitive, rate limited
  const spd = Math.hypot(S.vx, S.vy);
  const maxSteer = 0.60 / (1 + spd * 0.075);
  S.steerCmd = input.steer * maxSteer;
  const rate = 3.4;
  S.steer += Math.max(-rate * dt, Math.min(rate * dt, S.steerCmd - S.steer));

  // gearbox
  const wheelRpm = Math.abs(S.vx) / P.R * 60 / (2 * Math.PI);
  const targetRpm = S.gear > 0 ? wheelRpm * P.gears[S.gear - 1] * P.final : P.idle;
  S.rpm += (Math.max(P.idle, Math.min(P.redline + 120, targetRpm)) - S.rpm) * Math.min(1, dt * 12);

  if (S.shift > 0) S.shift -= dt;
  if (S.gear > 0 && S.shift <= 0) {
    if (S.rpm > 6850 && S.gear < 6) { S.gear++; S.shift = 0.16; }
    else if (S.rpm < 2050 && S.gear > 1) { S.gear--; S.shift = 0.14; }
  }

  // reverse
  if (input.brake > 0.1 && Math.abs(S.vx) < 0.6 && S.gear > 0 && input.gas < 0.1) S.revHold += dt; else S.revHold = 0;
  if (S.revHold > 0.35) { S.gear = -1; S.revHold = 0; }
  if (S.gear === -1 && input.gas > 0.1 && Math.abs(S.vx) < 0.5) { S.gear = 1; }

  S.throttle += (input.gas - S.throttle) * Math.min(1, dt * 14);
  S.brake += (input.brake - S.brake) * Math.min(1, dt * 18);
  S.hand += (input.hand - S.hand) * Math.min(1, dt * 20);

  // loads (with previous-step longitudinal acceleration)
  const g = 9.81;
  const transfer = P.m * S.ax * P.h / P.L;
  const FzF = Math.max(400, P.m * g * P.b / P.L - transfer);
  const FzR = Math.max(400, P.m * g * P.a / P.L + transfer);

  // longitudinal drive force
  let Fx = 0;
  if (S.shift <= 0) {
    if (S.gear === -1) Fx = -S.throttle * 4200;
    else Fx = torqueAt(S.rpm) * S.throttle * P.gears[S.gear - 1] * P.final * P.eff / P.R;
  }
  // traction limit
  const maxTraction = muR * FzR * 1.05;
  if (Fx > maxTraction) Fx = maxTraction;

  // resistance
  const vxAbs = Math.abs(S.vx);
  const roll = (0.013 + (surface < 1 ? 0.055 : 0)) * P.m * g;
  Fx -= 0.43 * S.vx * vxAbs;
  if (vxAbs > 0.05) Fx -= Math.sign(S.vx) * roll;

  // brakes
  const brakeForce = S.brake * P.brakeMax;
  if (vxAbs > 0.2) Fx -= Math.sign(S.vx) * brakeForce;
  if (S.gear === -1) Fx += S.brake * 0;

  // lateral (bicycle model, saturating tyre curve)
  const vxs = Math.max(vxAbs, 0.9);
  const dir = S.vx < -0.1 ? -1 : 1;
  const af = Math.atan2(S.vy + P.a * S.r, vxs) - S.steer * dir;
  const ar = Math.atan2(S.vy - P.b * S.r, vxs);
  const rearMu = muR * (1 - 0.55 * S.hand);
  let Fyf = -muF * FzF * Math.tanh(P.Cf * af / (muF * FzF));
  let Fyr = -rearMu * FzR * Math.tanh(P.Cr * ar / (rearMu * FzR));
  if (S.hand > 0.15 && vxAbs > 2) Fyr *= 0.62;

  const cd = Math.cos(S.steer), sd = Math.sin(S.steer);
  let ax = (Fx - Fyf * sd) / P.m + S.r * S.vy;
  let ay = (Fyf * cd + Fyr) / P.m - S.r * S.vx;
  let rdot = (P.a * Fyf * cd - P.b * Fyr) / P.Iz;

  // stability assist: gentle, only at speed and off the handbrake
  if (S.hand < 0.1 && vxAbs > 6) {
    const kin = S.vx * Math.tan(S.steer) / P.L;
    const slip = Math.atan2(S.vy, vxAbs);
    const k = Math.min(1, Math.abs(slip) * 2.2) * 1.5;
    rdot -= k * (S.r - kin) * 0.55;
  }

  // integrate
  S.vx += ax * dt;
  S.vy += ay * dt;
  S.r += rdot * dt;
  S.ax = ax; S.ay = ay;

  // low speed: kinematic blend, kill jitter
  if (Math.abs(S.vx) < 2.2) {
    const k = 1 - Math.min(1, Math.abs(S.vx) / 2.2);
    S.vy *= (1 - k * 0.85);
    S.r = S.r * (1 - k * 0.7) + (S.vx * Math.tan(S.steer) / P.L) * (k * 0.7);
  }
  if (Math.abs(S.vx) < 0.15 && input.gas < 0.05) { S.vx = 0; S.vy *= 0.5; S.r *= 0.5; }
  // parking brake at standstill
  if (Math.abs(S.vx) < 0.3 && S.brake > 0.4 && input.gas < 0.05) S.vx = 0;

  S.yaw += S.r * dt;
  const fx = Math.cos(S.yaw), fz = Math.sin(S.yaw);
  const rx = -Math.sin(S.yaw), rz = Math.cos(S.yaw);
  S.x += (S.vx * fx + S.vy * rx) * dt;
  S.z += (S.vx * fz + S.vy * rz) * dt;

  // world bounds
  const B = MAP.half + 40;
  if (S.x < -B) { S.x = -B; S.vx *= -0.2; }
  if (S.x > B) { S.x = B; S.vx *= -0.2; }
  if (S.z < -B) { S.z = -B; S.vx *= -0.2; }
  if (S.z > MAP.coastZ - 12) { S.z = MAP.coastZ - 12; S.vx *= -0.35; S.vy *= -0.2; }

  collide();
  S.speedKmh = Math.abs(S.vx) * 3.6;
}

function collide() {
  const fx = Math.cos(S.yaw), fz = Math.sin(S.yaw);
  const rx = -Math.sin(S.yaw), rz = Math.cos(S.yaw);
  const corners = [[1.95, 0.9], [1.95, -0.9], [-1.95, 0.9], [-1.95, -0.9]];
  for (const c of world.colliders) {
    for (const [lx, lz] of corners) {
      const px = S.x + fx * lx + rx * lz;
      const pz = S.z + fz * lx + rz * lz;
      const dx = px - c.x, dz = pz - c.z;
      if (Math.abs(dx) < c.hw && Math.abs(dz) < c.hd) {
        const ox = c.hw - Math.abs(dx), oz = c.hd - Math.abs(dz);
        if (ox < oz) {
          S.x += Math.sign(dx) * ox * 1.02;
          S.vx *= 0.35; S.vy *= 0.5; S.r *= 0.4;
        } else {
          S.z += Math.sign(dz) * oz * 1.02;
          S.vx *= 0.35; S.vy *= 0.5; S.r *= 0.4;
        }
        return;
      }
    }
  }
}

/* ================= visuals ================= */
function placeCar() {
  car.group.position.set(S.x, 0, S.z);
  car.group.rotation.y = -S.yaw;
  const pitch = Math.max(-0.05, Math.min(0.05, S.ax * 0.006));
  const roll = Math.max(-0.06, Math.min(0.06, -S.ay * 0.007));
  car.body.rotation.z = -pitch;
  car.body.rotation.x = roll;
  car.body.position.y = -Math.abs(roll) * 0.06;
  modelHolder.rotation.copy(car.body.rotation);
  modelHolder.position.y = car.body.position.y;
  for (const w of car.wheels) {
    w.pivot.rotation.y = w.front ? S.steer : 0;
    w.spinner.rotation.z -= (S.vx / P.R) * (1 / 60);
  }
}

/* ================= camera ================= */
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
let camInit = false;

function updateCamera(dt, shotMode) {
  const fx = Math.cos(S.yaw), fz = Math.sin(S.yaw);
  let desired, look;
  if (shotMode === 'hero') {
    desired = new THREE.Vector3(S.x + 5.6, 1.85, S.z + 5.0);
    look = new THREE.Vector3(S.x + 0.2, 0.75, S.z);
  } else if (shotMode === 'side') {
    desired = new THREE.Vector3(S.x, 1.1, S.z + 8.4);
    look = new THREE.Vector3(S.x, 0.75, S.z);
  } else if (shotMode === 'lowfront') {
    desired = new THREE.Vector3(S.x + 4.6, 0.62, S.z + 4.2);
    look = new THREE.Vector3(S.x + 0.4, 0.62, S.z + 0.2);
  } else {
    const dist = 7.4 + Math.min(2.4, S.speedKmh * 0.014);
    const height = 2.85 + Math.min(0.6, S.speedKmh * 0.005);
    desired = new THREE.Vector3(S.x - fx * dist, height, S.z - fz * dist);
    look = new THREE.Vector3(S.x + fx * 6.5, 1.15, S.z + fz * 6.5);
  }
  // portrait phones have a much narrower horizontal field of view: pull the rig back
  const asp = camera.aspect || 1;
  const pull = asp < 0.9 ? Math.min(2.0, 0.9 / Math.max(0.4, asp)) : 1;
  if (pull > 1) desired.sub(look).multiplyScalar(pull).add(look);
  if (!camInit) { camPos.copy(desired); camLook.copy(look); camInit = true; }
  const kp = shotMode ? 1 : 1 - Math.exp(-dt * 7.5);
  const kl = shotMode ? 1 : 1 - Math.exp(-dt * 11);
  camPos.lerp(desired, kp);
  camLook.lerp(look, kl);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  const fovTarget = (58 + Math.min(10, S.speedKmh * 0.09)) * (pull > 1 ? 1.08 : 1);
  camera.fov += (fovTarget - camera.fov) * (shotMode ? 1 : Math.min(1, dt * 3));
  camera.updateProjectionMatrix();
}

/* ================= audio ================= */
const audio = {
  ctx: null,
  start() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0.0;
      this.master.connect(ctx.destination);
      // engine: two saws through a lowpass
      // engine: two detuned saws for the body, a square sub for the firing order, all through one lowpass
      this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';
      this.o2 = ctx.createOscillator(); this.o2.type = 'sawtooth'; this.o2.detune.value = 11;
      this.o3 = ctx.createOscillator(); this.o3.type = 'square';
      this.g1 = ctx.createGain(); this.g1.gain.value = 0.26;
      this.g2 = ctx.createGain(); this.g2.gain.value = 0.20;
      this.g3 = ctx.createGain(); this.g3.gain.value = 0.13;
      this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 700; this.lp.Q.value = 2.2;
      this.o1.connect(this.g1); this.o2.connect(this.g2); this.o3.connect(this.g3);
      this.g1.connect(this.lp); this.g2.connect(this.lp); this.g3.connect(this.lp);
      this.lp.connect(this.master);
      this.o1.start(); this.o2.start(); this.o3.start();
      if (ctx.state === 'suspended') ctx.resume();
      // wind noise
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.5;
      this.noise = ctx.createBufferSource(); this.noise.buffer = buf; this.noise.loop = true;
      this.nf = ctx.createBiquadFilter(); this.nf.type = 'bandpass'; this.nf.frequency.value = 800; this.nf.Q.value = 0.7;
      this.ng = ctx.createGain(); this.ng.gain.value = 0;
      this.noise.connect(this.nf); this.nf.connect(this.ng); this.ng.connect(this.master);
      this.noise.start();
      this.master.gain.linearRampToValueAtTime(0.42, ctx.currentTime + 1.2);
      this.muted = false;
    } catch (e) { this.ctx = null; }
  },
  update(rpm, throttle, speed) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const f = Math.max(26, rpm / 60 * 3);
    this.o1.frequency.setTargetAtTime(f, t, 0.03);
    this.o2.frequency.setTargetAtTime(f * 1.006, t, 0.03);
    this.o3.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    this.lp.frequency.setTargetAtTime(420 + rpm * 0.34 + throttle * 900, t, 0.05);
    const load = 0.30 + throttle * 0.70;
    this.g1.gain.setTargetAtTime(0.17 * load, t, 0.05);
    this.g2.gain.setTargetAtTime(0.13 * load, t, 0.05);
    this.g3.gain.setTargetAtTime((0.07 + throttle * 0.10) * load, t, 0.05);
    this.ng.gain.setTargetAtTime(Math.min(0.12, speed * 0.0016), t, 0.1);
    this.nf.frequency.setTargetAtTime(500 + speed * 4, t, 0.1);
  },
  toggle() {
    if (!this.ctx) { this.start(); return false; }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.muted = !this.muted;
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.08);
    return this.muted;
  },
};

/* ================= HUD ================= */
const elSpeed = document.getElementById('speed');
const elGear = document.getElementById('gear');
const elBar = document.getElementById('rpmbar');
let lastSpeed = -1, lastGear = -2;

function updateHUD() {
  const kmh = Math.round(S.speedKmh);
  if (kmh !== lastSpeed) { elSpeed.textContent = kmh; lastSpeed = kmh; }
  const g = S.gear === -1 ? 'R' : String(S.gear);
  if (g !== lastGear) { elGear.textContent = g; lastGear = g; }
  if (elBar) elBar.style.transform = `scaleX(${Math.min(1, (S.rpm - 800) / (P.redline - 800))})`;
}

/* ================= loop ================= */
let last = performance.now();
let acc = 0;
const FIXED = 1 / 120;
let frames = 0, slowFrames = 0, fastFrames = 0;

function frame(now) {
  const dtRaw = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (S.running) {
    readInput(dtRaw);
    acc += dtRaw;
    let guard = 0;
    while (acc >= FIXED && guard < 8) { physics(FIXED); acc -= FIXED; guard++; }
    if (acc > FIXED) acc = 0;
  } else {
    readInput(dtRaw);
  }
  placeCar();
  world.update(dtRaw, new THREE.Vector3(S.x, 0, S.z));
  updateCamera(dtRaw, SHOT || (S.running ? null : 'hero'));
  if (S.running) audio.update(S.rpm, S.throttle, S.speedKmh);
  updateHUD();
  renderer.render(scene, camera);

  if (!firstFrameAt) firstFrameAt = performance.now() - t0;
  framesCounted++;
  if (dtRaw > 0) fpsAvg += ((1 / dtRaw) - fpsAvg) * 0.05;

  if (perfEl && framesCounted % 12 === 0) {
    perfEl.textContent = `${(1000 / Math.max(1, fpsAvg)).toFixed(1)} ms  ${Math.round(fpsAvg)} fps\n${renderer.info.render.calls} calls  ${renderer.info.render.triangles} tris\ndpr ${pixelRatio}  shadow ${renderer.shadowMap.enabled ? shadowRes : 'off'}`;
  }

  // adaptive quality
  frames++;
  if (dtRaw > 0.024) slowFrames++; else slowFrames = Math.max(0, slowFrames - 1);
  if (frames > 90 && slowFrames > 45 && pixelRatio > 1.0) {
    pixelRatio = 1.0;
    renderer.setPixelRatio(pixelRatio);
    renderer.shadowMap.enabled = false;
    slowFrames = 0;
  }
  requestAnimationFrame(frame);
}

addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ================= boot ================= */
const overlay = document.getElementById('start');
const startBtn = document.getElementById('startBtn');
function begin() {
  S.running = true;
  audio.start();
  document.getElementById('hud')?.classList.add('on');
  document.getElementById('controls')?.classList.add('on');
  if (overlay) {
    overlay.classList.add('gone');
    setTimeout(() => overlay.remove(), 420);
  }
}
if (startBtn) startBtn.addEventListener('click', begin);

if (SHOT) {
  S.running = true;
  if (overlay) overlay.remove();
  document.getElementById('hud')?.classList.add('on');
  document.getElementById('controls')?.classList.add('on');
  if (SHOT === 'hero' || SHOT === 'side') { S.running = false; }
}

document.getElementById('soundBtn')?.addEventListener('click', (e) => {
  e.stopPropagation();
  const m = audio.toggle();
  e.currentTarget.classList.toggle('off', !!m);
});
document.getElementById('resetBtn')?.addEventListener('click', (e) => {
  e.stopPropagation();
  S.x = 0; S.z = 330; S.yaw = 0; S.vx = 0; S.vy = 0; S.r = 0; S.gear = 1;
});

// hidden perf readout for his phone: ?perf=1
let perfEl = null;
if (q.get('perf') === '1') {
  perfEl = document.createElement('div');
  perfEl.id = 'perf';
  perfEl.style.cssText = 'position:fixed;left:8px;top:8px;z-index:9999;font:12px/1.45 ui-monospace,SFMono-Regular,monospace;color:#7dff9b;background:rgba(0,0,0,.62);padding:4px 7px;border-radius:5px;pointer-events:none;white-space:pre';
  document.body.appendChild(perfEl);
}

let fpsAvg = 60, framesCounted = 0;
const t0 = performance.now();
window.__audio = () => ({
  state: audio.ctx ? audio.ctx.state : null,
  muted: !!audio.muted,
  gain: audio.ctx ? Math.round(audio.master.gain.value * 100) / 100 : null,
  f: audio.ctx ? Math.round(audio.o1.frequency.value) : null,
});

window.__stats = () => ({
  fps: Math.round(fpsAvg * 10) / 10,
  speed: Math.round(S.speedKmh),
  gear: S.gear,
  pos: [Math.round(S.x), Math.round(S.z)],
  calls: renderer.info.render.calls,
  tris: renderer.info.render.triangles,
  pixelRatio,
  shadows: renderer.shadowMap.enabled,
  firstFrameMs: Math.round(firstFrameAt),
  model: { loaded: modelState.loaded, ms: modelState.ms, err: modelState.error, tris: modelState.tris || 0, texq: modelState.texq || 1 },
  shadowRes: renderer.shadowMap.enabled ? shadowRes : 0,
  speed: Math.round(S.speedKmh),
  gear: S.gear,
  mem: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
});
let firstFrameAt = 0;

requestAnimationFrame(frame);
window.__ready = true;
