// Sons synthétisés : moteur électrique (sifflement), vent, roulement des pneus, sonnette, choc.
export class Sound {
  constructor() { this.ctx = null; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = 0.7; this.master.connect(ctx.destination);
    // moteur
    this.motor = ctx.createOscillator(); this.motor.type = "sawtooth"; this.motor.frequency.value = 120;
    const mf = ctx.createBiquadFilter(); mf.type = "lowpass"; mf.frequency.value = 900;
    this.motorGain = ctx.createGain(); this.motorGain.gain.value = 0;
    this.motor.connect(mf).connect(this.motorGain).connect(this.master); this.motor.start();
    // bruit (vent + pneus)
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const mk = (type, f, q) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(fl).connect(g).connect(this.master); src.start();
      return g;
    };
    this.wind = mk("bandpass", 500, 0.6);
    this.tire = mk("lowpass", 180, 0.8);
  }
  update(v, assisting) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.motor.frequency.setTargetAtTime(90 + v * 32, t, 0.1);
    this.motorGain.gain.setTargetAtTime(assisting && v > 0.3 ? 0.035 : 0, t, 0.15);
    this.wind.gain.setTargetAtTime(Math.min(0.5, (v / 12) ** 2 * 0.35), t, 0.2);
    this.tire.gain.setTargetAtTime(Math.min(0.4, v * 0.04), t, 0.2);
  }
  bell() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [f, d] of [[2350, 0], [2350, 0.16]]) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.value = f; o.type = "sine";
      g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.25, t + d + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.7);
      o.connect(g).connect(this.master); o.start(t + d); o.stop(t + d + 0.8);
    }
  }
  bump() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.32);
  }
  mute(on) { if (this.master) this.master.gain.value = on ? 0 : 0.7; }
}
