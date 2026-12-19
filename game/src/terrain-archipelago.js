// terrain-archipelago.js — the Amber Archipelago itself: island heightfield,
// the home runway plateau, pine forests, cloud banks and fishing boats.
// Everything is analytic and seeded, so every sortie flies the same islands.

export const WORLD_RADIUS = 7200;

// Islands as soft volcanic cones: centre, radius, peak height above the sea.
export const ISLANDS = [
  { x: 0,     z: -1250, r: 1520, peak: 305, name: 'Ember Isle' },
  { x: -2900, z: -2600, r: 1380, peak: 380, name: 'Tern Peak' },
  { x: 3000,  z: -2800, r: 1520, peak: 330, name: 'Saffron Cay' },
  { x: -3600, z: 500,   r: 1200, peak: 250, name: 'Gull Rock' },
  { x: 3500,  z: 1000,  r: 1380, peak: 290, name: 'Copper Isle' },
  { x: -1400, z: 3400,  r: 1450, peak: 270, name: 'Low Lantern' },
  { x: 2000,  z: 3800,  r: 1300, peak: 240, name: 'Moth Island' },
  { x: -300,  z: -4700, r: 1620, peak: 420, name: 'Ash Crown' },
  { x: 5200,  z: -1200, r: 1100, peak: 210, name: 'Far Pelican' },
  { x: -5400, z: -900,  r: 1180, peak: 230, name: 'West Widow' },
];

// Home strip on Ember Isle: a north-facing runway cut into a grass plateau.
export const RUNWAY = {
  x: 350, zSouth: -420, zNorth: -1780, width: 64, elevation: 44,
  get zCentre() { return (this.zSouth + this.zNorth) / 2; },
  get length() { return this.zSouth - this.zNorth; },
};

// Deterministic hash noise in [0,1) for a lattice point — no Math.random,
// so terrain, trees and glitter are identical on every load and screenshot.
export function hashNoise(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

function ridgeNoise(x, z) {
  // Layered sine ridges give the cones craggy shoulders instead of smooth domes.
  return (
    Math.sin(x * 0.0016 + z * 0.0011) * 0.45 +
    Math.sin(x * -0.0009 + z * 0.0023 + 1.7) * 0.35 +
    Math.sin((x + z) * 0.0041) * 0.20
  );
}

function smoothstep(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Height of the land (or seabed, when negative) at a world point.
export function terrainHeight(x, z) {
  let h = -34; // open-sea floor
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const d2 = (dx * dx + dz * dz) / (isl.r * isl.r);
    if (d2 > 4.5) continue;
    const cone = Math.exp(-d2 * 1.55);
    const crag = 1 + ridgeNoise(x, z) * 0.34 * Math.min(1, cone * 2.2);
    h += isl.peak * cone * crag;
  }
  // Flatten the runway plateau and the little apron beside it.
  const rx = Math.abs(x - RUNWAY.x);
  const rz = z < RUNWAY.zNorth ? RUNWAY.zNorth - z : z > RUNWAY.zSouth ? z - RUNWAY.zSouth : 0;
  const stripDist = Math.hypot(Math.max(0, rx - 150), rz);
  const flat = 1 - smoothstep(60, 420, stripDist);
  if (flat > 0) h = h * (1 - flat) + RUNWAY.elevation * flat;
  // Carve clear approach/departure funnels so final approach is not into a
  // hillside: terrain under the glidepath is capped, easing out sideways.
  const funnel = 1 - smoothstep(120, 380, rx);
  if (funnel > 0) {
    const south = z - RUNWAY.zSouth;
    const north = RUNWAY.zNorth - z;
    const beyond = Math.max(south, north);
    if (beyond > 0 && beyond < 1250) {
      // The funnel falls away to open water, so final approach crosses the
      // bay and the coast rises only in the last few hundred metres.
      const cap = RUNWAY.elevation - Math.max(0, beyond - 260) * 0.085;
      if (h > cap) h = h * (1 - funnel) + cap * funnel;
    }
  }
  return h;
}

export function isOverWater(x, z) {
  return terrainHeight(x, z) < 1.5;
}

export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + 14 &&
    z >= RUNWAY.zNorth - 20 && z <= RUNWAY.zSouth + 20;
}

// Pine forest: seeded scatter kept off beaches, cliffs and the strip.
export const TREES = (() => {
  const trees = [];
  let seed = 1234567;
  const rand = () => { seed = (Math.imul(seed, 1103515245) + 12345) | 0; return ((seed >>> 0) / 4294967296); };
  for (let i = 0; i < 5200 && trees.length < 850; i++) {
    const x = (rand() * 2 - 1) * 6400;
    const z = (rand() * 2 - 1) * 6400;
    const h = terrainHeight(x, z);
    if (h < 16 || h > 205) continue;
    if (Math.abs(terrainHeight(x + 40, z) - h) > 26) continue;
    if (Math.abs(x - RUNWAY.x) < 260 && z > RUNWAY.zNorth - 260 && z < RUNWAY.zSouth + 260) continue;
    trees.push({ x, z, y: h, s: 0.75 + rand() * 0.9, tint: rand() });
  }
  return trees;
})();

// Cumulus banks drifting at cruising height, drawn as soft billboard puffs.
export const CLOUDS = (() => {
  const clouds = [];
  let seed = 987654;
  const rand = () => { seed = (Math.imul(seed, 1103515245) + 12345) | 0; return ((seed >>> 0) / 4294967296); };
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rand() * 2 - 1) * 6800,
      z: (rand() * 2 - 1) * 6800,
      y: 540 + rand() * 330,
      s: 220 + rand() * 430,
      puffs: 4 + Math.floor(rand() * 4),
      seed: rand() * 100,
    });
  }
  return clouds;
})();

// Fishing boats at anchor in the bays, sails up, lanterns lit at golden hour.
export const BOATS = [
  { x: -1150, z: 250, heading: 0.6 }, { x: 1500, z: -150, heading: -0.4 },
  { x: -2100, z: -1250, heading: 1.2 }, { x: 2350, z: -1400, heading: 2.4 },
  { x: -800, z: 1900, heading: -1.1 }, { x: 950, z: 2100, heading: 0.2 },
  { x: 4300, z: 300, heading: 1.9 }, { x: -4500, z: -300, heading: -2.2 },
];

// Village houses and hangars clustered east of the strip.
export const BUILDINGS = [
  { x: 560, z: -560, w: 66, d: 96, h: 27, roof: '#8a4a32', wall: '#e8dcc4', kind: 'hangar' },
  { x: 575, z: -760, w: 60, d: 84, h: 24, roof: '#7a4030', wall: '#dfd2b2', kind: 'hangar' },
  { x: 700, z: -980, w: 46, d: 46, h: 26, roof: '#a8542e', wall: '#f2e7ce', kind: 'house' },
  { x: 760, z: -1080, w: 42, d: 42, h: 24, roof: '#96502e', wall: '#e9dcbc', kind: 'house' },
  { x: 660, z: -1160, w: 40, d: 40, h: 22, roof: '#8a4a32', wall: '#f4ead2', kind: 'house' },
  { x: 790, z: -900, w: 38, d: 38, h: 21, roof: '#a8542e', wall: '#e2d4ae', kind: 'house' },
  { x: 120, z: -640, w: 44, d: 44, h: 24, roof: '#7a4030', wall: '#efe3c6', kind: 'house' },
  { x: 90, z: -780, w: 40, d: 40, h: 22, roof: '#96502e', wall: '#e6d8b4', kind: 'house' },
];

// The lighthouse on Ember Isle's south point, first thing a returning pilot sees.
export const LIGHTHOUSE = { x: -420, z: 420 };
