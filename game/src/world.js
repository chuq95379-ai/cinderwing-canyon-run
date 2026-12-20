// world.js — the island of Emberfall: heightfield terrain, the ring course,
// the home runway, and where every tree, house and cloud sits. Pure data and
// maths; render.js turns it into triangles, flight.js collides against it.

// Deterministic value noise so every pilot flies the same island.
function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
function smoothNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z) {
  return smoothNoise(x, z) * 0.55 + smoothNoise(x * 2.13, z * 2.13) * 0.3
       + smoothNoise(x * 4.7, z * 4.7) * 0.15;
}

export const WORLD = {
  size: 5200,          // island spans -2600..2600 on both axes, metres
  seaLevel: 0,
  runway: { x: 0, z: 1450, heading: 0, length: 620, width: 46, elevation: 64 },
};

// The canyon river winds north from the runway plateau; the ring course
// follows it, climbs over the falls, loops the lighthouse and comes home.
// Control points (z, centre x) keep the channel under the first five rings.
const CANYON_PATH = [
  [1700, 0], [820, -120], [300, -330], [-260, -180],
  [-760, 260], [-1180, 640], [-1750, 980],
];
function canyonCenterX(z) {
  for (let i = 0; i < CANYON_PATH.length - 1; i++) {
    const [z1, x1] = CANYON_PATH[i], [z2, x2] = CANYON_PATH[i + 1];
    if (z <= z1 && z >= z2) {
      const t = (z1 - z) / (z1 - z2), s = t * t * (3 - 2 * t);
      return x1 + (x2 - x1) * s;
    }
  }
  return z > 1700 ? 0 : 980;
}

export function terrainHeight(x, z) {
  const d = Math.hypot(x, z * 0.82) / 2600;            // island falloff
  const island = Math.max(0, 1 - d * d * 1.55);
  let h = island * island * 150;
  h += fbm(x * 0.0011 + 7, z * 0.0011 + 3) * 105 * island;      // hills
  h += Math.pow(fbm(x * 0.00045 + 21, z * 0.00045 + 9), 2.2) * 205 * island; // peaks
  // Carve the canyon: a deep channel along canyonCenterX for z < 900.
  const cx = canyonCenterX(z);
  const cd = Math.abs(x - cx);
  const canyonDepth = 175 * Math.min(1, Math.max(0, (1050 - z) / 650));
  const carve = Math.exp(-(cd * cd) / (2 * 215 * 215));
  h -= canyonDepth * carve * Math.min(1, island * 2.4);
  h = Math.max(h, -46);                                 // seabed
  // Flatten the home plateau and runway strip.
  const r = WORLD.runway;
  const rp = Math.exp(-((x - r.x) ** 2) / (2 * 520 ** 2) - ((z - r.z) ** 2) / (2 * 620 ** 2));
  h = h * (1 - rp * 0.92) + r.elevation * rp * 0.92;
  const onStrip = Math.abs(x - r.x) < r.width * 1.7 && Math.abs(z - r.z) < r.length * 0.72;
  if (onStrip) h = r.elevation;
  return h;
}

// Colour ramp by height and steepness: sand, grass, pine, red strata, snow.
export function terrainColor(x, z, h, slope) {
  const strata = 0.5 + 0.5 * Math.sin(h * 0.16 + fbm(x * 0.01, z * 0.01) * 3);
  let c;
  if (h < 2.5) c = [0.93, 0.80, 0.55];                                   // beach sand
  else if (h < 42) c = mix([0.36, 0.62, 0.30], [0.55, 0.72, 0.32], h / 42);
  else if (h < 105) c = mix([0.24, 0.50, 0.28], [0.42, 0.58, 0.30], (h - 42) / 63);
  else if (h < 215) c = mix([0.62, 0.38, 0.24], [0.78, 0.48, 0.28], strata); // canyon red
  else if (h < 300) c = mix([0.55, 0.44, 0.40], [0.72, 0.62, 0.55], strata);
  else c = mix([0.88, 0.90, 0.94], [1, 1, 1], Math.min(1, (h - 300) / 90)); // snow
  if (slope > 0.85 && h > 6) c = mix(c, [0.58, 0.34, 0.22], Math.min(1, (slope - 0.85) * 1.6));
  const v = 0.97 + hash2(Math.round(x / 95), Math.round(z / 95)) * 0.06;
  return [c[0] * v, c[1] * v, c[2] * v];
}
function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

// Twelve rings: down the canyon, over the falls, around the lighthouse,
// across the bay and back over the runway threshold. heading = flight dir.
// Heading 0 faces north (-Z); the course runs north down the canyon,
// east over the falls, then south home to a runway-36 landing.
export const RINGS = [
  { x: -120, y: 210, z: 820, heading: -0.14 },
  { x: -330, y: 185, z: 300, heading: -0.39 },
  { x: -180, y: 150, z: -260, heading: 0.26 },
  { x: 260, y: 165, z: -760, heading: 0.72 },
  { x: 640, y: 235, z: -1180, heading: 0.74 },
  { x: 1080, y: 320, z: -1420, heading: 1.07 },
  { x: 1420, y: 300, z: -980, heading: 2.48 },
  { x: 1500, y: 240, z: -420, heading: 3.00 },
  { x: 1180, y: 205, z: 180, heading: -2.65 },
  { x: 720, y: 218, z: 640, heading: -2.36 },
  { x: 240, y: 190, z: 980, heading: -2.25 },
  { x: 0, y: 152, z: 1160, heading: 3.14159 },
].map((r, i) => ({ ...r, radius: i === 11 ? 30 : 34, index: i }));

export const LIGHTHOUSE = { x: 1560, z: -760 };

// Scattered scenery, seeded once: pines on the green, houses by the strip,
// sailboats in the bay, clouds drifting over the peaks.
export function scatterScenery() {
  const trees = [], houses = [], boats = [], clouds = [];
  let seed = 1234567;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600 && trees.length < 850; i++) {
    const x = (rnd() - 0.5) * 4600, z = (rnd() - 0.5) * 4600;
    const h = terrainHeight(x, z);
    if (h > 9 && h < 125 && Math.abs(x) > 90) trees.push({ x, z, h, s: 0.8 + rnd() * 0.9, hue: rnd() });
  }
  for (let i = 0; i < 26; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (120 + rnd() * 260), z = 1180 + rnd() * 560;
    houses.push({ x, z, h: terrainHeight(x, z), rot: rnd() * 0.8 - 0.4, warm: rnd() });
  }
  for (let i = 0; i < 14; i++) {
    const x = 900 + rnd() * 1500, z = -1600 + rnd() * 2400;
    if (terrainHeight(x, z) < -4) boats.push({ x, z, rot: rnd() * 6.28 });
  }
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 5600, y: 520 + rnd() * 340, z: (rnd() - 0.5) * 5600,
      s: 130 + rnd() * 260, drift: 2 + rnd() * 4,
    });
  }
  return { trees, houses, boats, clouds };
}

export const MISSIONS = [
  {
    id: 'rings', name: 'Canyon Rings', time: 240, fuel: 100,
    blurb: 'Thread all 12 sunset rings down the canyon and around the lighthouse, then land on runway 36.',
  },
  {
    id: 'sprint', name: 'Lighthouse Sprint', time: 150, fuel: 62,
    blurb: 'Same course, half the clock and a light tank. Throttle discipline wins this one.',
  },
  {
    id: 'free', name: 'Free Flight at Dusk', time: 9999, fuel: 100,
    blurb: 'No clock. Explore Emberfall, buzz the boats, and land when the light goes.',
  },
];
