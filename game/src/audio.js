// audio.js — everything is synthesised with WebAudio: a puttering engine
// whose pitch follows the throttle, wind over the canopy, a chime for each
// ring and a thud for arrivals you would rather forget. No audio files.
export function createAudio() {
  let ctx = null, engine = null, wind = null, muted = false;
  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch { return false; }
    const master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 62;
    const osc2 = ctx.createOscillator(); osc2.type = 'square'; osc2.frequency.value = 31;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
    const engineGain = ctx.createGain(); engineGain.gain.value = 0;
    osc.connect(filter); osc2.connect(filter); filter.connect(engineGain); engineGain.connect(master);
    osc.start(); osc2.start();
    const noise = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buf; noise.loop = true;
    const windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 900;
    const windGain = ctx.createGain(); windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
    noise.start();
    engine = { osc, osc2, filter, gain: engineGain, master };
    wind = { filter: windFilter, gain: windGain };
    return true;
  }
  function tone(freq, at, dur, type = 'sine', vol = 0.22) {
    if (!ctx || muted) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime + at);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + dur);
    o.connect(g); g.connect(engine.master); o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + dur + 0.05);
  }
  return {
    start: ensure,
    toggleMute() { muted = !muted; if (engine) engine.master.gain.value = muted ? 0 : 0.5; return muted; },
    update(throttle, speed, flying) {
      if (!ctx || !engine) return;
      const t = ctx.currentTime;
      engine.osc.frequency.setTargetAtTime(55 + throttle * 95 + speed * 0.25, t, 0.08);
      engine.osc2.frequency.setTargetAtTime(28 + throttle * 48, t, 0.08);
      engine.filter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
      engine.gain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.11 : 0, t, 0.12);
      wind.gain.gain.setTargetAtTime(flying ? Math.min(0.16, speed / 700) : 0, t, 0.2);
      wind.filter.frequency.setTargetAtTime(600 + speed * 9, t, 0.2);
    },
    ring(combo) { tone(880 + combo * 60, 0, 0.35); tone(1318 + combo * 60, 0.09, 0.45); },
    landed() { tone(523, 0, 0.3); tone(659, 0.12, 0.3); tone(784, 0.24, 0.55); },
    crash() { tone(72, 0, 0.7, 'triangle', 0.5); tone(48, 0.05, 0.9, 'sine', 0.55); },
    click() { tone(660, 0, 0.08, 'triangle', 0.12); },
  };
}
