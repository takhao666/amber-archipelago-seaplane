// main.js — Amber Archipelago game state and loop. Owns the sortie state
// machine (title -> flying -> pause/debrief), mission checking, collisions
// with the surface, scoring, and the deterministic ?shot= scenes used for
// screenshots. Drawing lives in render-world / render-aircraft / hud /
// screens; physics lives in flight-model. This file just conducts.

import { createAircraft, stepFlight, assessTouchdown, scoreLanding, clamp } from './flight-model.js';
import { terrainHeight, onRunway, RUNWAY } from './terrain-archipelago.js';
import { createInput } from './input-controls.js';
import {
  MISSIONS, buildRingCourse, CARGO_TARGETS, RESCUE_RAFT, createMission, crossedRing,
} from './missions.js';
import { createCamera, updateCamera, drawWorld } from './render-world.js';
import { drawSeaplane, drawAircraftShadow } from './render-aircraft.js';
import { drawHud } from './hud-instruments.js';
import { drawTitleScreen, drawPauseCard, drawDebrief, missionCardAt } from './screens.js';
import {
  createParticles, spawnPropWash, spawnSpray, spawnSmoke, spawnRingSparkle,
  updateParticles, drawParticles,
} from './particles.js';
import { createAudioEngine } from './audio-engine.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const input = createInput(canvas);
const audio = createAudioEngine();
const particles = createParticles();

// Seeded random for particles so screenshot scenes are reproducible.
let randSeed = 20261219;
function rand() {
  randSeed = (Math.imul(randSeed, 1103515245) + 12345) | 0;
  return (randSeed >>> 0) / 4294967296;
}

const state = {
  mode: 'title',
  plane: createAircraft(),
  camera: createCamera(),
  mission: null,
  rings: buildRingCourse(),
  weather: 'golden',
  time: 0,
  message: '',
  messageUntil: 0,
  hoverMission: -1,
  bestScores: loadBestScores(),
  debrief: null,
  endTimer: 0,
  shot: null,
  spawnAcc: 0,
  stallBeepAt: 0,
};

function loadBestScores() {
  try { return JSON.parse(localStorage.getItem('amber-archipelago-best') || '{}'); }
  catch { return {}; }
}
function saveBestScore(id, score) {
  if (score > (state.bestScores[id] || 0)) {
    state.bestScores[id] = score;
    try { localStorage.setItem('amber-archipelago-best', JSON.stringify(state.bestScores)); } catch { /* private mode */ }
  }
}

function say(message, seconds = 2.6) {
  state.message = message;
  state.messageUntil = state.time + seconds;
  statusLine.textContent = message;
}

// ------------------------------------------------------------ sortie setup -
function placePlane(x, y, z, heading, speed, throttle) {
  const p = state.plane;
  Object.assign(p, createAircraft(), { x, y, z, heading, speed, throttle });
  updateCamera(state.camera, p, 0, true);
}

function startMission(id) {
  state.mission = createMission(id);
  state.mode = 'flying';
  state.endTimer = 0;
  state.rings = buildRingCourse();
  state.weather = id === 'rescue' ? 'storm' : 'golden';
  if (id === 'rings') {
    placePlane(350, 205, 1080, 0, 48, 0.78);
    say('Ring Run — gold ring dead ahead', 3.2);
  } else if (id === 'cargo') {
    state.mission.cratesLeft = CARGO_TARGETS.length + 1;
    placePlane(350, 250, 1350, -0.5, 46, 0.74);
    say('Cargo aboard — first marker on Gull Rock beach', 3.4);
  } else if (id === 'rescue') {
    placePlane(350, 265, 900, -1.75, 50, 0.8);
    say('Mayday relayed — raft west in the storm swell', 3.4);
  } else if (id === 'landing') {
    placePlane(372, 138, 1050, 0.01, 37, 0.4);
    state.plane.pitch = -0.04;
    say('Final approach — runway 36, wind light', 3.2);
  } else {
    placePlane(350, 225, 1150, -0.25, 47, 0.72);
    say('Free flight — the archipelago is yours', 3);
  }
  audio.ensureStarted();
}

function endSortie(success, headline, verdict) {
  if (state.mode === 'debrief') return;
  state.mode = 'debrief';
  state.debrief = { success, headline, verdict };
  saveBestScore(state.mission.id, state.mission.score);
  if (success) audio.fanfare();
}

// ------------------------------------------------------------- mission logic
function currentTargetPoint() {
  const m = state.mission;
  if (!m) return null;
  if (m.id === 'rings' && m.index < state.rings.length) return state.rings[m.index];
  if (m.id === 'cargo' && m.index < CARGO_TARGETS.length) return CARGO_TARGETS[m.index];
  if (m.id === 'rescue' && !m.rescued) return RESCUE_RAFT;
  if (m.id === 'landing' || m.rescued || m.index >= 8 || (m.id === 'cargo' && m.index >= CARGO_TARGETS.length)) {
    return { x: RUNWAY.x, z: RUNWAY.zSouth - 200 };
  }
  return null;
}

function dropCrate() {
  const m = state.mission, p = state.plane;
  if (m.id !== 'cargo' || m.cratesLeft <= 0 || p.onGround || p.onWater) return;
  m.cratesLeft--;
  m.crates.push({
    x: p.x, y: p.y - 6, z: p.z,
    vx: Math.sin(p.heading) * p.speed * 0.82,
    vy: p.vy - 2,
    vz: -Math.cos(p.heading) * p.speed * 0.82,
    landed: false,
  });
  say('Crate away!', 1.6);
}

function updateCrates(dt) {
  const m = state.mission;
  for (const crate of m.crates) {
    if (crate.landed) continue;
    crate.vy = Math.max(crate.vy - 9.81 * dt, -10.5);   // parachute terminal rate
    crate.vx *= (1 - dt * 0.55);
    crate.vz *= (1 - dt * 0.55);
    crate.x += (crate.vx + 2.2) * dt;
    crate.z += (crate.vz + 1.0) * dt;
    crate.y += crate.vy * dt;
    const ground = Math.max(1.5, terrainHeight(crate.x, crate.z) + 2);
    if (crate.y <= ground) {
      crate.y = ground;
      crate.landed = true;
      const target = CARGO_TARGETS[m.index];
      if (target) {
        const dist = Math.hypot(crate.x - target.x, crate.z - target.z);
        const points = Math.max(0, Math.round(1000 - dist * 3.6));
        m.score += points;
        m.index++;
        audio.crateThud(points > 350);
        say(points > 750 ? `Bullseye at ${target.name} — +${points}`
          : points > 200 ? `Delivered to ${target.name} — +${points}`
          : `Crate lost in the scrub near ${target.name} — +${points}`, 3);
        if (m.index >= CARGO_TARGETS.length) say('All cargo delivered — head home and land', 3.6);
      }
    }
  }
}

function updateRescue(dt) {
  const m = state.mission, p = state.plane;
  if (m.rescued) return;
  const dist = Math.hypot(p.x - RESCUE_RAFT.x, p.z - RESCUE_RAFT.z);
  const inWindow = dist < 150 && p.y < 62 && p.speed < 35 && !p.onGround;
  if (inWindow) {
    m.pickupProgress = Math.min(1, m.pickupProgress + dt / 2.4);
    if (m.pickupProgress >= 1) {
      m.rescued = true;
      m.score += 1400;
      say('Crew hauled aboard — now get them home', 3.6);
      audio.ringChime(true);
    }
  } else {
    m.pickupProgress = Math.max(0, m.pickupProgress - dt * 0.35);
  }
}

function handleTouchdown(event, sinkRate, env) {
  const m = state.mission, p = state.plane;
  const verdict = assessTouchdown(p, sinkRate, env);
  audio.touchdown(event === 'crash' ? 'crash' : 'ok');
  if (env.overWater) spawnSpray(particles, p, rand, event === 'crash' ? 2.4 : 1.2);
  if (event === 'crash') {
    say(verdict.grade, 3.4);
    state.endTimer = 1.5;
    state.pendingEnd = [false, 'Sortie over',
      `${verdict.grade}. The harbour launch tows what is left of AA·7 back to Ember Isle, and the chief engineer shakes her head slowly.`];
    return;
  }
  say(`${verdict.grade}${env.onRunway ? ' — runway 36' : env.overWater ? ' — on the floats' : ''}`, 3);
  if (m.id === 'landing' && env.onRunway && m.landingScore === null) {
    m.landingScore = scoreLanding(p, sinkRate, RUNWAY);
    m.score = m.landingScore;
    say(`Touchdown judged: ${m.landingScore} / 1000 — roll to a stop`, 3.6);
  }
}

function checkSortieEnd() {
  const m = state.mission, p = state.plane;
  const stoppedOnStrip = p.onGround && onRunway(p.x, p.z) && p.speed < 2.5;
  if (p.hull <= 0 && state.mode === 'flying') {
    endSortie(false, 'Airframe written off',
      'Too many hard arrivals. AA·7 will fly again after a winter in the hangar — the islands will wait.');
    return;
  }
  if (!stoppedOnStrip) return;
  if (m.id === 'landing' && m.landingScore !== null) {
    const grade = m.landingScore > 820 ? 'A check-ride landing. The chief pilot actually smiled.'
      : m.landingScore > 580 ? 'A tidy arrival, well within limits, with room to polish the flare.'
      : 'Down in one piece and on the strip — the passengers applaud out of relief.';
    endSortie(true, 'Golden landing', grade);
  } else if (m.id === 'rings' && m.index >= state.rings.length) {
    endSortie(true, 'Course complete',
      'Eight rings threaded and home before dark. The harbour lights come on as you taxi in.');
  } else if (m.id === 'cargo' && m.index >= CARGO_TARGETS.length) {
    endSortie(true, 'Deliveries done',
      'Every cay has its supplies for the week. Someone has left a crate of oranges by the hangar for you.');
  } else if (m.id === 'rescue' && m.rescued) {
    endSortie(true, 'Crew safe ashore',
      'Three fishermen, one thermos, zero dry socks. They insist on buying the first round at the Lantern.');
  }
}

// ------------------------------------------------------------------- update
function updateFlying(dt) {
  const p = state.plane, m = state.mission;
  m.time += dt;
  const controls = input.readControls();
  const storm = state.weather === 'storm';
  const gust = storm ? Math.sin(state.time * 1.7) * 4.5 + Math.sin(state.time * 4.3) * 2 : 0;
  const groundH = terrainHeight(p.x, p.z);
  const env = {
    windX: storm ? -7 + gust : 2.2,
    windZ: storm ? 4.5 : 1.0,
    surfaceY: Math.max(groundH, 0),
    overWater: groundH < 1.5,
    onRunway: onRunway(p.x, p.z),
  };
  const prev = { x: p.x, y: p.y, z: p.z };
  const sinkBefore = -p.vy;
  const wasAirborne = !p.onGround && !p.onWater;
  const event = stepFlight(p, controls, dt, env);

  if (event === 'stall-start') say('Stall — nose down, add power', 2);
  if (event && event !== 'stall-start') handleTouchdown(event, Math.max(0, sinkBefore), env);
  if (wasAirborne && (p.onGround || p.onWater)) { /* touchdown handled above */ }
  if (!wasAirborne && !p.onGround && !p.onWater && p.speed > 26) say('Airborne', 1.4);

  // Keep the sortie inside the chart.
  p.x = clamp(p.x, -7800, 7800);
  p.z = clamp(p.z, -7800, 7800);
  if (Math.abs(p.x) > 7400 || Math.abs(p.z) > 7400) say('Edge of the chart — turn back to the islands', 2);

  // Refuel and repair while parked on the home strip.
  if (p.onGround && env.onRunway && p.speed < 3 && (p.fuel < 99 || p.hull < 99)) {
    p.fuel = Math.min(100, p.fuel + dt * 22);
    p.hull = Math.min(100, p.hull + dt * 15);
    if (Math.random() < dt * 0.5) say('Refuelling and patching the floats…', 1.8);
  }

  // Mission checks.
  if (m.id === 'rings' && m.index < state.rings.length) {
    const ring = state.rings[m.index];
    const crossed = crossedRing(prev, p, ring);
    if (crossed) {
      ring.passed = true;
      const points = crossed === 2 ? 1000 : 550;
      m.score += points;
      m.index++;
      spawnRingSparkle(particles, ring, rand);
      audio.ringChime(crossed === 2);
      if (m.index >= state.rings.length) {
        const timeBonus = Math.max(0, Math.round(1600 - m.time * 7));
        m.score += timeBonus;
        say(`Final ring! Time bonus +${timeBonus} — land to bank it`, 3.8);
      } else {
        say(crossed === 2 ? `Dead centre! +${points}` : `Through ring ${m.index} — +${points}`, 2.2);
      }
    }
  }
  if (m.id === 'cargo') updateCrates(dt);
  if (m.id === 'rescue') updateRescue(dt);
  if (m.id === 'free' && !p.onGround && !p.onWater) m.score += dt * 6;

  // Particles: slipstream, spray, smoke.
  state.spawnAcc += dt;
  if (state.spawnAcc > 0.035) {
    state.spawnAcc = 0;
    if (p.speed > 30 && !p.onGround) spawnPropWash(particles, p, rand);
    if (p.onWater && p.speed > 11) spawnSpray(particles, p, rand, 0.8);
    if (p.hull < 58 && p.engineOn) spawnSmoke(particles, p, rand);
  }
  if (p.stalled && state.time > state.stallBeepAt) {
    audio.stallWarble();
    state.stallBeepAt = state.time + 0.42;
  }
  if (state.endTimer > 0) {
    state.endTimer -= dt;
    if (state.endTimer <= 0 && state.pendingEnd) endSortie(...state.pendingEnd);
  }
  checkSortieEnd();
  updateCamera(state.camera, p, dt);
  audio.updateEngine(p, true);
}

function updateTitle(dt) {
  // Attract flight: the plane cruises a lazy circuit over the home bay.
  const p = state.plane;
  const groundH = terrainHeight(p.x, p.z);
  stepFlight(p, { pitch: 0.12, roll: 0.30, throttleDelta: 0, brake: false }, dt, {
    windX: 2.2, windZ: 1.0, surfaceY: Math.max(groundH, 0),
    overWater: groundH < 1.5, onRunway: false,
  });
  p.fuel = 100; p.hull = 100;
  if (p.y < 190) p.pitch = 0.14;
  if (p.y > 330) p.pitch = -0.05;
  updateCamera(state.camera, p, dt);
  state.hoverMission = missionCardAt(canvas.clientWidth, canvas.clientHeight, input.mouse.x, input.mouse.y);
  audio.updateEngine(p, false);
}

function handleActions() {
  for (const action of input.drainActions()) {
    if (action === 'mute') { audio.ensureStarted(); say(audio.toggleMute() ? 'Sound off' : 'Sound on', 1.4); continue; }
    if (state.mode === 'title') {
      const idx = ['mission1', 'mission2', 'mission3', 'mission4', 'mission5'].indexOf(action);
      if (idx >= 0) startMission(MISSIONS[idx].id);
      else if (action === 'confirm') startMission('rings');
      else if (action === 'click' && state.hoverMission >= 0) startMission(MISSIONS[state.hoverMission].id);
      else if (action === 'click') audio.ensureStarted();
    } else if (state.mode === 'flying') {
      if (action === 'pause' || action === 'back') state.mode = 'paused';
      else if (action === 'action') dropCrate();
      else if (action === 'camera') {
        state.camera.distance = state.camera.distance > 55 ? 47 : 70;
        say(state.camera.distance > 55 ? 'Wide chase camera' : 'Close chase camera', 1.6);
      }
    } else if (state.mode === 'paused') {
      if (action === 'pause' || action === 'confirm') state.mode = 'flying';
      else if (action === 'back') { state.mode = 'title'; resetAttract(); }
    } else if (state.mode === 'debrief') {
      if (action === 'confirm') startMission(state.mission.id);
      else if (action === 'back') { state.mode = 'title'; resetAttract(); }
    }
  }
}

function resetAttract() {
  state.mission = null;
  state.weather = 'golden';
  state.rings = buildRingCourse();
  placePlane(120, 245, 1150, -0.12, 47, 0.74);
  state.plane.roll = 0.24;
}

// ------------------------------------------------------- screenshot scenes -
// Deterministic composed scenes for screenshots/, flown through the real
// renderer and HUD: ?shot=cover|title|landing|storm
function setupShot(name) {
  state.shot = name;
  state.time = 14.25;
  if (name === 'title') {
    state.mode = 'title';
    state.mission = null;
    state.weather = 'golden';
    state.rings = buildRingCourse();
    state.hoverMission = 0;
    placePlane(150, 238, 980, -0.10, 47, 0.76);
    state.plane.roll = 0.15;
    state.plane.pitch = 0.05;
  } else if (name === 'landing') {
    state.mission = createMission('landing');
    state.mission.time = 74;
    state.mode = 'flying';
    state.weather = 'golden';
    state.rings = buildRingCourse();
    placePlane(356, 86, 150, 0.015, 36, 0.38);
    state.plane.pitch = -0.045;
    state.plane.roll = 0.05;
    state.plane.vy = -1.7;
    state.plane.fuel = 63;
    say('Final — 70 kt, sink 330 fpm, PAPI two-and-two', 99);
  } else if (name === 'storm') {
    state.mission = createMission('rescue');
    state.mission.time = 196;
    state.mission.score = 600;
    state.mission.pickupProgress = 0.46;
    state.mode = 'flying';
    state.weather = 'storm';
    placePlane(-1440, 56, 1310, -1.94, 33, 0.66);
    state.plane.roll = 0.34;
    state.plane.pitch = -0.06;
    state.plane.vy = -2.0;
    state.plane.fuel = 54;
    state.plane.hull = 82;
    say('Raft in sight — hold her low and slow', 99);
  } else { // cover: the hero shot, ring ahead over the home bay
    state.mission = createMission('rings');
    state.mission.time = 38;
    state.mission.score = 1000;
    state.mission.index = 0;
    state.mode = 'flying';
    state.weather = 'golden';
    state.rings = buildRingCourse();
    placePlane(348, 214, 880, 0.05, 46, 0.8);
    state.plane.roll = -0.20;
    state.plane.pitch = 0.04;
    state.plane.vy = 2.1;
    state.plane.fuel = 79;
    state.plane.hull = 96;
    say('Thread the gold ring', 99);
  }
  // Pre-seed slipstream so the still frame has motion in it.
  for (let i = 0; i < 26; i++) {
    spawnPropWash(particles, state.plane, rand);
    updateParticles(particles, 0.045);
  }
  updateCamera(state.camera, state.plane, 0, true);
}

// ------------------------------------------------------------------- render
function render() {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const m = state.mission;
  const projector = drawWorld(ctx, width, height, {
    camera: state.camera,
    plane: state.plane,
    time: state.time,
    weather: state.weather,
    rings: state.mode === 'title' || (m && m.id === 'rings') ? state.rings : null,
    activeRing: m && m.id === 'rings' ? m.index : 0,
    targets: m && m.id === 'cargo' ? CARGO_TARGETS : null,
    activeTarget: m ? m.index : 0,
    raft: m && m.id === 'rescue' && !m.rescued ? RESCUE_RAFT : null,
    crates: m ? m.crates : null,
  });

  // Ground shadow, then particles, then the aircraft itself.
  const p = state.plane;
  const groundY = Math.max(terrainHeight(p.x, p.z), 0);
  const shadowAt = projector.project(p.x + 14, groundY + 0.6, p.z + 10);
  if (shadowAt) {
    const heightAbove = Math.max(0, p.y - groundY);
    drawAircraftShadow(ctx, shadowAt.x, shadowAt.y,
      clamp(shadowAt.scale * 2.6, 0.25, 2.4),
      clamp(0.42 - heightAbove / 900, 0.05, 0.42));
  }
  drawParticles(ctx, particles, projector.project);

  const planeAt = projector.project(p.x, p.y, p.z);
  const planeScale = clamp(height / 720, 0.72, 1.3) * (47 / state.camera.distance) * 0.97;
  const px = state.mode === 'title' ? width * 0.635 : (planeAt ? planeAt.x : width / 2);
  const py = state.mode === 'title' ? height * 0.50
    : planeAt ? planeAt.y - height * 0.008 : height * 0.56;
  drawSeaplane(ctx, px, py, planeScale, p.roll, p.pitch, p.throttle, state.time, p.hull);

  if (state.mode === 'title') {
    drawTitleScreen(ctx, width, height, state);
  } else {
    drawHud(ctx, width, height, {
      plane: p, mission: m, time: state.time,
      rings: m && m.id === 'rings' ? state.rings : null,
      activeRing: m ? m.index : 0,
      targets: m && m.id === 'cargo' ? CARGO_TARGETS : null,
      activeTarget: m ? m.index : 0,
      raft: m && m.id === 'rescue' && !m.rescued ? RESCUE_RAFT : null,
      targetPoint: currentTargetPoint(),
      message: state.message, messageUntil: state.messageUntil,
      pickupProgress: m ? m.pickupProgress : 0,
    });
    if (state.mode === 'paused') drawPauseCard(ctx, width, height);
    if (state.mode === 'debrief') drawDebrief(ctx, width, height, state);
  }
}

// --------------------------------------------------------------------- loop
function resize() {
  const dpr = Math.min(1.6, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam) setupShot(shotParam);
else resetAttract();

let lastNow = performance.now();
function frame(now) {
  const dt = clamp((now - lastNow) / 1000, 0, 0.05);
  lastNow = now;
  state.time += dt;
  handleActions();
  if (state.mode === 'flying') { updateFlying(dt / 2); updateFlying(dt / 2); }
  else if (state.mode === 'title') updateTitle(dt);
  updateParticles(particles, dt);
  render();
  requestAnimationFrame(frame);
}
if (state.shot) {
  // Screenshot scenes are frozen compositions: render the composed frame a
  // few times through the real renderer (so the compositor presents it),
  // then stop — headless capture stays instant and deterministic.
  let shotFrames = 0;
  const shotFrame = () => {
    render();
    if (++shotFrames < 5) requestAnimationFrame(shotFrame);
    else document.title = 'Amber Archipelago — shot ready';
  };
  requestAnimationFrame(shotFrame);
} else {
  requestAnimationFrame(frame);
}
