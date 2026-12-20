// hud.js — the lit instruments: altitude, airspeed and heading tapes, an
// artificial horizon, compass ribbon, fuel and hull gauges, the guide
// marker to the next ring, plus title, pause and debrief screens.
import { headingDegrees, nextRingInfo, gradeFor } from './flight.js';
import { CONTROLS_TEXT } from './input.js';
import { MISSIONS, RINGS } from './world.js';

const INK = '#fff7e6', AMBER = '#ffb84d', CYAN = '#7ce7dc', RED = '#ff6b5e', GREEN = '#7be495';
const PANEL = 'rgba(18, 22, 38, 0.72)', EDGE = 'rgba(255, 199, 120, 0.55)';

function panel(ctx, x, y, w, h, r = 14) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 1.4; ctx.stroke();
}
function text(ctx, s, x, y, size, color = INK, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}
const knots = (ms) => Math.round(ms * 1.944);
const feet = (m) => Math.round(m * 3.281);
function clock(sec) {
  sec = Math.max(0, Math.ceil(sec));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

export function drawHud(ctx, w, h, state, view, marker) {
  const p = state.plane;
  drawCompass(ctx, w, headingDegrees(p));
  if (view !== 'cockpit') {
    drawTape(ctx, 26, h / 2, 'SPD', knots(p.speed), 'kt', p.speed < 24 && !p.onGround);
    drawTape(ctx, w - 118, h / 2, 'ALT', feet(Math.max(0, p.y)), 'ft', p.y < 70 && !p.onGround);
    drawHorizon(ctx, w / 2, h - 104, p);
    drawGauges(ctx, w, h, state);
  }
  drawScoreCard(ctx, w, state);
  drawMarker(ctx, w, h, state, marker);
  if (view === 'cockpit') drawCockpit(ctx, w, h, state);
  if (state.message && state.elapsed < state.messageUntil && state.phase === 'flying') {
    const label = state.message;
    ctx.font = '700 21px "Segoe UI", system-ui, sans-serif';
    const tw = ctx.measureText(label).width + 44;
    panel(ctx, w / 2 - tw / 2, 96, tw, 42, 21);
    text(ctx, label, w / 2, 117, 21, AMBER, 'center');
  }
  if (view !== 'cockpit' && (p.throttle > 0.02 || !p.onGround)) drawThrottle(ctx, w, h, p);
}

function drawCompass(ctx, w, heading) {
  const cw = Math.min(460, w * 0.44), x = w / 2 - cw / 2, y = 18;
  panel(ctx, x, y, cw, 44, 12);
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round((heading + d) / 15) * 15) % 360 + 360) % 360;
    const px = w / 2 + (degDelta(deg, heading)) * (cw / 130);
    if (px < x + 14 || px > x + cw - 14) continue;
    text(ctx, names[deg] ?? String(deg).padStart(3, '0'), px, y + 22, names[deg] ? 17 : 13,
         names[deg] ? CYAN : 'rgba(255,247,230,.75)', 'center');
  }
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.moveTo(w / 2 - 8, y + 2); ctx.lineTo(w / 2 + 8, y + 2); ctx.lineTo(w / 2, y + 13); ctx.fill();
  text(ctx, `${String(Math.round(heading)).padStart(3, '0')}°`, w / 2, y + 58, 15, AMBER, 'center');
}
function degDelta(a, b) { let d = a - b; while (d > 180) d -= 360; while (d < -180) d += 360; return d; }

function drawTape(ctx, x, cy, label, value, unit, warn) {
  panel(ctx, x, cy - 86, 92, 172, 14);
  text(ctx, label, x + 46, cy - 62, 15, CYAN, 'center');
  text(ctx, String(value), x + 46, cy - 26, 36, warn ? RED : INK, 'center', 800);
  text(ctx, unit, x + 46, cy + 4, 15, 'rgba(255,247,230,.8)', 'center');
  for (let i = -3; i <= 3; i++) {
    const yy = cy + 52 + i * 11;
    ctx.strokeStyle = i === 0 ? AMBER : 'rgba(255,247,230,.4)';
    ctx.lineWidth = i === 0 ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(x + 18, yy); ctx.lineTo(x + (i === 0 ? 74 : 58), yy); ctx.stroke();
  }
  if (warn) text(ctx, label === 'SPD' ? 'STALL' : 'LOW', x + 46, cy + 66, 14, RED, 'center', 800);
}

function drawHorizon(ctx, cx, cy, p) {
  const R = 62;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(-p.roll);
  const pitchPx = p.pitch * 90;
  ctx.fillStyle = '#3f7fbf'; ctx.fillRect(-R * 1.6, -R * 1.6 + pitchPx, R * 3.2, R * 1.6);
  ctx.fillStyle = '#8a5a34'; ctx.fillRect(-R * 1.6, pitchPx, R * 3.2, R * 1.6);
  ctx.fillStyle = '#ffd98a'; ctx.fillRect(-R * 1.6, pitchPx - 2, R * 3.2, 4);
  ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 1.6;
  for (const d of [-30, -15, 15, 30]) {
    const yy = pitchPx - d * 1.7, len = Math.abs(d) === 15 ? 34 : 22;
    ctx.beginPath(); ctx.moveTo(-len, yy); ctx.lineTo(len, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.strokeStyle = EDGE; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.strokeStyle = AMBER; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 38, cy); ctx.lineTo(cx - 13, cy); ctx.lineTo(cx - 13, cy + 9);
  ctx.moveTo(cx + 38, cy); ctx.lineTo(cx + 13, cy); ctx.lineTo(cx + 13, cy + 9);
  ctx.stroke(); ctx.lineCap = 'butt';
  ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
}

function bar(ctx, x, y, w, frac, color, label, value) {
  text(ctx, label, x, y, 13, CYAN);
  text(ctx, value, x + w, y, 13, INK, 'right');
  ctx.beginPath(); ctx.roundRect(x, y + 11, w, 10, 5);
  ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y + 11, Math.max(8, w * Math.max(0, Math.min(1, frac))), 10, 5);
  ctx.fillStyle = color; ctx.fill();
}
function drawGauges(ctx, w, h, state) {
  const x = 26, y = h - 128, bw = 196;
  panel(ctx, x - 10, y - 18, bw + 20, 116, 14);
  bar(ctx, x, y, bw, state.fuel / 100, state.fuel < 22 ? RED : AMBER, 'FUEL', `${Math.ceil(state.fuel)}%`);
  bar(ctx, x, y + 42, bw, state.hull / 100, state.hull < 35 ? RED : GREEN, 'HULL', `${Math.ceil(state.hull)}%`);
  text(ctx, state.plane.gear ? 'GEAR ▼ DOWN' : 'GEAR ▲ UP', x, y + 86, 14,
       state.plane.gear ? GREEN : 'rgba(255,247,230,.75)');
  text(ctx, `V/S ${Math.round(state.plane.vy * 197)} fpm`, x + bw, y + 86, 13, CYAN, 'right');
}
function drawThrottle(ctx, w, h, p) {
  const x = w - 222, y = h - 128;
  panel(ctx, x - 10, y - 18, 216, 70, 14);
  bar(ctx, x, y, 196, p.throttle, AMBER, 'THROTTLE', `${Math.round(p.throttle * 100)}%`);
  text(ctx, p.onGround ? 'ON GROUND' : 'AIRBORNE', x, y + 40, 13, p.onGround ? AMBER : GREEN);
}
function drawScoreCard(ctx, w, state) {
  const x = w - 252, y = 18;
  panel(ctx, x, y, 226, 104, 14);
  text(ctx, state.mission.name.toUpperCase(), x + 18, y + 24, 14, CYAN);
  text(ctx, `SCORE ${state.score.toLocaleString('en-US')}`, x + 18, y + 52, 24, INK, 'left', 800);
  text(ctx, `RINGS ${state.ringsDone}/${RINGS.length}`, x + 18, y + 82, 16, AMBER);
  text(ctx, state.mission.id === 'free' ? clock(state.elapsed) : clock(state.timeLeft),
       x + 208, y + 82, 18, state.timeLeft < 30 && state.mission.id !== 'free' ? RED : INK, 'right', 800);
  if (state.combo > 1) text(ctx, `COMBO ×${state.combo}`, x + 208, y + 24, 14, GREEN, 'right', 800);
}
function drawMarker(ctx, w, h, state, marker) {
  if (state.phase !== 'flying' || !marker) return;
  const info = nextRingInfo(state);
  let { x, y } = marker;
  const off = x < 70 || x > w - 70 || y < 90 || y > h - 90;
  x = Math.max(70, Math.min(w - 70, x)); y = Math.max(100, Math.min(h - 110, y));
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = AMBER; ctx.lineWidth = 3;
  ctx.strokeRect(-13, -13, 26, 26); ctx.restore();
  ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
  text(ctx, `${info.label} · ${Math.round(info.distance)} m`, x, y + 86, 15, AMBER, 'center', 800);
  if (off) text(ctx, '›', x, y - 30, 26, AMBER, 'center', 800);
}

// Cockpit view: glareshield, lit dials, yoke and the nose over the panel.
function drawCockpit(ctx, w, h, state) {
  const p = state.plane, base = h * 0.70;
  const grad = ctx.createLinearGradient(0, base, 0, h);
  grad.addColorStop(0, '#3a2c33'); grad.addColorStop(0.25, '#241d28'); grad.addColorStop(1, '#141118');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, h); ctx.lineTo(0, base + 40);
  ctx.quadraticCurveTo(w / 2, base - 66, w, base + 40);
  ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,199,120,.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, base + 40);
  ctx.quadraticCurveTo(w / 2, base - 66, w, base + 40); ctx.stroke();
  // Nose cowling peeking over the glareshield.
  ctx.fillStyle = '#c93327';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 92, base + 6);
  ctx.quadraticCurveTo(w / 2, base - 96, w / 2 + 92, base + 6);
  ctx.quadraticCurveTo(w / 2, base + 34, w / 2 - 92, base + 6);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,220,150,.85)';
  ctx.beginPath(); ctx.ellipse(w / 2, base - 52, 26, 12, 0, 0, Math.PI * 2); ctx.fill();
  const dials = [
    ['ALT', feet(Math.max(0, p.y)), 'ft'], ['SPD', knots(p.speed), 'kt'],
    ['HDG', `${String(Math.round(headingDegrees(p))).padStart(3, '0')}°`, ''],
    ['FUEL', `${Math.ceil(state.fuel)}%`, ''], ['HULL', `${Math.ceil(state.hull)}%`, ''],
  ];
  dials.forEach(([label, value, unit], i) => {
    const cx = w / 2 + (i - 2) * 168, cy = base + 96, R = 62;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = '#0d1420'; ctx.fill();
    ctx.strokeStyle = EDGE; ctx.lineWidth = 2.4; ctx.stroke();
    for (let t = 0; t < 12; t++) {
      const a = t / 12 * Math.PI * 2;
      ctx.strokeStyle = 'rgba(124,231,220,.7)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (R - 10), cy + Math.sin(a) * (R - 10));
      ctx.lineTo(cx + Math.cos(a) * (R - 4), cy + Math.sin(a) * (R - 4));
      ctx.stroke();
    }
    text(ctx, label, cx, cy - 26, 14, CYAN, 'center');
    text(ctx, String(value), cx, cy + 4, 27, INK, 'center', 800);
    if (unit) text(ctx, unit, cx, cy + 30, 13, 'rgba(255,247,230,.75)', 'center');
  });
  // Yoke that leans with the bank.
  ctx.save(); ctx.translate(w / 2, h - 34); ctx.rotate(p.roll * 0.7);
  ctx.strokeStyle = '#0c0a10'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-86, -52); ctx.quadraticCurveTo(0, -14, 86, -52); ctx.stroke();
  ctx.strokeStyle = '#57424a'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(-86, -52); ctx.quadraticCurveTo(0, -14, 86, -52); ctx.stroke();
  ctx.restore(); ctx.lineCap = 'butt';
}

export function drawTitle(ctx, w, h, selected) {
  ctx.fillStyle = 'rgba(24, 16, 38, 0.34)'; ctx.fillRect(0, 0, w, h);
  text(ctx, 'CINDERWING', w / 2, 92, 74, INK, 'center', 900);
  text(ctx, 'C A N Y O N   R U N', w / 2, 146, 30, AMBER, 'center', 800);
  text(ctx, 'Twelve rings over Emberfall at sunset. Mind the fuel, mind the hull, land her home.',
       w / 2, 186, 18, 'rgba(255,247,230,.92)', 'center', 600);
  MISSIONS.forEach((mission, i) => {
    const cw = Math.min(880, w - 120), x = w / 2 - cw / 2, y = 228 + i * 92;
    panel(ctx, x, y, cw, 80, 16);
    if (i === selected) {
      ctx.beginPath(); ctx.roundRect(x, y, cw, 80, 16);
      ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4; ctx.stroke();
    }
    text(ctx, `${i + 1}`, x + 34, y + 40, 30, i === selected ? AMBER : CYAN, 'center', 900);
    text(ctx, mission.name, x + 72, y + 27, 24, INK, 'left', 800);
    text(ctx, mission.blurb, x + 72, y + 56, 16, 'rgba(255,247,230,.85)', 'left', 600);
    text(ctx, mission.id === 'free' ? 'no clock' : `${clock(mission.time)} · fuel ${mission.fuel}%`,
         x + cw - 24, y + 27, 16, AMBER, 'right');
  });
  text(ctx, 'Press 1 / 2 / 3 to choose · ENTER or click to fly', w / 2, h - 118, 20, INK, 'center', 800);
  text(ctx, 'W/S climb & descend · A/D bank · SHIFT/CTRL throttle · mouse steers · V camera · G gear · P pause',
       w / 2, h - 84, 16, 'rgba(255,247,230,.88)', 'center', 600);
  text(ctx, 'An original sunset sortie — no two landings alike.', w / 2, h - 52, 14, CYAN, 'center', 600);
}

export function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(16, 12, 28, 0.58)'; ctx.fillRect(0, 0, w, h);
  text(ctx, 'PAUSED', w / 2, 120, 52, INK, 'center', 900);
  const x = w / 2 - 300, y = 176;
  panel(ctx, x, y, 600, CONTROLS_TEXT.length * 34 + 34, 18);
  CONTROLS_TEXT.forEach(([key, what], i) => {
    text(ctx, key, x + 36, y + 38 + i * 34, 17, AMBER, 'left', 800);
    text(ctx, what, x + 300, y + 38 + i * 34, 17, INK, 'left', 600);
  });
  text(ctx, 'P to resume · R to restart', w / 2, y + CONTROLS_TEXT.length * 34 + 72, 19, INK, 'center', 800);
}

export function drawResults(ctx, w, h, state) {
  ctx.fillStyle = 'rgba(24, 16, 38, 0.40)'; ctx.fillRect(0, 0, w, h);
  const kind = state.outcome?.kind;
  const title = kind === 'landed' ? 'HOME SAFE' : kind === 'crashed' ? 'SHE WENT IN' : 'DUSK WINS';
  text(ctx, title, w / 2, 104, 62, kind === 'landed' ? GREEN : AMBER, 'center', 900);
  text(ctx, state.outcome?.line ?? '', w / 2, 152, 20, INK, 'center', 600);
  const cw = Math.min(680, w - 120), x = w / 2 - cw / 2, y = 196;
  panel(ctx, x, y, cw, 322, 20);
  const rows = [
    ['Mission', state.mission.name],
    ['Rings threaded', `${state.ringsDone} / ${RINGS.length}`],
    ['Best combo', `×${Math.max(1, state.bestCombo)}`],
    ['Flight time', clock(state.elapsed)],
    ['Top speed', `${knots(state.topSpeed)} kt`],
    ['Fuel remaining', `${Math.ceil(state.fuel)}%`],
    ['Hull remaining', `${Math.ceil(state.hull)}%`],
  ];
  rows.forEach(([k, v], i) => {
    text(ctx, k, x + 44, y + 44 + i * 36, 19, 'rgba(255,247,230,.85)', 'left', 600);
    text(ctx, v, x + cw - 150, y + 44 + i * 36, 19, INK, 'right', 800);
  });
  text(ctx, gradeFor(state), x + cw - 74, y + 120, 96, AMBER, 'center', 900);
  text(ctx, 'GRADE', x + cw - 74, y + 182, 14, CYAN, 'center', 800);
  text(ctx, `FINAL SCORE  ${state.score.toLocaleString('en-US')}`, w / 2, y + 362, 30, INK, 'center', 900);
  text(ctx, 'ENTER to fly again · ESC for the mission board', w / 2, y + 404, 18, AMBER, 'center', 700);
}
