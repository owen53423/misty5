// ============================================================
//  Player: carving physics, air tricks, rails, crashes, pickups
// ============================================================
const G = SETTINGS.gravity;
const MAX_SPEED = SETTINGS.topSpeed;
const GRAB_NAME = { safety: 'SAFETY', mute: 'MUTE', tail: 'TAIL', japan: 'JAPAN', indy: 'INDY' };
// grab names on other rides (these are full trick names, no "GRAB" added)
const RIDE_GRAB_NAME = {
  snowboard: { safety: 'MELON', mute: 'METHOD', tail: 'TAIL GRAB', japan: 'JAPAN', indy: 'INDY' },
  snowmobile: { safety: 'NO HANDER', mute: 'SUPERMAN', tail: 'HEEL CLICKER', japan: 'CAN CAN', indy: 'NAC NAC' },
  sled: { safety: 'NO HANDER', mute: 'SUPERMAN', tail: 'STARFISH', japan: 'CAN CAN', indy: 'SIDE SADDLE' },
  tube: { safety: 'NO HANDER', mute: 'SUPERMAN', tail: 'STARFISH', japan: 'CAN CAN', indy: 'SIDE SADDLE' },
};
// what the local player is riding right now
function curRide() { return rideStatsOf(myEquip().ride); }
const SHORT_SPIN = { 540: '5', 720: '7', 900: '9', 1080: '10', 1260: '12', 1440: '14', 1620: '16', 1800: '18' };
function trickName(spinDeg, flips, grab, sw) {
  const nf = Math.abs(flips), front = flips > 0;
  const pre = nf === 2 ? 'DOUBLE ' : nf === 3 ? 'TRIPLE ' : nf > 3 ? 'QUAD ' : '';
  let name = '';
  if (nf === 0) name = spinDeg > 0 ? String(spinDeg) : '';
  else if (spinDeg === 0) name = pre + (front ? 'FRONTFLIP' : 'BACKFLIP');
  else name = pre + (front ? 'MISTY ' : 'CORK ') + (SHORT_SPIN[spinDeg] || String(spinDeg));
  if (sw && name) name = 'SWITCH ' + name;
  const rg = RIDE_GRAB_NAME[rideKindOf(myEquip())];
  if (grab) name = name ? name + ' ' + (rg || GRAB_NAME)[grab] : rg ? rg[grab] : GRAB_NAME[grab] + ' GRAB';
  return name;
}

const _F = V3(), _A = V3(), _T = V3(), _D = V3(), _prev = V3();
const player = {
  rig: null,
  pos: V3(), vel: V3(), heading: 0, speed: 0, state: 'idle', grounded: true,
  input: { x: 0, y: 0, jump: false, grab: false, brake: false, tuck: false, fire: false },
  prevJump: false, jumpCharge: 0, turnRate: 0, prevHeading: 0, pushing: 0,
  airT: 0, spin: 0, flip: 0, spinVel: 0, flipVel: 0, grabType: null, grabT: 0, takeoffSwitch: false, flipArmed: true, airMaxH: 0,
  rail: null, railT: 0, railSpeed: 0, railDist: 0, railStyle: 0, railStyleChanged: false, railStartStyle: 0, sparkAcc: 0,
  crashT: 0, tumbleVel: V3(), tumbleRot: V3(), tumble: V3(), invuln: 0,
  switchStance: false, trackLast: V3(), trackBreak: true, drawY: 0, lastZoneK: -99, aimT: 0, aimYaw: 0, hp: 3,
  // RACE mode: turbo, star power, spin-out and the jump trick
  rx: { boostT: 0, starT: 0, spinT: 0, spinA: 0, trick: false, trickA: 0, fxT: 0 },
  init() {
    this.rig = buildRig();
    scene.add(this.rig.root);
  },
  get s() { return -this.pos.z; },
  reset(s) {
    const t = trailDir(s);
    const x = cx(s), z = -s;
    this.pos.set(x, groundH(x, z), z);
    this.vel.set(0, 0, 0);
    this.heading = Math.atan2(-t.fx, -t.fz);
    this.prevHeading = this.heading;
    this.state = 'ground'; this.grounded = true;
    this.spin = this.flip = this.spinVel = this.flipVel = 0;
    this.jumpCharge = 0; this.invuln = 0; this.switchStance = false; this.aimT = 0; this.hp = SETTINGS.battleHearts;
    this.tumble.set(0, 0, 0);
    this.rail = null;
    this.drawY = this.pos.y;
    Object.assign(this.rx, { boostT: 0, starT: 0, spinT: 0, spinA: 0, trick: false, trickA: 0, fxT: 0 });
    FX.tracks.clear();
  },
  // ---------- per-frame (before substeps) ----------
  frameInput(dt) {
    const inp = this.input;
    inp.tuck = inp.y < -0.3;
    inp.brake = inp.y > 0.3;
    if (this.state === 'ground') {
      if (inp.jump) this.jumpCharge = Math.min(0.6, this.jumpCharge + dt);
      else if (this.prevJump) this.ollie();
      if (!inp.jump) this.jumpCharge = 0;
    } else if (this.state === 'grind') {
      if (inp.jump && !this.prevJump) this.exitGrind(true);
    } else this.jumpCharge = 0;
    if (this.state === 'air' && Game.mode === 'race') {
      // RACE: press HOP high in the air for a trick, land it for a turbo
      if (inp.jump && !this.prevJump && !this.rx.trick && this.pos.y - groundH(this.pos.x, this.pos.z) > 1.4) {
        this.rx.trick = true; this.rx.trickA = 0; AudioSys.play('trick', 0);
      }
    } else if (this.state === 'air') {
      if (!this.flipArmed && Math.abs(inp.y) < 0.3) this.flipArmed = true;
      if (inp.grab && !this.grabType) {
        this.grabType = inp.y < -0.3 ? 'mute' : inp.y > 0.3 ? 'tail' : inp.x < -0.3 ? 'japan' : inp.x > 0.3 ? 'indy' : 'safety';
      }
      if (!inp.grab && this.grabType) { this.grabDone = this.grabType; this.grabType = null; }
    }
    this.prevJump = inp.jump;
  },
  step(dt) {
    if (this.invuln > 0) this.invuln -= dt;
    const X = this.rx;
    if (X.boostT > 0) X.boostT -= dt;
    if (X.starT > 0) X.starT -= dt;
    if (X.spinT > 0) { X.spinT -= dt; if (X.spinT <= 0) X.spinA = 0; }
    _prev.copy(this.pos);
    switch (this.state) {
      case 'ground': this.groundStep(dt); break;
      case 'air': this.airStep(dt); break;
      case 'grind': this.grindStep(dt); break;
      case 'crash': this.crashStep(dt); break;
      default: break;
    }
    if (this.state === 'ground' || this.state === 'air') {
      this.checkCollisions();
      if (this.state !== 'crash') { this.checkRails(); this.checkPickups(); }
    }
    this.speed = this.vel.length();
  },
  groundStep(dt) {
    const inp = this.input;
    groundInfo(this.pos.x, this.pos.z);
    const n = GI.n;
    const spd = this.vel.length(), sf = clamp(spd / 35, 0, 1);
    const tuck = inp.tuck, brake = inp.brake;
    const R = curRide();
    const race = Game.mode === 'race', X = this.rx, spun = race && X.spinT > 0;
    const rate = lerp(2.6, 1.4, sf) * (tuck && !race ? 0.72 : 1) * (brake ? 1.15 : 1) * R.turn;
    this.heading += -(spun ? 0 : inp.x) * rate * dt;
    _F.set(-Math.sin(this.heading), 0, -Math.cos(this.heading));
    _F.addScaledVector(n, -_F.dot(n)).normalize();
    const vn = this.vel.dot(n);
    if (vn < 0) this.vel.addScaledVector(n, -vn);
    _A.set(0, -G, 0); _A.addScaledVector(n, -_A.dot(n));
    const N = G * n.y;
    const sm = Admin.speedMul();
    const mu = (brake ? 0.16 : tuck ? 0.032 : 0.045) * (sm > 1 ? 0.6 : 1);
    if (spd > 0.05) _A.addScaledVector(this.vel, -mu * N / spd);
    const kd = (brake ? 0.009 : tuck ? 0.0016 : 0.0040) / (sm * sm * R.speed * R.speed);
    let top = MAX_SPEED * sm * R.speed;
    if (race) top *= 1 + (X.boostT > 0 ? 0.3 : 0) + (X.starT > 0 ? 0.15 : 0);
    _A.addScaledVector(this.vel, -kd * spd);
    const vf = this.vel.dot(_F);
    const axis = (vf >= -0.3 || spd < 1.5) ? 1 : -1;
    this.switchStance = axis < 0;
    this.pushing = 0;
    if (race) {
      // RACE: GAS (↑) is the throttle, BRAKE (↓) stops you. Turbo and star power push extra.
      if (tuck && !spun) _A.addScaledVector(_F, Math.max(R.engine, 9) * axis * 1.3 * clamp(1 - spd / top, 0, 1));
      if (!spun && (X.boostT > 0 || X.starT > 0)) _A.addScaledVector(_F, (X.boostT > 0 ? 26 : 9) * axis * clamp(1.15 - spd / top, 0, 1));
      if (spun) this.vel.multiplyScalar(Math.max(0, 1 - 1.0 * dt));
    } else if (R.engine) {
      // engine: always pulling, tuck (↑) opens the throttle; it fades out near top speed
      if (!brake) _A.addScaledVector(_F, R.engine * axis * (tuck ? 1.3 : 0.75) * clamp(1 - spd / top, 0, 1));
    } else if (tuck && spd < 9) { _A.addScaledVector(_F, 3.4 * axis); this.pushing = 1; }
    this.vel.addScaledVector(_A, dt);
    const s2 = this.vel.length();
    if (s2 > 0.05) {
      _T.copy(_F).multiplyScalar(axis);
      const ang = Math.acos(clamp(this.vel.dot(_T) / s2, -1, 1));
      const grip = (brake ? 1.5 : 3.4) * lerp(1.15, 0.85, sf) * R.grip;
      const rot = Math.min(ang, grip * dt);
      const t = ang > 1e-5 ? rot / ang : 0;
      _D.copy(this.vel).divideScalar(s2).lerp(_T, t).normalize();
      const side = Math.sin(ang);
      const loss = 0.02 * rot + side * side * (brake ? 2.4 : 1.0) * dt;
      const ns = Math.max(0, s2 * (1 - loss) - (brake ? 6.5 * dt : 0));
      this.vel.copy(_D).multiplyScalar(Math.min(ns, top));
    }
    this.pos.addScaledVector(this.vel, dt);
    const gh = groundH(this.pos.x, this.pos.z);
    if (this.pos.y - gh > 0.28) { this.takeoff(); return; }
    this.pos.y = gh;
    groundInfo(this.pos.x, this.pos.z);
    const sp = this.vel.length(), vn2 = this.vel.dot(GI.n);
    if (vn2 < 0) {
      this.vel.addScaledVector(GI.n, -vn2);
      const l = this.vel.length();
      if (l > 1e-4) this.vel.multiplyScalar((l + (sp - l) * 0.85) / l);
    }
  },
  ollie() {
    groundInfo(this.pos.x, this.pos.z);
    const pop = (4.4 + (this.jumpCharge / 0.6) * 3.4) * SETTINGS.jumpPower * curRide().jump;
    this.vel.addScaledVector(GI.n, pop * 0.55);
    this.vel.y += pop * 0.45;
    this.pos.y += 0.06;
    this.jumpCharge = 0;
    this.takeoff();
    AudioSys.play('jump');
    FX.burst('land', this.pos.x, this.pos.y, this.pos.z, { power: 0.4 });
  },
  takeoff() {
    this.state = 'air'; this.grounded = false;
    this.airT = 0; this.spin = 0; this.flip = 0; this.spinVel = 0; this.flipVel = 0;
    this.grabType = null; this.grabT = 0; this.grabDone = null; this.grabUsed = null;
    this.flipArmed = Math.abs(this.input.y) < 0.3;
    const fx = -Math.sin(this.heading), fz = -Math.cos(this.heading);
    this.takeoffSwitch = (this.vel.x * fx + this.vel.z * fz) < 0;
    this.airMaxH = 0;
    this.trackBreak = true;
  },
  airStep(dt) {
    const inp = this.input;
    this.airT += dt;
    this.vel.y -= G * Admin.gravMul() * dt;
    const spd = this.vel.length();
    this.vel.multiplyScalar(1 - 0.0011 * spd * dt);
    const hl = Math.hypot(this.vel.x, this.vel.z) || 1;
    const rx = -this.vel.z / hl, rz = this.vel.x / hl;
    this.vel.x += rx * inp.x * 1.6 * dt; this.vel.z += rz * inp.x * 1.6 * dt;
    // landing assist: about to touch down -> rotate to the nearest clean landing
    const fx2 = this.pos.x + this.vel.x * 0.22, fz2 = this.pos.z + this.vel.z * 0.22;
    const landing = (this.pos.y + this.vel.y * 0.22 - 0.24) < groundH(fx2, fz2);
    const race = Game.mode === 'race';
    const spinIn = this.airT > 0.16 && !landing && !race ? -inp.x : 0;
    const rs = curRide().spin;
    if (Math.abs(spinIn) > 0.25) this.spinVel = approach(this.spinVel, Math.sign(spinIn) * SETTINGS.spinSpeed * rs, 26 * dt);
    else {
      const k = this.spin / Math.PI, dir = Math.sign(this.spinVel) || 1;
      let tgt = Math.round(k) * Math.PI;
      const next = (dir > 0 ? Math.ceil(k) : Math.floor(k)) * Math.PI;
      if (Math.abs(next - this.spin) < 0.62 * Math.PI) tgt = next;
      const sMax = Math.max(9, SETTINGS.spinSpeed * 1.2);
      this.spinVel = clamp((tgt - this.spin) * (landing ? 12 : 7), -sMax, sMax);
    }
    this.spin += this.spinVel * dt;
    const flipIn = this.flipArmed && this.airT > 0.12 && !landing && !race ? -inp.y : 0;
    if (Math.abs(flipIn) > 0.3) this.flipVel = approach(this.flipVel, Math.sign(flipIn) * SETTINGS.flipSpeed * rs, 24 * dt);
    else {
      const k = this.flip / TAU, dir = Math.sign(this.flipVel) || 1;
      let tgt = Math.round(k) * TAU;
      const next = (dir > 0 ? Math.ceil(k) : Math.floor(k)) * TAU;
      if (Math.abs(next - this.flip) < 0.55 * TAU) tgt = next;
      const fMax = Math.max(8, SETTINGS.flipSpeed * 1.2);
      this.flipVel = clamp((tgt - this.flip) * (landing ? 10 : 5.5), -fMax, fMax);
    }
    this.flip += this.flipVel * dt;
    if (this.grabType) { this.grabT += dt; this.grabUsed = this.grabType; }
    this.pos.addScaledVector(this.vel, dt);
    const gh = groundH(this.pos.x, this.pos.z);
    this.airMaxH = Math.max(this.airMaxH, this.pos.y - gh);
    if (this.pos.y <= gh) { this.pos.y = gh; this.land(); }
  },
  land() {
    groundInfo(this.pos.x, this.pos.z);
    const n = GI.n;
    const vn = this.vel.dot(n), impact = Math.max(0, -vn);
    if (vn < 0) this.vel.addScaledVector(n, -vn);
    const finalYaw = this.heading + this.spin;
    const vyaw = Math.atan2(-this.vel.x, -this.vel.z);
    const yawErr = Math.abs(wrapPi(finalYaw - vyaw));
    const backward = yawErr > Math.PI / 2;
    const alignErr = backward ? Math.PI - yawErr : yawErr;
    const flipErr = Math.abs(wrapPi(this.flip));
    const spinTotal = this.spin, flipTotal = this.flip;
    const result = (flipErr > 1.0 || alignErr > 1.32) ? 'crash' : (alignErr > 0.8 || flipErr > 0.55) ? 'sketchy' : 'clean';
    this.heading = wrapPi(finalYaw);
    this.spin = 0; this.flip = 0; this.spinVel = 0; this.flipVel = 0;
    const grab = this.grabUsed;
    this.grabType = null;
    if (result === 'crash') { this.crash('landing'); return; }
    this.state = 'ground'; this.grounded = true;
    if (this.rx.trick) { this.rx.trick = false; this.rx.trickA = 0; Race.onTrickLanded(); }
    this.switchStance = backward;
    if (result === 'sketchy') this.vel.multiplyScalar(0.82);
    else if (impact > 10) this.vel.multiplyScalar(0.93);
    const spinDeg = Math.round(Math.abs(spinTotal) / Math.PI) * 180;
    const flips = Math.round(flipTotal / TAU);
    Game.onLanding({ spinDeg, flips, grab, grabT: this.grabT, airT: this.airT, sw: this.takeoffSwitch, result, impact, height: this.airMaxH });
    FX.burst('land', this.pos.x, this.pos.y, this.pos.z, { power: clamp(impact / 8, 0.3, 1.6), vx: this.vel.x, vz: this.vel.z });
    AudioSys.play('land', clamp(impact / 9, 0.3, 1.2));
    Cam.shake(clamp(impact / 25, 0.02, 0.35));
  },
  checkRails() {
    if (this.state === 'grind' || !curRide().rails) return;
    const s = this.s, k = Math.floor(s / ZONE_LEN);
    for (let kk = k - 1; kk <= k; kk++) {
      const seg = segCache.get(kk);
      if (!seg) continue;
      for (const r of seg.rails) {
        if (s < r.s - 2 || s > r.sEnd + 2) continue;
        const rx = this.pos.x - r.ax, ry = this.pos.y - r.ay, rz = this.pos.z - r.az;
        const t = rx * r.dx + ry * r.dy + rz * r.dz;
        if (t < -0.4 || t > r.len - 1) continue;
        const px = r.ax + r.dx * t, py = r.ay + r.dy * t, pz = r.az + r.dz * t;
        const lat = Math.hypot(this.pos.x - px, this.pos.z - pz);
        if (lat > r.w + 0.42) continue;
        if (this.pos.y < py - 0.4 || this.pos.y > py + 1.0) continue;
        if (this.vel.y > 4) continue;
        const vh = Math.hypot(this.vel.x, this.vel.z);
        if (vh < 3 || (this.vel.x * r.dx + this.vel.z * r.dz) < 0.55 * vh) continue;
        this.startGrind(r, Math.max(0, t));
        return;
      }
    }
  },
  startGrind(r, t) {
    if (this.state === 'air' && (Math.abs(wrapPi(this.flip)) > 0.9)) return;
    const yawR = Math.atan2(-r.dx, -r.dz);
    const rel = Math.abs(wrapPi(this.heading + this.spin - yawR));
    const sideways = rel > 0.8 && rel < Math.PI - 0.8;
    this.state = 'grind'; this.grounded = false;
    this.rail = r; this.railT = t;
    this.railSpeed = Math.max(6, this.vel.x * r.dx + this.vel.y * r.dy + this.vel.z * r.dz);
    this.railDist = 0;
    this.railStyle = sideways ? 1 : 0; this.railStartStyle = this.railStyle; this.railStyleChanged = false;
    this.heading = yawR; this.spin = 0; this.flip = 0;
    this.trackBreak = true;
    AudioSys.play('land', 0.4);
  },
  grindStep(dt) {
    const r = this.rail, inp = this.input;
    this.railSpeed += (-G * r.dy - 0.6) * dt;
    this.railSpeed = clamp(this.railSpeed, 4, MAX_SPEED * Admin.speedMul());
    this.railT += this.railSpeed * dt; this.railDist += this.railSpeed * dt;
    const top = r.type === 'box' ? 0.02 : 0.06;
    this.pos.set(r.ax + r.dx * this.railT, r.ay + r.dy * this.railT + top, r.az + r.dz * this.railT);
    this.vel.set(r.dx * this.railSpeed, r.dy * this.railSpeed, r.dz * this.railSpeed);
    const want = Math.abs(inp.x) > 0.3 ? 1 : 0;
    const before = this.railStyle > 0.5;
    this.railStyle = damp(this.railStyle, want ? 1 : this.railStartStyle, 10, dt);
    if ((this.railStyle > 0.5) !== before) this.railStyleChanged = true;
    this.heading = Math.atan2(-r.dx, -r.dz);
    this.sparkAcc += dt;
    if (this.sparkAcc > 0.04) { this.sparkAcc = 0; FX.burst('grind', this.pos.x, this.pos.y, this.pos.z); }
    Game.onGrindTick(this.railSpeed * dt);
    if (this.railT >= r.len) this.exitGrind(false);
  },
  exitGrind(pop) {
    const r = this.rail;
    if (!r) return;
    this.vel.set(r.dx * this.railSpeed, r.dy * this.railSpeed + (pop ? 5.2 : 1.8), r.dz * this.railSpeed);
    const style = this.railStyleChanged ? 'SWITCH-UP' : this.railStartStyle > 0.5 ? 'BOARDSLIDE' : (this.railStyle > 0.5 ? 'LIPSLIDE' : '50-50');
    const name = (r.type === 'box' ? 'BOX ' : '') + style;
    Game.onRailDone(name, this.railDist);
    this.rail = null;
    this.pos.y += 0.05;
    this.takeoff();
    if (pop) AudioSys.play('jump');
  },
  crash(reason) {
    if (this.state === 'crash') return;
    this.state = 'crash'; this.grounded = false; this.crashT = 0;
    this.tumbleVel.copy(this.vel).multiplyScalar(reason === 'tree' || reason === 'rock' ? -0.12 : 0.42);
    this.tumbleVel.y = 2.5 + Math.random() * 2.5;
    this.tumbleRot.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 12);
    this.tumble.set(0, 0, 0);
    this.rail = null; this.spin = 0; this.flip = 0; this.grabType = null;
    this.trackBreak = true;
    FX.burst('crash', this.pos.x, this.pos.y, this.pos.z);
    AudioSys.play('crash');
    Cam.shake(0.55);
    Game.onCrash(reason);
  },
  crashStep(dt) {
    this.crashT += dt;
    this.tumbleVel.y -= G * dt;
    this.pos.addScaledVector(this.tumbleVel, dt);
    const gh = groundH(this.pos.x, this.pos.z);
    if (this.pos.y < gh) {
      this.pos.y = gh;
      if (this.tumbleVel.y < 0) this.tumbleVel.y *= -0.32;
      this.tumbleVel.x *= 0.72; this.tumbleVel.z *= 0.72;
      this.tumbleRot.multiplyScalar(0.72);
      if (Math.abs(this.tumbleVel.y) > 1.2) FX.burst('land', this.pos.x, this.pos.y, this.pos.z, { power: 0.5 });
    }
    this.tumble.addScaledVector(this.tumbleRot, dt);
    this.vel.copy(this.tumbleVel);
    if (this.crashT > 1.7 && Game.state === 'playing') this.respawn();
  },
  respawn() {
    let s = this.s, x = this.pos.x;
    // party Battle: come back near the closest player ahead so nobody gets left behind
    if (Game.mode === 'battle') { const cs = Net.catchUpS(s); if (cs > s) { s = cs; x = cx(s); } }
    for (let i = 0; i < 14; i++) {
      let hit = false;
      forNearColliders(x, -s, 3.2, () => { hit = true; return true; });
      const ws = runHW(s);
      if (!hit && Math.abs(x - cx(s)) < ws * 0.95) break;
      s += 3; x = lerp(x, cx(s), 0.35);
    }
    const t = trailDir(s);
    this.pos.set(x, groundH(x, -s), -s);
    this.heading = Math.atan2(-t.fx, -t.fz);
    this.vel.set(t.fx * 8, 0, t.fz * 8);
    this.state = 'ground'; this.grounded = true;
    this.invuln = 1.6;
    this.hp = SETTINGS.battleHearts;
    this.tumble.set(0, 0, 0);
    this.switchStance = false;
    this.drawY = this.pos.y;
  },
  checkCollisions() {
    if (this.invuln > 0) return;
    let hit = null;
    const px = this.pos.x, pz = this.pos.z, py = this.pos.y;
    forNearColliders(px, pz, 0.32, (c) => {
      const base = terrainH(c.x, c.z);
      if (py - base < c.h * 0.85) { hit = c; return true; }
      return false;
    });
    if (hit) this.crash(hit.kind);
  },
  checkPickups() {
    const s = this.s, k = Math.floor(s / ZONE_LEN);
    for (let kk = k - 1; kk <= k; kk++) {
      const seg = segCache.get(kk);
      if (!seg) continue;
      for (const o of seg.orbs) {
        if (o.taken || Math.abs(o.s - s) > 2.5) continue;
        const dx = o.x - this.pos.x, dz = o.z - this.pos.z, dy = o.y - (this.pos.y + 0.9);
        if (dx * dx + dz * dz < (o.token ? 6 : 3.2) && Math.abs(dy) < (o.token ? 3 : 2.3)) {
          o.taken = true; hideOrb(o);
          FX.burst('orb', o.x, o.y, o.z);
          if (o.token) Game.onToken(o); else Game.onOrb();
        }
      }
      if (seg.boxes) for (const b of seg.boxes) {
        if (b.taken || Math.abs(b.s - s) > 3) continue;
        const dx = b.x - this.pos.x, dz = b.z - this.pos.z, dy = b.y - (this.pos.y + 0.9);
        if (dx * dx + dz * dz < (Race.on ? 9 : 5) && Math.abs(dy) < 2.6) { b.taken = true; hideBox(b); FX.burst('trick', b.x, b.y, b.z, { cols: [[0.66, 0.33, 0.97], [0.93, 0.28, 0.6], [1, 0.82, 0.25]] }); Game.onBox(b); }
      }
      for (const r of seg.rings) {
        if (r.passed || Math.abs(r.s - s) > 4) continue;
        const d1 = (this.pos.x - r.x) * r.fx + (this.pos.z - r.z) * r.fz;
        const d0 = (_prev.x - r.x) * r.fx + (_prev.z - r.z) * r.fz;
        if (d0 < 0 && d1 >= 0) {
          const dist = Math.hypot(this.pos.x - r.x, this.pos.y + 0.9 - r.y, this.pos.z - r.z);
          if (dist < r.r + 0.6) {
            r.passed = true;
            if (r.obj) r.obj.visible = false;
            const sp = this.vel.length(), top = MAX_SPEED * Admin.speedMul() * curRide().speed;
            if (sp > 0.1) this.vel.multiplyScalar(Math.max(sp, Math.min(top * (Game.mode === 'race' ? 1.3 : 1), sp + 7)) / sp);
            FX.burst('ring', r.x, r.y, r.z, { r: r.r, lx: r.fz, lz: -r.fx });
            Game.onRing();
          }
        }
      }
    }
  },
  // ---------- visuals ----------
  updateVisual(dt) {
    const r = this.rig;
    const st = this.state;
    const sp = this.vel.length();
    this.turnRate = wrapPi(this.heading - this.prevHeading) / Math.max(dt, 1e-4);
    this.prevHeading = this.heading;
    let ty = this.pos.y;
    if (st === 'ground') {
      const vh = visualH(this.pos.x, this.pos.z) + featureH(this.pos.x, this.pos.z);
      if (Math.abs(vh - this.pos.y) < 0.6) ty = vh;
      this.drawY = damp(this.drawY, ty, 30, dt);
      if (Math.abs(this.drawY - ty) > 0.5) this.drawY = ty;
    } else this.drawY = ty;
    r.root.position.set(this.pos.x, this.drawY, this.pos.z);
    const X = this.rx;
    if (X.spinT > 0) X.spinA = (1 - Math.pow(clamp(X.spinT / 1.0, 0, 1), 2)) * 2 * TAU;
    const yaw = this.heading + (st === 'air' ? this.spin : 0) + X.spinA;
    r.root.rotation.set(0, yaw, 0);
    if (st === 'air' && X.trick) {
      X.trickA = Math.min(TAU, X.trickA + dt * 13);
      r.air.rotation.set(0, 0, X.trickA);
    } else if (st === 'air') {
      const spinMix = clamp(Math.abs(this.spinVel) / SETTINGS.spinSpeed, 0, 1);
      r.air.rotation.set(-this.flip, 0, Math.sin(this.flip) * 0.35 * spinMix);
    } else if (st === 'crash') {
      r.air.rotation.set(this.tumble.x, this.tumble.y, this.tumble.z);
    } else if (st === 'grind') {
      r.air.rotation.set(0, this.railStyle * Math.PI / 2, 0);
    } else {
      r.air.rotation.set(0, 0, 0);
    }
    // ground pitch: align body to slope fore/aft slightly
    const leanT = st === 'ground' ? clamp(Math.atan(sp * this.turnRate / G), -0.75, 0.75) : 0;
    const P = {
      crouch: st === 'ground' ? (this.jumpCharge > 0 ? 0.5 + this.jumpCharge : 0) : st === 'grind' ? 0.35 : 0,
      tuck: (st === 'ground' && this.input.tuck && !this.pushing) ? (Game.mode === 'race' ? 0.5 : 1) : 0,
      air: st === 'air' ? clamp(this.airT * 3, 0, 1) : 0,
      grab: st === 'air' ? this.grabType : null,
      lean: leanT,
      brake: st === 'ground' && this.input.brake ? 1 : 0,
      flail: st === 'crash' ? 1 : 0,
      skiYaw: st === 'ground' && this.input.brake ? 0.55 : 0,
      push: this.pushing && st === 'ground' ? 1 : 0,
      speed: sp,
      idle: st === 'idle',
      wave: this.wave || 0,
      aim: this.aimT > 0 && st !== 'crash' ? 1 : 0,
      aimYaw: clamp(this.aimYaw, -2.4, 2.4),
    };
    if (this.aimT > 0) this.aimT -= dt;
    poseRig(r, P, dt);
    // blink when invulnerable
    r.root.visible = !(this.invuln > 0 && Math.floor(this.invuln * 12) % 2 === 0);
    // packed snow behind you
    FX.tracks.setKind(rideKindOf(myEquip()));
    if (st === 'ground') {
      FX.tracks.step(this.pos.x, this.pos.z, this.heading, sp, this.input.brake);
      if (rideKindOf(myEquip()) === 'snowmobile') FX.rooster(this.pos.x, this.drawY, this.pos.z, this.heading, sp, dt);
    } else FX.tracks.cut();
  },
};
