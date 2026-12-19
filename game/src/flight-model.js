// flight-model.js — how the little seaplane flies: throttle, lift, drag,
// stall, coordinated turns, wind drift, fuel burn and gentle-touchdown rules.
// Pure arithmetic on a plane object; no drawing, so it can be flown headless.

export const STALL_SPEED = 21;      // m/s — below this the wing lets go
export const ROTATE_SPEED = 27;     // m/s — floats unstick / wheels leave
export const MAX_SPEED = 78;        // m/s flat out, about 150 knots
export const CEILING = 1150;        // metres, where the little engine wheezes

export function createAircraft() {
  return {
    x: 350, y: 210, z: 900,          // world position, metres; y is altitude
    heading: 0,                      // radians, 0 = north (-z), clockwise
    pitch: 0, roll: 0,               // radians; pitch up positive, roll right positive
    speed: 46, vy: 0,                // m/s along the nose, and vertical speed
    throttle: 0.72,                  // 0..1
    fuel: 100, hull: 100,            // percent
    onGround: false, onWater: false,
    stalled: false, engineOn: true,
    propAngle: 0, gForce: 1,
  };
}

export function headingDegrees(plane) {
  const deg = (plane.heading * 180 / Math.PI) % 360;
  return (deg + 360) % 360;
}

export function speedKnots(plane) { return plane.speed * 1.944; }
export function altitudeFeet(plane) { return Math.max(0, plane.y) * 3.281; }

// One physics step. `controls` is {pitch, roll, throttleDelta, brake} with
// pitch/roll in -1..1; `env` carries wind and the surface height below.
// Returns an event string when something notable happens ('touchdown',
// 'splashdown', 'hard-impact', 'crash', 'stall-start') or null.
export function stepFlight(plane, controls, dt, env) {
  let event = null;
  const wasStalled = plane.stalled;

  // --- throttle and engine -------------------------------------------------
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  plane.engineOn = plane.fuel > 0;
  if (plane.engineOn) {
    plane.fuel = Math.max(0, plane.fuel - dt * (0.22 + plane.throttle * 0.85));
  }
  const thrust = plane.engineOn ? plane.throttle * 13.5 : 0;
  plane.propAngle += dt * (plane.engineOn ? 9 + plane.throttle * 46 : Math.max(0, 6 - dt));

  // --- attitude: controls answer at every speed, authority fades when slow -
  const authority = clamp(plane.speed / 34, 0.35, 1.15);
  const targetRoll = controls.roll * 0.95;
  plane.roll += (targetRoll - plane.roll) * Math.min(1, dt * 3.4 * authority);
  const targetPitch = controls.pitch * 0.42;
  plane.pitch += (targetPitch - plane.pitch) * Math.min(1, dt * 2.6 * authority);
  if (plane.onGround || plane.onWater) {
    plane.roll *= Math.max(0, 1 - dt * 6);
    if (plane.speed < ROTATE_SPEED) plane.pitch = Math.min(plane.pitch, 0.03);
  }

  // --- speed: thrust against drag, gravity trading height for pace ---------
  const drag = 0.0032 * plane.speed * plane.speed + (controls.brake ? 2.6 : 0);
  const gravityAlongNose = -9.81 * Math.sin(plane.pitch);
  plane.speed += (thrust - drag + gravityAlongNose) * dt;
  plane.speed = clamp(plane.speed, 0, MAX_SPEED + 14);
  if (plane.onGround || plane.onWater) {
    plane.speed = Math.max(0, plane.speed - dt * (plane.onWater ? 1.6 : 1.1));
    if (controls.brake) plane.speed = Math.max(0, plane.speed - dt * 7);
  }

  // --- stall: the nose drops, the wing mushes, height bleeds ---------------
  plane.stalled = !plane.onGround && !plane.onWater && plane.speed < STALL_SPEED;
  if (plane.stalled) {
    plane.pitch -= dt * 0.55;
    if (!wasStalled) event = 'stall-start';
  }
  plane.gForce = 1 + Math.abs(Math.tan(plane.roll)) * 0.55;

  // --- turn: banked lift swings the nose, slower flight turns tighter ------
  if (!plane.onGround && !plane.onWater) {
    const turnRate = Math.tan(plane.roll) * 9.81 / Math.max(18, plane.speed);
    plane.heading += clamp(turnRate, -0.85, 0.85) * dt;
  } else {
    plane.heading += controls.roll * dt * clamp(plane.speed / 22, 0, 0.55); // water rudders
  }

  // --- move through the air, plus whatever the wind is doing ---------------
  const climb = Math.sin(plane.pitch) * plane.speed;
  const liftSink = plane.stalled ? -(STALL_SPEED - plane.speed) * 0.85 - 2.2 : 0;
  const grounded = plane.onGround || plane.onWater;
  // On the surface the floats stay glued until rotate speed and a raised
  // nose together let the wing take the weight.
  const liftingOff = grounded && plane.speed > ROTATE_SPEED && plane.pitch > 0.045;
  plane.vy = grounded && !liftingOff ? 0 : climb * (liftingOff ? 0.55 : 1) + liftSink;
  if (plane.y > CEILING) plane.vy = Math.min(plane.vy, 0);
  const groundSpeed = Math.cos(plane.pitch) * plane.speed;
  plane.x += (Math.sin(plane.heading) * groundSpeed + env.windX) * dt;
  plane.z += (-Math.cos(plane.heading) * groundSpeed + env.windZ) * dt;
  plane.y += plane.vy * dt;

  // --- meeting the surface ---------------------------------------------------
  const surfaceY = env.surfaceY;
  const gearY = surfaceY + 3.2;
  if (plane.y <= gearY) {
    const impact = -plane.vy;
    const wasAirborne = !plane.onGround && !plane.onWater;
    plane.y = gearY;
    if (wasAirborne) {
      const verdict = assessTouchdown(plane, impact, env);
      event = verdict.event;
      plane.hull = Math.max(0, plane.hull - verdict.damage);
      if (verdict.event === 'crash') plane.speed = Math.min(plane.speed, 6);
    }
    plane.onWater = env.overWater;
    plane.onGround = !env.overWater;
    if (plane.pitch < 0) plane.pitch = 0;
  } else if (plane.y > gearY + 1.2) {
    plane.onGround = false;
    plane.onWater = false;
  }
  return event;
}

// Judge a touchdown the way a check pilot would: sink rate, bank, speed and
// whether the surface under the floats is runway, water, beach or hillside.
export function assessTouchdown(plane, sinkRate, env) {
  const bank = Math.abs(plane.roll);
  if (!env.overWater && !env.onRunway && plane.speed > 24) {
    return { event: 'crash', damage: 70, grade: 'Into the hillside' };
  }
  if (sinkRate > 8.5 || bank > 0.75) {
    return { event: 'crash', damage: 55, grade: 'Broke the airframe' };
  }
  if (sinkRate > 4.6 || bank > 0.45) {
    return { event: 'hard-impact', damage: 22, grade: 'Hard arrival' };
  }
  if (sinkRate > 2.4) {
    return { event: env.overWater ? 'splashdown' : 'touchdown', damage: 6, grade: 'Firm but fair' };
  }
  return {
    event: env.overWater ? 'splashdown' : 'touchdown',
    damage: 0,
    grade: sinkRate < 1.1 ? 'Greased it on' : 'Smooth touchdown',
  };
}

// Score for a runway landing: centreline, touchdown point, sink and speed.
export function scoreLanding(plane, sinkRate, runway) {
  const centreOff = Math.abs(plane.x - runway.x);
  const fromThreshold = runway.zSouth - plane.z; // metres past the near threshold
  const ideal = runway.length * 0.22;
  let score = 1000;
  score -= centreOff * 9;
  score -= Math.abs(fromThreshold - ideal) * 0.9;
  score -= Math.max(0, sinkRate - 1.2) * 130;
  score -= Math.max(0, speedKnots(plane) - 62) * 7;
  return Math.max(0, Math.round(score));
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
