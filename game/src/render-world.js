// render-world.js — the 3D view: a small hand-rolled perspective projector
// and painter's-algorithm renderer for the archipelago. Golden-hour sky and
// sun, faceted low-poly islands, glittering sea, pine forests, the home
// runway with PAPI lights, hangars, a lighthouse, boats, clouds and rings.
// No engine, no library: every polygon is projected and shaded here.

import { ISLANDS, RUNWAY, TREES, CLOUDS, BOATS, BUILDINGS, LIGHTHOUSE, terrainHeight, hashNoise } from './terrain-archipelago.js';
import { clamp, lerp, angleLerp } from './flight-model.js';

// ---------------------------------------------------------------- camera ---
export function createCamera() {
  return { x: 0, y: 230, z: 1000, heading: 0, pitch: -0.05, roll: 0, distance: 47 };
}

// Chase camera that lags gently in turns and never fights the pilot: it
// follows heading with a spring, keeps the plane low-centre, and rolls only
// a third as much as the aircraft so the horizon stays readable.
export function updateCamera(camera, plane, dt, snap = false) {
  const k = snap ? 1 : Math.min(1, dt * 2.6);
  camera.heading = angleLerp(camera.heading, plane.heading, k);
  camera.pitch = lerp(camera.pitch, plane.pitch * 0.55 - 0.055, k);
  camera.roll = lerp(camera.roll, plane.roll * 0.34, snap ? 1 : Math.min(1, dt * 3.2));
  const back = camera.distance;
  const fx = Math.sin(camera.heading), fz = -Math.cos(camera.heading);
  camera.x = plane.x - fx * back;
  camera.z = plane.z - fz * back;
  camera.y = plane.y + 14.5 - Math.sin(camera.pitch) * back * 0.4;
}

// Build the projector for one frame: world point -> screen point + scale.
export function makeProjector(camera, width, height) {
  const f = height * 1.12;
  const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
  // Forward, right and up basis vectors in world space.
  let fwd = [Math.sin(camera.heading) * cp, sp, -Math.cos(camera.heading) * cp];
  let right = [Math.cos(camera.heading), 0, Math.sin(camera.heading)];
  let up = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ];
  // Roll the whole frame a little with the bank.
  const cr = Math.cos(camera.roll), sr = Math.sin(camera.roll);
  const r2 = right.map((v, i) => v * cr + up[i] * sr);
  const u2 = up.map((v, i) => v * cr - right[i] * sr);
  right = r2; up = u2;

  function toCamera(x, y, z) {
    const dx = x - camera.x, dy = y - camera.y, dz = z - camera.z;
    return [
      dx * right[0] + dy * right[1] + dz * right[2],
      dx * up[0] + dy * up[1] + dz * up[2],
      dx * fwd[0] + dy * fwd[1] + dz * fwd[2],
    ];
  }
  function project(x, y, z) {
    const c = toCamera(x, y, z);
    if (c[2] < 6) return null;
    return {
      x: width / 2 + (c[0] / c[2]) * f,
      y: height / 2 - (c[1] / c[2]) * f,
      scale: f / c[2],
      depth: c[2],
    };
  }
  return { project, toCamera, focal: f, fwd, right, up, camera };
}

// Clip a camera-space polygon against the near plane, then project it.
function projectPolygon(ctx, projector, width, height, worldPts, fill) {
  let pts = worldPts.map(([x, y, z]) => projector.toCamera(x, y, z));
  const near = 7;
  const clipped = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (a[2] >= near) clipped.push(a);
    if ((a[2] >= near) !== (b[2] >= near)) {
      const t = (near - a[2]) / (b[2] - a[2]);
      clipped.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
    }
  }
  if (clipped.length < 3) return false;
  ctx.fillStyle = fill;
  ctx.beginPath();
  clipped.forEach((c, i) => {
    const sx = width / 2 + (c[0] / c[2]) * projector.focal;
    const sy = height / 2 - (c[1] / c[2]) * projector.focal;
    if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  });
  ctx.closePath();
  ctx.fill();
  return true;
}

// ------------------------------------------------------------ terrain mesh -
const GRID_STEP = 180, GRID_EXT = 7200, GRID_N = Math.round((GRID_EXT * 2) / GRID_STEP) + 1;
const gridHeights = new Float32Array(GRID_N * GRID_N);
for (let j = 0; j < GRID_N; j++) {
  for (let i = 0; i < GRID_N; i++) {
    gridHeights[j * GRID_N + i] = terrainHeight(-GRID_EXT + i * GRID_STEP, -GRID_EXT + j * GRID_STEP);
  }
}

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function shade(hex, mul, storm) {
  let [r, g, b] = hexRgb(hex);
  if (storm) { const grey = (r + g + b) / 3; r = lerp(r, grey, 0.45) * 0.62; g = lerp(g, grey, 0.4) * 0.68; b = lerp(b, grey + 26, 0.35) * 0.8; }
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * mul)));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}

// Flat-shaded colour for one terrain facet, by height band and steepness.
function facetColour(h, slope, jitter, light, storm) {
  let base;
  if (h < -14) base = '#1b6076';
  else if (h < -3) base = '#237084';
  else if (h < 2) base = '#2f8b96';
  else if (h < 9) base = '#ecd29c';
  else if (h < 42) base = jitter > 0.78 ? '#b3a35c' : jitter > 0.45 ? '#7fa653' : '#679a49';
  else if (h < 110) base = jitter > 0.5 ? '#4f8142' : '#45763c';
  else if (h < 190) base = jitter > 0.5 ? '#3d6b3d' : '#527a45';
  else if (h < 275) base = '#7d7a52';
  else base = '#a08b6d';
  if (slope > 0.62 && h > 8) base = jitter > 0.5 ? '#8a6f52' : '#7a6248';
  if (slope > 1.05 && h > 8) base = '#6e5a44';
  // Open water stays calm and even; land facets carry the variation.
  if (h < 2) return shade(base, 0.97 + jitter * 0.06, storm);
  return shade(base, light * (0.92 + jitter * 0.16), storm);
}

// Precompute both triangles of every cell, in golden and storm palettes.
const terrainTris = [];
for (let j = 0; j < GRID_N - 1; j++) {
  for (let i = 0; i < GRID_N - 1; i++) {
    const idx = [j * GRID_N + i, j * GRID_N + i + 1, (j + 1) * GRID_N + i + 1, (j + 1) * GRID_N + i];
    for (const tri of [[0, 1, 2], [0, 2, 3]]) {
      const hs = tri.map((k) => gridHeights[idx[k]]);
      const h = (hs[0] + hs[1] + hs[2]) / 3;
      const slope = (Math.max(...hs) - Math.min(...hs)) / GRID_STEP;
      // Fake sun lighting from the north-west: facets facing it glow amber.
      const east = gridHeights[idx[1]] - gridHeights[idx[0]];
      const south = gridHeights[idx[3]] - gridHeights[idx[0]];
      const light = clamp(0.98 + (east * 0.55 + south * 0.75) / GRID_STEP * 0.9, 0.62, 1.28);
      const jitter = hashNoise(i * 3 + tri[0], j * 5 + tri[1]);
      terrainTris.push({
        idx: tri.map((k) => idx[k]),
        golden: facetColour(h, slope, jitter, light, false),
        storm: facetColour(h, slope, jitter, light, true),
        cx: -GRID_EXT + (i + 0.5) * GRID_STEP,
        cz: -GRID_EXT + (j + 0.5) * GRID_STEP,
      });
    }
  }
}

function drawTerrain(ctx, projector, width, height, storm, camera) {
  // Project every grid vertex once, inline against the camera basis so the
  // hot loop allocates nothing.
  const camPts = new Float32Array(GRID_N * GRID_N * 3);
  const [rx, ry, rz] = projector.right, [ux, uy, uz] = projector.up, [fx, fy, fz] = projector.fwd;
  const cam = projector.camera;
  for (let j = 0; j < GRID_N; j++) {
    const wz = -GRID_EXT + j * GRID_STEP;
    for (let i = 0; i < GRID_N; i++) {
      const n = j * GRID_N + i;
      const dx = -GRID_EXT + i * GRID_STEP - cam.x;
      const dy = gridHeights[n] - cam.y;
      const dz = wz - cam.z;
      camPts[n * 3] = dx * rx + dy * ry + dz * rz;
      camPts[n * 3 + 1] = dx * ux + dy * uy + dz * uz;
      camPts[n * 3 + 2] = dx * fx + dy * fy + dz * fz;
    }
  }
  const drawList = [];
  for (const tri of terrainTris) {
    const dx = tri.cx - camera.x, dz = tri.cz - camera.z;
    const dist2 = dx * dx + dz * dz;
    if (dist2 > 9800 * 9800) continue;
    let depth = 0, behind = false, minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    const pts = [];
    for (const n of tri.idx) {
      const cx = camPts[n * 3], cy = camPts[n * 3 + 1], cz = camPts[n * 3 + 2];
      depth += cz;
      if (cz < 7) { behind = true; break; }
      const sx = width / 2 + (cx / cz) * projector.focal;
      const sy = height / 2 - (cy / cz) * projector.focal;
      pts.push(sx, sy);
      if (sx < minX) minX = sx; if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
    }
    if (behind) {
      // Rare near-plane facet: clip properly instead of leaving a hole.
      const world = tri.idx.map((n) => [
        -GRID_EXT + (n % GRID_N) * GRID_STEP,
        gridHeights[n],
        -GRID_EXT + Math.floor(n / GRID_N) * GRID_STEP,
      ]);
      drawList.push({ depth: 4, world, colour: storm ? tri.storm : tri.golden });
      continue;
    }
    if (maxX < -40 || minX > width + 40 || maxY < -40 || minY > height + 40) continue;
    drawList.push({ depth: depth / 3, pts, colour: storm ? tri.storm : tri.golden });
  }
  drawList.sort((a, b) => b.depth - a.depth);
  for (const item of drawList) {
    if (item.world) { projectPolygon(ctx, projector, width, height, item.world, item.colour); continue; }
    ctx.fillStyle = item.colour;
    ctx.beginPath();
    ctx.moveTo(item.pts[0], item.pts[1]);
    ctx.lineTo(item.pts[2], item.pts[3]);
    ctx.lineTo(item.pts[4], item.pts[5]);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = item.colour;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

// ------------------------------------------------------------------- sky ---
const SUN_DIR = [-0.36, 0.24, -0.90]; // toward the low north-west sun

function drawSky(ctx, projector, width, height, weather, time) {
  const storm = weather === 'storm';
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  if (storm) {
    grad.addColorStop(0, '#3d4a57'); grad.addColorStop(0.45, '#5d6d78');
    grad.addColorStop(0.72, '#7d8b8d'); grad.addColorStop(1, '#5d7377');
  } else {
    grad.addColorStop(0, '#35648f'); grad.addColorStop(0.30, '#7fb0c6');
    grad.addColorStop(0.52, '#f2c98a'); grad.addColorStop(0.70, '#f7a95c');
    grad.addColorStop(1, '#e8834f');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  if (!storm) {
    const cam = projector.cameraPos;
    const sun = projector.project(
      cam.x + SUN_DIR[0] * 9000, cam.y + SUN_DIR[1] * 9000, cam.z + SUN_DIR[2] * 9000);
    if (sun) {
      const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, height * 0.55);
      glow.addColorStop(0, 'rgba(255,236,190,0.95)');
      glow.addColorStop(0.12, 'rgba(255,196,110,0.55)');
      glow.addColorStop(0.45, 'rgba(247,150,80,0.18)');
      glow.addColorStop(1, 'rgba(247,150,80,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#fff3d0';
      ctx.beginPath(); ctx.arc(sun.x, sun.y, height * 0.045, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,220,160,0.85)';
      ctx.beginPath(); ctx.arc(sun.x, sun.y, height * 0.062, 0, Math.PI * 2); ctx.fill();
    }
    // A few high birds riding the evening thermal, tiny chevrons.
    ctx.strokeStyle = 'rgba(40,50,60,0.65)';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 7; i++) {
      const bx = width * (0.16 + i * 0.045) + Math.sin(time * 0.4 + i) * 9;
      const by = height * (0.16 + (i % 3) * 0.035) + Math.cos(time * 0.7 + i * 2) * 5;
      const flap = Math.sin(time * 6 + i * 1.7) * 3.5;
      ctx.beginPath();
      ctx.moveTo(bx - 8, by + flap); ctx.lineTo(bx, by); ctx.lineTo(bx + 8, by + flap);
      ctx.stroke();
    }
  }
}

function drawSeaBase(ctx, projector, width, height, storm) {
  const e = 15000;
  const grad = ctx.createLinearGradient(0, height * 0.4, 0, height);
  if (storm) { grad.addColorStop(0, '#49656c'); grad.addColorStop(1, '#2c454e'); }
  else { grad.addColorStop(0, '#2b7d94'); grad.addColorStop(0.5, '#1d6a86'); grad.addColorStop(1, '#14506e'); }
  projectPolygon(ctx, projector, width, height,
    [[-e, -1.5, -e], [e, -1.5, -e], [e, -1.5, e], [-e, -1.5, e]], grad);
}

// Sun glitter: seeded sparkle points on open water, twinkling with time.
const GLITTER = [];
for (let i = 0; i < 900; i++) {
  const x = (hashNoise(i, 41) * 2 - 1) * 6500;
  const z = (hashNoise(i, 97) * 2 - 1) * 6500;
  if (terrainHeight(x, z) < -4) GLITTER.push({ x, z, phase: hashNoise(i, 7) * 9 });
}
function drawGlitter(ctx, projector, width, height, time) {
  ctx.fillStyle = 'rgba(255,214,150,0.75)';
  for (const g of GLITTER) {
    const s = projector.project(g.x, 0.4, g.z);
    if (!s || s.depth > 5200 || s.x < 0 || s.x > width || s.y < 0 || s.y > height) continue;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 1.7 + g.phase));
    const w = clamp(26 * s.scale, 1.2, 15) * tw;
    ctx.globalAlpha = 0.16 + 0.5 * tw * clamp(1 - s.depth / 5200, 0, 1);
    ctx.fillRect(s.x - w / 2, s.y, w, Math.max(1, w * 0.14));
  }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------- runway & village --
function groundQuad(ctx, projector, width, height, x1, z1, x2, z2, y, fill) {
  projectPolygon(ctx, projector, width, height,
    [[x1, y, z1], [x2, y, z1], [x2, y, z2], [x1, y, z2]], fill);
}

function drawRunway(ctx, projector, width, height, plane, time) {
  const { x, zSouth, zNorth, width: rw, elevation: y } = RUNWAY;
  // Grass shoulder, asphalt strip, then painted markings.
  groundQuad(ctx, projector, width, height, x - rw / 2 - 26, zNorth - 30, x + rw / 2 + 26, zSouth + 30, y + 0.25, '#5d8a45');
  groundQuad(ctx, projector, width, height, x - rw / 2, zNorth, x + rw / 2, zSouth, y + 0.55, '#3c4148');
  groundQuad(ctx, projector, width, height, x - rw / 2, zNorth, x - rw / 2 + 2.4, zSouth, y + 0.8, '#e8e2d2');
  groundQuad(ctx, projector, width, height, x + rw / 2 - 2.4, zNorth, x + rw / 2, zSouth, y + 0.8, '#e8e2d2');
  // Threshold piano keys at both ends.
  for (const zEnd of [zSouth - 6, zNorth + 6]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      groundQuad(ctx, projector, width, height,
        x + i * 8.4 - 2.6, zEnd - 26, x + i * 8.4 + 2.6, zEnd, y + 0.85, '#f2ecdc');
    }
  }
  // Centreline dashes and touchdown-zone bars.
  for (let z = zSouth - 90; z > zNorth + 70; z -= 92) {
    groundQuad(ctx, projector, width, height, x - 1.7, z - 34, x + 1.7, z, y + 0.85, '#f2ecdc');
  }
  for (const dz of [170, 260]) {
    groundQuad(ctx, projector, width, height, x - 19, zSouth - dz - 42, x - 12, zSouth - dz, y + 0.85, '#f2ecdc');
    groundQuad(ctx, projector, width, height, x + 12, zSouth - dz - 42, x + 19, zSouth - dz, y + 0.85, '#f2ecdc');
  }
  // Runway number, readable on final.
  const num = projector.project(x, y + 1, zSouth - 120);
  if (num && num.depth < 2600) {
    ctx.save();
    ctx.translate(num.x, num.y);
    ctx.scale(1, 0.55);
    ctx.fillStyle = 'rgba(242,236,220,0.92)';
    ctx.font = `bold ${clamp(44 * num.scale, 6, 64)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('36', 0, 0);
    ctx.restore();
  }
  // PAPI lights: white when on glide, red when low — a real approach aid.
  const distToThreshold = Math.max(1, plane.z - zSouth);
  const glide = Math.atan2(plane.y - y, distToThreshold) * 180 / Math.PI;
  for (let i = 0; i < 4; i++) {
    const s = projector.project(x - rw / 2 - 22 - i * 11, y + 3, zSouth - 190);
    if (!s) continue;
    const white = glide > 2.1 + i * 0.55;
    const r = clamp(3.4 * s.scale, 1.6, 7);
    ctx.fillStyle = white ? '#fff6da' : '#ff4438';
    ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = white ? 'rgba(255,246,218,0.35)' : 'rgba(255,68,56,0.35)';
    ctx.beginPath(); ctx.arc(s.x, s.y, r * 2.6, 0, Math.PI * 2); ctx.fill();
  }
  // Edge lights twinkling down both sides.
  for (let z = zSouth; z >= zNorth; z -= 170) {
    for (const sx of [-1, 1]) {
      const s = projector.project(x + sx * (rw / 2 + 9), y + 2.4, z);
      if (!s || s.depth > 3400) continue;
      ctx.fillStyle = 'rgba(255,214,130,0.95)';
      ctx.beginPath(); ctx.arc(s.x, s.y, clamp(2.2 * s.scale, 1.2, 4.5), 0, Math.PI * 2); ctx.fill();
    }
  }
  // Windsock, streaming with the breeze.
  const sockBase = projector.project(x + rw / 2 + 66, y, zSouth - 260);
  const sockTop = projector.project(x + rw / 2 + 66, y + 26, zSouth - 260);
  if (sockBase && sockTop) {
    ctx.strokeStyle = '#d8d2c2'; ctx.lineWidth = Math.max(1.4, 1.6 * sockTop.scale);
    ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
    const flutter = Math.sin(time * 5) * 4 * sockTop.scale;
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.moveTo(sockTop.x, sockTop.y);
    ctx.lineTo(sockTop.x + 30 * sockTop.scale, sockTop.y + 4 * sockTop.scale + flutter);
    ctx.lineTo(sockTop.x, sockTop.y + 9 * sockTop.scale);
    ctx.closePath(); ctx.fill();
  }
}

function drawBox(ctx, projector, width, height, b) {
  const y0 = terrainHeight(b.x, b.z);
  const x1 = b.x - b.w / 2, x2 = b.x + b.w / 2, z1 = b.z - b.d / 2, z2 = b.z + b.d / 2;
  const y1 = y0 + b.h;
  const faces = [
    { pts: [[x1, y0, z2], [x2, y0, z2], [x2, y1, z2], [x1, y1, z2]], fill: shade(b.wall, 0.82, false) },
    { pts: [[x2, y0, z1], [x2, y0, z2], [x2, y1, z2], [x2, y1, z1]], fill: shade(b.wall, 0.66, false) },
    { pts: [[x1, y0, z1], [x1, y0, z2], [x1, y1, z2], [x1, y1, z1]], fill: shade(b.wall, 1.02, false) },
    { pts: [[x1, y0, z1], [x2, y0, z1], [x2, y1, z1], [x1, y1, z1]], fill: shade(b.wall, 0.92, false) },
  ];
  const withDepth = faces.map((f) => {
    const c = projector.toCamera(b.x, y0 + b.h / 2, b.z);
    return { ...f, depth: c[2] };
  }).sort((a, b2) => b2.depth - a.depth);
  for (const f of withDepth) projectPolygon(ctx, projector, width, height, f.pts, f.fill);
  // Pitched roof as two slabs meeting at a ridge.
  const ridgeY = y1 + b.h * 0.42;
  projectPolygon(ctx, projector, width, height,
    [[x1 - 4, y1, z1 - 4], [b.x, ridgeY, z1 - 4], [b.x, ridgeY, z2 + 4], [x1 - 4, y1, z2 + 4]], shade(b.roof, 1.05, false));
  projectPolygon(ctx, projector, width, height,
    [[x2 + 4, y1, z1 - 4], [b.x, ridgeY, z1 - 4], [b.x, ridgeY, z2 + 4], [x2 + 4, y1, z2 + 4]], shade(b.roof, 0.78, false));
  // Lit windows on the south face.
  const win = projector.project(b.x, y0 + b.h * 0.45, z2 + 1);
  if (win && win.depth < 2200) {
    ctx.fillStyle = 'rgba(255,205,110,0.95)';
    const ww = clamp(7 * win.scale, 1.5, 9);
    ctx.fillRect(win.x - ww * 1.7, win.y, ww, ww * 1.25);
    ctx.fillRect(win.x + ww * 0.7, win.y, ww, ww * 1.25);
  }
}

function drawLighthouse(ctx, projector, time) {
  const baseY = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
  const base = projector.project(LIGHTHOUSE.x, baseY, LIGHTHOUSE.z);
  const top = projector.project(LIGHTHOUSE.x, baseY + 96, LIGHTHOUSE.z);
  if (!base || !top || base.depth > 7000) return;
  const wBase = clamp(15 * base.scale, 2, 42), wTop = wBase * 0.62;
  const stripes = ['#f2ead8', '#c33d26', '#f2ead8', '#c33d26', '#f2ead8'];
  for (let i = 0; i < stripes.length; i++) {
    const t0 = i / stripes.length, t1 = (i + 1) / stripes.length;
    const yA = lerp(base.y, top.y, t0), yB = lerp(base.y, top.y, t1);
    const wA = lerp(wBase, wTop, t0), wB = lerp(wBase, wTop, t1);
    ctx.fillStyle = stripes[i];
    ctx.beginPath();
    ctx.moveTo(base.x - wA, yA); ctx.lineTo(base.x + wA, yA);
    ctx.lineTo(base.x + wB, yB); ctx.lineTo(base.x - wB, yB);
    ctx.closePath(); ctx.fill();
  }
  // Lamp room and its slow rotating beam.
  ctx.fillStyle = '#26303a';
  ctx.fillRect(top.x - wTop * 0.8, top.y - wTop * 0.9, wTop * 1.6, wTop * 0.9);
  const beamA = time * 0.55;
  const beamLen = clamp(340 * top.scale, 30, 340);
  const grad = ctx.createLinearGradient(top.x, top.y, top.x + Math.cos(beamA) * beamLen, top.y + Math.sin(beamA) * beamLen * 0.3);
  grad.addColorStop(0, 'rgba(255,238,180,0.5)');
  grad.addColorStop(1, 'rgba(255,238,180,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(top.x, top.y - wTop * 0.45);
  ctx.lineTo(top.x + Math.cos(beamA) * beamLen, top.y + Math.sin(beamA) * beamLen * 0.3 - beamLen * 0.09);
  ctx.lineTo(top.x + Math.cos(beamA) * beamLen, top.y + Math.sin(beamA) * beamLen * 0.3 + beamLen * 0.09);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffeeb4';
  ctx.beginPath(); ctx.arc(top.x, top.y - wTop * 0.45, Math.max(2, wTop * 0.34), 0, Math.PI * 2); ctx.fill();
}

function drawTrees(ctx, projector, width, height, storm) {
  const visible = [];
  for (const tree of TREES) {
    const s = projector.project(tree.x, tree.y, tree.z);
    if (!s || s.depth > 4600 || s.x < -30 || s.x > width + 30 || s.y < -60 || s.y > height + 30) continue;
    visible.push({ tree, s });
  }
  visible.sort((a, b) => b.s.depth - a.s.depth);
  const limit = Math.min(visible.length, 340);
  for (let i = visible.length - limit; i < visible.length; i++) {
    const { tree, s } = visible[i];
    const h = clamp(30 * tree.s * s.scale, 2, 64);
    const w = h * 0.42;
    ctx.fillStyle = '#5a4030';
    ctx.fillRect(s.x - w * 0.06, s.y - h * 0.22, w * 0.12, h * 0.22);
    const greens = storm ? ['#2e4a3a', '#37573f', '#40644a'] : ['#2f5d33', '#3a6e3a', '#4a7f42'];
    for (let layer = 0; layer < 3; layer++) {
      const ly = s.y - h * (0.18 + layer * 0.27);
      const lw = w * (1 - layer * 0.26);
      ctx.fillStyle = greens[layer];
      ctx.beginPath();
      ctx.moveTo(s.x - lw / 2, ly);
      ctx.lineTo(s.x, ly - h * 0.42);
      ctx.lineTo(s.x + lw / 2, ly);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawBoats(ctx, projector, time) {
  for (const boat of BOATS) {
    const bob = Math.sin(time * 1.3 + boat.x * 0.01) * 0.8;
    const s = projector.project(boat.x, 1 + bob, boat.z);
    if (!s || s.depth > 5200) continue;
    const w = clamp(34 * s.scale, 3, 74);
    ctx.fillStyle = '#6e4a30';
    ctx.beginPath();
    ctx.moveTo(s.x - w / 2, s.y);
    ctx.lineTo(s.x + w / 2, s.y);
    ctx.lineTo(s.x + w * 0.34, s.y + w * 0.16);
    ctx.lineTo(s.x - w * 0.34, s.y + w * 0.16);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#4a3423';
    ctx.lineWidth = Math.max(1, w * 0.03);
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x, s.y - w * 0.95); ctx.stroke();
    ctx.fillStyle = 'rgba(246,238,218,0.95)';
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - w * 0.95);
    ctx.lineTo(s.x, s.y - w * 0.08);
    ctx.lineTo(s.x + w * 0.44, s.y - w * 0.08);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(228,87,46,0.9)';
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - w * 0.95);
    ctx.lineTo(s.x - w * 0.3, s.y - w * 0.1);
    ctx.lineTo(s.x, s.y - w * 0.1);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(s.x + w * 0.4, s.y - w * 0.12, Math.max(1.2, w * 0.045), 0, Math.PI * 2); ctx.fill();
  }
}

function drawClouds(ctx, projector, width, height, storm, time) {
  const visible = [];
  for (const cloud of CLOUDS) {
    const drift = ((cloud.x + time * 7 + 7200) % 14400) - 7200;
    const s = projector.project(drift, cloud.y, cloud.z);
    if (!s || s.depth < 680 || s.depth > 11000) continue;
    visible.push({ cloud, s });
  }
  visible.sort((a, b) => b.s.depth - a.s.depth);
  for (const { cloud, s } of visible) {
    const w = clamp(cloud.s * s.scale, 14, width * 0.52);
    if (s.x < -w || s.x > width + w || s.y < -w * 0.5 || s.y > height + w * 0.4) continue;
    for (let i = 0; i < cloud.puffs; i++) {
      const px = s.x + (hashNoise(i, cloud.seed) - 0.5) * w * 0.95;
      const py = s.y + (hashNoise(i + 9, cloud.seed) - 0.5) * w * 0.2;
      const pr = w * (0.2 + hashNoise(i + 20, cloud.seed) * 0.17);
      // Two flat layers — a soft shadow belly and a lit crown — read as a
      // cumulus puff without a gradient allocation per puff per frame.
      ctx.fillStyle = storm ? 'rgba(70,82,92,0.45)' : 'rgba(238,186,152,0.40)';
      ctx.beginPath();
      ctx.ellipse(px, py + pr * 0.16, pr, pr * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = storm ? 'rgba(104,116,126,0.68)' : 'rgba(255,242,222,0.78)';
      ctx.beginPath();
      ctx.ellipse(px, py - pr * 0.1, pr * 0.86, pr * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---------------------------------------------------------- mission props --
function drawRings(ctx, projector, rings, activeIndex, time, width, height) {
  const sorted = rings
    .map((ring, i) => ({ ring, i, c: projector.toCamera(ring.x, ring.y, ring.z) }))
    .filter((r) => r.c[2] > 300)
    .sort((a, b) => b.c[2] - a.c[2]);
  for (const { ring, i } of sorted) {
    const rightX = Math.cos(ring.heading), rightZ = Math.sin(ring.heading);
    const pts = [];
    for (let k = 0; k <= 44; k++) {
      const a = (k / 44) * Math.PI * 2;
      const s = projector.project(
        ring.x + rightX * Math.cos(a) * ring.radius,
        ring.y + Math.sin(a) * ring.radius,
        ring.z + rightZ * Math.cos(a) * ring.radius);
      if (!s) { pts.length = 0; break; }
      pts.push(s);
    }
    if (!pts.length) continue;
    const centre = projector.project(ring.x, ring.y, ring.z);
    // A ring far off-axis smears into a dotted column; skip it until the
    // pilot turns toward it.
    if (!centre || centre.x < -70 || centre.x > width + 70 ||
        centre.y < -90 || centre.y > height + 90) continue;
    if (i !== activeIndex && (centre.x < 90 || centre.x > width - 90)) continue;
    const active = i === activeIndex;
    const pulse = active ? 1 + Math.sin(time * 4.2) * 0.16 : 1;
    if (active) {
      ctx.fillStyle = 'rgba(255,196,84,0.10)';
      ctx.beginPath();
      pts.forEach((p, k) => k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.closePath(); ctx.fill();
    }
    const passes = active
      ? [[15, 'rgba(255,170,60,0.30)'], [7.5, '#ffc454'], [3, '#fff3d0']]
      : ring.passed
        ? [[5, 'rgba(87,217,141,0.75)']]
        : [[5, 'rgba(94,209,216,0.55)']];
    for (const [wBase, colour] of passes) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = clamp(wBase * pulse * (centre ? centre.scale : 1), 1.6, 17);
      ctx.beginPath();
      pts.forEach((p, k) => k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.stroke();
    }
    // Buoy lights around the rim and the ring number on top.
    if (centre && centre.depth < 3600) {
      for (let k = 0; k < 8; k++) {
        const p = pts[Math.floor(k * pts.length / 8)];
        ctx.fillStyle = active ? '#fff0c0' : 'rgba(220,245,248,0.8)';
        ctx.beginPath(); ctx.arc(p.x, p.y, clamp(2.6 * centre.scale, 1.4, 5), 0, Math.PI * 2); ctx.fill();
      }
      const top = pts[Math.floor(pts.length / 4)];
      ctx.fillStyle = active ? '#ffd98a' : 'rgba(200,235,240,0.85)';
      ctx.font = `bold ${clamp(17 * centre.scale, 10, 30)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), top.x, top.y - 8);
    }
  }
}

function drawGroundTarget(ctx, projector, width, height, target, active, time, label) {
  const y = Math.max(1.2, terrainHeight(target.x, target.z) + 1.2);
  const pulse = active ? 1 + Math.sin(time * 3.6) * 0.07 : 1;
  for (const [radius, colour] of [[64, 'rgba(228,87,46,0.85)'], [44, 'rgba(246,234,210,0.9)'], [24, 'rgba(228,87,46,0.9)']]) {
    const pts = [];
    for (let k = 0; k <= 36; k++) {
      const a = (k / 36) * Math.PI * 2;
      pts.push([target.x + Math.cos(a) * radius * pulse, y, target.z + Math.sin(a) * radius * pulse]);
    }
    ctx.strokeStyle = colour;
    const centre = projector.project(target.x, y, target.z);
    ctx.lineWidth = centre ? clamp(4.5 * centre.scale, 1.6, 9) : 2;
    ctx.beginPath();
    let started = false;
    for (const [x, yy, z] of pts) {
      const s = projector.project(x, yy, z);
      if (!s) continue;
      if (!started) { ctx.moveTo(s.x, s.y); started = true; } else ctx.lineTo(s.x, s.y);
    }
    ctx.stroke();
  }
  // Marker flag so the target reads from altitude.
  const base = projector.project(target.x, y, target.z);
  const top = projector.project(target.x, y + 42, target.z);
  if (base && top) {
    ctx.strokeStyle = '#f2ead8';
    ctx.lineWidth = Math.max(1.4, 1.8 * top.scale);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    ctx.fillStyle = '#e4572e';
    const fw = clamp(26 * top.scale, 5, 44);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(top.x + fw, top.y + fw * 0.22);
    ctx.lineTo(top.x, top.y + fw * 0.46);
    ctx.closePath(); ctx.fill();
    if (label && base.depth < 3000) {
      ctx.fillStyle = 'rgba(255,240,214,0.95)';
      ctx.font = `bold ${clamp(15 * base.scale, 10, 24)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText(label, top.x, top.y - 10);
    }
  }
}

function drawRaft(ctx, projector, raft, time) {
  const bob = Math.sin(time * 1.9) * 1.1;
  const s = projector.project(raft.x, 2 + bob, raft.z);
  if (!s) return;
  const w = clamp(46 * s.scale, 6, 110);
  // Flare smoke column: the thing you actually spot from the air.
  for (let i = 0; i < 9; i++) {
    const t = i / 9;
    const px = s.x + Math.sin(time * 1.4 + i * 0.9) * w * 0.14 + t * w * 0.5;
    const py = s.y - t * w * 2.6;
    ctx.fillStyle = `rgba(240,110,60,${0.34 * (1 - t)})`;
    ctx.beginPath(); ctx.arc(px, py, w * (0.1 + t * 0.2), 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#e4572e';
  ctx.beginPath(); ctx.ellipse(s.x, s.y, w / 2, w * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f6ead2';
  ctx.beginPath(); ctx.ellipse(s.x, s.y - w * 0.04, w * 0.36, w * 0.13, 0, 0, Math.PI * 2); ctx.fill();
  for (const off of [-0.16, 0.02, 0.18]) {
    ctx.fillStyle = '#26303a';
    ctx.beginPath(); ctx.arc(s.x + off * w, s.y - w * 0.16, Math.max(1.6, w * 0.055), 0, Math.PI * 2); ctx.fill();
  }
  if (s.depth < 3400) {
    ctx.fillStyle = 'rgba(255,240,214,0.95)';
    ctx.font = `bold ${clamp(16 * s.scale, 11, 26)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('SOS — raft', s.x, s.y - w * 0.55);
  }
}

function drawCrates(ctx, projector, crates) {
  for (const crate of crates) {
    const s = projector.project(crate.x, crate.y, crate.z);
    if (!s) continue;
    const w = clamp(13 * s.scale, 3, 34);
    if (!crate.landed) {
      // Parachute canopy and shroud lines.
      ctx.fillStyle = '#e8b23e';
      ctx.beginPath(); ctx.arc(s.x, s.y - w * 1.5, w * 0.95, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(240,232,214,0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(s.x - w * 0.95, s.y - w * 1.5); ctx.lineTo(s.x, s.y);
      ctx.moveTo(s.x + w * 0.95, s.y - w * 1.5); ctx.lineTo(s.x, s.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#8a6238';
    ctx.fillRect(s.x - w / 2, s.y, w, w * 0.8);
    ctx.strokeStyle = '#5f4126';
    ctx.lineWidth = Math.max(1, w * 0.07);
    ctx.strokeRect(s.x - w / 2, s.y, w, w * 0.8);
    ctx.beginPath();
    ctx.moveTo(s.x - w / 2, s.y); ctx.lineTo(s.x + w / 2, s.y + w * 0.8);
    ctx.moveTo(s.x + w / 2, s.y); ctx.lineTo(s.x - w / 2, s.y + w * 0.8);
    ctx.stroke();
  }
}

function drawRain(ctx, width, height, time) {
  ctx.strokeStyle = 'rgba(210,228,240,0.4)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (let i = 0; i < 150; i++) {
    const seedX = hashNoise(i, 31), seedY = hashNoise(i, 57);
    const x = ((seedX * width + time * 260) % (width + 80)) - 40;
    const y = ((seedY * height + time * 1150) % (height + 60)) - 30;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 7, y + 26);
  }
  ctx.stroke();
  // Occasional lightning wash over the whole scene.
  const flash = Math.pow(Math.max(0, Math.sin(time * 0.63) * Math.sin(time * 2.17 + 1.3)), 24);
  if (flash > 0.03) {
    ctx.fillStyle = `rgba(220,232,255,${flash * 0.35})`;
    ctx.fillRect(0, 0, width, height);
  }
}

// ------------------------------------------------------------- whole scene -
export function drawWorld(ctx, width, height, state) {
  const { camera, plane, time, weather } = state;
  const storm = weather === 'storm';
  const projector = makeProjector(camera, width, height);
  projector.cameraPos = camera;

  drawSky(ctx, projector, width, height, weather, time);
  drawSeaBase(ctx, projector, width, height, storm);
  drawTerrain(ctx, projector, width, height, storm, camera);
  if (!storm) drawGlitter(ctx, projector, width, height, time);
  drawRunway(ctx, projector, width, height, plane, time);
  for (const b of BUILDINGS) drawBox(ctx, projector, width, height, b);
  drawLighthouse(ctx, projector, time);
  drawBoats(ctx, projector, time);
  drawTrees(ctx, projector, width, height, storm);
  if (state.rings) drawRings(ctx, projector, state.rings, state.activeRing, time, width, height);
  if (state.targets) {
    state.targets.forEach((t, i) => drawGroundTarget(ctx, projector, width, height, t, i === state.activeTarget, time, t.name));
  }
  if (state.raft) drawRaft(ctx, projector, state.raft, time);
  if (state.crates) drawCrates(ctx, projector, state.crates);
  drawClouds(ctx, projector, width, height, storm, time);
  if (storm) drawRain(ctx, width, height, time);

  // Warm grade and vignette tie terrain and sky into one style.
  const vig = ctx.createRadialGradient(width / 2, height / 2, height * 0.42, width / 2, height / 2, height * 1.05);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, storm ? 'rgba(8,16,24,0.42)' : 'rgba(43,20,8,0.30)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
  return projector;
}

export { ISLANDS };
