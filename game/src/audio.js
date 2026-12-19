// Procedural WebAudio: engine hum tied to throttle, ring chime, crash thud,
// landing roll. Everything is guarded; silence is a fine failure mode.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineSub = null;
  let engineGain = null;
  let noiseGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.8;
      master.connect(ctx.destination);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      filter.Q.value = 2.5;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineGain.connect(filter);
      filter.connect(master);

      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 72;
      engineOsc.connect(engineGain);
      engineOsc.start();

      engineSub = ctx.createOscillator();
      engineSub.type = 'square';
      engineSub.frequency.value = 36;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.55;
      engineSub.connect(subGain);
      subGain.connect(engineGain);
      engineSub.start();

      // Prop wash: looped filtered noise.
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 900;
      band.Q.value = 0.6;
      noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      noise.connect(band);
      band.connect(noiseGain);
      noiseGain.connect(master);
      noise.start();
      return true;
    } catch (err) {
      ctx = null;
      return false;
    }
  }

  function tone(freq, dur, type, gain, slideTo) {
    if (!ensure()) return;
    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      g.gain.setValueAtTime(gain, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
      osc.connect(g);
      g.connect(master);
      osc.start();
      osc.stop(ctx.currentTime + dur + 0.02);
    } catch (err) { /* audio is decoration */ }
  }

  return {
    start() { ensure(); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master && ctx) {
        master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.03);
      }
      return muted;
    },
    updateEngine(throttle, speed, running) {
      if (!ctx || !engineOsc) return;
      try {
        const t = ctx.currentTime;
        const rpm = 58 + throttle * 96 + speed * 0.35;
        engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
        engineSub.frequency.setTargetAtTime(rpm / 2, t, 0.08);
        engineGain.gain.setTargetAtTime(running ? 0.05 + throttle * 0.075 : 0, t, 0.12);
        noiseGain.gain.setTargetAtTime(running ? 0.012 + speed * 0.00045 : 0, t, 0.15);
      } catch (err) { /* ignore */ }
    },
    ringChime(combo = 1) {
      const base = 784 * Math.pow(1.059, Math.min(combo, 8));
      tone(base, 0.34, 'sine', 0.16);
      tone(base * 1.5, 0.42, 'sine', 0.10);
    },
    scrape() { tone(180, 0.22, 'sawtooth', 0.12, 70); },
    stallHorn() { tone(440, 0.18, 'square', 0.05); },
    crash() {
      tone(90, 0.7, 'sine', 0.30, 32);
      tone(220, 0.35, 'sawtooth', 0.10, 55);
    },
    touchdown() {
      tone(120, 0.28, 'sine', 0.16, 60);
      tone(523, 0.5, 'sine', 0.08);
      tone(784, 0.65, 'sine', 0.08);
    },
    click() { tone(660, 0.07, 'triangle', 0.07); },
  };
}
