// ============================================================
//  Player: carving physics, air tricks, rails, crashes, pickups
// ============================================================
const G = SETTINGS.gravity;
const MAX_SPEED = SETTINGS.topSpeed;
const GRAB_NAME = { safety: 'SAFETY', mute: 'MUTE', tail: 'TAIL', japan: 'JAPAN', indy: 'INDY', truck: 'TRUCK DRIVER' };
// grab names on other rides (these are full trick names, no "GRAB" added)
const RIDE_GRAB_NAME = {
  snowboard: { safety: 'MELON', mute: 'METHOD', tail: 'TAIL GRAB', japan: 'JAPAN', indy: 'INDY', truck: 'STALEFISH' },
  snowmobile: { safety: 'NO HANDER', mute: 'SUPERMAN', tail: 'HEEL CLICKER', japan: 'CAN CAN', indy: 'NAC NAC', truck: 'SEAT GRAB' },
  sled: { safety: 'NO HANDER', mute: 'SUPERMAN', tail: 'STARFISH', japan: 'CAN CAN', indy: 'SIDE SADDLE', truck: 'SEAT GRAB' },
  tube: { safety: 'NO HANDER', mute: 'SUPERMAN', tail: 'STARFISH', japan: 'CAN CAN', indy: 'SIDE SADDLE', truck: 'SEAT GRAB' },
};
// what the local player is riding right now
function curRide() { return rideStatsOf(myEquip().ride); }
const SHORT_SPIN = { 540: '5', 720: '7', 900: '9', 1080: '10', 1260: '12', 1440: '14', 1620: '16', 1800: '18', 1980: '19', 2160: '21' };
// freeski names: a flip plus a spin is off-axis. Forward = MISTY, backward = RODEO (up to a 540)
// or CORK (720 and up, and every double or triple), so a double backflip with a 1080 is a DOUBLE CORK 10
// With the CORK key held, any spin goes off-axis: CORK (backward) or BIO (forward, with ↑).
function trickName(spinDeg, flips, grab, sw, cork, tweaked) {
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
  // a grab you tweaked (E / R) says so: TWEAKED MUTE
  const gn = grab ? (tweaked ? 'TWEAKED ' : '') + (rg || GRAB_NAME)[grab] : '';
  if (grab) name = name ? name + ' ' + gn : rg || grab === 'truck' ? gn : gn + ' GRAB';
  return name;
}

const _F = V3(), _A = V3(), _T = V3(), _D = V3(), _prev = V3(), _L = V3(), _V = V3(), _S = V3();
const _UP = new THREE.Vector3(0, 1, 0), _UPT = V3(), _QA = new THREE.Quaternion(), _QY = new THREE.Quaternion();
// turn angle a toward b by at most step (radians)
function turnToward(a, b, step) { return a + clamp(wrapPi(b - a), -step, step); }
// the heading (flat yaw) whose skis point along velocity v on the snow at (x, z): used to spot landings
const _GIL = { h: 0, n: new THREE.Vector3(0, 1, 0) };
// butter: how fast the skis pivot on the snow at full ← → (rad/s)
const BUTTER_RATE = 3.8;
// let go of a spin or flip and it slows down by A + B × speed (rad/s²); spinStopDist = how far it still turns
const SPIN_STOP_A = 6, SPIN_STOP_B = 5, FLIP_STOP_A = 6, FLIP_STOP_B = 5;
function spinStopDist(v) { return v > 0 ? (v - (SPIN_STOP_A / SPIN_STOP_B) * Math.log(1 + SPIN_STOP_B * v / SPIN_STOP_A)) / SPIN_STOP_B : 0; }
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
  // tricks: shape = tucked (>1) or opened out (<1); carry = spin you take off with; windUp = pre-wound pop
  shapeS: 1, shapeF: 1, tLand: 1, tLandAt: 0, landYawT: 0, carry: null, windUp: 0, grabGeneric: false,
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
    if (this.ragdoll) { Ragdoll.stop(); this.ragdoll = false; }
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
      // a grab key (Shredsauce keys) picks its own grab and hand; the classic GRAB button uses the direction
      if (inp.grabKey && (inp.grabKey !== this.grabType || inp.grabHand !== this.grabHand)) {
        this.grabType = inp.grabKey; this.grabHand = inp.grabHand; this.grabGeneric = false;
      } else if (inp.grab && !this.grabType) {
        this.grabType = inp.y < -0.3 ? 'mute' : inp.y > 0.3 ? 'tail' : inp.x < -0.3 ? 'japan' : inp.x > 0.3 ? 'indy' : 'safety';
        this.grabHand = this.grabType === 'japan' ? -1 : 1; this.grabGeneric = true;
      }
      // tweak: hold E or R with a grab to push it further
      this.grabTweak = approach(this.grabTweak || 0, this.grabType && inp.tweak ? 1 : 0, 5 * dt);
      if (this.grabTweak > 0.6) this.grabTweaked = true;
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
    const R = curRide(), kind = rideKindOf(myEquip());
    const race = Game.mode === 'race', X = this.rx, spun = race && X.spinT > 0;
    // BUTTER (N, or GRAB on a phone): rock onto the noses (↑ or nothing) or the tails (↓); the skis pivot flat
    // on the snow and ← → spins them round under you. Let go and they slide back in line (forwards or switch).
    const butter = !!inp.butter && !race && (kind === 'skis' || kind === 'snowboard');
    if (!butter && this.butterOn) this.endButter();
    const tuck = inp.tuck && !butter, brake = inp.brake && !butter;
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
    if (butter) {
      if (!this.butterOn) { this.butterOn = true; this.butterRot = 0; }
      this.butterNose = !(inp.y > 0.3);
      this.butterRate = -inp.x * BUTTER_RATE;
      this.edge = approach(this.edge, 0, 8 * dt);
      this.heading += this.butterRate * dt; this.butterRot += this.butterRate * dt;
      slip = vs > 1.5 ? slipAngle(_V, skiDirOn(this.heading, n, _T).multiplyScalar(axis), n) : 0;
    } else if (vs > 2.5) {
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
      // buttering, the skis are flat and pivoting: almost no edge hold, and they slide sideways easily
      const hold = N * (2.9 + 1.1 * Math.abs(this.edge)) * R.grip * SETTINGS.edgeGrip * (tuck && !race ? 0.85 : 1) * (race ? 1.5 : 1) * Math.max(1, sm) * (1 - 0.1 * pw) * (butter ? 0.1 : 1);
      const scrub = N * (hockey ? 1.6 : 0.95) * Math.min(1, R.grip + 0.25) * (1 + 0.3 * pw) * (butter ? 0.5 : 1);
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
    // pre-wind: holding ← or → as you pop starts the spin for you
    if (Math.abs(this.input.x) > 0.4 && Game.mode !== 'race') this.windUp = -Math.sign(this.input.x) * SETTINGS.spinSpeed * curRide().spin * 0.55;
    this.vel.addScaledVector(GI.n, pop * 0.55);
    this.vel.y += pop * 0.45;
    this.pos.y += 0.06;
    this.jumpCharge = 0;
    this.takeoff();
    AudioSys.play('jump');
    FX.burst('land', this.pos.x, this.pos.y, this.pos.z, { power: 0.4 });
  },
  // a butter you let go of on the snow: half turns and more count as a trick
  endButter() {
    const deg = Math.round(Math.abs(this.butterRot || 0) / Math.PI) * 180;
    this.butterOn = false; this.butterRate = 0; this.butterRot = 0;
    if (deg >= 180 && this.state === 'ground') Game.onButter(deg, this.butterNose);
  },
  takeoff() {
    this.state = 'air'; this.grounded = false;
    this.airT = 0; this.spin = 0; this.flip = 0; this.spinVel = 0; this.flipVel = 0;
    this.shapeS = 1; this.shapeF = 1; this.tLandAt = 0;
    this.corkOn = false; this.corkFront = false; this.corkN = 0;
    // rotation you take off with: a carve (how fast you're turning), a butter, or a pre-wound pop
    this.carry = this.butterOn ? this.butterRate : Math.abs(this.turnRate) > 0.6 ? clamp(this.turnRate * 0.55, -2.6, 2.6) : 0;
    if (this.windUp) { this.carry = this.windUp; this.windUp = 0; }
    this.butterOn = false; this.butterRot = 0;   // a butter into the lip turns into the spin
    this.skid = 0; this.squash = 0;
    this.grabType = null; this.grabT = 0; this.grabDone = null; this.grabUsed = null; this.grabTweak = 0; this.grabTweaked = false; this.grabHand = 1; this.grabGeneric = false;
    this.flipArmed = Math.abs(this.input.y) < 0.3; this.spinArmed = Math.abs(this.input.x) < 0.25;
    const fx = -Math.sin(this.heading), fz = -Math.cos(this.heading);
    this.takeoffSwitch = (this.vel.x * fx + this.vel.z * fz) < 0;
    this.airMaxH = 0;
    this.trackBreak = true;
    // out of a halfpipe: the top of the wall is vertical, so you fly straight up and drop back in
    const pw = pipeWallSide(this.pos.x, this.pos.z);
    this.pipeAir = !!pw;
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
    const race = Game.mode === 'race', rs = curRide().spin, hang = this.airT + this.tLand;
    // AIR CONTROL (like Shredsauce): hold ← → to spin and ↑ ↓ to flip, any time in the air. Holding winds
    // the rotation up, letting go lets it slow to a stop, pushing the other way stops it sooner. A spin you
    // carry off the lip (carving, buttering or a pre-wound pop) keeps going. Little bumps never spin you.
    const spinIn = race ? 0 : -inp.x, flipIn = race || !this.flipArmed ? 0 : -inp.y;
    const sMax = SETTINGS.spinSpeed * rs * 1.3, fMax = SETTINGS.flipSpeed * rs * 1.25;
    // steering as you go over a roller doesn't spin you: a key you were already holding only counts on a
    // real jump (over a second of air); let go and press again and it spins you on anything over 0.7 s
    if (!this.spinArmed && Math.abs(inp.x) < 0.25) this.spinArmed = true;
    const canSpin = !race && this.airT > 0.06 && hang > 0.7 && (this.spinArmed || hang > 1.0), canFlip = !race && this.airT > 0.06 && hang > 0.7;
    if (this.carry !== null && this.airT > 0.02) { if (hang > 0.55) this.spinVel = clamp(this.carry, -sMax, sMax); this.carry = null; }
    // with the classic GRAB button the stick picks the grab, so it doesn't spin you while you hold it
    const holdS = canSpin && Math.abs(spinIn) > 0.25 && !(inp.grab && this.grabGeneric);
    if (holdS) {
      const d = Math.sign(spinIn), acc = sMax / 0.25 * (d * this.spinVel < 0 ? 2.4 : 1);
      this.spinVel = clamp(this.spinVel + d * acc * Math.min(1, Math.abs(spinIn) * 1.3) * dt, -sMax, sMax);
    } else this.spinVel = approach(this.spinVel, 0, (SPIN_STOP_A + SPIN_STOP_B * Math.abs(this.spinVel)) * dt);
    // CORK: hold the cork key while you're spinning and the spin goes off-axis: the flip rides on it
    // (1 inversion up to a 900, 2 from a 1080, 3 from a 1620); ↑ with it rolls forward instead (a BIO)
    if (inp.cork && canFlip && Math.abs(this.spinVel) > 2) this.corkOn = true;
    const holdF = canFlip && !this.corkOn && Math.abs(flipIn) > 0.3 && !(inp.grab && this.grabGeneric);
    if (this.corkOn && flipIn > 0.3) this.corkFront = true;
    // where the spin would stop if you let go now, moved to the nearest angle that lands
    const off = wrapPi(this.landYawT - this.heading), dS = Math.sign(this.spinVel || this.spin || 1);
    const sStop = this.spin + dS * spinStopDist(Math.abs(this.spinVel));
    const sLand = off + Math.round((sStop - off) / Math.PI) * Math.PI;
    if (this.corkOn) {
      const tgt = Math.max(Math.PI, Math.abs(sLand)), prog = clamp(Math.abs(this.spin) / tgt, 0, 1);
      // how many inversions follows the spin you're going for: it can grow while you keep winding it up,
      // and it's set once you let go and you're halfway round
      const nWant = Math.max(1, Math.floor((tgt * 180 / Math.PI + 20) / 540));
      if (holdS) this.corkN = Math.max(this.corkN, nWant); else if (!this.corkN || prog < 0.5) this.corkN = nWant;
      const f2 = approach(this.flip, (this.corkFront ? 1 : -1) * TAU * this.corkN * prog, 16 * dt);
      this.flipVel = (f2 - this.flip) / dt; this.flip = f2;
    } else {
      if (holdF) {
        const d = Math.sign(flipIn), acc = fMax / 0.3 * (d * this.flipVel < 0 ? 2.2 : 1);
        this.flipVel = clamp(this.flipVel + d * acc * dt, -fMax, fMax);
      } else this.flipVel = approach(this.flipVel, 0, (FLIP_STOP_A + FLIP_STOP_B * Math.abs(this.flipVel)) * dt);
      this.flip += this.flipVel * dt;
    }
    this.spin += this.spinVel * dt;
    // body language: tucked while you wind it up, opened out while it slows down
    this.shapeS = holdS ? 1.2 : Math.abs(this.spinVel) > 0.6 ? 0.75 : 1;
    this.shapeF = holdF || this.corkOn ? 1.25 : Math.abs(this.flipVel) > 0.6 ? 0.7 : 1;
    // not spinning and nearly straight: the skis drift round to line up with where you're flying
    // (forwards or switch, whichever is closer). Way off and they stay way off.
    if (!holdS && Math.abs(this.spinVel) < 0.4 && !race) {
      const e = wrapPi(this.landYawT - this.heading - this.spin), fw = Math.abs(e) < Math.PI / 2, e2 = fw ? e : wrapPi(e + Math.PI);
      // (out of a halfpipe wall you always turn back in: the drift works all the way round there)
      if (Math.abs(e2) < 1.0 || this.pipeAir) this.heading = turnToward(this.heading, this.heading + e2, (this.pipeAir ? 2.4 : 0.9) * dt);
    }
    // A LITTLE HELP: right before touchdown, a spin or flip that's nearly lined up gets eased the rest of
    // the way (landingHelp in game-settings.js: 0 = none, 1 = a little, 2 = lots)
    const help = clamp(SETTINGS.landingHelp, 0, 2);
    if (help > 0 && !race && this.tLand < 0.3 && hang > 0.5) {
      const T = Math.max(this.tLand, 0.05);
      if (!holdS) {
        const end = this.spin + this.spinVel * T, k = Math.round((end - off) / Math.PI), err = off + k * Math.PI - end;
        if (Math.abs(err) < 0.7 * help) this.spinVel = approach(this.spinVel, clamp((off + k * Math.PI - this.spin) / T, -sMax, sMax), 28 * help * dt);
      }
      if (!holdF && !this.corkOn) {
        const end = this.flip + this.flipVel * T, k = Math.round(end / TAU), err = k * TAU - end;
        if (Math.abs(err) < 0.75 * help) this.flipVel = approach(this.flipVel, clamp((k * TAU - this.flip) / T, -fMax, fMax), 28 * help * dt);
      }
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
    Game.onLanding({ spinDeg, flips, grab, grabT: this.grabT, airT: this.airT, sw: this.takeoffSwitch, result, impact, height: this.airMaxH, stomp, hard: hit > 21, cork, alignErr, flipErr, tweaked: !!this.grabTweaked && !!grab });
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
    this.railStyle = sideways ? 1 : 0; this.railStartStyle = this.railStyle; this.railStyleChanged = false; this.pressT = 0; this.railPress = 0;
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
    // PRESS (N, or GRAB on a phone): ↑ or nothing = nose press, ↓ = tail press
    const pr = inp.butter ? (inp.y > 0.3 ? -1 : 1) : 0;
    this.railPress = approach(this.railPress || 0, pr, 6 * dt);
    if (Math.abs(this.railPress) > 0.6) { this.pressT += dt; this.pressNose = this.railPress > 0; }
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
    let style = this.railStyleChanged ? 'SWITCH-UP' : this.railStartStyle > 0.5 ? 'BOARDSLIDE' : (this.railStyle > 0.5 ? 'LIPSLIDE' : '50-50');
    // pressed for most of the slide: it's a press
    if (this.pressT > 0.5 * this.railDist / Math.max(4, this.railSpeed)) style = (this.pressNose ? 'NOSE PRESS' : 'TAIL PRESS') + (style === '50-50' ? '' : ' ' + style);
    this.railPress = 0; this.pressT = 0;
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
    // RAGDOLL on skis: the body keeps most of its speed (it bounces back off a tree), tumbling the way
    // you were already turning, and the Yeti throws you up in the air
    const kind = rideKindOf(myEquip());
    this.ragdoll = kind === 'skis' && Game.mode !== 'race';
    if (this.ragdoll) {
      const hard = reason === 'tree' || reason === 'rock';
      _V.copy(this.vel).multiplyScalar(hard ? -0.15 : reason === 'yeti' ? 0.05 : 0.8);
      _V.y += reason === 'yeti' ? 6.5 : hard ? 1.6 : 1.0;
      _S.set((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 5);
      Ragdoll.start(this.rig, _V, _S);
    }
    this.rail = null; this.spin = 0; this.flip = 0; this.grabType = null; this.butterOn = false; this.butterRot = 0;
    this.trackBreak = true;
    FX.burst('crash', this.pos.x, this.pos.y, this.pos.z);
    AudioSys.play('crash');
    Cam.shake(0.55);
    Game.onCrash(reason);
  },
  crashStep(dt) {
    this.crashT += dt;
    if (this.ragdoll) {
      Ragdoll.step(dt);
      const P = Ragdoll.p[0], Q = Ragdoll.q[0];
      this.pos.set(P.x, groundH(P.x, P.z), P.z);
      this.vel.set(P.x - Q.x, P.y - Q.y, P.z - Q.z).multiplyScalar(120);
      if (Ragdoll.hit > 5) { FX.burst('land', P.x, P.y - 0.3, P.z, { power: clamp(Ragdoll.hit / 10, 0.3, 1) }); if (Ragdoll.hit > 8) AudioSys.play('land', clamp(Ragdoll.hit / 14, 0.3, 1)); }
      // back on your feet once you've come to a stop (or after a few seconds)
      if ((this.crashT > 2.8 || (this.crashT > 1.5 && Ragdoll.speed < 2.2)) && Game.state === 'playing') this.respawn();
      return;
    }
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
    if (this.ragdoll) { Ragdoll.stop(); this.ragdoll = false; }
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
    if (st === 'crash' && this.ragdoll) {
      // RAGDOLL: the bones follow the simulated body (see 52_ragdoll.js); others get a tumble around the hips
      Ragdoll.apply(r);
      this.drawY = Ragdoll.p[0].y - 0.95; this.drawYaw = this.heading;
      this.netAir = Ragdoll.netPose(this.heading);
      r.root.visible = true;
      FX.tracks.cut();
      return;
    }
    this.netAir = null;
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
      // nose / tail press: lean along the skis (yaw first, so it works in a boardslide too)
      r.air.rotation.order = 'YXZ';
      r.air.rotation.set(-this.railPress * 0.3, this.railStyle * Math.PI / 2, 0);
    } else {
      r.air.rotation.set(0, 0, 0);
    }
    if (st !== 'grind') r.air.rotation.order = 'XYZ';
    // butter: rock onto the tips (or the tails) and keep that end on the snow
    this.butterPitch = damp(this.butterPitch || 0, st === 'ground' && this.butterOn ? (this.butterNose ? 0.3 : -0.28) : 0, 12, dt);
    if (st === 'ground' && Math.abs(this.butterPitch) > 0.003) {
      const ph = -this.butterPitch, tipZ = this.butterPitch > 0 ? -0.85 : 0.75, vy = 0.02 - 0.95, c = Math.cos(ph), sn = Math.sin(ph);
      r.air.rotation.set(ph, 0, 0);
      r.air.position.set(0, 0.95 + vy - (vy * c - tipZ * sn), tipZ - (vy * sn + tipZ * c));
    } else r.air.position.set(0, 0.95, 0);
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
      grabHand: this.grabHand || 1, grabTweak: air && tl > 0.16 ? this.grabTweak || 0 : 0,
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
