/**
 * Hello 2027 — Procedural Web Audio API SFX Engine
 * Zero external audio files. Unlocks strictly after the first user tap.
 */
const MUTE_KEY = 'hello2027_muted';

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.unlocked = false;
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  unlock() {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    this.unlocked = true;
  }

  isMuted() {
    return this.muted;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // ignore
    }
    return this.muted;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.unlock();
      this.tap(1.15);
    }
    return this.muted;
  }

  _ready() {
    return !this.muted && this.unlocked && this.ctx;
  }

  _noise(duration, startFreq, endFreq, vol = 0.08, delay = 0) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(startFreq, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), t + duration);
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + Math.min(0.03, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  /** Tactile button tap */
  tap(pitch = 1) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340 * pitch, t);
    osc.frequency.exponentialRampToValueAtTime(620 * pitch, t + 0.05);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.085);
  }

  /** Countdown tick (rises in urgency in last 10s) */
  tick(secondsLeft = 10) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const urgency = Math.max(0, 10 - secondsLeft) / 10;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = secondsLeft <= 3 ? 'square' : 'triangle';
    const f = 520 + urgency * 360;
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.05);
    gain.gain.setValueAtTime(0.08 + urgency * 0.04, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  /** Fireworks boom + sparkle */
  fireworks() {
    if (!this._ready()) return;
    this._noise(0.28, 1600, 180, 0.12, 0);
    this._noise(0.26, 1300, 210, 0.1, 0.25);
    this._noise(0.24, 1500, 240, 0.1, 0.6);
    this.success(0.1);
  }

  /** Card flip / unfold open */
  cardOpen() {
    if (!this._ready()) return;
    this._noise(0.16, 700, 2400, 0.09);
    const ctx = this.ctx;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const st = ctx.currentTime + 0.06 + i * 0.045;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, st);
      gain.gain.setValueAtTime(0.075, st);
      gain.gain.exponentialRampToValueAtTime(0.001, st + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(st);
      osc.stop(st + 0.28);
    });
  }

  /** Envelope flying whoosh */
  whoosh() {
    if (!this._ready()) return;
    this._noise(0.36, 420, 2800, 0.1, 0);
  }

  /** Post box slot thud + subtle brass flap clink */
  thud() {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(175, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.16);
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);

    // Metallic brass latch clink
    const clink = ctx.createOscillator();
    const cGain = ctx.createGain();
    clink.type = 'triangle';
    clink.frequency.setValueAtTime(1480, t + 0.02);
    clink.frequency.exponentialRampToValueAtTime(920, t + 0.11);
    cGain.gain.setValueAtTime(0.06, t + 0.02);
    cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    clink.connect(cGain);
    cGain.connect(ctx.destination);
    clink.start(t + 0.02);
    clink.stop(t + 0.14);
  }

  /** Celebratory chime */
  success(delay = 0) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const chord = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51];
    chord.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const st = ctx.currentTime + delay + i * 0.065;
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, st);
      gain.gain.setValueAtTime(0.085, st);
      gain.gain.exponentialRampToValueAtTime(0.001, st + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(st);
      osc.stop(st + 0.54);
    });
  }

  /** Soft error blip */
  error() {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.linearRampToValueAtTime(130, t + 0.14);
    gain.gain.setValueAtTime(0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.17);
  }
}

export const sfx = new SoundEngine();
