// render.js — a small hand-rolled WebGL1 renderer: flat-shaded low-poly
// triangles with distance fog toward the sunset. No library, no textures;
// every colour is computed from the world data in world.js.
import { terrainHeight, terrainColor, WORLD, RINGS, LIGHTHOUSE } from './world.js';

const VERT = `
attribute vec3 aPos; attribute vec3 aCol;
uniform mat4 uMVP; uniform vec3 uCam; uniform float uFog;
varying vec3 vCol; varying float vFog;
void main() {
  gl_Position = uMVP * vec4(aPos, 1.0);
  vCol = aCol;
  float d = distance(aPos, uCam);
  vFog = 1.0 - exp(-d * uFog);
}`;
const FRAG = `
precision mediump float;
varying vec3 vCol; varying float vFog;
uniform vec3 uFogColor;
void main() { gl_FragColor = vec4(mix(vCol, uFogColor, clamp(vFog, 0.0, 1.0)), 1.0); }`;

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true });
  if (!gl) throw new Error('WebGL unavailable');
  const prog = linkProgram(gl, VERT, FRAG);
  const loc = {
    pos: gl.getAttribLocation(prog, 'aPos'),
    col: gl.getAttribLocation(prog, 'aCol'),
    mvp: gl.getUniformLocation(prog, 'uMVP'),
    cam: gl.getUniformLocation(prog, 'uCam'),
    fog: gl.getUniformLocation(prog, 'uFog'),
    fogColor: gl.getUniformLocation(prog, 'uFogColor'),
  };
  gl.enable(gl.DEPTH_TEST);
  return { gl, prog, loc, buffers: new Map() };
}
function compile(gl, type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
function linkProgram(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

// A MeshBuilder collects flat-shaded triangles with a baked sun light.
export class MeshBuilder {
  constructor() { this.data = []; }
  tri(a, b, c, color, shade = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len;
    if (ny < 0 && shade > 0) { /* keep winding; light uses |normal| below */ }
    // Sunset sun sits low in the west (-x) and slightly south.
    const sun = Math.abs(nx * -0.72 + ny * 0.55 + nz * 0.42);
    const lit = shade <= 0 ? 1 : (0.52 + 0.62 * sun) * shade;
    const r = Math.min(1, color[0] * lit * 1.06), g = Math.min(1, color[1] * lit), b2 = Math.min(1, color[2] * lit * 0.94);
    for (const p of [a, b, c]) this.data.push(p[0], p[1], p[2], r, g, b2);
  }
  quad(a, b, c, d, color, shade = 1) { this.tri(a, b, c, color, shade); this.tri(a, c, d, color, shade); }
  // Axis-aligned box centred at (x,y,z), optionally yawed.
  box(x, y, z, w, h, d, color, yaw = 0, shade = 1) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const corner = (lx, ly, lz) => [x + lx * cs + lz * sn, y + ly, z - lx * sn + lz * cs];
    const A = corner(-w/2,-h/2,-d/2), B = corner(w/2,-h/2,-d/2), C = corner(w/2,h/2,-d/2), D = corner(-w/2,h/2,-d/2);
    const E = corner(-w/2,-h/2,d/2), F = corner(w/2,-h/2,d/2), G = corner(w/2,h/2,d/2), H = corner(-w/2,h/2,d/2);
    this.quad(D, C, G, H, color, shade); this.quad(B, A, E, F, color, shade);
    this.quad(A, D, H, E, color, shade); this.quad(C, B, F, G, color, shade);
    this.quad(A, B, C, D, color, shade); this.quad(F, E, H, G, color, shade);
  }
  cone(x, y, z, radius, height, color, sides = 7) {
    const apex = [x, y + height, z];
    for (let i = 0; i < sides; i++) {
      const a1 = (i / sides) * Math.PI * 2, a2 = ((i + 1) / sides) * Math.PI * 2;
      this.tri([x + Math.cos(a1) * radius, y, z + Math.sin(a1) * radius],
               [x + Math.cos(a2) * radius, y, z + Math.sin(a2) * radius], apex, color);
    }
  }
  build(gl) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.data), gl.STATIC_DRAW);
    return { buf, count: this.data.length / 6 };
  }
}

// Static island geometry, built once: terrain grid, sea, runway, scenery.
export function buildIslandMesh(gl, scenery) {
  const m = new MeshBuilder();
  const N = 152, half = WORLD.size / 2, step = WORLD.size / N;
  const heights = [];
  for (let j = 0; j <= N; j++) {
    heights.push([]);
    for (let i = 0; i <= N; i++) heights[j].push(terrainHeight(-half + i * step, -half + j * step));
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -half + i * step, z = -half + j * step;
    const h00 = heights[j][i], h10 = heights[j][i + 1], h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
    const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step;
    const col = terrainColor(x + step / 2, z + step / 2, (h00 + h11) / 2, slope);
    m.quad([x, h00, z], [x + step, h10, z], [x + step, h11, z + step], [x, h01, z + step], col);
  }
  // Sea: one vast quad, sunset teal; a lighter glitter lane under the sun.
  m.quad([-9000, 0, -9000], [9000, 0, -9000], [9000, 0, 9000], [-9000, 0, 9000], [0.10, 0.42, 0.52], 0.92);
  m.quad([-2600, 0.6, -700], [-300, 0.6, -1100], [-300, 0.6, 1500], [-2600, 0.6, 1900], [0.98, 0.62, 0.34], 0.55);
  buildRunway(m);
  for (const t of scenery.trees) {
    m.box(t.x, t.h + 3 * t.s, t.z, 1.6 * t.s, 6 * t.s, 1.6 * t.s, [0.35, 0.22, 0.13]);
    m.cone(t.x, t.h + 5 * t.s, t.z, 7 * t.s, 17 * t.s, [0.13 + t.hue * 0.1, 0.38 + t.hue * 0.14, 0.20]);
    m.cone(t.x, t.h + 13 * t.s, t.z, 4.6 * t.s, 12 * t.s, [0.16 + t.hue * 0.1, 0.44 + t.hue * 0.14, 0.22]);
  }
  for (const hse of scenery.houses) {
    m.box(hse.x, hse.h + 5, hse.z, 15, 10, 12, [0.96, 0.90, 0.80], hse.rot);
    m.cone(hse.x, hse.h + 10, hse.z, 11.5, 7, [0.72, 0.30, 0.20], 4);
    m.box(hse.x, hse.h + 4.6, hse.z, 3.2, 3.2, 12.6, [1.0, 0.78, 0.38], hse.rot, -1); // lit window band
  }
  for (const b of scenery.boats) {
    m.box(b.x, 1.6, b.z, 4, 2.4, 13, [0.92, 0.88, 0.82], b.rot);
    const cs = Math.cos(b.rot), sn = Math.sin(b.rot);
    m.tri([b.x, 3, b.z], [b.x - sn * 5, 3, b.z - cs * 5], [b.x, 17, b.z], [0.98, 0.96, 0.92], -1);
  }
  buildLighthouse(m);
  return m.build(gl);
}

function buildRunway(m) {
  const r = WORLD.runway, y = r.elevation + 0.5;
  m.quad([r.x - r.width / 2, y, r.z - r.length / 2], [r.x + r.width / 2, y, r.z - r.length / 2],
         [r.x + r.width / 2, y, r.z + r.length / 2], [r.x - r.width / 2, y, r.z + r.length / 2],
         [0.16, 0.16, 0.19], -1);
  for (let i = 0; i < 9; i++) {  // centreline dashes
    const z = r.z - r.length / 2 + 40 + i * 68;
    m.quad([r.x - 1.6, y + 0.25, z], [r.x + 1.6, y + 0.25, z],
           [r.x + 1.6, y + 0.25, z + 34], [r.x - 1.6, y + 0.25, z + 34], [0.98, 0.97, 0.92], -1);
  }
  for (const end of [-1, 1]) for (let i = -3; i <= 3; i++) {  // threshold piano keys
    const z = r.z + end * (r.length / 2 - 16);
    m.quad([r.x + i * 6 - 1.8, y + 0.25, z - 11], [r.x + i * 6 + 1.8, y + 0.25, z - 11],
           [r.x + i * 6 + 1.8, y + 0.25, z + 11], [r.x + i * 6 - 1.8, y + 0.25, z + 11], [0.98, 0.97, 0.92], -1);
  }
  for (let i = 0; i <= 12; i++) for (const side of [-1, 1]) {  // edge lights
    const z = r.z - r.length / 2 + i * (r.length / 12);
    m.box(r.x + side * (r.width / 2 + 3), y + 1.4, z, 1.8, 2.8, 1.8, [1.0, 0.80, 0.35], 0, -1);
  }
  // Hangar + windsock pole beside the strip.
  m.box(-95, r.elevation + 11, r.z + 120, 52, 22, 64, [0.55, 0.60, 0.66]);
  m.cone(-95, r.elevation + 22, r.z + 120, 40, 13, [0.78, 0.34, 0.22], 4);
  m.box(58, r.elevation + 9, r.z - 180, 1.2, 18, 1.2, [0.9, 0.9, 0.9], 0, -1);
  m.cone(63, r.elevation + 15.5, r.z - 180, 2.6, 9, [0.98, 0.48, 0.16], 6);
}

function buildLighthouse(m) {
  const { x, z } = LIGHTHOUSE;
  const base = Math.max(4, terrainHeight(x, z));
  for (let i = 0; i < 5; i++) {
    m.box(x, base + 7 + i * 13, z, 15 - i * 1.4, 13, 15 - i * 1.4,
          i % 2 ? [0.94, 0.92, 0.88] : [0.80, 0.26, 0.20], i * 0.12);
  }
  m.box(x, base + 72, z, 10, 9, 10, [1.0, 0.84, 0.42], 0, -1);   // lamp room, lit
  m.cone(x, base + 76, z, 8.5, 8, [0.18, 0.20, 0.28], 8);
}

// One glowing torus per ring; colour says done / next / later.
export function buildRingMesh(gl, ring, state, pulse) {
  const m = new MeshBuilder();
  const color = state === 'done' ? [0.22, 0.62, 0.34]
    : state === 'next' ? [1.0, 0.72 + pulse * 0.2, 0.16] : [0.25, 0.85, 0.90];
  const tube = state === 'next' ? 2.6 + pulse * 0.7 : 1.9;
  const fx = Math.sin(ring.heading), fz = -Math.cos(ring.heading);   // flight direction
  const rx = Math.cos(ring.heading), rz = Math.sin(ring.heading);    // ring's right
  const SEG = 30, TUBE = 7;
  const point = (a, b) => {
    const ringR = ring.radius + Math.cos(b) * tube;
    return [
      ring.x + Math.cos(a) * ringR * rx + Math.sin(b) * tube * fx,
      ring.y + Math.sin(a) * ringR,
      ring.z + Math.cos(a) * ringR * rz + Math.sin(b) * tube * fz,
    ];
  };
  for (let i = 0; i < SEG; i++) for (let j = 0; j < TUBE; j++) {
    const a1 = i / SEG * Math.PI * 2, a2 = (i + 1) / SEG * Math.PI * 2;
    const b1 = j / TUBE * Math.PI * 2, b2 = (j + 1) / TUBE * Math.PI * 2;
    m.quad(point(a1, b1), point(a2, b1), point(a2, b2), point(a1, b2), color, -1);
  }
  // Chevron markers at the top so the next ring reads from far away.
  if (state === 'next') {
    m.cone(ring.x, ring.y + ring.radius + 9 + pulse * 4, ring.z, 7, 13, [1.0, 0.80, 0.25], 4);
  }
  return m.build(gl);
}

export function drawMesh(renderer, mesh, mvp, cam) {
  const { gl, prog, loc } = renderer;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
  gl.enableVertexAttribArray(loc.pos);
  gl.enableVertexAttribArray(loc.col);
  gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 24, 0);
  gl.vertexAttribPointer(loc.col, 3, gl.FLOAT, false, 24, 12);
  gl.uniformMatrix4fv(loc.mvp, false, mvp);
  gl.uniform3fv(loc.cam, cam);
  gl.uniform1f(loc.fog, 0.000105);
  gl.uniform3fv(loc.fogColor, [0.92, 0.62, 0.50]);
  gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
}

// Column-major 4x4 helpers (perspective, lookAt, multiply).
export function perspective(fovDeg, aspect, near, far) {
  const f = 1 / Math.tan(fovDeg * Math.PI / 360), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
export function lookAt(eye, center, up) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1,
  ]);
}
export function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return out;
}
// Project a world point to screen pixels; null when behind the camera.
export function project(mvp, p, width, height) {
  const x = mvp[0] * p[0] + mvp[4] * p[1] + mvp[8] * p[2] + mvp[12];
  const y = mvp[1] * p[0] + mvp[5] * p[1] + mvp[9] * p[2] + mvp[13];
  const w = mvp[3] * p[0] + mvp[7] * p[1] + mvp[11] * p[2] + mvp[15];
  if (w <= 0.1) return null;
  return { x: (x / w * 0.5 + 0.5) * width, y: (0.5 - y / w * 0.5) * height, depth: w };
}
export { RINGS };
