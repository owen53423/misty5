// ============================================================
//  Blasters: auto-aimed shots that stun the Yeti, pop balloons
//  and wipe out other players in a party
// ============================================================
const SHOT_MAX = 64;
const SHOT_SPEED = 150;
const _sq = new THREE.Quaternion(), _sz = new THREE.Vector3(0, 0, 1), _sd = V3(), _sp = V3(), _ss = V3();
const BLAST = {
  shots: [], mesh: null, cd: 0,
  init() {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), mat, SHOT_MAX);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SHOT_MAX * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  },
  reset() { this.shots.length = 0; this.cd = 0; this.mesh.count = 0; },
  look() { return (ITEM[save.equip.blaster] || ITEM.b_mist).look; },
  // ---------- local firing ----------
  tryFire(dt) {
    this.cd -= dt;
    if (!player.input.fire || this.cd > 0 || player.state === 'crash') return;
    this.cd = 1 / Math.max(0.5, SETTINGS.blasterFireRate);
    const L = this.look();
    const fx = -Math.sin(player.heading), fz = -Math.cos(player.heading);
    const o = _sp.set(player.pos.x - fz * 0.25, player.pos.y + 1.3, player.pos.z + fx * 0.25);
    const tgt = this.pickTarget(o, fx, fz);
    if (tgt) _sd.set(tgt.x - o.x, tgt.y - o.y, tgt.z - o.z).normalize();
    else _sd.set(fx, 0.04, fz).normalize();
    o.addScaledVector(_sd, 0.5);
    this.spawn(o, _sd, L, true);
    player.aimT = 0.55;
    player.aimYaw = wrapPi(Math.atan2(-_sd.x, -_sd.z) - player.heading);
    AudioSys.play(L.shot === 'snowball' ? 'snowshot' : 'zap');
    if (typeof Net !== 'undefined') Net.sendFire(o, _sd, L);
  },
  // aim assist: the Yeti first, then other players, then balloons ahead
  pickTarget(o, fx, fz) {
    let best = null, bestScore = 1e9;
    const consider = (x, y, z, maxD, cone, bias) => {
      const dx = x - o.x, dy = y - o.y, dz = z - o.z, d = Math.hypot(dx, dy, dz);
      if (d > maxD || d < 1.5) return;
      const cosA = (dx * fx + dz * fz) / Math.max(0.001, Math.hypot(dx, dz));
      if (cosA < cone) return;
      const sc = d * (2 - cosA) * bias;
      if (sc < bestScore) { bestScore = sc; best = { x, y, z }; }
    };
    // moving targets get a little lead so the shot meets them
    if (yeti.active && yeti.gap < 90) {
      const t = Math.hypot(yeti.pos.x - o.x, yeti.pos.z - o.z) / SHOT_SPEED, td = trailDir(yeti.s), v = yeti.stunT > 0 ? 0 : yeti.v;
      consider(yeti.pos.x + td.fx * v * t, yeti.pos.y + 2.3, yeti.pos.z + td.fz * v * t, 95, -1.1, 0.25);
    }
    if (typeof Net !== 'undefined') for (const pr of Net.peers.values()) if (pr.visible) {
      const t = Math.hypot(pr.rx - o.x, pr.rz - o.z) / SHOT_SPEED;
      consider(pr.rx + (pr.vx || 0) * t, pr.ry + 1.0, pr.rz + (pr.vz || 0) * t, 85, 0.55, 0.6);
    }
    const s = -o.z, k = Math.floor(s / ZONE_LEN);
    for (let kk = k; kk <= k + 1; kk++) {
      const seg = segCache.get(kk);
      if (!seg || !seg.balloons) continue;
      for (const b of seg.balloons) if (!b.popped && b.s > s - 5 && b.s < s + 95) consider(b.x, b.y, b.z, 95, 0.55, 1);
    }
    return best;
  },
  spawn(o, d, L, local) {
    if (this.shots.length >= SHOT_MAX) this.shots.shift();
    const v = d.clone().multiplyScalar(SHOT_SPEED);
    this.shots.push({ p: o.clone(), v, life: 1.0, kind: L.shot || 'bolt', col: hexRGB(L.bolt), local });
  },
  // ---------- per frame ----------
  update(dt) {
    const list = this.shots;
    for (let i = list.length - 1; i >= 0; i--) {
      const sh = list[i];
      sh.life -= dt;
      _ss.copy(sh.p);
      if (sh.kind === 'snowball') sh.v.y -= 9.81 * dt * 0.6;
      sh.p.addScaledVector(sh.v, dt);
      let dead = sh.life <= 0;
      if (!dead && sh.local) dead = this.collide(sh, _ss, sh.p);
      if (!dead && sh.p.y < terrainH(sh.p.x, sh.p.z) + 0.05) { dead = true; this.impact(sh, false); }
      if (dead) { list.splice(i, 1); continue; }
      if (Q.particles > 0.4) FX.sysA.emit(sh.p.x, sh.p.y, sh.p.z, 0, 0, 0, 0.16, sh.kind === 'snowball' ? 0.22 : 0.28, sh.col[0], sh.col[1], sh.col[2], 0.9, 1, 0, 0, -1);
    }
    const m = this.mesh;
    m.count = list.length;
    for (let i = 0; i < list.length; i++) {
      const sh = list[i];
      _sd.copy(sh.v).normalize();
      _sq.setFromUnitVectors(_sz, _sd);
      if (sh.kind === 'snowball') _s.set(0.17, 0.17, 0.17); else _s.set(0.09, 0.09, 0.85);
      _m4.compose(sh.p, _sq, _s);
      m.setMatrixAt(i, _m4);
      m.instanceColor.setXYZ(i, sh.col[0], sh.col[1], sh.col[2]);
    }
    if (list.length) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  },
  collide(sh, a, b) {
    // Yeti
    if (yeti.active && segHitsSphere(a, b, yeti.pos.x, yeti.pos.y + 2.2, yeti.pos.z, 2.4)) { this.impact(sh, true); yeti.stun(); return true; }
    // other players
    if (typeof Net !== 'undefined') {
      for (const [id, pr] of Net.peers) {
        if (!pr.visible || pr.state === 'crash') continue;
        if (segHitsSphere(a, b, pr.rx, pr.ry + 0.95, pr.rz, 1.15)) { this.impact(sh, true); Net.sendHit(id); Game.onPlayerHit(pr); return true; }
      }
    }
    // balloons
    const s = -b.z, k = Math.floor(s / ZONE_LEN);
    for (let kk = k - 1; kk <= k + 1; kk++) {
      const seg = segCache.get(kk);
      if (!seg || !seg.balloons) continue;
      for (const bl of seg.balloons) {
        if (bl.popped || Math.abs(bl.s - s) > 8) continue;
        if (segHitsSphere(a, b, bl.x, bl.y, bl.z, 1.0)) { popBalloon(bl); this.impact(sh, true); Game.onBalloon(bl); return true; }
      }
    }
    return false;
  },
  impact(sh, hit) {
    const p = sh.p, c = sh.col, R = Math.random;
    if (sh.kind === 'confetti' && hit) FX.burst('confetti', p.x, p.y - 1, p.z);
    for (let i = 0; i < (hit ? 16 : 8); i++) {
      const a = R() * TAU, v = 1 + R() * (hit ? 5 : 2.5);
      FX.sysA.emit(p.x, p.y, p.z, Math.cos(a) * v, R() * 3, Math.sin(a) * v, 0.3 + R() * 0.3, 0.2 + R() * 0.2, c[0], c[1], c[2], 1, 1, 2, 1.5, -0.4);
    }
    if (!hit && sh.kind === 'snowball') FX.burst('land', p.x, p.y, p.z, { power: 0.3 });
  },
};
function segHitsSphere(a, b, cx0, cy0, cz0, r) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const l2 = abx * abx + aby * aby + abz * abz || 1e-6;
  let t = ((cx0 - a.x) * abx + (cy0 - a.y) * aby + (cz0 - a.z) * abz) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = a.x + abx * t - cx0, dy = a.y + aby * t - cy0, dz = a.z + abz * t - cz0;
  return dx * dx + dy * dy + dz * dz < r * r;
}
function popBalloon(bl) {
  bl.popped = true;
  hideBalloon(bl);
  FX.burst('confetti', bl.x, bl.y - 1, bl.z);
  AudioSys.play('pop');
}
