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
const SHORT_SPIN = { 540: '5', 720: '7', 900: '9', 1080: '10', 1260: '12', 1440: '14', 1620: '16', 1800: '18', 1980: '19', 2160: '21' };
// freeski names: a flip plus a spin is off-axis. Forward = MISTY, backward = RODEO (up to a 540)
// or CORK (720 and up, and every double or triple), so a double backflip with a 1080 is a DOUBLE CORK 10
// With the CORK key held, any spin goes off-axis: CORK (backward) or BIO (forward, with ↑).
function trickName(spinDeg, flips, grab, sw, cork) {
  const nf = Math.abs(flips), front = flips > 0;
  const pre = nf === 2 ? 'DOUBLE ' : nf === 3 ? 'TRIPLE ' : nf > 3 ? 'QUAD ' : '';
  const sp = SHORT_SPIN[spinDeg] || String(spinDeg);
  let name = '';
  if (cork && nf > 0 && spinDeg >= 360) name = pre + (front ? 'BIO ' : 'CORK ') + sp;
  else if (nf === 0) name = spinDeg > 0 ? String(spinDeg) : '';
  else if (spinDeg === 0) name = pre + (front ? 'FRONTFLIP' : 'BACKFLIP');
  else if (spinDeg === 180) name = pre + (front ? 'FRONTFLIP 180' : 'BACKFLIP 180');
  else if (front) name = pre + 'MISTY ' + sp;
  else if (nf === 1 && spinDeg <= 540) name = 'RODEO ' + sp;
  else name = pre + 'CORK ' + sp;
  if (sw && name) name = 'SWITCH ' + name;
  const rg = RIDE_GRAB_NAME[rideKindOf(myEquip())];
  if (grab) name = name ? name + ' ' + (rg || GRAB_NAME)[grab] : rg ? rg[grab] : GRAB_NAME[grab] + ' GRAB';
  return name;
}

const _F = V3(), _A = V3(), _T = V3(), _D = V3(), _prev = V3(), _L = V3(), _V = V3(), _S = V3();
const _UP = new THREE.Vector3(0, 1, 0), _UPT = V3(), _QA = new THREE.Quaternion(), _QY = new THREE.Quaternion();
// turn angle a toward b by at most step (radians)
function turnToward(a, b, step) { return a + clamp(wrapPi(b - a), -step, step); }
// the heading (flat yaw) whose skis point along velocity v on the snow at (x, z): used to spot landings
const _GIL = { h: 0, n: new THREE.Vector3(0, 1, 0) };
// how deep the snow is right here (0 groomed .. 1 bottomless); cliffs, pillows and lips are powder too
function powderAt() { return MAP.powder || 0; }
function planeYaw(x, z, vx, vy, vz) {
  const n = groundInfo(x, z, _GIL).n, vn = vx * n.x + vy * n.y + vz * n.z;
  let dx = vx - n.x * vn, dy = vy - n.y * vn, dz = vz - n.z * vn;
  const l = Math.hypot(dx, dy, dz);
  if (l < 0.3) return Math.atan2(-vx, -vz);
  dx /= l; dy /= l; dz /= l;
  // the flat direction that lies along it on the slope: D - n * (D.y / n.y)
  const k = dy / Math.max(0.05, n.y);
  return Math.atan2(-(dx - n.x * k), -(dz - n.z * k));
}
// turn a rig to face yaw with its "up" easing toward the snow's normal n (null = straight up, in the air)
function alignRigUp(r, up, yaw, n, dt) {
  if (n) _UPT.copy(n); else _UPT.set(0, 1, 0);
  up.lerp(_UPT, 1 - Math.exp(-(n ? 14 : 5) * dt)).normalize();
  _QA.setFromUnitVectors(_UP, up);
  _QY.setFromAxisAngle(_UP, yaw);
  r.root.quaternion.multiplyQuaternions(_QA, _QY);
}
// which way skis with heading h point along a slope with normal n
function skiDirOn(h, n, out) { out.set(-Math.sin(h), 0, -Math.cos(h)); out.addScaledVector(n, -out.dot(n)); return out.normalize(); }
// angle from the way you're moving (v, along the slope) to the skis (t), around the slope normal: + = skis point left
function slipAngle(v, t, n) { _D.crossVectors(v, t); return Math.atan2(_D.dot(n), v.dot(t)); }
const player = {
  rig: null,
  pos: V3(), vel: V3(), heading: 0, speed: 0, state: 'idle', grounded: true,
  input: { x: 0, y: 0, jump: false, grab: false, brake: false, tuck: false, fire: false },
  prevJump: false, jumpCharge: 0, turnRate: 0, prevHeading: 0, pushing: 0,
  // carving: edge = how far the skis are tipped (-1 left .. 1 right), slip = skis vs the way you're going
  edge: 0, slip: 0, skid: 0, skidSide: 1, hockeySide: 1, vyaw: 0, vyawRate: 0, load: 0, prevVy: 0, squash: 0, wobble: 0,
  airT: 0, spin: 0, flip: 0, spinVel: 0, flipVel: 0, grabType: null, grabT: 0, takeoffSwitch: false, flipArmed: true, airMaxH: 0,
  // tricks: throwS/throwF = how hard you threw the spin/flip off the lip, shape = tucked (>1) or opened out (<1)
  throwS: 0, throwF: 0, shapeS: 1, shapeF: 1, tLand: 1, tLandAt: 0, throwDone: false, landYawT: 0,
  upN: new THREE.Vector3(0, 1, 0), drawYaw: 0,   // which way is "up" and which way the drawn skier faces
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
    this.edge = this.slip = this.skid = this.load = this.squash = this.wobble = this.vyawRate = 0; this.prevVy = 0; this.vyaw = this.heading;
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
    const R = curRide(), kind = rideKindOf(myEquip());
    const race = Game.mode === 'race', X = this.rx, spun = race && X.spinT > 0;
    const sm = Admin.speedMul();
    // skis and boards brake with a hockey stop: skis thrown across the hill, edges dug in
    const hockey = brake && !race && (kind === 'skis' || kind === 'snowboard');
    // you roll onto your edges, you don't snap onto them (a tap is a small carve, holding goes all the way)
    const want = spun ? 0 : inp.x;
    const swap = want !== 0 && this.edge !== 0 && Math.sign(want) !== Math.sign(this.edge);
    this.edge = approach(this.edge, want, (swap ? 9 : 6.5 + (1 - sf) * 3) * dt);
    const rate = lerp(2.7, 1.6, sf) * (tuck && !race ? 0.72 : 1) * R.turn;
    let dh = -this.edge * rate * dt;
    // everything below is measured in the plane of the slope (yaw angles get squashed on steep snow)
    _V.copy(this.vel).addScaledVector(n, -this.vel.dot(n));
    const vs = _V.length();
    skiDirOn(this.heading, n, _F);
    const fwd = vs < 1.5 || _V.dot(_F) >= -0.3, axis = fwd ? 1 : -1;
    let slip = vs > 1.5 ? slipAngle(_V, _T.copy(_F).multiplyScalar(axis), n) : 0;
    if (vs > 2.5) {
      if (hockey) {
        // skis thrown almost straight across your path (in the slope plane)
        const side = Math.abs(this.edge) > 0.2 ? -Math.sign(this.edge) : (Math.sign(slip) || this.hockeySide), a = side * 1.42;
        this.hockeySide = side;
        _V.divideScalar(vs); _S.crossVectors(n, _V);
        _T.copy(_V).multiplyScalar(Math.cos(a)).addScaledVector(_S, Math.sin(a));
        this.heading = turnToward(this.heading, Math.atan2(-axis * _T.x, -axis * _T.z), 8 * dt);
        _V.multiplyScalar(vs);
      } else {
        // the skis only twist so far across your path: past that they just skid
        const bMax = (0.34 + 0.16 * (1 - sf)) / clamp(R.grip, 0.55, 1);
        if (dh !== 0) {
          const s1 = slipAngle(_V, skiDirOn(this.heading + dh, n, _T).multiplyScalar(axis), n);
          const grow = Math.abs(s1) - Math.abs(slip);
          if (Math.abs(s1) > bMax && grow > 1e-6) dh *= clamp((bMax - Math.abs(slip)) / grow, 0, 1);
        }
        this.heading += dh;
        slip = slipAngle(_V, skiDirOn(this.heading, n, _T).multiplyScalar(axis), n);
        // after a hockey stop or a sketchy landing the skis come back under you
        if (Math.abs(slip) > bMax) this.heading -= Math.sign(slip) * Math.min(Math.abs(slip) - bMax, (3 + 4 * (1 - sf)) * dt);
      }
      slip = slipAngle(_V, skiDirOn(this.heading, n, _T).multiplyScalar(axis), n);
    } else {
      this.heading += dh * 1.3;
      // stopped and not steering: point the skis down the hill to get going again
      if (!brake && Math.abs(inp.x) < 0.2 && n.y < 0.995) this.heading = turnToward(this.heading, Math.atan2(-n.x, -n.z), 1.6 * dt);
    }
    this.slip = slip;
    _F.set(-Math.sin(this.heading), 0, -Math.cos(this.heading));
    _F.addScaledVector(n, -_F.dot(n)).normalize();
    // the snow holds you to the slope: velocity runs along it (a drift away from it just turns along it).
    // But if the snow falls away much faster than that (a halfpipe coping, a sharp lip), you're airborne.
    const vn = this.vel.dot(n);
    if (vn > 3 || (this.vel.y > 0.6 && pipeLip(this.pos.x, this.pos.z))) { this.takeoff(); return; }
    if (vn < 0) this.vel.addScaledVector(n, -vn);
    else if (vn > 0) { const l0 = this.vel.length(); this.vel.addScaledVector(n, -vn); const l1 = this.vel.length(); if (l1 > 1e-4) this.vel.multiplyScalar(l0 / l1); }
    _A.set(0, -G, 0); _A.addScaledVector(n, -_A.dot(n));
    const N = G * n.y;
    const drag = brake && !hockey;   // sleds, tubes, snowmobiles and races brake by dragging
    // deep powder (MAP.powder): you plough through it, so it's slower, and a skid bogs down fast
    const pw = race ? 0 : powderAt();
    const mu = (drag ? 0.16 : tuck ? 0.032 : 0.045) * (sm > 1 ? 0.6 : 1) + 0.012 * pw;
    if (spd > 0.05) _A.addScaledVector(this.vel, -mu * N / spd);
    const kd = ((drag ? 0.009 : hockey ? 0.006 : tuck ? 0.0016 : 0.0040) + 0.0011 * pw) / (sm * sm * R.speed * R.speed);
    let top = MAX_SPEED * sm * R.speed;
    if (race) top *= 1 + (X.boostT > 0 ? 0.3 : 0) + (X.starT > 0 ? 0.15 : 0);
    _A.addScaledVector(this.vel, -kd * spd);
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
    } else if (tuck && spd < 9 && axis > 0) { _A.addScaledVector(_F, 3.4 * clamp((9 - spd) / 3, 0, 1)); this.pushing = 1; }   // skate: only works slowly
    this.vel.addScaledVector(_A, dt);
    // the edges: snow pushes back across the skis. While it holds, you carve (the turn costs almost
    // no speed). Ask for more than it can hold and the skis slide sideways, scrubbing speed.
    const s2 = this.vel.length();
    this.skid = 0;
    if (s2 > 0.05) {
      _T.copy(_F).multiplyScalar(axis);
      _L.crossVectors(n, _T).normalize();
      const vLat = this.vel.dot(_L), beta = Math.atan2(Math.abs(vLat), Math.abs(this.vel.dot(_T)));
      const hold = N * (2.9 + 1.1 * Math.abs(this.edge)) * R.grip * SETTINGS.edgeGrip * (tuck && !race ? 0.85 : 1) * (race ? 1.5 : 1) * Math.max(1, sm) * (1 - 0.1 * pw);
      const scrub = N * (hockey ? 1.6 : 0.95) * Math.min(1, R.grip + 0.25) * (1 + 0.3 * pw);
      const F = lerp(hold * Math.tanh(beta / 0.07), scrub, smoothstep(0.45, 1.25, beta));
      this.vel.addScaledVector(_L, -Math.sign(vLat) * Math.min(Math.abs(vLat), F * dt));
      if (drag || (hockey && s2 < 3)) { const l = this.vel.length(); if (l > 1e-4) this.vel.multiplyScalar(Math.max(0, l - (drag ? 6.5 : 4) * dt) / l); }
      // BIG AIR: the in-run is groomed for one speed, so the big jump always lands on the landing
      const BA = MAP.bigair;
      if (BA && PROF && !race) {
        const u = (((-this.pos.z) % PROF.len) + PROF.len) % PROF.len, l = this.vel.length();
        if (u > BA.ctrl[0] && u < BA.ctrl[1] && l > 0.5) {
          const tgt = clamp(l, BA.speed[0], BA.speed[1]);
          if (tgt !== l) this.vel.multiplyScalar(approach(l, tgt, (l > tgt ? 8 : 5) * dt) / l);
        }
      }
      const l2 = this.vel.length();
      if (l2 > top) this.vel.multiplyScalar(top / l2);
      this.skid = s2 > 3 ? smoothstep(0.1, 0.55, beta) * clamp(s2 / 12, 0, 1) : 0;
      this.skidSide = vLat > 0 ? 1 : -1;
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
    // legs: bumps that push you up bend the knees, crests that drop away stretch them out
    this.load = damp(this.load, clamp((this.vel.y - this.prevVy) / dt / G, -0.8, 1.6), 9, dt);
    this.prevVy = this.vel.y;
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
    this.throwS = 0; this.throwF = 0; this.shapeS = 1; this.shapeF = 1; this.tLandAt = 0; this.throwDone = false;
    this.corkOn = false; this.corkFront = false; this.corkN = 0; this.spotT = 0;
    this.skid = 0; this.squash = 0;
    this.grabType = null; this.grabT = 0; this.grabDone = null; this.grabUsed = null;
    this.flipArmed = Math.abs(this.input.y) < 0.3;
    const fx = -Math.sin(this.heading), fz = -Math.cos(this.heading);
    this.takeoffSwitch = (this.vel.x * fx + this.vel.z * fz) < 0;
    this.airMaxH = 0;
    this.trackBreak = true;
    // out of a halfpipe: the top of the wall is vertical, so you fly straight up and drop back in
    const pw = pipeWallSide(this.pos.x, this.pos.z);
    if (pw) {
      const t = trailDir(this.s), vl = this.vel.x * t.lx + this.vel.z * t.lz;
      const want = -pw * (0.45 + 0.1 * Math.max(0, this.vel.y));
      this.vel.x += t.lx * (want - vl); this.vel.z += t.lz * (want - vl);
    }
    this.landYawT = Math.atan2(-this.vel.x, -this.vel.z);
  },
  airStep(dt) {
    const inp = this.input;
    this.airT += dt;
    this.vel.y -= G * Admin.gravMul() * dt;
    const spd = this.vel.length();
    this.vel.multiplyScalar(1 - 0.0011 * spd * dt);
    const hl = Math.hypot(this.vel.x, this.vel.z) || 1;
    const rx = -this.vel.z / hl, rz = this.vel.x / hl;
    // nobody can steer in the air: a little body English is all you get
    this.vel.x += rx * inp.x * 0.5 * dt; this.vel.z += rz * inp.x * 0.5 * dt;
    // how long until the snow comes back up (checked about 12 times a second)
    this.tLandAt -= dt;
    if (this.tLandAt <= 0) { this.tLand = this.predictLand(); this.tLandAt = 0.08; } else this.tLand = Math.max(0, this.tLand - dt);
    const race = Game.mode === 'race', rs = curRide().spin;
    // THE THROW: rotation only starts as you leave the lip. Hold a direction to throw a spin or flip,
    // longer = harder. After that it keeps going on its own (you can't start or stop it in the air).
    const win = !race && this.airT > 0.08 && this.airT < 0.55, hang = this.airT + this.tLand;
    const spinIn = race ? 0 : -inp.x, flipIn = race || !this.flipArmed ? 0 : -inp.y;
    if (win && !inp.grab) {
      // nobody spins off a little bump: you need enough hang time to get it round
      // (while you hold GRAB the stick only picks the grab)
      if (Math.abs(spinIn) > 0.25 && hang > 0.6) this.throwS = clamp(this.throwS + Math.sign(spinIn) * dt / 0.4, -1, 1);
      // CORK: hold the cork key while you throw a spin and it goes off-axis. The flip rides on the spin
      // (no separate flip throw); ↑ with it rolls forward instead (a BIO).
      if (inp.cork && !race && Math.abs(spinIn) > 0.25 && hang > 0.75) { this.corkOn = true; this.throwF = 0; }
      if (this.corkOn) { if (flipIn > 0.3) this.corkFront = true; }
      else if (Math.abs(flipIn) > 0.3 && hang > 0.75) this.throwF = clamp(this.throwF + Math.sign(flipIn) * dt / 0.4, -1, 1);
    }
    // a half-hearted throw never gets going: the skier just steadies it
    if (!win && this.airT >= 0.55 && !this.throwDone) {
      this.throwDone = true;
      if (Math.abs(this.throwS) < 0.2) { this.throwS = 0; this.corkOn = false; }
      if (Math.abs(this.throwF) < 0.22) this.throwF = 0;
    }
    const wS = this.throwS * SETTINGS.spinSpeed * rs, wF = this.throwF * SETTINGS.flipSpeed * rs;
    if (!win) {
      // body shape: tuck up to rotate faster, open out to slow down. Your skier spots the landing and
      // picks the shape that lands it clean; holding the spin / flip goes for more, the other way for less.
      // (landYawT: the heading that lines the skis up with the snow you're about to land on)
      const vyaw = this.landYawT;
      this.shapeS = this.spot(this.shapeS, this.spin, wS, Math.PI, wrapPi(vyaw - this.heading), spinIn, 0.4, 0.3, dt);
      if (this._spotT != null) this.spotT = this._spotT;
      if (!this.corkOn) this.shapeF = this.spot(this.shapeF, this.flip, wF, TAU, 0, flipIn, 0.5, 0.5, dt);
      // not spinning: line the skis up with where you're flying (whichever way round is closer)
      if (Math.abs(this.throwS) < 0.05) {
        const fw = Math.abs(wrapPi(vyaw - this.heading)) < Math.PI / 2;
        this.heading = turnToward(this.heading, vyaw + (fw ? 0 : Math.PI), 1.8 * dt);
      }
    }
    this.spinVel = approach(this.spinVel, wS * this.shapeS, (win ? 24 : 10) * dt);
    this.spin += this.spinVel * dt;
    if (this.corkOn) {
      // the off-axis flip is spread over the whole spin: corkN inversions (1 up to a 900, 2 from a 1080,
      // 3 from a 1620), all the way round right as the spin comes round for the landing
      const est = Math.abs(this.spin) + Math.abs(wS) * this.tLand, tgt = Math.max(Math.PI, this.throwDone && this.spotT ? Math.abs(this.spotT) : est);
      // how many inversions follows the spin you're going for, until you're halfway round (then it's set)
      const prog = clamp(Math.abs(this.spin) / tgt, 0, 1);
      if (!this.corkN || prog < 0.5) this.corkN = Math.max(1, Math.floor((tgt * 180 / Math.PI + 20) / 540));
      const goal = (this.corkFront ? 1 : -1) * TAU * this.corkN * prog;
      const f2 = approach(this.flip, goal, 16 * dt);
      this.flipVel = (f2 - this.flip) / dt; this.flip = f2;
    } else {
      this.flipVel = approach(this.flipVel, wF * this.shapeF, (win ? 20 : 9) * dt);
      this.flip += this.flipVel * dt;
    }
    if (this.throwDone) {
      if (!this.throwS) this.spin = approach(this.spin, Math.round(this.spin / Math.PI) * Math.PI, 1.5 * dt);
      if (!this.throwF && !this.corkOn) this.flip = approach(this.flip, Math.round(this.flip / TAU) * TAU, 1.5 * dt);
    }
    if (this.grabType) { this.grabT += dt; this.grabUsed = this.grabType; }
    this.pos.addScaledVector(this.vel, dt);
    const gh = groundH(this.pos.x, this.pos.z);
    this.airMaxH = Math.max(this.airMaxH, this.pos.y - gh);
    if (this.pos.y <= gh) { this.pos.y = gh; this.land(); }
  },
  // seconds until touchdown: fly the jump forward with the same gravity and drag as airStep
  predictLand() {
    let x = this.pos.x, y = this.pos.y, z = this.pos.z, vx = this.vel.x, vy = this.vel.y, vz = this.vel.z;
    const g = G * Admin.gravMul(), h = 0.04;
    let t = h;
    for (; t < 4; t += h) {
      const d = 1 - 0.0011 * Math.hypot(vx, vy, vz) * h;
      vx *= d; vz *= d; vy = vy * d - g * h;
      x += vx * h; y += vy * h; z += vz * h;
      if (y <= groundH(x, z)) break;
    }
    this.landYawT = planeYaw(x, z, vx, vy, vz);
    return Math.min(t, 4);
  },
  // spotting the landing: pick a body shape (1 = normal, more = tucked tight, less = opened out) that
  // brings the rotation round to a landable angle (off + k * period) right as you touch down.
  // Tucking changes a flip more than a spin, so flips get a wider range (open/tuck = how far each way).
  spot(shape, ang, w, period, off, intent, open, tuck, dt) {
    const help = clamp(SETTINGS.landingHelp, 0, 2), lo = 1 - open * help, hi = 1 + tuck * help;
    const tL = this.tLand, aw = Math.abs(w);
    this._spotT = null;
    if (aw < 0.2 || tL < 0.06) return shape;
    const dir = Math.sign(w), a = ang * dir, o = off * dir, reach = aw * tL;
    const kLo = Math.ceil((a + reach * lo - o) / period), kHi = Math.floor((a + reach * hi - o) / period);
    let k = Math.round((a + reach - o) / period);
    if (kLo <= kHi) {
      const want = Math.abs(intent) > 0.25 ? (Math.sign(intent) === dir ? 1 : -1) : 0;
      k = want > 0 ? kHi : want < 0 ? kLo : clamp(k, kLo, kHi);
    }
    this._spotT = (o + k * period) * dir;   // the angle this is aiming to land at
    return approach(shape, clamp((o + k * period - a) / reach, lo, hi), 4 * dt);
  },
  land() {
    groundInfo(this.pos.x, this.pos.z);
    const n = GI.n;
    const vn = this.vel.dot(n), impact = Math.max(0, -vn);
    if (vn < 0) this.vel.addScaledVector(n, -vn);
    const finalYaw = this.heading + this.spin;
    // skis vs the way you're going, measured on the snow you land on (a pipe wall can be nearly vertical)
    _V.copy(this.vel).addScaledVector(n, -this.vel.dot(n));
    const vl = _V.length();
    const yawErr = vl > 0.5 ? Math.acos(clamp(skiDirOn(finalYaw, n, _T).dot(_V) / vl, -1, 1)) : 0;
    const backward = yawErr > Math.PI / 2;
    const alignErr = backward ? Math.PI - yawErr : yawErr;
    const flipErr = Math.abs(wrapPi(this.flip));
    const spinTotal = this.spin, flipTotal = this.flip, cork = !!this.corkOn;
    this.corkOn = false;
    // landing: skis lined up with where you're going (or exactly backwards), body upright, and legs
    // that can soak up the hit (impact = how fast you hit the snow straight on, in m/s)
    // deep powder catches you: it takes about a quarter of the sting out of a landing
    const tol = 0.85 + 0.15 * clamp(SETTINGS.landingHelp, 0, 2), hit = impact / Math.max(0.5, Admin.gravMul()) * (1 - 0.25 * powderAt());
    const result = (flipErr > 0.85 * tol || alignErr > 1.05 * tol || hit > 30) ? 'crash'
      : (alignErr > 0.42 * tol || flipErr > 0.38 * tol || hit > 21) ? 'sketchy' : 'clean';
    const stomp = result === 'clean' && alignErr < 0.14 && flipErr < 0.14 && hit < 13;
    this.heading = wrapPi(finalYaw);
    this.spin = 0; this.flip = 0; this.spinVel = 0; this.flipVel = 0;
    const grab = this.grabUsed;
    this.grabType = null;
    if (result === 'crash') { this.crash('landing'); return; }
    this.state = 'ground'; this.grounded = true;
    if (this.rx.trick) { this.rx.trick = false; this.rx.trickA = 0; Race.onTrickLanded(); }
    this.switchStance = backward;
    // snow friction while your legs take the hit; skis that land crooked skid and scrub the rest
    const sp0 = this.vel.length();
    if (sp0 > 0.1) this.vel.multiplyScalar(Math.max(0, sp0 - impact * 0.08) / sp0 * (result === 'sketchy' ? 0.9 : 1));
    this.edge = 0; this.prevVy = this.vel.y; this.load = 0;
    this.squash = clamp(impact / 14, 0.25, 1);
    if (result === 'sketchy') this.wobble = 1;
    const spinDeg = Math.round(Math.abs(spinTotal) / Math.PI) * 180;
    const flips = Math.round(flipTotal / TAU);
    Game.onLanding({ spinDeg, flips, grab, grabT: this.grabT, airT: this.airT, sw: this.takeoffSwitch, result, impact, height: this.airMaxH, stomp, hard: hit > 21, cork, alignErr, flipErr });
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
    // kinks and rainbows: slide straight on into the next piece
    if (this.railT >= r.len && r.next) { this.railT -= r.len; this.rail = r.next; this.heading = Math.atan2(-r.next.dx, -r.next.dz); }
    else if (this.railT >= r.len) this.exitGrind(false);
  },
  exitGrind(pop) {
    const r = this.rail;
    if (!r) return;
    this.vel.set(r.dx * this.railSpeed, r.dy * this.railSpeed + (pop ? 5.2 : 1.8), r.dz * this.railSpeed);
    const style = this.railStyleChanged ? 'SWITCH-UP' : this.railStartStyle > 0.5 ? 'BOARDSLIDE' : (this.railStyle > 0.5 ? 'LIPSLIDE' : '50-50');
    const name = r.jib != null ? (r.jib ? r.jib + ' ' : '') + style : (r.type === 'box' ? 'BOX ' : '') + style;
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
    this.edge = this.slip = this.skid = this.squash = this.wobble = 0; this.prevVy = 0;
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
      if (seg.boxes && Game.mode !== 'trick') for (const b of seg.boxes) {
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
      // parks with their own smooth snow mesh (Big Air) are drawn right on the real slope
      const vh = MAP.bigair ? this.pos.y : visualH(this.pos.x, this.pos.z) + featureH(this.pos.x, this.pos.z);
      if (Math.abs(vh - this.pos.y) < 0.6) ty = vh;
      // deep powder: boots under the snow when slow, planing on top when fast
      const pw = Game.mode === 'race' ? 0 : powderAt();
      if (pw) ty -= 0.16 * pw * clamp(1.25 - sp / 24, 0.35, 1);
      this.drawY = damp(this.drawY, ty, 30, dt);
      if (Math.abs(this.drawY - ty) > 0.5) this.drawY = ty;
    } else this.drawY = ty;
    r.root.position.set(this.pos.x, this.drawY, this.pos.z);
    const X = this.rx;
    if (X.spinT > 0) X.spinA = (1 - Math.pow(clamp(X.spinT / 1.0, 0, 1), 2)) * 2 * TAU;
    const yaw = this.heading + (st === 'air' ? this.spin : 0) + X.spinA;
    // stand square to the snow (a halfpipe wall, a steep landing); ease back upright in the air
    alignRigUp(r, this.upN, yaw, st === 'ground' ? groundInfo(this.pos.x, this.pos.z, _GIL).n : null, dt);
    this.drawYaw = yaw;
    if (st === 'air' && X.trick) {
      X.trickA = Math.min(TAU, X.trickA + dt * 13);
      r.air.rotation.set(0, 0, X.trickA);
    } else if (st === 'air') {
      // a flip and a spin together go off-axis (corks, rodeos, mistys): tilt the body through the inversion
      const spinMix = clamp(Math.abs(this.spinVel) / SETTINGS.spinSpeed, 0, 1);
      r.air.rotation.set(-this.flip, 0, Math.sin(this.flip) * 0.45 * spinMix * Math.sign(this.spinVel || 1));
    } else if (st === 'crash') {
      r.air.rotation.set(this.tumble.x, this.tumble.y, this.tumble.z);
    } else if (st === 'grind') {
      r.air.rotation.set(0, this.railStyle * Math.PI / 2, 0);
    } else {
      r.air.rotation.set(0, 0, 0);
    }
    // lean into the turn you're really making (the push of the snow), not just where the skis point
    const vyaw = Math.atan2(-this.vel.x, -this.vel.z);
    this.vyawRate = st === 'ground' && sp > 2 ? damp(this.vyawRate, wrapPi(vyaw - this.vyaw) / Math.max(dt, 1e-4), 12, dt) : damp(this.vyawRate, 0, 6, dt);
    this.vyaw = vyaw;
    const leanT = st === 'ground' ? clamp(Math.atan(sp * this.vyawRate / G), -0.95, 0.95) : 0;
    this.squash = Math.max(0, this.squash - dt * 2.6);
    this.wobble = Math.max(0, this.wobble - dt * 1.4);
    const air = st === 'air', tl = air ? this.tLand : 9;
    const P = {
      crouch: st === 'ground' ? (this.jumpCharge > 0 ? 0.5 + this.jumpCharge : 0) : st === 'grind' ? 0.35 : 0,
      tuck: (st === 'ground' && this.input.tuck && !this.pushing) ? (Game.mode === 'race' ? 0.5 : 1) : 0,
      air: air ? clamp(this.airT * 3, 0, 1) : 0,
      grab: air && tl > 0.16 ? this.grabType : null,   // let go of the grab to spot the landing
      lean: leanT,
      brake: st === 'ground' && this.input.brake ? 1 : 0,
      flail: st === 'crash' ? 1 : 0,
      skiYaw: 0,
      push: this.pushing && st === 'ground' ? 1 : 0,
      speed: sp,
      idle: st === 'idle',
      wave: this.wave || 0,
      aim: this.aimT > 0 && st !== 'crash' ? 1 : 0,
      aimYaw: clamp(this.aimYaw, -2.4, 2.4),
      // flips pull the knees in (tighter = faster), opening out slows the rotation, shoulders lead a spin,
      // legs reach for the landing, knees soak up landings and bumps, upper body faces downhill in a skid
      fold: air ? clamp(Math.abs(this.flipVel) / 5, 0, 1) * clamp(0.55 + (this.shapeF - 1) * 1.5, 0.1, 1) + clamp((this.shapeS - 1) * 1.2, 0, 0.3) : 0,
      open: air ? clamp((1 - Math.min(this.shapeS, this.shapeF)) * 2.2, 0, 1) : this.wobble,
      lead: air ? clamp(this.spinVel / 6, -1, 1) : 0,
      reach: air && tl < 0.32 ? 1 - tl / 0.32 : 0,
      absorb: st === 'ground' ? clamp(this.squash + Math.max(0, this.load) * 0.35, 0, 1) : 0,
      twist: st === 'ground' ? clamp(-this.slip * 0.75, -1.2, 1.2) : 0,
      wobble: this.wobble,
    };
    if (this.aimT > 0) this.aimT -= dt;
    poseRig(r, P, dt);
    // blink when invulnerable
    r.root.visible = !(this.invuln > 0 && Math.floor(this.invuln * 12) % 2 === 0);
    // packed snow behind you
    FX.tracks.setKind(rideKindOf(myEquip()));
    if (st === 'ground') {
      FX.tracks.step(this.pos.x, this.pos.z, this.heading, sp, this.input.brake || this.skid > 0.35);
      if (rideKindOf(myEquip()) === 'snowmobile') FX.rooster(this.pos.x, this.drawY, this.pos.z, this.heading, sp, dt);
    } else FX.tracks.cut();
  },
};
