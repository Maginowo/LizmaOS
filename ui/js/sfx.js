// Tiny synthesizer for intros and easter eggs (Web Audio, nothing to download).
// Every sound goes through one bus, so it can be faded out when an intro is skipped.

let noiseBuffer = null;

export class Sfx {
  constructor({ enabled = true, volume = 0.22 } = {}) {
    this.enabled = enabled;
    this.volume = volume;
    this.ctx = null;
  }

  /** The AudioContext, created on first use (null when sound is off or unavailable). */
  get ac() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
        this.bus = this.ctx.createGain();
        this.bus.gain.value = this.volume;
        this.bus.connect(this.ctx.destination);
      } catch {
        this.enabled = false;
        return null;
      }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  get t0() {
    return this.ac?.currentTime ?? 0;
  }

  noise() {
    const ac = this.ac;
    if (!noiseBuffer || noiseBuffer.sampleRate !== ac.sampleRate) {
      noiseBuffer = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuffer.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    return src;
  }

  /** Attack/hold/release envelope on a new gain node connected to the bus. */
  env(at, dur, gain, attack = 0.005, release = Math.min(0.3, dur * 0.5)) {
    const ac = this.ac;
    const g = ac.createGain();
    const t = this.t0 + at;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + Math.max(attack, dur - release));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.bus);
    return { g, t, end: t + dur + 0.05 };
  }

  /**
   * One oscillator note. `to`: glide to this frequency; `vibrato`: [rate Hz, depth Hz];
   * `filter`: [type, from Hz, to Hz].
   */
  tone(freq, { at = 0, dur = 0.2, type = 'sine', gain = 0.4, attack, release, to, vibrato, filter } = {}) {
    if (!this.ac) return;
    const ac = this.ac;
    const { g, t, end } = this.env(at, dur, gain, attack, release);
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    if (vibrato) {
      const lfo = ac.createOscillator();
      const depth = ac.createGain();
      lfo.frequency.value = vibrato[0];
      depth.gain.value = vibrato[1];
      lfo.connect(depth).connect(o.frequency);
      lfo.start(t);
      lfo.stop(end);
    }
    let out = o;
    if (filter) {
      const f = ac.createBiquadFilter();
      f.type = filter[0];
      f.frequency.setValueAtTime(filter[1], t);
      f.frequency.exponentialRampToValueAtTime(filter[2] ?? filter[1], t + dur);
      o.connect(f);
      out = f;
    }
    out.connect(g);
    o.start(t);
    o.stop(end);
  }

  /** Filtered noise (whooshes, static, hi-hats). */
  hiss({ at = 0, dur = 0.3, gain = 0.3, type = 'bandpass', freq = 2000, to, q = 1, attack, release } = {}) {
    if (!this.ac) return;
    const ac = this.ac;
    const { g, t, end } = this.env(at, dur, gain, attack, release);
    const src = this.noise();
    const f = ac.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    src.connect(f).connect(g);
    src.start(t, Math.random());
    src.stop(end);
  }

  /** Several notes at once. */
  chord(freqs, opts = {}) {
    freqs.forEach((f) => this.tone(f, { ...opts, gain: (opts.gain ?? 0.3) / Math.sqrt(freqs.length) }));
  }

  /** Bell: a sine with a quieter, slightly detuned overtone and a long tail. */
  bell(freq, { at = 0, dur = 2.5, gain = 0.3 } = {}) {
    this.tone(freq, { at, dur, gain, attack: 0.004, release: dur * 0.9 });
    this.tone(freq * 2.01, { at, dur: dur * 0.5, gain: gain * 0.25, attack: 0.004, release: dur * 0.45 });
    this.tone(freq * 3.02, { at, dur: dur * 0.25, gain: gain * 0.1, attack: 0.004, release: dur * 0.2 });
  }

  /** Kick drum: a fast falling sine. */
  kick(at = 0, gain = 0.6) {
    this.tone(150, { at, dur: 0.22, gain, to: 45, attack: 0.002, release: 0.2 });
  }

  fadeOut(sec = 0.5) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(t);
    this.bus.gain.setValueAtTime(this.bus.gain.value, t);
    this.bus.gain.linearRampToValueAtTime(0, t + sec);
  }

  close(delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    this.ctx = null;
    setTimeout(() => ctx.close().catch(() => {}), delay * 1000);
  }
}

/** Note name → frequency, e.g. 'A4' = 440, 'C#5'. */
export function note(name) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  if (!m) return 440;
  const semis = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return 440 * 2 ** ((semis + (Number(m[3]) - 4) * 12) / 12);
}
