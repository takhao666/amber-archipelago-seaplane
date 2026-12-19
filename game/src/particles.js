// particles.js — prop wash, float spray, damage smoke, ring sparkle and
// splash crowns. One pool of world-space points, drawn as soft discs whose
// size follows the same projection as the terrain.

export function createParticles() {
  return { pool: [] };
}

function spawn(sys, x, y, z, vx, vy, vz, life, size, colour, grow = 0) {
  if (sys.pool.length > 900) sys.pool.splice(0, sys.pool.length - 900);
  sys.pool.push({ x, y, z, vx, vy, vz, life, maxLife: life, size, colour, grow });
}

// Slipstream streaming off the prop and wingtips at speed.
export function spawnPropWash(sys, plane, rand) {
  const backX = -Math.sin(plane.heading), backZ = Math.cos(plane.heading);
  const sideX = Math.cos(plane.heading), sideZ = Math.sin(plane.heading);
  for (const tip of [-13, 13]) {
    spawn(sys,
      plane.x + sideX * tip, plane.y - 1, plane.z + sideZ * tip,
      backX * 16 + (rand() - 0.5) * 3, -1.5, backZ * 16 + (rand() - 0.5) * 3,
      0.9, 2.6, '255,244,220', 5);
  }
}

// White water kicked up by the floats on a fast taxi or splashdown.
export function spawnSpray(sys, plane, rand, strength = 1) {
  for (let i = 0; i < 7 * strength; i++) {
    spawn(sys,
      plane.x + (rand() - 0.5) * 10, plane.y - 2.5, plane.z + (rand() - 0.5) * 10,
      (rand() - 0.5) * 9, 5 + rand() * 8 * strength, (rand() - 0.5) * 9,
      0.75, 3.2, '235,248,255', 6);
  }
}

// Grey-black smoke when the hull is hurt; thicker as damage grows.
export function spawnSmoke(sys, plane, rand) {
  spawn(sys,
    plane.x, plane.y + 2, plane.z,
    (rand() - 0.5) * 2, 4.5, (rand() - 0.5) * 2,
    1.7, 4.5, '52,50,54', 9);
}

// A burst of amber sparks when a ring is threaded dead centre.
export function spawnRingSparkle(sys, ring, rand) {
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    spawn(sys,
      ring.x + Math.cos(a) * ring.radius * 0.8,
      ring.y + Math.sin(a) * ring.radius * 0.8,
      ring.z,
      Math.cos(a) * 7, Math.sin(a) * 7, (rand() - 0.5) * 4,
      0.9, 3.4, '255,196,84', 2);
  }
}

export function updateParticles(sys, dt) {
  for (let i = sys.pool.length - 1; i >= 0; i--) {
    const p = sys.pool[i];
    p.life -= dt;
    if (p.life <= 0) { sys.pool.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy -= dt * 2.2;
    p.size += p.grow * dt;
  }
}

// Draw far-to-near so nearer puffs overlap correctly. `project` maps a world
// point to {x, y, scale} on screen or null when behind the camera.
export function drawParticles(ctx, sys, project) {
  const visible = [];
  for (const p of sys.pool) {
    const s = project(p.x, p.y, p.z);
    if (s) visible.push({ p, s });
  }
  visible.sort((a, b) => b.s.depth - a.s.depth);
  for (const { p, s } of visible) {
    const fade = Math.min(1, p.life / (p.maxLife * 0.55));
    // Cap the screen radius: slipstream passing the camera must stay a wisp,
    // never a white balloon swallowing the aircraft.
    const r = Math.min(23, Math.max(1, p.size * s.scale));
    ctx.fillStyle = `rgba(${p.colour},${(0.26 * fade).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}
