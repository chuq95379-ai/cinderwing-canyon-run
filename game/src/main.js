// main.js — Cinderwing Canyon Run: wires the island, the aeroplane, the
// instruments and the sound together, and runs the title → sortie →
// debrief loop. A ?screen=title|flight|cockpit|results parameter freezes
// a representative moment (used for the entry screenshots).
import { scatterScenery, MISSIONS, RINGS, terrainHeight } from './world.js';
import { createRenderer, buildIslandMesh, buildRingMesh, drawMesh,
         perspective, lookAt, multiply, project } from './render.js';
import { buildAircraftMesh, buildShadowMesh, planeBasis, transformMeshData, uploadDynamic } from './aircraft.js';
import { newSortie, stepFlight, announce, nextRingInfo } from './flight.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { drawHud, drawTitle, drawPause, drawResults } from './hud.js';

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const statusEl = document.getElementById('status');
const sunEl = document.getElementById('sun');
const ctx = hudCanvas.getContext('2d');
const renderer = createRenderer(glCanvas);
const scenery = scatterScenery();
const islandMesh = buildIslandMesh(renderer.gl, scenery);
const ringMeshCache = new Map();
const audio = createAudio();

let screen = 'title';            // title | playing | paused | results
let view = 'chase';              // chase | cockpit
let selectedMission = 0;
let state = newSortie(MISSIONS[0]);
let camPos = [0, 320, 1900];
let propAngle = 0;
let particles = [];
let contrailTimer = 0;
let lastStatus = '';

const params = new URLSearchParams(location.search);
const frozenScreen = params.get('screen') || ({ start: 'title', play: 'flight', end: 'results' })[params.get('shot')];

function startSortie() {
  state = newSortie(MISSIONS[selectedMission]);
  state.phase = 'flying';
  screen = 'playing';
  view = 'chase';
  particles = [];
  camPos = [state.plane.x, state.plane.y + 12, state.plane.z + 42];
  audio.start(); audio.click();
  statusEl.textContent = `${state.mission.name}. ${state.message}`;
}
function toTitle() {
  screen = 'title';
  state = demoState();
}
function demoState() {
  const s = newSortie(MISSIONS[selectedMission]);
  Object.assign(s.plane, { x: 760, y: 360, z: -140, heading: -1.15, pitch: 0.02, roll: 0.38, speed: 56, throttle: 0.72, gear: false, onGround: false });
  s.phase = 'demo';
  return s;
}
state = demoState();

const input = createInput(glCanvas, {
  onPointer() {
    audio.start();
    if (screen === 'title') startSortie();
    else if (screen === 'results') startSortie();
  },
  onKey(code) {
    audio.start();
    if (screen === 'title') {
      if (code === 'Digit1') selectedMission = 0;
      if (code === 'Digit2') selectedMission = 1;
      if (code === 'Digit3') selectedMission = 2;
      if (code === 'Enter' || code === 'Space') startSortie();
      return;
    }
    if (code === 'KeyM') announce(state, audio.toggleMute() ? 'Sound off' : 'Sound on', 1.6);
    if (code === 'KeyV' && screen === 'playing') {
      view = view === 'chase' ? 'cockpit' : 'chase';
      announce(state, view === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.6);
    }
    if (code === 'KeyG' && screen === 'playing' && !state.plane.onGround) {
      state.plane.gear = !state.plane.gear;
      announce(state, state.plane.gear ? 'Gear down and locked' : 'Gear up', 1.8);
    }
    if (code === 'KeyP') {
      if (screen === 'playing') screen = 'paused';
      else if (screen === 'paused') screen = 'playing';
    }
    if (code === 'KeyR' && screen !== 'title') startSortie();
    if (code === 'Enter' && screen === 'results') startSortie();
    if (code === 'Escape') toTitle();
  },
});

// Freeze representative moments for screenshots: real game state, real render.
function applyFrozenScreen(name) {
  if (name === 'title') { screen = 'title'; state = demoState(); }
  if (name === 'flight' || name === 'cockpit' || name === 'results') {
    selectedMission = 0;
    state = newSortie(MISSIONS[0]);
    state.phase = 'flying'; screen = 'playing';
  }
  if (name === 'flight') {
    Object.assign(state.plane, { x: -268, y: 198, z: 96, heading: -0.18, pitch: 0.03, roll: -0.34, speed: 59, throttle: 0.78, gear: false, onGround: false, vy: 2 });
    Object.assign(state, { ringsDone: 2, combo: 2, score: 2480, fuel: 74, hull: 96, elapsed: 58, timeLeft: 182 });
    announce(state, 'Ring 2/12  +580 — canyon ahead!', 99);
    view = 'chase';
  }
  if (name === 'cockpit') {
    Object.assign(state.plane, { x: 10, y: 188, z: 958, heading: 3.10, pitch: -0.07, roll: 0.08, speed: 44, throttle: 0.42, gear: true, onGround: false, vy: -3 });
    Object.assign(state, { ringsDone: 11, combo: 5, score: 9240, fuel: 38, hull: 88, elapsed: 171, timeLeft: 69 });
    announce(state, 'Final ring ahead — runway 36 beyond it', 99);
    view = 'cockpit';
  }
  if (name === 'results') {
    Object.assign(state.plane, { x: -190, y: 232, z: 980, heading: 2.72, pitch: 0.02, roll: 0.30, speed: 52, throttle: 0.6, gear: true, onGround: false, vy: 0 });
    Object.assign(state, { ringsDone: 12, combo: 8, bestCombo: 8, score: 11840, fuel: 31, hull: 88, elapsed: 196, timeLeft: 44, topSpeed: 96, landings: 1 });
    state.phase = 'done'; screen = 'results';
    state.outcome = { kind: 'landed', line: 'Twelve rings and a greased landing. Textbook, pilot.' };
    view = 'chase';
  }
  const p = state.plane, basis = planeBasis(p);
  camPos = [p.x - basis.fwd[0] * 36 + basis.up[0] * 12,
            p.y - basis.fwd[1] * 36 + basis.up[1] * 12,
            p.z - basis.fwd[2] * 36 + basis.up[2] * 12];
}
if (frozenScreen) applyFrozenScreen(frozenScreen);

function resize() {
  const dpr = Math.min(1.6, devicePixelRatio || 1);
  for (const c of [glCanvas, hudCanvas]) {
    c.width = Math.round(innerWidth * dpr);
    c.height = Math.round(innerHeight * dpr);
  }
}
addEventListener('resize', resize);
resize();

function spawnParticles(type, x, y, z) {
  const conf = {
    ring: { n: 42, color: '255,190,80', speed: 26, life: 1.1, size: 5 },
    landed: { n: 30, color: '240,225,200', speed: 13, life: 1.2, size: 7 },
    crash: { n: 60, color: '70,64,70', speed: 20, life: 2.2, size: 11 },
    trail: { n: 1, color: '255,244,230', speed: 1.5, life: 0.9, size: 4 },
  }[type];
  for (let i = 0; i < conf.n; i++) {
    const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI - Math.PI / 2;
    particles.push({
      x, y, z, life: conf.life * (0.6 + Math.random() * 0.7), maxLife: conf.life,
      vx: Math.cos(a) * Math.cos(b) * conf.speed, vy: Math.sin(b) * conf.speed + 4,
      vz: Math.sin(a) * Math.cos(b) * conf.speed, color: conf.color, size: conf.size,
    });
  }
}
function drainEvents() {
  for (const ev of state.events.splice(0)) {
    spawnParticles(ev.type, ev.x, ev.y, ev.z);
    if (ev.type === 'ring') audio.ring(state.combo);
    if (ev.type === 'landed') audio.landed();
    if (ev.type === 'crash') audio.crash();
  }
}

let lastTime = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const t = now / 1000;
  const p = state.plane;

  if (!frozenScreen) {
    if (screen === 'title') {
      p.heading -= dt * 0.11;                       // slow scenic circuit
      p.roll = 0.38 + Math.sin(t * 0.4) * 0.08;
      const basis = planeBasis(p);
      p.x += basis.fwd[0] * p.speed * dt;
      p.z += basis.fwd[2] * p.speed * dt;
      p.y = 360 + Math.sin(t * 0.3) * 26;
    } else if (screen === 'playing') {
      stepFlight(state, input.sample(), dt);
      drainEvents();
      if (state.phase === 'done') screen = 'results';
      contrailTimer -= dt;
      if (!p.onGround && p.speed > 40 && contrailTimer <= 0) {
        contrailTimer = 0.05;
        const basis = planeBasis(p);
        for (const side of [-6.8, 6.8]) {
          const tip = [p.x + basis.right[0] * side, p.y + basis.right[1] * side, p.z + basis.right[2] * side];
          spawnParticles('trail', tip[0], tip[1], tip[2]);
        }
      }
    }
    propAngle += dt * (4 + p.throttle * 55);
    for (const cloud of scenery.clouds) {
      cloud.x += cloud.drift * dt;
      if (cloud.x > 3000) cloud.x = -3000;
    }
    particles = particles.filter((pt) => (pt.life -= dt) > 0);
    for (const pt of particles) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt; pt.vy -= dt * 3; }
    audio.update(p.throttle, p.speed, screen === 'playing');
    const status = `${state.mission.name}: ${state.ringsDone} of 12 rings, score ${state.score}. ${state.message}`;
    if (status !== lastStatus && screen === 'playing') { lastStatus = status; statusEl.textContent = status; }
  } else {
    propAngle = 0.7;
  }

  // Camera: smooth chase, or the pilot's eyes in cockpit view.
  const basis = planeBasis(p);
  let eye, target;
  if (view === 'cockpit' && screen === 'playing') {
    eye = [p.x + basis.up[0] * 2.1, p.y + basis.up[1] * 2.1, p.z + basis.up[2] * 2.1];
    target = [eye[0] + basis.fwd[0] * 120, eye[1] + basis.fwd[1] * 120 - 4, eye[2] + basis.fwd[2] * 120];
    camPos = eye;
  } else {
    const lift = screen === 'results' ? 24 : screen === 'title' ? 20 : 11;
    const desired = [p.x - basis.fwd[0] * 36 + basis.up[0] * lift,
                     p.y - basis.fwd[1] * 36 + basis.up[1] * lift,
                     p.z - basis.fwd[2] * 36 + basis.up[2] * lift];
    const k = frozenScreen ? 1 : Math.min(1, dt * 4.5);
    camPos = camPos.map((v, i) => v + (desired[i] - v) * k);
    const groundAtCam = Math.max(terrainHeight(camPos[0], camPos[2]), 0) + 4;
    if (camPos[1] < groundAtCam) camPos[1] = groundAtCam;
    eye = camPos;
    target = [p.x + basis.fwd[0] * 64, p.y + basis.fwd[1] * 64 + (screen === 'playing' ? 2 : 16), p.z + basis.fwd[2] * 64];
  }
  const w = hudCanvas.width, h = hudCanvas.height;
  const mvp = multiply(perspective(62, w / h, 0.5, 14000), lookAt(eye, target, [0, 1, 0]));

  const { gl } = renderer;
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  drawMesh(renderer, islandMesh, mvp, eye);
  RINGS.forEach((ring, i) => {
    const ringState = i < state.ringsDone ? 'done' : i === state.ringsDone ? 'next' : 'later';
    if (ringState === 'next' && screen !== 'title') {
      const mesh = buildRingMesh(gl, ring, ringState, frozenScreen ? 0.6 : (Math.sin(t * 4) + 1) / 2);
      drawMesh(renderer, mesh, mvp, eye);
      gl.deleteBuffer(mesh.buf);
    } else {
      const key = `${i}:${ringState}`;
      if (!ringMeshCache.has(key)) ringMeshCache.set(key, buildRingMesh(gl, ring, ringState, 0));
      drawMesh(renderer, ringMeshCache.get(key), mvp, eye);
    }
  });
  if (!(view === 'cockpit' && screen === 'playing')) {
    const shadow = buildShadowMesh(gl, p, Math.max(terrainHeight(p.x, p.z), 0));
    drawMesh(renderer, shadow, mvp, eye);
    gl.deleteBuffer(shadow.buf);
    const planeMesh = uploadDynamic(gl, transformMeshData(buildAircraftMesh(null, propAngle, p.gear), p));
    drawMesh(renderer, planeMesh, mvp, eye);
    gl.deleteBuffer(planeMesh.buf);
  }

  // 2D layer: sun position, clouds, particles, then the instruments.
  ctx.clearRect(0, 0, w, h);
  const sunPoint = project(mvp, [eye[0] - 2900, eye[1] + 1150, eye[2] + 1700], w, h);
  if (sunPoint) {
    sunEl.style.left = `${sunPoint.x / (w / innerWidth)}px`;
    sunEl.style.top = `${sunPoint.y / (h / innerHeight)}px`;
    sunEl.style.opacity = '1';
  } else sunEl.style.opacity = '0';
  drawClouds(mvp, w, h, eye);
  drawParticles(mvp, w, h);
  const info = nextRingInfo(state);
  const marker = project(mvp, [info.x, info.y, info.z], w, h);
  if (screen === 'title') drawTitle(ctx, w, h, selectedMission);
  else if (screen === 'results') drawResults(ctx, w, h, state);
  else {
    drawHud(ctx, w, h, state, view, marker);
    if (screen === 'paused') drawPause(ctx, w, h);
  }
}
function drawClouds(mvp, w, h, eye) {
  const sorted = [...scenery.clouds].sort((a, b) =>
    Math.hypot(b.x - eye[0], b.z - eye[2]) - Math.hypot(a.x - eye[0], a.z - eye[2]));
  for (const cloud of sorted) {
    const c = project(mvp, [cloud.x, cloud.y, cloud.z], w, h);
    if (!c || c.depth > 7000) continue;
    const scale = cloud.s * 360 / Math.max(240, c.depth);
    if (scale < 8) continue;
    ctx.fillStyle = 'rgba(255, 224, 205, 0.26)';
    for (const [ox, oy, r] of [[0, 0, 1], [-0.55, 0.14, 0.72], [0.55, 0.12, 0.78], [0.1, -0.22, 0.66]]) {
      ctx.beginPath();
      ctx.ellipse(c.x + ox * scale, c.y + oy * scale * 0.4, scale * r, scale * r * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
function drawParticles(mvp, w, h) {
  for (const pt of particles) {
    const s = project(mvp, [pt.x, pt.y, pt.z], w, h);
    if (!s) continue;
    const alpha = Math.max(0, Math.min(0.75, pt.life / pt.maxLife));
    const r = Math.max(1.4, pt.size * 130 / Math.max(60, s.depth));
    ctx.fillStyle = `rgba(${pt.color},${alpha})`;
    ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
  }
}
requestAnimationFrame(frame);
