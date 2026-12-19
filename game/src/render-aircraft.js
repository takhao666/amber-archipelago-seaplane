// render-aircraft.js — the hero seaplane, drawn as layered vector shapes in
// chase view: cream-and-coral high-wing monoplane on twin floats, spinning
// prop disc, glass canopy, struts, rivet lines and lit navigation lamps.
// It banks, pitches and shudders with the flight model, never a flat sprite.

function poly(ctx, pts, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fill();
}

function ellipse(ctx, x, y, rx, ry, fill, rot = 0) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fill();
}

// Draw the plane centred at (cx, cy). `s` is overall scale (~1 at 720p),
// roll/pitch in radians, throttle 0..1, time for prop and beacon animation.
export function drawSeaplane(ctx, cx, cy, s, roll, pitch, throttle, time, hull) {
  ctx.save();
  ctx.translate(cx, cy + pitch * -34 * s);
  ctx.rotate(roll * 0.92);
  ctx.scale(s, s);
  const shudder = throttle > 0.05 ? Math.sin(time * 47) * 0.7 : 0;
  ctx.translate(0, shudder);

  const cream = '#f6ead2', creamShade = '#dcc7a2', coral = '#e4572e';
  const coralDark = '#b23c1c', teal = '#17616b', ink = '#26303a';

  // --- prop disc, seen past the nose: translucent disc + blurred blades ----
  const propR = 86;
  const discGrad = ctx.createRadialGradient(0, -34, 8, 0, -34, propR);
  discGrad.addColorStop(0, 'rgba(240,230,210,0.05)');
  discGrad.addColorStop(0.78, 'rgba(240,230,210,0.13)');
  discGrad.addColorStop(0.97, 'rgba(255,214,150,0.30)');
  discGrad.addColorStop(1, 'rgba(255,214,150,0)');
  ellipse(ctx, 0, -34, propR, propR * 0.96, discGrad);
  ctx.save();
  ctx.translate(0, -34);
  ctx.rotate(time * (6 + throttle * 40));
  for (let i = 0; i < 3; i++) {
    ctx.rotate((Math.PI * 2) / 3);
    ellipse(ctx, 0, -propR * 0.52, 7, propR * 0.5, 'rgba(70,52,38,0.35)');
  }
  ctx.restore();

  // --- tailplane and fin (behind everything, closest to camera) -----------
  poly(ctx, [[-118, 58], [-30, 44], [30, 44], [118, 58], [104, 74], [-104, 74]], coral);
  poly(ctx, [[-118, 58], [-30, 44], [-30, 56], [-104, 72]], coralDark);
  poly(ctx, [[-13, 66], [-9, -6], [4, -26], [15, -4], [14, 66]], coral);
  poly(ctx, [[-13, 66], [-9, -6], [0, -18], [0, 66]], coralDark);
  ellipse(ctx, 1, 8, 7, 13, cream);                       // fin flash
  ctx.fillStyle = ink;
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('AA·7', 1, 12);

  // --- main wing: long high wing with coral tips and aileron lines --------
  const wingY = -52;
  poly(ctx, [[-252, wingY + 26], [-70, wingY - 6], [70, wingY - 6], [252, wingY + 26],
             [238, wingY + 44], [64, wingY + 16], [-64, wingY + 16], [-238, wingY + 44]], cream);
  poly(ctx, [[-252, wingY + 26], [-196, wingY + 14], [-190, wingY + 36], [-238, wingY + 44]], coral);
  poly(ctx, [[252, wingY + 26], [196, wingY + 14], [190, wingY + 36], [238, wingY + 44]], coral);
  poly(ctx, [[-70, wingY - 6], [70, wingY - 6], [64, wingY + 16], [-64, wingY + 16]], creamShade);
  ctx.strokeStyle = 'rgba(90,70,50,0.45)';
  ctx.lineWidth = 1.6;
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * 84, wingY + 2); ctx.lineTo(sx * 228, wingY + 30);
    ctx.moveTo(sx * 150, wingY + 12); ctx.lineTo(sx * 146, wingY + 34);
    ctx.stroke();
  }
  // Navigation lamps: red left, green right, both lit.
  glowLamp(ctx, -248, wingY + 32, '#ff4b3e');
  glowLamp(ctx, 248, wingY + 32, '#37e08b');

  // --- fuselage: tapered body from tail cone to engine cowling ------------
  const bodyGrad = ctx.createLinearGradient(-46, 0, 46, 0);
  bodyGrad.addColorStop(0, '#c9b18c');
  bodyGrad.addColorStop(0.32, cream);
  bodyGrad.addColorStop(0.55, '#fff6e0');
  bodyGrad.addColorStop(1, '#bfa67e');
  poly(ctx, [[-20, 70], [-34, 6], [-40, -38], [-26, -66], [26, -66], [40, -38],
             [34, 6], [20, 70], [8, 82], [-8, 82]], bodyGrad);
  // Coral cheatline sweeping along the flank.
  poly(ctx, [[-36, -6], [36, -6], [33, 12], [-33, 12]], coral);
  poly(ctx, [[-33, 12], [33, 12], [30, 20], [-30, 20]], teal);
  // Rivet rows and a cargo door outline — it looks flown, not drawn.
  ctx.fillStyle = 'rgba(80,62,44,0.55)';
  for (let i = 0; i < 7; i++) {
    ctx.beginPath(); ctx.arc(-27, -30 + i * 14, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(27, -30 + i * 14, 1.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(80,62,44,0.5)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-24, 24, 48, 34);
  ctx.fillStyle = ink;
  ctx.font = 'bold 10px Georgia, serif';
  ctx.fillText('AMBER AIR', 0, 4);

  // --- canopy glass with a sky reflection and the pilot's silhouette ------
  const glass = ctx.createLinearGradient(0, -78, 0, -30);
  glass.addColorStop(0, '#bfe6f2');
  glass.addColorStop(0.55, '#4d8296');
  glass.addColorStop(1, '#274b5c');
  poly(ctx, [[-24, -34], [-19, -68], [0, -80], [19, -68], [24, -34], [12, -26], [-12, -26]], glass);
  ellipse(ctx, 0, -52, 8.5, 10, '#2c2118');              // pilot head
  poly(ctx, [[-11, -30], [-8, -46], [8, -46], [11, -30]], '#5a3d26'); // leather jacket
  poly(ctx, [[-17, -70], [-6, -76], [-13, -38], [-20, -40]], 'rgba(255,255,255,0.5)');
  ctx.strokeStyle = 'rgba(30,40,48,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -79); ctx.lineTo(0, -28); ctx.stroke();

  // --- engine cowling and spinner ------------------------------------------
  ellipse(ctx, 0, -70, 25, 15, coralDark);
  ellipse(ctx, 0, -73, 17, 10, coral);
  ellipse(ctx, 0, -76, 6, 5, '#f2c14e');

  // --- wing struts down to the floats ---------------------------------------
  ctx.strokeStyle = '#8a6f4d';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * 128, wingY + 30); ctx.lineTo(sx * 44, 62);
    ctx.moveTo(sx * 196, wingY + 36); ctx.lineTo(sx * 48, 70);
    ctx.moveTo(sx * 30, 26); ctx.lineTo(sx * 52, 84);
    ctx.moveTo(sx * 30, 52); ctx.lineTo(sx * 54, 96);
    ctx.stroke();
  }

  // --- twin floats with step, spray rails and coral noses -------------------
  for (const sx of [-1, 1]) {
    const fx = sx * 56;
    const floatGrad = ctx.createLinearGradient(fx - 17, 0, fx + 17, 0);
    floatGrad.addColorStop(0, '#a98f66');
    floatGrad.addColorStop(0.45, cream);
    floatGrad.addColorStop(1, '#9a7f58');
    poly(ctx, [[fx - 15, 118], [fx - 17, 78], [fx - 8, 62], [fx + 10, 62],
               [fx + 17, 82], [fx + 13, 122], [fx, 132]], floatGrad);
    poly(ctx, [[fx - 8, 62], [fx + 10, 62], [fx + 15, 80], [fx - 14, 80]], coral);
    poly(ctx, [[fx - 16, 102], [fx + 15, 102], [fx + 13, 122], [fx, 132], [fx - 15, 118]], teal);
  }

  // --- exhaust haze and damage smoke handled by particles; beacon pulses ---
  if (Math.sin(time * 5.2) > 0.55) glowLamp(ctx, 0, 84, '#ffcf5e', 9);
  if (hull < 45) {
    ctx.fillStyle = 'rgba(40,38,40,0.35)';
    ellipse(ctx, 14, -58, 16, 9, 'rgba(40,38,40,0.35)');
  }
  ctx.restore();
}

function glowLamp(ctx, x, y, colour, r = 6) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
  g.addColorStop(0, colour);
  g.addColorStop(0.35, colour + 'aa');
  g.addColorStop(1, colour + '00');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff8ea';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
}

// Soft shadow blob cast on water or land below the plane.
export function drawAircraftShadow(ctx, sx, sy, scale, alpha) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(1, 0.32);
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 120 * scale);
  g.addColorStop(0, `rgba(10,24,34,${alpha})`);
  g.addColorStop(1, 'rgba(10,24,34,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 120 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
