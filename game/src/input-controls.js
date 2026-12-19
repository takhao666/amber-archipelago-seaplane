// input-controls.js — keyboard and mouse in, one tidy controls object out.
// Arrows / WASD pitch and bank, Shift+Ctrl (or R/F) work the throttle,
// Space is the mission action, B brakes, P pauses, M mutes. Moving the
// mouse with the button held steers toward the pointer like a yoke.

export function createInput(canvas) {
  const keys = new Set();
  const pressed = [];           // one-shot action names, drained by main
  const mouse = { x: 0, y: 0, down: false, seen: false };

  const actionFor = {
    Space: 'action', KeyP: 'pause', KeyM: 'mute', Enter: 'confirm',
    Escape: 'back', KeyC: 'camera', Digit1: 'mission1', Digit2: 'mission2',
    Digit3: 'mission3', Digit4: 'mission4', Digit5: 'mission5',
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat && actionFor[e.code]) pressed.push(actionFor[e.code]);
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointermove', (e) => {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
    mouse.seen = true;
  });
  canvas.addEventListener('pointerdown', (e) => {
    mouse.down = true;
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
    pressed.push('click');
  });
  window.addEventListener('pointerup', () => { mouse.down = false; });

  const down = (...codes) => codes.some((c) => keys.has(c));

  return {
    // Continuous flight controls for this frame.
    readControls() {
      let pitch = 0, roll = 0, throttleDelta = 0;
      if (down('ArrowUp', 'KeyW')) pitch += 1;        // pull back, nose up
      if (down('ArrowDown', 'KeyS')) pitch -= 1;
      if (down('ArrowLeft', 'KeyA')) roll -= 1;
      if (down('ArrowRight', 'KeyD')) roll += 1;
      if (down('ShiftLeft', 'ShiftRight', 'KeyR')) throttleDelta += 1;
      if (down('ControlLeft', 'ControlRight', 'KeyF')) throttleDelta -= 1;
      if (mouse.down && mouse.seen) {                  // mouse yoke overrides
        roll = clampUnit(mouse.x * 1.5);
        pitch = clampUnit(-mouse.y * 1.4);
      }
      return { pitch, roll, throttleDelta, brake: down('KeyB') };
    },
    drainActions() {
      const out = pressed.slice();
      pressed.length = 0;
      return out;
    },
    mouse,
  };
}

function clampUnit(v) { return v < -1 ? -1 : v > 1 ? 1 : v; }

export const CONTROL_LINES = [
  '↑ / W  climb        ↓ / S  descend',
  '← → / A D  bank & turn',
  'Shift / R  throttle up   Ctrl / F  throttle down',
  'Space  drop cargo / mission action    B  brake',
  'Hold mouse  steer with the pointer    C  camera',
  'P  pause    M  mute',
];
