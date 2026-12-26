// ===================== Ragdoll crashes =====================
// When you bail on skis your skier goes limp. 19 points (pelvis, chest, head, shoulders, elbows, hands,
// hips, knees, ankles and both ends of each ski) are joined by sticks and moved with Verlet physics:
// gravity, snow that pushes back with friction, and the sticks keep the body in one piece. Every frame
// the skier's bones are turned to match the points. Other players and replays see a simpler tumble.
const RAG_N = 19;
const RAG_RAD = [0.13, 0.12, 0.12, 0.07, 0.07, 0.05, 0.05, 0.05, 0.05, 0.08, 0.08, 0.06, 0.06, 0.06, 0.06, 0.03, 0.03, 0.03, 0.03];
// snow friction for each point (ski ends slide, the body grips)
const RAG_MU = [0.5, 0.5, 0.45, 0.45, 0.45, 0.4, 0.4, 0.4, 0.4, 0.45, 0.45, 0.4, 0.4, 0.3, 0.3, 0.12, 0.12, 0.12, 0.12];
const RAG_TORSO = [0, 1, 3, 4, 9, 10];
const _rq = new THREE.Quaternion(), _rq2 = new THREE.Quaternion(), _rm = new THREE.Matrix4();
const _ra = new THREE.Vector3(), _rb = new THREE.Vector3(), _rc2 = new THREE.Vector3(), _rd = new THREE.Vector3(), _DOWN = new THREE.Vector3(0, -1, 0);

const Ragdoll = {
  on: false, t: 0, p: null, q: null, sticks: [], mins: [], qPelvis: new THREE.Quaternion(), qSpine: new THREE.Quaternion(),
  speed: 0, hit: 0, euler: new THREE.Euler(),
  // read the joints off the skier as it is right now, give them the crash's velocity plus a tumble
  start(rig, vel, spin) {
    rig.root.updateMatrixWorld(true);
    const W = (o, x, y, z) => new THREE.Vector3(x || 0, y || 0, z || 0).applyMatrix4(o.matrixWorld);
    const L = rig.arms[0], R = rig.arms[1], LL = rig.legs[0], RL = rig.legs[1];
    const pts = [W(rig.pelvis), W(rig.neck), W(rig.head, 0, 0.1, 0), W(L.sh), W(R.sh), W(L.el), W(R.el), W(L.hand), W(R.hand),
      W(LL.hip), W(RL.hip), W(LL.knee), W(RL.knee), W(LL.ankle), W(RL.ankle),
      W(LL.ski, 0, 0, -0.87), W(LL.ski, 0, 0, 0.87), W(RL.ski, 0, 0, -0.87), W(RL.ski, 0, 0, 0.87)];
    // nothing starts inside the snow
    for (let i = 0; i < RAG_N; i++) { const g = groundH(pts[i].x, pts[i].z) + RAG_RAD[i]; if (pts[i].y < g) pts[i].y = g; }
    this.p = pts;
    const h = 1 / 120, c = pts[0];
    this.q = pts.map((v) => {
      // velocity of each point = the body's velocity + the tumble (spin × arm from the pelvis)
      _ra.subVectors(v, c); _rb.crossVectors(spin, _ra).add(vel);
      return v.clone().addScaledVector(_rb, -h);
    });
    const d = (a, b) => pts[a].distanceTo(pts[b]);
    this.sticks = [];
    for (let i = 0; i < RAG_TORSO.length; i++) for (let j = i + 1; j < RAG_TORSO.length; j++) this.sticks.push([RAG_TORSO[i], RAG_TORSO[j], d(RAG_TORSO[i], RAG_TORSO[j])]);
    for (const [a, b] of [[2, 1], [2, 3], [2, 4], [3, 5], [5, 7], [4, 6], [6, 8], [9, 11], [11, 13], [10, 12], [12, 14],
      [15, 16], [13, 15], [13, 16], [11, 15], [11, 16], [17, 18], [14, 17], [14, 18], [12, 17], [12, 18]]) this.sticks.push([a, b, d(a, b)]);
    // elbows and knees can't fold right up
    this.mins = [[3, 7, 0.2], [4, 8, 0.2], [9, 13, 0.36], [10, 14, 0.36]];
    this.on = true; this.t = 0; this.hit = 0;
  },
  stop() { this.on = false; },
  step(dt) {
    if (!this.on) return;
    this.t += dt;
    const n = Math.max(1, Math.round(dt * 120)), h = dt / n, P = this.p, Q = this.q, g = G * Admin.gravMul();
    this.hit = 0;
    for (let s = 0; s < n; s++) {
      for (let i = 0; i < RAG_N; i++) {
        const p = P[i], q = Q[i];
        const vx = (p.x - q.x) * 0.999, vy = (p.y - q.y) * 0.999, vz = (p.z - q.z) * 0.999;
        q.copy(p);
        p.x += vx; p.y += vy - g * h * h; p.z += vz;
      }
      for (let it = 0; it < 6; it++) {
        for (const [a, b, len] of this.sticks) this.fix(P[a], P[b], len, false);
        for (const [a, b, len] of this.mins) this.fix(P[a], P[b], len, true);
      }
      // the snow: push points back out, and friction slows anything sliding on it
      for (let i = 0; i < RAG_N; i++) {
        const p = P[i], q = Q[i], gh = groundH(p.x, p.z) + RAG_RAD[i];
        if (p.y >= gh) continue;
        const vy = (p.y - q.y) / h;
        if (vy < -3.5) this.hit = Math.max(this.hit, -vy);
        p.y = gh; q.y = p.y + Math.max(0, -vy) * h * 0.18;   // a small bounce
        const dx = p.x - q.x, dz = p.z - q.z, vt = Math.hypot(dx, dz);
        if (vt > 1e-6) { const f = Math.max(0, 1 - RAG_MU[i] * g * h * h / vt); q.x = p.x - dx * f; q.z = p.z - dz * f; }
      }
    }
    this.speed = P[0].distanceTo(Q[0]) / h;
  },
  // move both ends of a stick back to its length (only if shorter, for the "can't fold" ones)
  fix(a, b, len, minOnly) {
    _ra.subVectors(b, a);
    const l = _ra.length() || 1e-6;
    if (minOnly && l >= len) return;
    _ra.multiplyScalar((l - len) / l * 0.5);
    a.add(_ra); b.sub(_ra);
  },
  // a rotation whose +Y is `up` and whose +X is as close to `right` as possible
  basis(up, right, out) {
    _rb.copy(up).normalize();
    _rc2.copy(right).addScaledVector(_rb, -right.dot(_rb));
    if (_rc2.lengthSq() < 1e-8) _rc2.set(1, 0, 0).addScaledVector(_rb, -_rb.x);
    _rc2.normalize();
    _rd.crossVectors(_rc2, _rb);
    _rm.makeBasis(_rc2, _rb, _rd);
    return out.setFromRotationMatrix(_rm);
  },
  // turn the skier's bones to match the points
  apply(rig) {
    const P = this.p;
    const L = rig.arms[0], R = rig.arms[1], LL = rig.legs[0], RL = rig.legs[1];
    this.basis(_ra.subVectors(P[1], P[0]).clone(), _rb.subVectors(P[10], P[9]).clone(), this.qPelvis);
    rig.root.position.copy(P[0]);
    rig.root.quaternion.copy(this.qPelvis);
    rig.lean.rotation.set(0, 0, 0);
    rig.air.rotation.set(0, 0, 0); rig.air.position.set(0, 0.95, 0);
    rig.pelvis.position.set(0, 0, 0); rig.pelvis.rotation.set(0, 0, 0);
    // spine: up the back, shoulders square to the shoulder points
    this.basis(_ra.subVectors(P[1], P[0]).clone(), _rb.subVectors(P[4], P[3]).clone(), this.qSpine);
    rig.spine.quaternion.copy(_rq.copy(this.qPelvis).invert().multiply(this.qSpine));
    // neck and head
    this.basis(_ra.subVectors(P[2], P[1]).clone(), _rb.subVectors(P[4], P[3]).clone(), _rq2);
    rig.neck.quaternion.copy(_rq.copy(this.qSpine).invert().multiply(_rq2));
    rig.head.rotation.set(0, 0, 0);
    // a bone that hangs along -Y, pointed from a to b, under a parent turned by qParent
    const aim = (bone, qParent, a, b) => {
      _ra.subVectors(P[b], P[a]).normalize().applyQuaternion(_rq.copy(qParent).invert());
      bone.quaternion.setFromUnitVectors(_DOWN, _ra);
      return _rq2.copy(qParent).multiply(bone.quaternion).clone();
    };
    for (const [arm, sh, el, ha] of [[L, 3, 5, 7], [R, 4, 6, 8]]) { const q = aim(arm.sh, this.qSpine, sh, el); aim(arm.el, q, el, ha); }
    for (const [leg, hip, kn, an, tip, tail] of [[LL, 9, 11, 13, 15, 16], [RL, 10, 12, 14, 17, 18]]) {
      const qh = aim(leg.hip, this.qPelvis, hip, kn), qk = aim(leg.knee, qh, kn, an);
      // the ankle points the ski from its tail to its tip (-Z) with the shin up (+Y)
      _ra.subVectors(P[kn], P[an]); _rb.subVectors(P[tail], P[tip]);
      _rc2.copy(_rb).addScaledVector(_ra.normalize(), -_rb.dot(_ra)).normalize();   // back (+Z), square to up
      _rd.crossVectors(_ra, _rc2);                                                     // right (+X) = up × back
      _rm.makeBasis(_rd, _ra, _rc2);
      _rq2.setFromRotationMatrix(_rm);
      leg.ankle.quaternion.copy(_rq.copy(qk).invert().multiply(_rq2));
      leg.ski.rotation.set(0, 0, 0);
    }
    for (const arm of [L, R]) arm.pole.rotation.set(-0.6, 0, 0);
  },
  // what other players see: the pelvis turned as a tumble around the hips (yaw kept separately)
  netPose(yaw) {
    _rq.setFromAxisAngle(_rb.set(0, 1, 0), yaw).invert().multiply(this.qPelvis);
    this.euler.setFromQuaternion(_rq, 'XYZ');
    return this.euler;
  },
};
