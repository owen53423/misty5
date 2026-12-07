// ============================================================
//  Blasters: auto-aimed shots that freeze the Yeti, pop balloons
//  and hit other skiers (party players and Battle bots).
//  How each gun shoots lives in GUNS (game-items.js).
// ============================================================
const SHOT_MAX = 96;
const SHOT_SPEED = 150;
const _sq = new THREE.Quaternion(), _sz = new THREE.Vector3(0, 0, 1), _sd = V3(), _sp = V3(), _ss = V3();
const BLAST = {
  shots: [], mesh: null, cd: 0, startGun: 'pistol', gunKey: 'pistol', ammo: 0, burstLeft: 0, burstT: 0,
  init() {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), mat, SHOT_MAX);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SHOT_MAX * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  },
  reset() {
    this.shots.length = 0; this.cd = 0; this.mesh.count = 0; this.burstLeft = 0;
    const g = Admin.startGun() || this.look().gun;
    this.startGun = GUNS[g] ? g : 'pistol';
    this.gunKey = this.startGun; this.ammo = 0;
  },
  look() { return (ITEM[save.equip.blaster] || ITEM.b_mist).look; },
  gun() { return GUNS[this.gunKey] || GUNS.pistol; },
  // mystery box: a random gun (not the one in your hands) with limited ammo
  giveRandom() {
    const keys = Object.keys(GUNS).filter((k) => GUNS[k].chance > 0 && k !== this.gunKey);
    let total = 0;
    for (const k of keys) total += GUNS[k].chance;
    let r = Math.random() * total, pick = keys[0];
    for (const k of keys) { r -= GUNS[k].chance; if (r <= 0) { pick = k; break; } }
    this.gunKey = pick; this.ammo = GUNS[pick].ammo || 0; this.burstLeft = 0; this.cd = 0;
    return GUNS[pick];
  },
  // ---------- local firing ----------
  tryFire(dt) {
    this.cd -= dt;
    const G = this.gun();
    if (this.burstLeft > 0) {
      this.burstT -= dt;
      if (this.burstT <= 0 && player.state !== 'crash') { this.burstT = 0.07; this.burstLeft--; this.shoot(G, 1); }
      return;
    }
    if (!player.input.fire || this.cd > 0 || player.state === 'crash') return;
    const rate = this.gunKey === 'pistol' ? SETTINGS.blasterFireRate : G.rate;
    this.cd = 1 / Math.max(0.3, rate);
    if (G.burst) { this.burstLeft = G.pellets - 1; this.burstT = 0.07; this.shoot(G, 1); }
    else this.shoot(G, G.pellets);
    if (G.ammo && !Admin.infAmmo()) {
      this.ammo--;
      if (this.ammo <= 0) {
        const back = GUNS[this.startGun].name;
        this.gunKey = this.startGun; this.ammo = 0;
        setTimeout(() => { if (Game.state === 'playing') UI.popup('OUT OF AMMO', 'BACK TO YOUR ' + back, 'info'); }, 300);
      }
    }
  },
  shoot(G, n) {
    const L = this.look();
    const fx = -Math.sin(player.heading), fz = -Math.cos(player.heading);
    const o = _sp.set(player.pos.x - fz * 0.25, player.pos.y + 1.3, player.pos.z + fx * 0.25);
    const tgt = this.pickTarget(o, fx, fz, G);
    if (tgt) _sd.set(tgt.x - o.x, tgt.y - o.y, tgt.z - o.z).normalize();
    else _sd.set(fx, 0.04, fz).normalize();
    o.addScaledVector(_sd, 0.5);
    for (let i = 0; i < n; i++) this.spawn(o, spreadDir(_sd, G.spread), L, true, G, null);
    player.aimT = 0.55;
    player.aimYaw = wrapPi(Math.atan2(-_sd.x, -_sd.z) - player.heading);
    AudioSys.play(L.shot === 'snowball' || G.splash ? 'snowshot' : 'zap');
    Net.sendFire(o, _sd, L, this.gunKey, n);
  },
  // aim assist: the Yeti first, then other skiers, then balloons ahead
  pickTarget(o, fx, fz, G) {
    let best = null, bestScore = 1e9;
    const spd = G.speed || SHOT_SPEED, reach = Math.min(140, spd * (G.life || 1) * 0.9);
    const consider = (x, y, z, maxD, cone, bias) => {
      const dx = x - o.x, dy = y - o.y, dz = z - o.z, d = Math.hypot(dx, dy, dz);
      if (d > Math.min(maxD, reach) || d < 1.5) return;
      const cosA = (dx * fx + dz * fz) / Math.max(0.001, Math.hypot(dx, dz));
      if (cosA < cone) return;
      const sc = d * (2 - cosA) * bias;
      if (sc < bestScore) { bestScore = sc; best = { x, y, z }; }
    };
    // moving targets get a little lead so the shot meets them
    if (yeti.active && yeti.gap < 90) {
      const t = Math.hypot(yeti.pos.x - o.x, yeti.pos.z - o.z) / spd, td = trailDir(yeti.s), v = yeti.stunT > 0 ? 0 : yeti.v;
      consider(yeti.pos.x + td.fx * v * t, yeti.pos.y + 2.3, yeti.pos.z + td.fz * v * t, 95, -1.1, 0.25);
    }
    for (const pr of Net.peers.values()) if (pr.visible && !pr.inv) {
      const t = Math.hypot(pr.rx - o.x, pr.rz - o.z) / spd;
      consider(pr.rx + (pr.vx || 0) * t, pr.ry + 1.0, pr.rz + (pr.vz || 0) * t, 85, 0.5, 0.55);
    }
    for (const b of Bots.list) if (b.state !== 'crash' && b.invuln <= 0) {
      const t = Math.hypot(b.x - o.x, b.z - o.z) / spd;
      consider(b.x + b.vx * t, b.y + 1.0, b.z + b.vz * t, 85, 0.5, 0.55);
    }
    const s = -o.z, k = Math.floor(s / ZONE_LEN);
    for (let kk = k; kk <= k + 1; kk++) {
      const seg = segCache.get(kk);
      if (!seg || !seg.balloons) continue;
      for (const b of seg.balloons) if (!b.popped && b.s > s - 5 && b.s < s + 95) consider(b.x, b.y, b.z, 95, 0.55, 1);
    }
    return best;
  },
  // owner: null = my shot, a bot = that bot's shot, 'remote' = a party player's shot (just for show)
  spawn(o, d, L, local, G, owner) {
    if (this.shots.length >= SHOT_MAX) this.shots.shift();
    G = G || GUNS.pistol;
    this.shots.push({
      p: o.clone(), v: d.clone().multiplyScalar(G.speed || SHOT_SPEED), life: G.life || 1, dmg: G.damage || 1, splash: G.splash || 0,
      kind: G.splash ? 'snowball' : (L.shot || 'bolt'), big: !!G.splash, long: (G.speed || 0) > 250,
      col: hexRGB(L.bolt || '#ffffff'), local, owner: owner || null,
    });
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
      else if (!dead && sh.owner && sh.owner !== 'remote') dead = this.collideBotShot(sh, _ss, sh.p);
      if (!dead && sh.p.y < terrainH(sh.p.x, sh.p.z) + 0.05) { dead = true; this.impact(sh, false, null); }
      if (dead) { list.splice(i, 1); continue; }
      if (Q.particles > 0.4) FX.sysA.emit(sh.p.x, sh.p.y, sh.p.z, 0, 0, 0, 0.16, sh.kind === 'snowball' ? (sh.big ? 0.45 : 0.22) : 0.28, sh.col[0], sh.col[1], sh.col[2], 0.9, 1, 0, 0, -1);
    }
    const m = this.mesh;
    m.count = list.length;
    for (let i = 0; i < list.length; i++) {
      const sh = list[i];
      _sd.copy(sh.v).normalize();
      _sq.setFromUnitVectors(_sz, _sd);
      if (sh.kind === 'snowball') _s.setScalar(sh.big ? 0.42 : 0.17);
      else _s.set(0.09, 0.09, sh.long ? 1.6 : 0.85);
      _m4.compose(sh.p, _sq, _s);
      m.setMatrixAt(i, _m4);
      m.instanceColor.setXYZ(i, sh.col[0], sh.col[1], sh.col[2]);
    }
    if (list.length) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  },
  hitBot(b, dmg) { if (Bots.damage(b, dmg, null)) Game.onElim(b.name, b); else Game.onSkierHit(); },
  hitPeer(id, pr, dmg) { Net.sendHit(id, dmg); Game.onPlayerHit(pr); },
  // my shots: Yeti, party players, bots, balloons
  collide(sh, a, b) {
    if (yeti.active && segHitsSphere(a, b, yeti.pos.x, yeti.pos.y + 2.2, yeti.pos.z, 2.4)) { this.impact(sh, true, yeti); yeti.stun(); return true; }
    for (const [id, pr] of Net.peers) {
      if (!pr.visible || pr.state === 'crash' || pr.inv) continue;
      if (segHitsSphere(a, b, pr.rx, pr.ry + 0.95, pr.rz, 1.15)) { this.impact(sh, true, pr); this.hitPeer(id, pr, sh.dmg); return true; }
    }
    for (const bt of Bots.list) {
      if (bt.state === 'crash' || bt.invuln > 0) continue;
      if (segHitsSphere(a, b, bt.x, bt.y + 0.95, bt.z, 1.15)) { this.impact(sh, true, bt); this.hitBot(bt, sh.dmg); return true; }
    }
    const s = -b.z, k = Math.floor(s / ZONE_LEN);
    for (let kk = k - 1; kk <= k + 1; kk++) {
      const seg = segCache.get(kk);
      if (!seg || !seg.balloons) continue;
      for (const bl of seg.balloons) {
        if (bl.popped || Math.abs(bl.s - s) > 8) continue;
        if (segHitsSphere(a, b, bl.x, bl.y, bl.z, 1.0)) { popBalloon(bl); this.impact(sh, true, bl); Game.onBalloon(bl); return true; }
      }
    }
    return false;
  },
  // a bot's shot can hit you or another bot (never the bot that fired it)
  collideBotShot(sh, a, b) {
    if (Game.state === 'playing' && player.state !== 'crash' && player.invuln <= 0 && segHitsSphere(a, b, player.pos.x, player.pos.y + 0.95, player.pos.z, 1.0)) {
      this.impact(sh, true, player); Game.damagePlayer(sh.dmg, sh.owner.name, null, sh.owner); return true;
    }
    for (const bt of Bots.list) {
      if (bt === sh.owner || bt.state === 'crash' || bt.invuln > 0) continue;
      if (segHitsSphere(a, b, bt.x, bt.y + 0.95, bt.z, 1.1)) { this.impact(sh, true, bt); Bots.damage(bt, sh.dmg, sh.owner); return true; }
    }
    return false;
  },
  impact(sh, hit, direct) {
    const p = sh.p, c = sh.col, R = Math.random;
    if (sh.kind === 'confetti' && hit) FX.burst('confetti', p.x, p.y - 1, p.z);
    for (let i = 0; i < (hit ? 16 : 8); i++) {
      const a = R() * TAU, v = 1 + R() * (hit ? 5 : 2.5);
      FX.sysA.emit(p.x, p.y, p.z, Math.cos(a) * v, R() * 3, Math.sin(a) * v, 0.3 + R() * 0.3, 0.2 + R() * 0.2, c[0], c[1], c[2], 1, 1, 2, 1.5, -0.4);
    }
    if (sh.kind === 'snowball') FX.burst('land', p.x, p.y, p.z, { power: sh.big ? 1.2 : 0.3 });
    if (!sh.splash || !sh.local) return;
    // snow cannon: everything close to the blast takes some damage too
    const r2 = sh.splash * sh.splash, dmg = sh.dmg * 0.6;
    const near = (x, z) => (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z) < r2;
    for (const bt of Bots.list) if (bt !== direct && bt.state !== 'crash' && bt.invuln <= 0 && near(bt.x, bt.z)) this.hitBot(bt, dmg);
    for (const [id, pr] of Net.peers) if (pr !== direct && pr.visible && pr.state !== 'crash' && !pr.inv && near(pr.rx, pr.rz)) this.hitPeer(id, pr, dmg);
    if (yeti.active && direct !== yeti && near(yeti.pos.x, yeti.pos.z)) yeti.stun();
    Cam.shake(0.12);
  },
};
// a copy of direction d, wobbled by a gun's spread
function spreadDir(d, spread) {
  const v = d.clone();
  if (spread) { v.x += (Math.random() - 0.5) * spread * 2; v.y += (Math.random() - 0.5) * spread; v.z += (Math.random() - 0.5) * spread * 2; v.normalize(); }
  return v;
}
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
