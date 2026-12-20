// aircraft.js — the Cinderwing herself: a little red-and-cream low-wing
// tourer built from tapered boxes, plus her spinning prop and blob shadow.
import { MeshBuilder } from './render.js';

const RED = [0.82, 0.20, 0.16], CREAM = [0.97, 0.92, 0.82];
const DARK = [0.16, 0.17, 0.22], GLASS = [0.35, 0.65, 0.85], GOLD = [0.98, 0.72, 0.25];

// Local frame: nose toward -Z, right wing +X, up +Y. Length ~11 m.
function taperedBody(m, zFront, zBack, wFront, wBack, hFront, hBack, y, color) {
  const A = [-wFront / 2, y - hFront / 2, zFront], B = [wFront / 2, y - hFront / 2, zFront];
  const C = [wFront / 2, y + hFront / 2, zFront], D = [-wFront / 2, y + hFront / 2, zFront];
  const E = [-wBack / 2, y - hBack / 2, zBack], F = [wBack / 2, y - hBack / 2, zBack];
  const G = [wBack / 2, y + hBack / 2, zBack], H = [-wBack / 2, y + hBack / 2, zBack];
  m.quad(D, C, G, H, color); m.quad(B, A, E, F, color);
  m.quad(A, D, H, E, color); m.quad(C, B, F, G, color);
  m.quad(A, B, C, D, color); m.quad(F, E, H, G, color);
}

export function buildAircraftMesh(gl, propAngle, gearDown) {
  const m = new MeshBuilder();
  taperedBody(m, -5.6, -1.2, 1.5, 2.3, 1.7, 2.5, 0, RED);        // engine cowling
  taperedBody(m, -1.2, 2.2, 2.3, 1.9, 2.5, 2.1, 0.15, CREAM);   // cabin
  taperedBody(m, 2.2, 5.8, 1.9, 0.55, 2.1, 0.8, 0.45, RED);     // tail cone
  m.box(0, 1.35, 0.2, 1.7, 1.1, 3.0, GLASS, 0, -1);              // bubble canopy, lit
  m.box(0, 0.2, -1.0, 14.6, 0.34, 2.5, RED);                     // main wing
  m.box(-6.6, 0.42, -1.0, 1.6, 0.5, 2.5, GOLD);                  // wingtips
  m.box(6.6, 0.42, -1.0, 1.6, 0.5, 2.5, GOLD);
  m.box(0, 0.95, 5.5, 5.4, 0.28, 1.5, CREAM);                    // tailplane
  m.box(0, 1.9, 5.5, 0.3, 2.6, 1.7, RED);                        // fin
  m.box(0, 3.0, 5.5, 0.34, 0.7, 1.7, GOLD);                      // fin flash
  m.box(-2.4, -0.15, -2.2, 1.1, 1.1, 2.6, DARK);                 // exhaust cheeks
  m.box(2.4, -0.15, -2.2, 1.1, 1.1, 2.6, DARK);
  m.box(-7.15, 0.2, -0.2, 0.5, 0.5, 0.5, [0.25, 0.95, 0.4], 0, -1);  // nav lights
  m.box(7.15, 0.2, -0.2, 0.5, 0.5, 0.5, [1.0, 0.3, 0.25], 0, -1);
  m.box(0, 0.75, 6.0, 0.45, 0.45, 0.45, [1, 1, 1], 0, -1);       // tail strobe
  if (gearDown) {
    m.box(-1.7, -1.9, -0.6, 0.85, 1.1, 0.85, DARK);              // wheels
    m.box(1.7, -1.9, -0.6, 0.85, 1.1, 0.85, DARK);
    m.box(0, -1.75, -4.2, 0.7, 0.95, 0.7, DARK);
    m.box(-1.7, -1.15, -0.6, 0.3, 1.0, 0.3, CREAM);
    m.box(1.7, -1.15, -0.6, 0.3, 1.0, 0.3, CREAM);
  }
  // Propeller: two blades + a translucent-feel gold disc rim, spinning.
  const px = Math.cos(propAngle), py = Math.sin(propAngle);
  m.box(px * 1.9, py * 1.9, -5.95, 0.55, 3.6, 0.18, DARK);
  m.box(-px * 1.9, -py * 1.9, -5.95, 0.55, 3.6, 0.18, DARK);
  m.box(0, 0, -6.0, 0.95, 0.95, 0.7, GOLD, 0, -1);               // spinner
  return gl ? m.build(gl) : m.data;
}

// Transform a local point by the plane's heading/pitch/roll into the world.
export function planeBasis(plane) {
  const ch = Math.cos(plane.heading), sh = Math.sin(plane.heading);
  const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
  const cr = Math.cos(plane.roll), sr = Math.sin(plane.roll);
  // Forward (nose) with pitch; right and up rolled around it.
  const fwd = [sh * cp, sp, -ch * cp];
  const right0 = [ch, 0, sh];
  const up0 = [-sh * sp, cp, ch * sp];
  const right = right0.map((v, i) => v * cr + up0[i] * sr);
  const up = up0.map((v, i) => v * cr - right0[i] * sr);
  return { fwd, right, up };
}
export function localToWorld(plane, basis, p) {
  return [
    plane.x - basis.fwd[0] * p[2] + basis.right[0] * p[0] + basis.up[0] * p[1],
    plane.y - basis.fwd[1] * p[2] + basis.right[1] * p[0] + basis.up[1] * p[1],
    plane.z - basis.fwd[2] * p[2] + basis.right[2] * p[0] + basis.up[2] * p[1],
  ];
}
// Rebuild the aircraft mesh in world space each frame (it is small).
export function transformMeshData(data, plane) {
  const basis = planeBasis(plane);
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 6) {
    const w = localToWorld(plane, basis, [data[i], data[i + 1], data[i + 2]]);
    out[i] = w[0]; out[i + 1] = w[1]; out[i + 2] = w[2];
    out[i + 3] = data[i + 3]; out[i + 4] = data[i + 4]; out[i + 5] = data[i + 5];
  }
  return out;
}
export function uploadDynamic(gl, data) {
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  return { buf, count: data.length / 6 };
}
// Soft dark ellipse under the plane so height above ground reads at a glance.
export function buildShadowMesh(gl, plane, groundY) {
  const m = new MeshBuilder();
  const h = Math.max(0, plane.y - groundY);
  const r = 9 + h * 0.05, y = groundY + 0.7;
  const cx = plane.x + h * 0.35, cz = plane.z - h * 0.1;   // sun throws it east
  const SEG = 18;
  for (let i = 0; i < SEG; i++) {
    const a1 = i / SEG * Math.PI * 2, a2 = (i + 1) / SEG * Math.PI * 2;
    m.tri([cx, y, cz],
      [cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r * 0.62],
      [cx + Math.cos(a2) * r, y, cz + Math.sin(a2) * r * 0.62],
      [0.08, 0.10, 0.14], -1);
  }
  return m.build(gl);
}
