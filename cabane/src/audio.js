// Sons 100 % synthétisés : vent dans les feuilles, oiseaux, pic-vert, hibou, grillons, pluie, pas dans la litière,
// coups de hache, chute d'arbre, pose de bois, feu qui crépite.
export class Sounds {
  constructor() { this.ctx = null; this.volume = 0.8; this.birdT = 2; this.owlT = 20; this.peckT = 30; }
  init() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    this.master.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, f, q, g) => {
      const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
      const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const gn = ctx.createGain(); gn.gain.value = g;
      s.connect(fl).connect(gn).connect(this.master); s.start();
      return { fl, gn };
    };
    this.wind = loop("bandpass", 600, 0.5, 0.05);       // bruissement du feuillage
    this.windLow = loop("lowpass", 180, 0.7, 0.04);     // souffle
    this.rain = loop("highpass", 1400, 0.4, 0);
    this.fire = loop("bandpass", 900, 1.2, 0);
    // grillons la nuit : oscillateur modulé
    const cr = ctx.createOscillator(); cr.frequency.value = 4400;
    const am = ctx.createOscillator(); am.frequency.value = 28;
    const amg = ctx.createGain(); amg.gain.value = 0.5;
    this.cricket = ctx.createGain(); this.cricket.gain.value = 0;
    const cg = ctx.createGain(); cg.gain.value = 0.5;
    am.connect(amg).connect(cg.gain);
    cr.connect(cg).connect(this.cricket).connect(this.master);
    cr.start(); am.start();
  }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
  env(node, t, a, peak, r) { node.gain.setValueAtTime(0, t); node.gain.linearRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + r); }
  burst(type, f, q, peak, a, r, rate = 1, delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = rate;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = c.createGain();
    s.connect(fl).connect(g).connect(this.master);
    this.env(g, t, a, peak, r);
    s.start(t, Math.random()); s.stop(t + a + r + 0.05);
  }
  tone(f0, f1, dur, peak, type = "sine", delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); o.connect(g).connect(this.master);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + Math.min(0.02, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur + 0.02);
  }
  step(water) {
    if (water) { this.burst("lowpass", 700, 0.8, 0.12, 0.01, 0.18, 0.7); return; }
    this.burst("bandpass", 2600 + Math.random() * 1500, 0.9, 0.09, 0.005, 0.09, 1.2);   // feuilles sèches
    this.burst("lowpass", 300, 0.7, 0.07, 0.005, 0.07);
  }
  chop() { this.burst("lowpass", 500, 1, 0.5, 0.002, 0.12, 0.8); this.burst("bandpass", 1800, 4, 0.18, 0.001, 0.05); this.tone(180, 90, 0.12, 0.2, "triangle"); }
  crack() { for (let i = 0; i < 6; i++) this.burst("bandpass", 1200 + Math.random() * 2000, 3, 0.25, 0.002, 0.05, 1, i * 0.07 + Math.random() * 0.05); this.burst("lowpass", 120, 0.5, 0.8, 0.05, 1.6, 0.6, 1.6); }
  place(kind) {
    if (kind === "leaf") { this.burst("highpass", 2000, 0.5, 0.18, 0.01, 0.25, 1.1); return; }
    if (kind === "stone") { this.tone(900, 600, 0.06, 0.25, "square"); this.burst("bandpass", 3000, 2, 0.2, 0.001, 0.05); return; }
    this.tone(260 + Math.random() * 60, 180, 0.16, 0.3, "triangle"); this.burst("bandpass", 900, 3, 0.2, 0.001, 0.08);
  }
  pick() { this.burst("highpass", 1800, 0.6, 0.12, 0.005, 0.12); this.tone(700, 900, 0.07, 0.06); }
  eat() { for (let i = 0; i < 3; i++) this.burst("bandpass", 1500, 2, 0.12, 0.005, 0.06, 1, i * 0.12); }
  drink() { for (let i = 0; i < 3; i++) this.tone(400 + i * 80, 250, 0.12, 0.12, "sine", i * 0.18); }
  bird() {
    const kind = Math.random();
    if (kind < 0.45) {             // merle : phrases flûtées
      const base = 1500 + Math.random() * 900;
      for (let i = 0; i < 4 + Math.random() * 4; i++) this.tone(base * (0.8 + Math.random() * 0.6), base * (0.7 + Math.random() * 0.7), 0.08 + Math.random() * 0.12, 0.035, "sine", i * 0.16);
    } else if (kind < 0.8) {       // mésange : « ti-tu ti-tu »
      for (let i = 0; i < 3; i++) { this.tone(5200, 5000, 0.07, 0.02, "sine", i * 0.32); this.tone(3800, 3700, 0.09, 0.02, "sine", i * 0.32 + 0.11); }
    } else {                       // pinson : trille descendant
      for (let i = 0; i < 9; i++) this.tone(4200 - i * 150, 3800 - i * 150, 0.05, 0.022, "sine", i * 0.065);
    }
  }
  owl() { this.tone(420, 380, 0.5, 0.06, "sine"); this.tone(400, 360, 0.9, 0.05, "sine", 0.7); }
  peck() { for (let i = 0; i < 14; i++) this.burst("bandpass", 1200, 6, 0.14 * (1 - i / 16), 0.001, 0.025, 1, i * 0.055); }
  update(dt, s) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const wv = 0.035 + 0.03 * Math.sin(t * 0.13) * Math.sin(t * 0.07 + 1) + s.rain * 0.04;
    this.wind.gn.gain.setTargetAtTime(wv, t, 0.5);
    this.wind.fl.frequency.setTargetAtTime(500 + 250 * Math.sin(t * 0.11), t, 1);
    this.windLow.gn.gain.setTargetAtTime(0.03 + s.rain * 0.03, t, 0.5);
    this.rain.gn.gain.setTargetAtTime(s.rain * (s.sheltered ? 0.05 : 0.12), t, 0.5);
    this.rain.fl.frequency.setTargetAtTime(s.sheltered ? 700 : 1400, t, 0.5);
    this.fire.gn.gain.setTargetAtTime(s.fireDist < 8 ? (1 - s.fireDist / 8) * 0.06 * (0.6 + Math.random() * 0.8) : 0, t, 0.05);
    this.cricket.gain.setTargetAtTime((1 - s.day) * 0.006 * (1 - s.rain), t, 1);
    if (s.fireDist < 6 && Math.random() < dt * 4) this.burst("highpass", 3000, 1, 0.08 * (1 - s.fireDist / 6), 0.001, 0.02);
    this.birdT -= dt; this.owlT -= dt; this.peckT -= dt;
    if (this.birdT < 0) { this.birdT = 1.5 + Math.random() * 5; if (s.day > 0.5 && s.rain < 0.4) this.bird(); }
    if (this.peckT < 0) { this.peckT = 25 + Math.random() * 50; if (s.day > 0.5) this.peck(); }
    if (this.owlT < 0) { this.owlT = 15 + Math.random() * 30; if (s.day < 0.2) this.owl(); }
  }
}
