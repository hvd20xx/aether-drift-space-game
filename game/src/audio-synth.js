// Procedural Web Audio API synthesizer for thrusters, scans, rover drills, and discoveries.

export class AudioSynth {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.lastThrustAt = 0;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggle() {
    this.enabled = !this.enabled;
    return this.enabled;
  }

  playTone(freq, endFreq, duration, type = 'sine', gainVal = 0.08) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playThrust() {
    const nowMs = performance.now();
    if (nowMs - this.lastThrustAt < 120) return;
    this.lastThrustAt = nowMs;
    this.playTone(92, 58, 0.11, 'triangle', 0.025);
  }

  playScanPing() {
    this.playTone(540, 1080, 0.24, 'sine', 0.07);
  }

  playDiscovery() {
    this.playTone(440, 660, 0.18, 'triangle', 0.07);
    setTimeout(() => this.playTone(660, 990, 0.26, 'sine', 0.07), 110);
  }

  playDrill() {
    this.playTone(210, 130, 0.16, 'sawtooth', 0.045);
  }

  playHazard() {
    this.playTone(165, 82, 0.22, 'sawtooth', 0.06);
  }
}
