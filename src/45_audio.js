// ============================================================
//  Audio: procedural SFX, wind/carve loops, music sequencer
// ============================================================
const AudioSys = {
  ctx: null, master: null, musicBus: null, sfxBus: null, noise: null, ready: false,
  wind: null, windF: null, carve: null, carveF: null, grind: null, grindF: null, engine: null, engineO: null, engineF: null,
  musicVol: 0.55, sfxVol: 0.8, muted: false, wWind: 0,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    let ctx;
    try { ctx = this.ctx = new AC(); } catch (e) { return; }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3.5; comp.attack.value = 0.005; comp.release.value = 0.2;
    this.master = ctx.createGain(); this.master.connect(ctx.destination);
    comp.connect(this.master);
    this.musicBus = ctx.createGain(); this.musicBus.connect(comp);
    this.sfxBus = ctx.createGain(); this.sfxBus.connect(comp);
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const loop = (type, freq, q) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.sfxBus); src.start();
      return [g, f];
    };
    [this.wind, this.windF] = loop('bandpass', 500, 0.7);
    [this.carve, this.carveF] = loop('highpass', 2500, 0.5);
    [this.grind, this.grindF] = loop('bandpass', 3200, 6);
    // snowmobile engine: two buzzy oscillators through a low-pass filter
    {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; f.Q.value = 2;
      const g = ctx.createGain(); g.gain.value = 0;
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
      o1.type = 'sawtooth'; o2.type = 'square'; o1.frequency.value = 42; o2.frequency.value = 84.6;
      const g2 = ctx.createGain(); g2.gain.value = 0.35;
      o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(this.sfxBus);
      o1.start(); o2.start();
      this.engine = g; this.engineO = [o1, o2]; this.engineF = f;
    }
    this.applyVolumes();
    this.ready = true;
    Music.start();
  },
  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : 1, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.musicVol * 0.5, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.sfxVol, t, 0.05);
  },
  suspend(on) { if (!this.ctx) return; if (on) this.ctx.suspend(); else this.ctx.resume(); },
  loops(speed, carve, grounded, grinding, engine) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, sf = clamp(speed / 40, 0, 1);
    this.wind.gain.setTargetAtTime(0.02 + sf * sf * 0.32 + this.wWind * 0.3, t, 0.15);
    this.windF.frequency.setTargetAtTime(300 + sf * 900 + this.wWind * 250, t, 0.2);
    this.carve.gain.setTargetAtTime(grounded ? clamp(speed / 30, 0, 1) * (0.05 + carve * 0.2) : 0, t, 0.06);
    this.carveF.frequency.setTargetAtTime(1800 + carve * 2500, t, 0.1);
    this.grind.gain.setTargetAtTime(grinding ? 0.12 : 0, t, 0.03);
    const ef = 38 + clamp(speed, 0, 70) * 1.6;
    this.engine.gain.setTargetAtTime(engine ? 0.07 + clamp(speed / 60, 0, 1) * 0.06 : 0, t, 0.12);
    this.engineO[0].frequency.setTargetAtTime(ef, t, 0.15); this.engineO[1].frequency.setTargetAtTime(ef * 2.01, t, 0.15);
    this.engineF.frequency.setTargetAtTime(300 + ef * 6, t, 0.15);
  },
  weatherWind(v) { this.wWind = clamp(v, 0, 1); },
  silenceLoops() { if (!this.ready) return; const t = this.ctx.currentTime; for (const g of [this.wind, this.carve, this.grind, this.engine]) g.gain.setTargetAtTime(0, t, 0.08); },
  // ---- one-shots ----
  env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); },
  tone(type, f0, f1, t, a, peak, d, bus) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    this.env(g, t, a, peak, d); o.connect(g); g.connect(bus || this.sfxBus); o.start(t); o.stop(t + a + d + 0.05);
    return o;
  },
  noiseHit(type, freq, q, t, a, peak, d, bus, f1) {
    const ctx = this.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + a + d); f.Q.value = q;
    this.env(g, t, a, peak, d); s.connect(f); f.connect(g); g.connect(bus || this.sfxBus);
    s.start(t, Math.random() * 1.5); s.stop(t + a + d + 0.05);
  },
  play(name, p = 0) {
    if (!this.ready || this.muted) return;
    const t = this.ctx.currentTime;
    switch (name) {
      case 'click': this.tone('triangle', 900, 1200, t, 0.002, 0.12, 0.06); break;
      case 'hover': this.tone('sine', 1400, 0, t, 0.002, 0.04, 0.04); break;
      case 'jump': this.noiseHit('bandpass', 600, 1.2, t, 0.01, 0.35, 0.25, null, 2400); break;
      case 'land': this.tone('sine', 120, 45, t, 0.005, 0.5 * clamp(p, 0.3, 1.2), 0.25); this.noiseHit('lowpass', 900, 0.7, t, 0.005, 0.35 * clamp(p, 0.3, 1.2), 0.3); break;
      case 'orb': { const f = 1046 * Math.pow(2, (p % 8) / 12); this.tone('triangle', f, 0, t, 0.003, 0.16, 0.12); this.tone('sine', f * 1.5, 0, t + 0.05, 0.003, 0.12, 0.18); break; }
      case 'ring': this.tone('sawtooth', 300, 1400, t, 0.01, 0.12, 0.45); this.tone('sine', 660, 1760, t, 0.01, 0.2, 0.4); break;
      case 'trick': { const notes = [0, 4, 7, 12].slice(0, 2 + Math.min(2, p)); notes.forEach((n, i) => this.tone('triangle', 784 * Math.pow(2, n / 12), 0, t + i * 0.06, 0.004, 0.17, 0.3)); break; }
      case 'misty5': { [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => { this.tone('square', 523 * Math.pow(2, n / 12), 0, t + i * 0.07, 0.004, 0.07, 0.35); this.tone('triangle', 523 * Math.pow(2, n / 12), 0, t + i * 0.07, 0.004, 0.14, 0.5); }); this.noiseHit('highpass', 6000, 0.5, t, 0.01, 0.2, 1.0); break; }
      case 'sketchy': this.tone('triangle', 330, 260, t, 0.004, 0.12, 0.2); break;
      case 'crash': this.noiseHit('lowpass', 1400, 0.8, t, 0.005, 0.7, 0.6, null, 200); this.tone('sine', 90, 35, t, 0.005, 0.6, 0.4); break;
      case 'checkpoint': [0, 7, 12].forEach((n, i) => this.tone('triangle', 659 * Math.pow(2, n / 12), 0, t + i * 0.09, 0.004, 0.16, 0.35)); break;
      case 'beep': this.tone('square', p ? 1320 : 660, 0, t, 0.004, 0.09, p ? 0.5 : 0.18); break;
      case 'buy': [0, 4, 7, 12, 16].forEach((n, i) => this.tone('triangle', 880 * Math.pow(2, n / 12), 0, t + i * 0.05, 0.003, 0.15, 0.25)); this.noiseHit('highpass', 7000, 0.5, t, 0.005, 0.12, 0.5); break;
      case 'error': this.tone('square', 220, 180, t, 0.004, 0.08, 0.22); break;
      case 'whoosh': this.noiseHit('bandpass', 400, 1, t, 0.05, 0.25, 0.4, null, 2000); break;
      case 'combo': this.tone('sine', 880 * Math.pow(2, Math.min(p, 10) / 12), 0, t, 0.003, 0.12, 0.15); break;
      case 'step': this.tone('sine', 70, 40, t, 0.005, 0.5 * p, 0.18); this.noiseHit('lowpass', 500, 0.7, t, 0.005, 0.25 * p, 0.15); break;
      case 'roar': {
        const ctx = this.ctx, ws = ctx.createWaveShaper(), curve = new Float32Array(256);
        for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 4); }
        ws.curve = curve;
        const g = ctx.createGain(); this.env(g, t, 0.15, 0.55, 1.6); ws.connect(g); g.connect(this.sfxBus);
        for (const f of [72, 75, 108, 143]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 0.7, t + 1.7); const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 18; lg.gain.value = f * 0.06; lfo.connect(lg); lg.connect(o.frequency); o.connect(ws); o.start(t); o.stop(t + 1.9); lfo.start(t); lfo.stop(t + 1.9); }
        this.noiseHit('bandpass', 700, 0.8, t, 0.1, 0.4, 1.4, null, 300);
        break;
      }
      case 'zap': this.tone('square', 1500, 260, t, 0.002, 0.07, 0.13); this.tone('sawtooth', 900, 140, t, 0.002, 0.05, 0.12); break;
      case 'snowshot': this.noiseHit('lowpass', 900, 0.8, t, 0.004, 0.32, 0.12); this.tone('sine', 220, 90, t, 0.003, 0.18, 0.1); break;
      case 'pop': this.noiseHit('highpass', 2500, 0.7, t, 0.001, 0.4, 0.07); this.tone('triangle', 1700, 2400, t, 0.002, 0.1, 0.08); break;
      case 'hit': this.tone('square', 1320, 0, t, 0.002, 0.08, 0.06); this.tone('square', 1760, 0, t + 0.06, 0.002, 0.08, 0.08); break;
      case 'stun': for (let i = 0; i < 4; i++) this.tone('triangle', 520 + i * 90, 380 + i * 60, t + i * 0.07, 0.004, 0.1, 0.14); break;
      // thundersnow: a crack, then a long low rumble
      case 'thunder': this.noiseHit('lowpass', 900, 0.7, t, 0.005, 0.5, 0.5, null, 300); this.noiseHit('lowpass', 160, 0.9, t + 0.05, 0.2, 0.9, 2.6, null, 60); break;
      case 'token': {
        [0, 4, 7, 11, 12, 16, 19, 23, 24].forEach((n, i) => { this.tone('triangle', 659 * Math.pow(2, n / 12), 0, t + i * 0.06, 0.004, 0.15, 0.5); this.tone('sine', 1318 * Math.pow(2, n / 12), 0, t + i * 0.06 + 0.03, 0.004, 0.06, 0.6); });
        this.noiseHit('highpass', 8000, 0.5, t, 0.02, 0.15, 1.4);
        break;
      }
      default: break;
    }
  },
};

const Music = {
  bpm: 112, step: 0, next: 0, timer: null, intensity: 0, delay: null, bus: null,
  chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
  roots: [45, 41, 48, 43],
  start() {
    const ctx = AudioSys.ctx;
    this.bus = ctx.createGain(); this.bus.gain.value = 1; this.bus.connect(AudioSys.musicBus);
    this.delay = ctx.createDelay(1); this.delay.delayTime.value = (60 / this.bpm) * 0.75;
    const fb = ctx.createGain(); fb.gain.value = 0.32;
    const wet = ctx.createGain(); wet.gain.value = 0.3;
    this.delay.connect(fb); fb.connect(this.delay); this.delay.connect(wet); wet.connect(this.bus);
    this.next = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 25);
  },
  setIntensity(i) { this.intensity = i; },
  schedule() {
    const ctx = AudioSys.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const spb = 60 / this.bpm / 4;
    if (this.next < ctx.currentTime - 0.2) this.next = ctx.currentTime + 0.05;
    while (this.next < ctx.currentTime + 0.12) {
      this.playStep(this.step, this.next, spb);
      this.next += spb;
      this.step = (this.step + 1) % 128;
    }
  },
  mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); },
  playStep(step, t, spb) {
    const bar = Math.floor(step / 16) % 4, s = step % 16, I = this.intensity, chord = this.chords[bar];
    const A = AudioSys, ctx = A.ctx;
    if (s === 0) for (const n of chord) {
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.value = this.mtof(n + 12); o.detune.value = det;
        f.type = 'lowpass'; f.frequency.value = I >= 1 ? 1300 : 900;
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.022, t + 0.35); g.gain.setValueAtTime(0.022, t + spb * 14); g.gain.linearRampToValueAtTime(0.0001, t + spb * 16.5);
        o.connect(f); f.connect(g); g.connect(this.bus); o.start(t); o.stop(t + spb * 17);
      }
    }
    const arp = [0, 1, 2, 1, 2, 0, 1, 2, 0, 2, 1, 0, 1, 2, 0, 2];
    if (I > 0 || s % 2 === 0) {
      const n = chord[arp[s]] + 24 + (s >= 8 && bar % 2 ? 12 : 0);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = this.mtof(n);
      A.env(g, t, 0.004, I > 0 ? 0.05 : 0.035, 0.22);
      o.connect(g); g.connect(this.bus); g.connect(this.delay); o.start(t); o.stop(t + 0.3);
    }
    if (I >= 1) {
      if (s === 0 || s === 7 || s === 8 || (s === 14 && bar === 3)) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
        A.env(g, t, 0.002, 0.75, 0.3); o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + 0.35);
      }
      if (s === 4 || s === 12) { A.noiseHit('bandpass', 1900, 0.9, t, 0.002, 0.26, 0.16, this.bus); A.tone('triangle', 190, 140, t, 0.002, 0.12, 0.08, this.bus); }
      if (s % 2 === 0) A.noiseHit('highpass', 8000, 0.7, t, 0.001, s % 4 === 2 ? 0.06 : 0.035, 0.04, this.bus);
      const bassPat = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0];
      if (bassPat[s]) {
        const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.value = this.mtof(this.roots[bar] + (s === 13 ? 12 : 0));
        f.type = 'lowpass'; f.frequency.value = I >= 2 ? 700 : 420; f.Q.value = 4;
        A.env(g, t, 0.005, I >= 2 ? 0.16 : 0.12, spb * 1.8); o.connect(f); f.connect(g); g.connect(this.bus); o.start(t); o.stop(t + spb * 2.2);
      }
    }
    if (I >= 2) {
      if (s % 2 === 1) A.noiseHit('highpass', 9000, 0.7, t, 0.001, 0.03, 0.03, this.bus);
      if (s % 8 === 6) A.tone('square', this.mtof(chord[0] + 36), this.mtof(chord[0] + 31), t, 0.003, 0.025, 0.12, this.bus);
    }
  },
};
