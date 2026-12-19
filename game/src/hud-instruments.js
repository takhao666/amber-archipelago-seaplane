// hud-instruments.js — the lit instrument layer: compass tape across the
// top, airspeed and altitude tapes at the sides, artificial horizon with
// throttle/fuel/hull gauges bottom-left, a chart minimap bottom-right, and
// the mission objective, score and target arrow. Dark glass, amber needles.

import { headingDegrees, speedKnots, altitudeFeet, clamp } from './flight-model.js';
import { ISLANDS, RUNWAY } from './terrain-archipelago.js';
import { objectiveText, missionTitle, formatTime } from './missions.js';

export function roundPanel(ctx, x, y, w, h, r, fill = 'rgba(16,26,36,0.72)') {
  ctx.fillStyle = fill;
  ctx.strokeStyle = 'rgba(255,205,130,0.38)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
}

function label(ctx, text, x, y, size, colour = '#f4e3c0', align = 'left', weight = 'bold') {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px Georgia, serif`;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

// Compass tape: heading numbers sliding past a fixed lubber line.
function drawCompassTape(ctx, width, plane) {
  const w = Math.min(400, width * 0.36), x = width / 2 - w / 2, y = 14;
  roundPanel(ctx, x, y, w, 44, 10);
  const heading = headingDegrees(plane);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 3, w - 8, 38, 8); ctx.clip();
  for (let d = -70; d <= 70; d += 5) {
    let deg = Math.round((heading + d) / 5) * 5;
    const offset = ((deg - heading + 540) % 360) - 180;
    const sx = width / 2 + offset * (w / 130);
    deg = ((deg % 360) + 360) % 360;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? '#ffd98a' : 'rgba(244,227,192,0.5)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(sx, y + 30); ctx.lineTo(sx, y + (major ? 18 : 24));
    ctx.stroke();
    if (major) {
      const name = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] || String(deg / 10).padStart(2, '0');
      label(ctx, name, sx, y + 15, 13, deg % 90 === 0 ? '#ffc454' : '#f4e3c0', 'center');
    }
  }
  ctx.restore();
  ctx.fillStyle = '#e4572e';
  ctx.beginPath();
  ctx.moveTo(width / 2 - 7, y + 44); ctx.lineTo(width / 2 + 7, y + 44); ctx.lineTo(width / 2, y + 34);
  ctx.closePath(); ctx.fill();
  label(ctx, `${String(Math.round(heading)).padStart(3, '0')}°`, width / 2, y + 62, 15, '#ffe9bd', 'center');
}

// Vertical tape (airspeed left, altitude right) with a digital readout box.
function drawTape(ctx, x, y, h, value, step, unit, title, dangerBelow) {
  const w = 76;
  roundPanel(ctx, x, y, w, h, 10);
  label(ctx, title, x + w / 2, y + 20, 12, '#ffc98a', 'center');
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 26, w - 6, h - 58, 7); ctx.clip();
  const pxPerUnit = (h - 70) / (step * 6);
  const first = Math.floor((value - step * 3.4) / step) * step;
  for (let v = first; v < value + step * 3.6; v += step) {
    if (v < 0) continue;
    const sy = y + h / 2 - (v - value) * pxPerUnit;
    const major = Math.round(v / step) % 2 === 0;
    ctx.strokeStyle = dangerBelow !== null && v < dangerBelow ? '#ff6a55' : 'rgba(244,227,192,0.75)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x + w - (major ? 20 : 13), sy); ctx.lineTo(x + w - 6, sy);
    ctx.stroke();
    if (major && Math.abs(sy - (y + h / 2)) > 30) {
      label(ctx, String(Math.round(v)), x + 8, sy + 5, 14, '#f4e3c0');
    }
  }
  if (dangerBelow !== null) {
    const sy = y + h / 2 - (dangerBelow - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(228,67,46,0.35)';
    ctx.fillRect(x + w - 11, sy, 5, y + h - 30 - sy);
  }
  ctx.restore();
  // Digital readout with a pointer notch.
  ctx.fillStyle = '#101c28';
  ctx.strokeStyle = '#ffc454';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(x + 6, y + h / 2 - 17, w - 12, 34, 7); ctx.fill(); ctx.stroke();
  label(ctx, String(Math.round(value)), x + w / 2, y + h / 2 + 7, 21, '#ffe9bd', 'center');
  label(ctx, unit, x + w / 2, y + h - 10, 11, '#c9b48c', 'center');
}

// Artificial horizon ball with pitch ladder, plus gauge bars beneath it.
function drawHorizonAndGauges(ctx, x, y, plane) {
  const r = 54;
  roundPanel(ctx, x - r - 14, y - r - 30, (r + 14) * 2, r * 2 + 118, 14);
  label(ctx, 'ATTITUDE', x, y - r - 10, 12, '#ffc98a', 'center');
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * r * 1.5;
  ctx.fillStyle = '#3d7ea6';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a5f36';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#fff3d0';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,243,208,0.75)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const ly = pitchPx - deg * r * 0.026;
    const lw = deg % 20 === 0 ? r * 0.42 : r * 0.26;
    ctx.beginPath(); ctx.moveTo(-lw, ly); ctx.lineTo(lw, ly); ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bank pointer.
  ctx.strokeStyle = '#ffc454';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 34, y); ctx.lineTo(x - 12, y); ctx.lineTo(x - 12, y + 7);
  ctx.moveTo(x + 34, y); ctx.lineTo(x + 12, y); ctx.lineTo(x + 12, y + 7);
  ctx.stroke();
  ctx.fillStyle = '#ffc454';
  ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.8)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.stroke();
  const bankA = -Math.PI / 2 - plane.roll;
  ctx.fillStyle = '#e4572e';
  ctx.beginPath();
  ctx.arc(x + Math.cos(bankA) * (r + 5), y + Math.sin(bankA) * (r + 5), 4.4, 0, Math.PI * 2);
  ctx.fill();

  // Throttle, fuel and hull bars.
  const bars = [
    ['THR', plane.throttle, '#ffc454'],
    ['FUEL', plane.fuel / 100, plane.fuel < 18 ? '#ff6a55' : '#7fd4a8'],
    ['HULL', plane.hull / 100, plane.hull < 40 ? '#ff6a55' : '#8ec9e8'],
  ];
  bars.forEach(([name, frac, colour], i) => {
    const by = y + r + 18 + i * 24;
    label(ctx, name, x - r - 4, by + 5, 12, '#f4e3c0');
    ctx.fillStyle = 'rgba(255,243,208,0.16)';
    ctx.beginPath(); ctx.roundRect(x - r + 40, by - 7, r * 2 - 44, 13, 6); ctx.fill();
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.roundRect(x - r + 40, by - 7, Math.max(4, (r * 2 - 44) * clamp(frac, 0, 1)), 13, 6);
    ctx.fill();
  });
}

// Chart minimap: islands as amber blobs, runway tick, objective and plane.
function drawMinimap(ctx, width, height, state) {
  const size = 152, x = width - size - 18, y = height - size - 16;
  roundPanel(ctx, x, y, size, size, 14, 'rgba(13,32,44,0.78)');
  const toMap = (wx, wz) => [
    x + size / 2 + (wx / 7600) * (size / 2),
    y + size / 2 + (wz / 7600) * (size / 2),
  ];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, size - 8, size - 8, 11); ctx.clip();
  ctx.fillStyle = 'rgba(24,74,96,0.9)';
  ctx.fillRect(x, y, size, size);
  for (const isl of ISLANDS) {
    const [mx, my] = toMap(isl.x, isl.z);
    const mr = (isl.r / 7600) * (size / 2) * 0.82;
    const grad = ctx.createRadialGradient(mx, my, 1, mx, my, mr);
    grad.addColorStop(0, '#a8a05e');
    grad.addColorStop(0.55, '#6f9455');
    grad.addColorStop(1, 'rgba(125,154,82,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
  }
  // Runway tick and home label.
  const [rx1, ry1] = toMap(RUNWAY.x, RUNWAY.zNorth);
  const [rx2, ry2] = toMap(RUNWAY.x, RUNWAY.zSouth);
  ctx.strokeStyle = '#fff3d0'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(rx1, ry1); ctx.lineTo(rx2, ry2); ctx.stroke();
  label(ctx, 'EMBER', rx2 + 6, ry2 + 4, 10, '#ffe9bd');
  // Rings / targets / raft markers.
  if (state.rings) {
    state.rings.forEach((ring, i) => {
      const [mx, my] = toMap(ring.x, ring.z);
      ctx.strokeStyle = i === state.activeRing ? '#ffc454' : ring.passed ? '#57d98d' : 'rgba(94,209,216,0.8)';
      ctx.lineWidth = i === state.activeRing ? 2.6 : 1.6;
      ctx.beginPath(); ctx.arc(mx, my, i === state.activeRing ? 6 : 4, 0, Math.PI * 2); ctx.stroke();
    });
  }
  if (state.targets) {
    state.targets.forEach((t, i) => {
      const [mx, my] = toMap(t.x, t.z);
      ctx.fillStyle = i === state.activeTarget ? '#ffc454' : '#e4572e';
      ctx.beginPath(); ctx.arc(mx, my, 4.6, 0, Math.PI * 2); ctx.fill();
    });
  }
  if (state.raft) {
    const [mx, my] = toMap(state.raft.x, state.raft.z);
    ctx.fillStyle = '#ff7a3e';
    ctx.beginPath(); ctx.arc(mx, my, 5, 0, Math.PI * 2); ctx.fill();
    label(ctx, 'SOS', mx + 8, my + 4, 10, '#ffb98a');
  }
  // The plane itself, a little amber dart with a heading line.
  const plane = state.plane;
  const [px, py] = toMap(plane.x, plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffc454';
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.6); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  label(ctx, 'N', x + size / 2, y + 16, 12, '#ffc98a', 'center');
}

// Objective banner, score block, warnings and the target direction arrow.
export function drawHud(ctx, width, height, state) {
  const { plane, mission, time } = state;
  drawCompassTape(ctx, width, plane);
  drawTape(ctx, 16, height * 0.27, height * 0.37, speedKnots(plane), 10, 'KNOTS', 'AIRSPEED', 42);
  drawTape(ctx, width - 92, height * 0.27, height * 0.37, altitudeFeet(plane), 200, 'FEET', 'ALTITUDE', null);
  drawHorizonAndGauges(ctx, 96, height - 156, plane);
  drawMinimap(ctx, width, height, state);

  // Vertical-speed readout under the altitude tape.
  const vsi = Math.round(plane.vy * 196.85 / 50) * 50;
  roundPanel(ctx, width - 92, height * 0.27 + height * 0.37 + 8, 76, 38, 9);
  label(ctx, 'V/S', width - 54, height * 0.27 + height * 0.37 + 23, 10, '#ffc98a', 'center');
  label(ctx, `${vsi > 0 ? '+' : ''}${vsi}`, width - 54, height * 0.27 + height * 0.37 + 40, 15,
    vsi < -700 ? '#ff8a70' : '#ffe9bd', 'center');

  // Mission objective, top-left.
  if (mission) {
    roundPanel(ctx, 16, 14, 396, 66, 12);
    label(ctx, missionTitle(mission.id).toUpperCase(), 32, 40, 16, '#ffc454');
    label(ctx, objectiveText(mission), 32, 64, 14, '#f4e3c0', 'left', 'normal');
  }
  // Score and clock, top-right.
  if (mission) {
    roundPanel(ctx, width - 212, 14, 196, 66, 12);
    label(ctx, 'SCORE', width - 196, 38, 12, '#ffc98a');
    label(ctx, String(mission.score), width - 32, 46, 26, '#ffe9bd', 'right');
    label(ctx, `TIME ${formatTime(mission.time)}`, width - 32, 70, 14, '#f4e3c0', 'right');
  }

  // Centre flight-path marker.
  ctx.strokeStyle = 'rgba(255,233,189,0.85)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(width / 2, height / 2 - 26, 11, 0, Math.PI * 2);
  ctx.moveTo(width / 2 - 26, height / 2 - 26); ctx.lineTo(width / 2 - 13, height / 2 - 26);
  ctx.moveTo(width / 2 + 13, height / 2 - 26); ctx.lineTo(width / 2 + 26, height / 2 - 26);
  ctx.moveTo(width / 2, height / 2 - 39); ctx.lineTo(width / 2, height / 2 - 52);
  ctx.stroke();

  // Arrow toward the current objective when it is off-centre.
  if (state.targetPoint) {
    const t = state.targetPoint;
    const bearing = Math.atan2(t.x - plane.x, -(t.z - plane.z));
    let rel = bearing - plane.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const dist = Math.hypot(t.x - plane.x, t.z - plane.z);
    if (Math.abs(rel) > 0.12) {
      const ax = width / 2 + clamp(rel, -1.2, 1.2) * width * 0.30;
      const ay = 108;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(clamp(rel, -1.5, 1.5));
      ctx.fillStyle = '#ffc454';
      ctx.beginPath();
      ctx.moveTo(0, -15); ctx.lineTo(10, 9); ctx.lineTo(0, 3); ctx.lineTo(-10, 9);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      label(ctx, `${(dist / 1000).toFixed(1)} km`, ax, ay + 30, 13, '#ffe9bd', 'center');
    } else {
      label(ctx, `${(dist / 1000).toFixed(1)} km`, width / 2, 108, 13, '#ffe9bd', 'center');
    }
  }

  // Warnings that must be impossible to miss.
  const warnings = [];
  if (plane.stalled) warnings.push(['STALL — nose down, add power', '#ff5a45']);
  if (plane.fuel <= 0) warnings.push(['FUEL EMPTY — glide to water or strip', '#ff5a45']);
  else if (plane.fuel < 15) warnings.push(['LOW FUEL — land on the strip to refuel', '#ffb84e']);
  if (plane.hull < 40) warnings.push(['HULL DAMAGE — land gently, get repaired', '#ffb84e']);
  if (state.pickupProgress > 0) warnings.push([`RESCUE PICKUP ${Math.round(state.pickupProgress * 100)}% — hold her steady`, '#7fd4a8']);
  warnings.slice(0, 2).forEach(([text, colour], i) => {
    if (Math.sin(time * 6) < -0.55 && colour === '#ff5a45') return; // flash
    const w = ctx.measureText(text).width + 190;
    roundPanel(ctx, width / 2 - w / 2, 128 + i * 42, w, 36, 10, 'rgba(40,16,12,0.78)');
    label(ctx, text, width / 2, 152 + i * 42, 16, colour, 'center');
  });

  // Transient mission message (ring threaded, crate away, touchdown grade).
  if (state.message && time < state.messageUntil) {
    ctx.font = 'bold 27px Georgia, serif';
    const w = ctx.measureText(state.message).width + 64;
    roundPanel(ctx, width / 2 - w / 2, height * 0.605, w, 48, 14, 'rgba(20,34,30,0.82)');
    label(ctx, state.message, width / 2, height * 0.605 + 33, 27, '#ffe9bd', 'center');
  }

  // Controls reminder along the bottom centre, quiet but always there.
  label(ctx, '↑↓ pitch · ←→ bank · Shift/Ctrl throttle · Space action · B brake · P pause',
    width / 2, height - 14, 13.5, 'rgba(244,227,192,0.78)', 'center', 'normal');
}
