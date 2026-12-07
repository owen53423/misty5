// ============================================================
//  The Yeti: a shaggy monster that follows your exact line
// ============================================================
function furGeo(r, detail, shag, seed) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = Math.round(x * 300) * 7 + Math.round(y * 300) * 131 + Math.round(z * 300) * 977 + seed;
    const j = 1 + (hash1(k) - 0.35) * shag;
    p.setXYZ(i, x * j, y * j, z * j);
  }
  g.computeVertexNormals();
  return g;
}
const yeti = {
  root: null, parts: {}, active: false, enabled: false, s: 0, v: 0, t: 0, phase: 0, crumbs: [], gap: 999,
  pos: V3(), yaw: 0, stepPhase: 0, roarT: 0, catchT: 0, mode: 'chase',
  build() {
    const fur = new THREE.MeshStandardMaterial({ color: 0xeef4ff, roughness: 1, flatShading: true });
    const fur2 = new THREE.MeshStandardMaterial({ color: 0xc9d9ee, roughness: 1, flatShading: true });
    const skin = new THREE.MeshStandardMaterial({ color: 0x5f86b8, roughness: 0.75 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x170d1f, roughness: 0.6 });
    const ivory = new THREE.MeshStandardMaterial({ color: 0xf1e8d4, roughness: 0.45 });
    const eye = new THREE.MeshBasicMaterial({ color: 0xff5a2a, toneMapped: false });
    const M = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = true; return o; };
    const root = new THREE.Group();
    const body = new THREE.Group(); body.position.y = 1.95; root.add(body);
    const torso = M(furGeo(1, 2, 0.28, 1), fur); torso.scale.set(1.05, 1.25, 0.9); body.add(torso);
    const belly = M(furGeo(0.75, 1, 0.12, 2), fur2); belly.position.set(0, -0.15, -0.42); belly.scale.set(1, 1.15, 0.6); body.add(belly);
    const head = new THREE.Group(); head.position.set(0, 1.25, -0.15); body.add(head);
    head.add(M(furGeo(0.62, 2, 0.3, 3), fur));
    const face = M(new THREE.SphereGeometry(0.42, 16, 12), skin); face.position.set(0, -0.05, -0.36); face.scale.set(1, 0.9, 0.7); head.add(face);
    for (const sd of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), eye); e.position.set(sd * 0.16, 0.08, -0.62); head.add(e);
      const brow = M(new THREE.BoxGeometry(0.22, 0.06, 0.08), dark); brow.position.set(sd * 0.16, 0.2, -0.62); brow.rotation.z = sd * 0.35; head.add(brow);
      const horn = M(new THREE.ConeGeometry(0.1, 0.55, 10), ivory); horn.position.set(sd * 0.42, 0.45, 0); horn.rotation.z = -sd * 0.7; head.add(horn);
    }
    const jaw = new THREE.Group(); jaw.position.set(0, -0.18, -0.5); head.add(jaw);
    const mouth = M(new THREE.SphereGeometry(0.22, 14, 10), dark); mouth.scale.set(1.25, 0.5, 0.5); jaw.add(mouth);
    for (let i = 0; i < 6; i++) { const tth = M(new THREE.ConeGeometry(0.035, 0.1, 6), ivory); tth.position.set(-0.2 + i * 0.08, 0.06, -0.08); tth.rotation.x = Math.PI; jaw.add(tth); }
    const arms = [];
    for (const sd of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(sd * 0.95, 0.65, 0); body.add(sh);
      const up = M(new THREE.CapsuleGeometry(0.34, 0.75, 4, 10), fur); up.position.y = -0.5; sh.add(up);
      const el = new THREE.Group(); el.position.y = -1.0; sh.add(el);
      const fo = M(new THREE.CapsuleGeometry(0.3, 0.6, 4, 10), fur); fo.position.y = -0.42; el.add(fo);
      const hand = M(new THREE.SphereGeometry(0.3, 12, 10), skin); hand.position.y = -0.85; hand.scale.set(1, 0.9, 1.1); el.add(hand);
      for (let i = 0; i < 3; i++) { const cl = M(new THREE.ConeGeometry(0.05, 0.2, 6), ivory); cl.position.set(-0.12 + i * 0.12, -1.1, -0.1); cl.rotation.x = Math.PI + 0.3; el.add(cl); }
      arms.push({ sh, el, sd });
    }
    const legs = [];
    for (const sd of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(sd * 0.48, 0.85, 0); root.add(hip);
      const th = M(new THREE.CapsuleGeometry(0.38, 0.4, 4, 10), fur); th.position.y = -0.35; hip.add(th);
      const foot = M(new THREE.SphereGeometry(0.36, 12, 10), skin); foot.position.set(0, -0.78, -0.12); foot.scale.set(1, 0.45, 1.5); hip.add(foot);
      legs.push({ hip, sd });
    }
    root.scale.setScalar(1.08);
    root.visible = false;
    this.root = root;
    this.parts = { body, head, jaw, arms, legs };
    scene.add(root);
  },
  reset(enabled) {
    this.enabled = enabled; this.active = false; this.crumbs = []; this.gap = 999; this.t = 0; this.mode = 'chase'; this.stunT = 0; this.immuneT = 0;
    this.root.visible = false;
  },
  record(s, x) {
    if (s < 0) return;
    const i = Math.floor(s / 2);
    if (this.crumbs[i] === undefined) this.crumbs[i] = x;
  },
  xAt(s) {
    const i = Math.floor(s / 2), f = s / 2 - i;
    const a = this.crumbs[i], b = this.crumbs[i + 1];
    if (a === undefined) return cx(s);
    if (b === undefined) return a;
    return lerp(a, b, f);
  },
  spawn(skierS) {
    this.active = true; this.s = Math.max(0, skierS - SETTINGS.yetiStartsBehind); this.v = SETTINGS.yetiSpeed; this.t = 0; this.roarT = 1.6;
    this.root.visible = true;
    this.place(0.016);
  },
  // hit by a blaster: frozen for a moment, then immune for a bit so it can't be stun-locked
  stun() {
    if (!this.active || this.mode !== 'chase') return false;
    if (this.immuneT > 0) { AudioSys.play('sketchy'); return false; }
    this.stunT = SETTINGS.yetiStunSeconds; this.immuneT = SETTINGS.yetiStunSeconds + 2.2;
    this.s = Math.max(0, this.s - 8); this.v *= 0.5;
    AudioSys.play('stun');
    FX.burst('roar', this.pos.x, this.pos.y + 1, this.pos.z);
    Game.onYetiStun();
    return true;
  },
  place(dt) {
    const x = this.xAt(this.s), z = -this.s;
    const ahead = this.xAt(this.s + 4);
    this.pos.set(x, groundH(x, z), z);
    const tgtYaw = Math.atan2(-(ahead - x), 4);
    this.yaw = dampAngle(this.yaw, tgtYaw, 6, dt);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  },
  update(dt, sk, skSpeed) {
    if (!this.active) return;
    this.t += dt;
    const skS = -sk.pos.z;
    this.gap = skS - this.s;
    let target = SETTINGS.yetiSpeed + this.t * SETTINGS.yetiSpeedUp;
    if (this.gap > 200) target += (this.gap - 200) * 0.07;
    if (this.gap < 30) target = Math.max(target, skSpeed * 0.9 + 0.5);
    if (this.immuneT > 0) this.immuneT -= dt;
    if (this.stunT > 0) { this.stunT -= dt; this.v = Math.min(this.v, 8); }
    else this.v = approach(this.v, target, 7 * dt);
    if (this.mode === 'chase' && this.stunT <= 0) this.s += this.v * dt;
    this.place(dt);
    // animation
    const P = this.parts;
    const run = this.mode === 'chase' ? 1 : 0;
    this.phase += dt * (this.v * 0.33) * run;
    const sw = Math.sin(this.phase);
    for (const l of P.legs) l.hip.rotation.x = sw * 0.9 * l.sd * run;
    for (const a of P.arms) { a.sh.rotation.x = -sw * 1.0 * a.sd * run + (this.roarT > 0 || this.mode === 'catch' ? -2.6 : 0); a.sh.rotation.z = a.sd * (0.25 + (this.roarT > 0 ? 0.5 : 0)); a.el.rotation.x = -0.5 - Math.abs(sw) * 0.4; }
    P.body.position.y = 1.95 + Math.abs(Math.cos(this.phase)) * 0.25 * run;
    P.body.rotation.x = -0.32 * run;
    P.body.rotation.z = this.stunT > 0 ? Math.sin(this.t * 16) * 0.28 : 0;
    P.head.rotation.y = Math.sin(this.t * 2.3) * 0.15;
    const roaring = this.roarT > 0 || this.mode === 'catch';
    P.jaw.rotation.x = roaring ? 0.45 + Math.sin(this.t * 30) * 0.06 : 0.08 + Math.abs(sw) * 0.08;
    if (this.roarT > 0) this.roarT -= dt;
    // footsteps
    const sp = Math.floor(this.phase / Math.PI);
    if (sp !== this.stepPhase) {
      this.stepPhase = sp;
      if (this.gap < 120) { AudioSys.play('step', clamp(1 - this.gap / 120, 0.1, 1)); if (this.gap < 40) Cam.shake(0.06 * (1 - this.gap / 40)); }
      FX.burst('land', this.pos.x, this.pos.y, this.pos.z, { power: 0.5 });
    }
  },
};
