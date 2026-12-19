// screens.js — title and mission select, pause card, and the debrief that
// grades a sortie. Panels float over the live 3D scene so the archipelago
// is always the backdrop; nothing here is a separate menu world.

import { MISSIONS, missionTitle, formatTime } from './missions.js';
import { CONTROL_LINES } from './input-controls.js';
import { roundPanel } from './hud-instruments.js';

function centred(ctx, text, x, y, size, colour, weight = 'bold', family = 'Georgia, serif') {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textAlign = 'center';
  ctx.fillText(text, x, y);
}

export function drawTitleScreen(ctx, width, height, state) {
  // Soft shade on the left so the masthead reads over bright sky.
  const shade = ctx.createLinearGradient(0, 0, width * 0.72, 0);
  shade.addColorStop(0, 'rgba(14,26,38,0.66)');
  shade.addColorStop(1, 'rgba(14,26,38,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);

  const x = Math.min(430, width * 0.36);
  centred(ctx, 'AMBER', x, height * 0.20, 74, '#ffe9bd');
  centred(ctx, 'ARCHIPELAGO', x, height * 0.20 + 66, 58, '#ffc454');
  centred(ctx, '— seaplane sorties at golden hour —', x, height * 0.20 + 104, 21, '#f4e3c0', 'normal');
  centred(ctx, 'Five islands, one little floatplane, and the light going down.',
    x, height * 0.20 + 138, 17, 'rgba(244,227,192,0.9)', 'normal');
  centred(ctx, 'Pick a sortie with 1–5, or click a card. Enter flies the Ring Run.',
    x, height * 0.20 + 164, 16, '#ffd98a', 'normal');

  // Mission cards along the bottom.
  const cardW = Math.min(236, (width - 80) / 5 - 12);
  const totalW = cardW * 5 + 48;
  const startX = width / 2 - totalW / 2;
  const cardY = height - 196;
  MISSIONS.forEach((mission, i) => {
    const cx = startX + i * (cardW + 12);
    const hover = state.hoverMission === i;
    roundPanel(ctx, cx, cardY, cardW, 168, 14,
      hover ? 'rgba(52,38,20,0.92)' : 'rgba(16,26,36,0.82)');
    // Key badge.
    ctx.fillStyle = '#e4572e';
    ctx.beginPath(); ctx.arc(cx + 26, cardY + 28, 15, 0, Math.PI * 2); ctx.fill();
    centred(ctx, mission.key, cx + 26, cardY + 35, 18, '#fff3d0');
    centred(ctx, mission.title, cx + cardW / 2 + 12, cardY + 36, 17.5, '#ffe9bd');
    wrapText(ctx, mission.blurb, cx + 16, cardY + 64, cardW - 32, 19, 14.5, 'rgba(244,227,192,0.92)');
    const best = state.bestScores[mission.id];
    if (best) centred(ctx, `Best ${best}`, cx + cardW / 2, cardY + 152, 14, '#7fd4a8');
  });

  // Controls card, top-right.
  const cw = 330, ch = 58 + CONTROL_LINES.length * 24;
  roundPanel(ctx, width - cw - 20, 20, cw, ch, 14, 'rgba(16,26,36,0.78)');
  centred(ctx, 'CONTROLS', width - cw / 2 - 20, 50, 16, '#ffc454');
  CONTROL_LINES.forEach((line, i) => {
    ctx.fillStyle = '#f4e3c0';
    ctx.font = '15px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(line, width - cw + 2, 80 + i * 24);
  });
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, size, colour) {
  ctx.fillStyle = colour;
  ctx.font = `${size}px Georgia, serif`;
  ctx.textAlign = 'left';
  const words = text.split(' ');
  let line = '', ly = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, ly);
      line = word; ly += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, ly);
}

export function drawPauseCard(ctx, width, height) {
  ctx.fillStyle = 'rgba(10,18,28,0.55)';
  ctx.fillRect(0, 0, width, height);
  const w = 430, h = 300, x = width / 2 - w / 2, y = height / 2 - h / 2;
  roundPanel(ctx, x, y, w, h, 18, 'rgba(16,26,36,0.94)');
  centred(ctx, 'PAUSED', width / 2, y + 58, 36, '#ffe9bd');
  centred(ctx, 'The kettle is on at Ember Isle.', width / 2, y + 92, 16, '#f4e3c0', 'normal');
  CONTROL_LINES.forEach((line, i) => {
    ctx.fillStyle = 'rgba(244,227,192,0.92)';
    ctx.font = '15.5px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(line, x + 52, y + 134 + i * 26);
  });
  centred(ctx, 'P or Enter to fly on · Esc for the title', width / 2, y + h - 24, 15, '#ffd98a');
}

// Debrief: what happened, what it paid, and the check-pilot's verdict line.
export function drawDebrief(ctx, width, height, state) {
  ctx.fillStyle = 'rgba(10,18,28,0.45)';
  ctx.fillRect(0, 0, width, height);
  const w = 560, h = 420, x = width / 2 - w / 2, y = height / 2 - h / 2;
  roundPanel(ctx, x, y, w, h, 20, 'rgba(16,26,36,0.94)');
  const d = state.debrief;
  centred(ctx, d.headline, width / 2, y + 66, 38, d.success ? '#ffe9bd' : '#ffb98a');
  centred(ctx, missionTitle(state.mission.id), width / 2, y + 100, 19, '#ffc454');
  wrapCentred(ctx, d.verdict, width / 2, y + 138, w - 110, 24, 17, 'rgba(244,227,192,0.95)');

  const rows = [
    ['Sortie score', String(state.mission.score)],
    ['Time aloft', formatTime(state.mission.time)],
    ['Fuel remaining', `${Math.round(state.plane.fuel)}%`],
    ['Hull condition', `${Math.round(state.plane.hull)}%`],
    ['Best on this sortie', String(state.bestScores[state.mission.id] || state.mission.score)],
  ];
  rows.forEach(([name, value], i) => {
    const ry = y + 206 + i * 34;
    ctx.fillStyle = 'rgba(244,227,192,0.9)';
    ctx.font = '17px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(name, x + 70, ry);
    ctx.fillStyle = '#ffe9bd';
    ctx.font = 'bold 19px Georgia, serif';
    ctx.textAlign = 'right';
    ctx.fillText(value, x + w - 70, ry);
    ctx.strokeStyle = 'rgba(255,205,130,0.22)';
    ctx.beginPath(); ctx.moveTo(x + 70, ry + 10); ctx.lineTo(x + w - 70, ry + 10); ctx.stroke();
  });
  centred(ctx, 'Enter — fly it again      Esc — mission select', width / 2, y + h - 30, 16, '#ffd98a');
}

function wrapCentred(ctx, text, cx, y, maxWidth, lineHeight, size, colour) {
  ctx.fillStyle = colour;
  ctx.font = `${size}px Georgia, serif`;
  const words = text.split(' ');
  let line = '', ly = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      centred(ctx, line, cx, ly, size, colour, 'normal');
      line = word; ly += lineHeight;
    } else line = trial;
  }
  if (line) centred(ctx, line, cx, ly, size, colour, 'normal');
}

// Which mission card (if any) is under a normalised mouse point.
export function missionCardAt(width, height, nx, ny) {
  const px = (nx + 1) / 2 * width, py = (ny + 1) / 2 * height;
  const cardW = Math.min(236, (width - 80) / 5 - 12);
  const totalW = cardW * 5 + 48;
  const startX = width / 2 - totalW / 2;
  const cardY = height - 196;
  if (py < cardY || py > cardY + 168) return -1;
  for (let i = 0; i < 5; i++) {
    const cx = startX + i * (cardW + 12);
    if (px >= cx && px <= cx + cardW) return i;
  }
  return -1;
}
