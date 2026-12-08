// ============================================================
//  Weather: wind gusts, white-outs and thundersnow on top of the
//  sky presets (PRESETS in 20_render.js). Runs every frame.
// ============================================================
const Weather = {
  wind: 0, gust: 0, gustT: 4, gustLen: 0, flash: 0, boltT: 12, thunderT: -1,
  reset() { this.gust = 0; this.gustT = 3 + Math.random() * 4; this.gustLen = 0; this.flash = 0; this.boltT = 8 + Math.random() * 10; this.thunderT = -1; },
  update(dt, playing) {
    const p = preset;
    // gusts: a few seconds of stronger wind and thicker snow every so often
    if (p.gusts) {
      this.gustT -= dt;
      if (this.gustT <= 0 && this.gustLen <= 0) { this.gustLen = 2 + Math.random() * 3; }
      if (this.gustLen > 0) { this.gustLen -= dt; this.gust = approach(this.gust, 1, dt * 1.5); if (this.gustLen <= 0) this.gustT = 5 + Math.random() * 8; }
      else this.gust = approach(this.gust, 0, dt * 0.8);
    } else this.gust = approach(this.gust, 0, dt * 2);
    this.wind = (p.wind || 0) * (0.6 + this.gust * 0.8);
    scene.fog.density = p.fogD * (1 + this.gust * 0.7);
    // thundersnow: a white flash, then thunder rolls in a moment later
    if (p.storm && playing) {
      this.boltT -= dt;
      if (this.boltT <= 0) {
        this.boltT = 10 + Math.random() * 16;
        this.flash = 1; this.thunderT = 0.5 + Math.random() * 1.4;
        UI.flash('fx-flash', 0.35, 0.35);
      }
    }
    if (this.thunderT > 0) { this.thunderT -= dt; if (this.thunderT <= 0) { AudioSys.play('thunder'); Cam.shake(0.12); } }
    this.flash = Math.max(0, this.flash - dt * 3.5);
    const f = this.flash * (0.7 + 0.3 * Math.sin(Game.time * 60));
    hemi.intensity = p.hemiInt * (1 + f * 2.2);
    sky.material.uniforms.uFlash.value = f * 0.6;
    AudioSys.weatherWind((p.wind || 0) * (0.35 + this.gust * 0.65) + (p.snow > 0.9 ? 0.05 : 0));
  },
};
