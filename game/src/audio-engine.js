// audio-engine.js — every sound is synthesised live: a puttering radial
// engine (sawtooth + sub oscillator through a low-pass), wind rush that
// follows airspeed, a stall warble, and little chimes for rings and crates.
// No audio files, nothing to download; starts on the first key or click.

export function createAudioEngine() {
  let ctx = null, engineOsc = null, engineSub = null, engineGain = null;
  let windGain = null, master = null, muted = false;

  function ensureStarted() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);

    // Engine: two oscillators a fifth apart, muffled like a cowled radial.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 620; filter.Q.value = 2.2;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth';
    engineSub = ctx.createOscillator(); engineSub.type = 'square';
    const subGain = ctx.createGain(); subGain.gain.value = 0.5;
    engineOsc.connect(filter); engineSub.connect(subGain); subGain.connect(filter);
    filter.connect(engineGain); engineGain.connect(master);
    engineOsc.start(); engineSub.start();

    // Wind: looped filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer; noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 900; windFilter.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
    noise.start();
  }

  function tone(freq, when, dur, type = 'sine', vol = 0.16) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, ctx.currentTime + when);
    gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + when + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + when + dur);
    osc.connect(gain); gain.connect(master);
    osc.start(ctx.currentTime + when);
    osc.stop(ctx.currentTime + when + dur + 0.05);
  }

  return {
    ensureStarted,
    // Called every frame with the plane's state; smooths toward the target.
    updateEngine(plane, flying) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const rpm = plane.engineOn ? 34 + plane.throttle * 78 : 0;
      engineOsc.frequency.setTargetAtTime(Math.max(1, rpm), t, 0.09);
      engineSub.frequency.setTargetAtTime(Math.max(1, rpm * 0.5), t, 0.09);
      engineGain.gain.setTargetAtTime(flying && plane.engineOn ? 0.05 + plane.throttle * 0.075 : 0, t, 0.12);
      windGain.gain.setTargetAtTime(flying ? Math.min(0.11, plane.speed * 0.0015) : 0, t, 0.2);
    },
    ringChime(centred) {
      tone(880, 0, 0.34, 'sine', 0.15);
      tone(centred ? 1568 : 1175, 0.09, 0.42, 'sine', 0.15);
      if (centred) tone(2093, 0.18, 0.5, 'sine', 0.1);
    },
    crateThud(good) {
      tone(good ? 523 : 196, 0, 0.3, 'triangle', 0.2);
      if (good) tone(784, 0.1, 0.4, 'triangle', 0.16);
    },
    stallWarble() { tone(1180, 0, 0.16, 'square', 0.045); },
    touchdown(grade) {
      tone(grade === 'crash' ? 82 : 147, 0, 0.5, 'triangle', 0.24);
      if (grade !== 'crash') { tone(659, 0.12, 0.35, 'sine', 0.12); tone(988, 0.24, 0.5, 'sine', 0.12); }
    },
    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.13, 0.55, 'triangle', 0.15));
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.9;
      return muted;
    },
    get muted() { return muted; },
  };
}
