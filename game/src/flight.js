// flight.js — how the Cinderwing flies and how a sortie is scored:
// throttle, pitch and bank with stall, fuel burn, hull damage, ring
// threading, runway landings and crashes that read as what happened.
import { terrainHeight, RINGS, WORLD } from './world.js';
import { planeBasis } from './aircraft.js';

export function newSortie(mission) {
  const r = WORLD.runway;
  return {
    mission, phase: 'ready',           // ready | flying | paused | done
    plane: {
      x: r.x, y: r.elevation + 2.4, z: r.z + 230,   // lined up, facing north
      heading: 0, pitch: 0, roll: 0, speed: 0, throttle: 0,
      gear: true, onGround: true, vy: 0,
    },
    fuel: mission.fuel, hull: 100, score: 0, ringsDone: 0,
    timeLeft: mission.time, elapsed: 0, message: 'Throttle up with SHIFT — rotate at 55 kt',
    messageUntil: 6, outcome: null, bestCombo: 0, combo: 0,
    landings: 0, topSpeed: 0, minAltitude: 9999, events: [], airTime: 0,
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// input: { pitch: -1..1 (climb positive), roll: -1..1, throttleDelta, brake, boost }
export function stepFlight(state, input, dt) {
  const p = state.plane;
  if (state.phase !== 'flying') return;
  state.elapsed += dt;
  if (state.mission.id !== 'free') state.timeLeft -= dt;
  p.throttle = clamp(p.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (state.fuel <= 0) { p.throttle = 0; say(state, 'Tank dry — glide her home!', 3); }
  state.fuel = Math.max(0, state.fuel - dt * (0.10 + p.throttle * 0.34) * (input.boost ? 2.2 : 1));

  // Speed: thrust against drag, gravity along the flight path, brake drag.
  const thrust = p.throttle * 26 * (input.boost ? 1.55 : 1);
  const drag = 0.0021 * p.speed * p.speed + (input.brake ? 7 : 0) + (p.gear ? 0.35 : 0);
  p.speed = clamp(p.speed + (thrust - drag - Math.sin(p.pitch) * 17) * dt, 0, 118);
  state.topSpeed = Math.max(state.topSpeed, p.speed);

  const authority = clamp(p.speed / 42, 0.25, 1.25);        // controls bite with airflow
  const stalled = !p.onGround && p.speed < 24;
  if (stalled) {
    p.pitch = clamp(p.pitch - dt * 0.55, -0.7, 0.65);      // nose drops
    p.roll += Math.sin(state.elapsed * 7) * dt * 0.5;      // wing rock
    say(state, 'STALL — nose down, add throttle!', 1.2);
  } else {
    p.pitch = clamp(p.pitch + input.pitch * dt * 0.85 * authority, -0.72, 0.66);
    if (Math.abs(input.pitch) < 0.05) p.pitch *= Math.pow(0.55, dt);   // gentle self-level
  }
  const targetRoll = input.roll * 1.05;
  p.roll += (targetRoll - p.roll) * Math.min(1, dt * 3.4 * authority);
  if (!p.onGround) p.heading += Math.sin(p.roll) * dt * 0.62 * authority * clamp(52 / Math.max(26, p.speed), 0.55, 1.5);
  else p.heading += input.roll * dt * 0.35 * clamp(p.speed / 20, 0, 1);  // taxi steering

  const basis = planeBasis(p);
  const vx = basis.fwd[0] * p.speed, vz = basis.fwd[2] * p.speed;
  // Level pitch holds altitude once she is flying; slow flight sinks,
  // and a stall drops her properly.
  const sink = p.onGround ? 0 : clamp((31 - p.speed) * 0.38, 0, 8) + (stalled ? 6 : 0);
  let vy = basis.fwd[1] * p.speed - sink;
  if (p.onGround && p.speed > 30 && p.pitch > 0.06) { p.onGround = false; say(state, 'Airborne! Gear up with G', 3); }
  if (p.onGround) { vy = 0; p.pitch = clamp(p.pitch, 0, 0.3); }
  p.x += vx * dt; p.z += vz * dt; p.y += vy * dt; p.vy = vy;
  p.x = clamp(p.x, -3400, 3400); p.z = clamp(p.z, -3400, 3400);
  p.y = Math.min(p.y, 1250);
  state.minAltitude = Math.min(state.minAltitude, p.y);

  state.airTime = p.onGround ? 0 : state.airTime + dt;
  checkRing(state);
  checkGround(state, vy);
  if (state.timeLeft <= 0 && state.phase === 'flying') {
    finish(state, 'time', 'The light faded over Emberfall.');
  }
  if (state.hull <= 0 && state.phase === 'flying') {
    finish(state, 'crashed', 'The Cinderwing came apart over the canyon.');
  }
}

function say(state, text, seconds) {
  state.message = text;
  state.messageUntil = state.elapsed + seconds;
}
export function announce(state, text, seconds = 3) { say(state, text, seconds); }

function checkRing(state) {
  const ring = RINGS[state.ringsDone];
  if (!ring || state.plane.onGround) return;
  const p = state.plane;
  const fx = Math.sin(ring.heading), fz = -Math.cos(ring.heading);
  const dx = p.x - ring.x, dy = p.y - ring.y, dz = p.z - ring.z;
  const along = dx * fx + dz * fz;
  const lateral = Math.hypot(dx - fx * along, dz - fz * along);
  const radial = Math.hypot(lateral, dy);
  if (Math.abs(along) < 14 && radial < ring.radius) {
    state.ringsDone++;
    state.combo++;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    const points = 400 + state.combo * 60 + Math.round(p.speed * 2);
    state.score += points;
    state.events.push({ type: 'ring', x: ring.x, y: ring.y, z: ring.z });
    if (state.ringsDone >= RINGS.length) {
      say(state, 'All 12 rings! Bring her home to runway 36', 5);
      state.score += 1500;
    } else {
      say(state, `Ring ${state.ringsDone}/12  +${points}`, 2.6);
    }
  } else if (Math.abs(along) < 10 && radial >= ring.radius && radial < ring.radius + 26) {
    if (state.combo > 0) { state.combo = 0; say(state, 'Clipped the edge — combo lost', 2); }
  }
}

function checkGround(state, vy) {
  const p = state.plane;
  const ground = Math.max(terrainHeight(p.x, p.z), 0);
  const gearHeight = 2.4;
  if (p.y > ground + gearHeight) { if (!p.onGround) return; p.onGround = false; return; }
  const r = WORLD.runway;
  const onRunway = Math.abs(p.x - r.x) < r.width / 2 && Math.abs(p.z - r.z) < r.length / 2
    && Math.abs(ground - r.elevation) < 3;
  const headingErr = Math.min(Math.abs(normAngle(p.heading)), Math.abs(normAngle(p.heading - Math.PI)));
  if (!p.onGround) {
    if (state.airTime < 1.5 && vy > -9) {
      // A hop off the strip during the take-off roll: settle, no scoring.
      p.onGround = true; p.y = ground + gearHeight; p.pitch = Math.max(0, p.pitch);
      return;
    }
    const gentle = vy > -7.5 && Math.abs(p.roll) < 0.35 && p.speed < 62;
    if (onRunway && gentle && p.gear && headingErr < 0.35) {
      p.onGround = true; p.y = ground + gearHeight; p.pitch = 0; p.roll = 0;
      state.landings++;
      const bonus = state.ringsDone >= RINGS.length ? 2000 : 500;
      state.score += bonus;
      state.events.push({ type: 'landed', x: p.x, y: p.y, z: p.z });
      if (state.ringsDone >= RINGS.length || state.mission.id === 'free') {
        finish(state, 'landed', state.ringsDone >= RINGS.length
          ? 'Twelve rings and a greased landing. Textbook, pilot.'
          : 'Home before dark, with the whole island behind you.');
      } else {
        state.fuel = Math.min(100, state.fuel + 45);
        state.hull = Math.min(100, state.hull + 30);
        say(state, `Touchdown +${bonus} — refuelled. Throttle up to go again!`, 4);
      }
      return;
    }
    // Anything else is a crash or a very expensive arrival.
    const hard = vy < -13 || Math.abs(p.roll) > 0.8 || p.speed > 78;
    state.hull -= hard ? 100 : 46;
    state.events.push({ type: 'crash', x: p.x, y: Math.max(p.y, ground + 3), z: p.z });
    if (state.hull <= 0) {
      p.y = ground + gearHeight; p.speed = 0;
      finish(state, 'crashed', ground <= 0.5
        ? 'She ditched in the bay. The boats are coming.'
        : 'She went in among the pines. Walk away from that one.');
    } else {
      p.y = ground + gearHeight + 6; p.pitch = Math.max(p.pitch, 0.12);
      p.speed *= 0.55; state.combo = 0;
      say(state, onRunway && !p.gear ? 'Belly scrape! Gear down with G' : 'Heavy arrival — hull damaged!', 3.4);
    }
    return;
  }
  p.y = ground + gearHeight;
  if (p.speed > 4 && !onRunway && ground > 2) {           // rough-field taxi shakes her
    state.hull -= dtDamage(p.speed);
  }
}
function dtDamage(speed) { return speed > 34 ? 0.55 : 0.05; }

export function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function headingDegrees(plane) {
  return ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
}
export function nextRingInfo(state) {
  const ring = RINGS[state.ringsDone];
  if (!ring) {
    const r = WORLD.runway;
    return { label: 'RUNWAY 36', x: r.x, y: r.elevation + 40, z: r.z - 200,
             distance: Math.hypot(state.plane.x - r.x, state.plane.z - r.z) };
  }
  return { label: `RING ${state.ringsDone + 1}`, ...ring,
           distance: Math.hypot(state.plane.x - ring.x, state.plane.y - ring.y, state.plane.z - ring.z) };
}
function finish(state, outcome, line) {
  state.phase = 'done';
  state.outcome = { kind: outcome, line };
  state.score += Math.round(state.fuel * 4) + Math.round(state.hull * 6);
  if (outcome === 'landed') state.score += Math.max(0, Math.round(state.timeLeft * 5));
}
export function gradeFor(state) {
  const s = state.score;
  if (state.outcome?.kind === 'crashed') return '—';
  return s >= 11000 ? 'S' : s >= 8500 ? 'A' : s >= 6000 ? 'B' : s >= 3500 ? 'C' : 'D';
}
