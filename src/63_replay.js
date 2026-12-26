// ===================== Replays =====================
// Every run is recorded (the same snapshot a party sends, 30 times a second). The 3 best judged
// tricks are kept, and after the run WATCH REPLAY plays them back with a filmer's camera and slow
// motion in the air. SAVE CLIP records the replay into a video you can share or download.
const REPLAY_HZ = 30, REPLAY_KEEP = 70;   // seconds of the run kept while you ski
const REPLAY_SLOW = 0.42;                 // playback speed in the air with SLOW-MO on

// put a rig in the pose of two snapshots (a, c) mixed by u (0..1); used by replays and party skiers
function applySnapPose(rig, a, c, u, upN, dt) {
  const x = lerp(a[1], c[1], u), y = lerp(a[2], c[2], u), z = lerp(a[3], c[3], u);
  rig.root.position.set(x, y, z);
  const yaw = a[4] + wrapPi(c[4] - a[4]) * u;
  const state = ST_NAME[c[22]] || 'ground';
  alignRigUp(rig, upN, yaw, state === 'ground' ? groundInfo(x, z, _GIL).n : null, dt);
  rig.air.rotation.set(lerp(a[5], c[5], u), lerp(a[6], c[6], u), lerp(a[7], c[7], u));
  poseRig(rig, { crouch: c[8], tuck: c[9], air: c[10], grab: NET_GRAB_NAME[c[11] & 7] || null, grabHand: c[11] & 8 ? -1 : 1, grabTweak: c[11] & 16 ? 1 : 0, lean: c[12], brake: c[13], flail: c[14], skiYaw: c[15], push: c[16], speed: c[17], aim: c[18], aimYaw: c[19],
    fold: +c[28] || 0, open: +c[29] || 0, lead: +c[30] || 0, absorb: +c[31] || 0, twist: +c[32] || 0 }, dt);
  return { x, y, z, yaw, state };
}

const Replay = {
  buf: [], t: 0, recT: 0, moments: [], pending: [], cur: null, idx: 0, playT: 0, pauseT: 0, rate: 1, fi: 0,
  slow: true, focusS: 0, cam: new THREE.Vector3(), look: new THREE.Vector3(), upN: new THREE.Vector3(0, 1, 0),
  clip: null, comp: null, cctx: null, clipBlob: null, clipName: '',
  reset() { this.buf = []; this.t = 0; this.recT = 0; this.moments = []; this.pending = []; this.cur = null; },
  // ---------- recording (while you ski) ----------
  record(dt) {
    this.t += dt; this.recT -= dt;
    if (this.recT <= 0) {
      this.recT = 1 / REPLAY_HZ;
      this.buf.push({ t: this.t, d: Net.snapshot() });
      if (this.buf.length > REPLAY_HZ * REPLAY_KEEP) this.buf.shift();
    }
    // once a kept trick's landing has been recorded, copy its frames out of the buffer
    for (let i = this.pending.length - 1; i >= 0; i--) if (this.t >= this.pending[i].end) { this.cut(this.pending[i]); this.pending.splice(i, 1); }
  },
  cut(m) { m.frames = this.buf.filter((f) => f.t >= m.start && f.t <= m.end); },
  // a landed trick (from Game.onLanding): keep the 3 best by the judges' score
  onTrick(name, score, airT) {
    if (Game.state !== 'playing') return;
    const m = { name, score, t0: this.t - airT, t1: this.t, start: this.t - airT - 1.3, end: this.t + 1.4, frames: null };
    this.moments.push(m); this.pending.push(m);
    this.moments.sort((a, b) => b.score - a.score);
    while (this.moments.length > 3) { const x = this.moments.pop(), pi = this.pending.indexOf(x); if (pi >= 0) this.pending.splice(pi, 1); }
  },
  // the run is over: keep whatever was recorded of the last trick
  finish() {
    for (const m of this.pending) this.cut(m);
    this.pending = [];
    this.moments = this.moments.filter((m) => m.frames && m.frames.length > 12);
  },
  has() { return this.moments.length > 0; },
  // ---------- playback ----------
  play(i) {
    if (!this.moments.length) return;
    this.idx = ((i || 0) + this.moments.length) % this.moments.length;
    this.cur = this.moments[this.idx];
    if (Game.state !== 'replay') this.back = Game.state;
    Game.state = 'replay';
    UI.show('s-results', false); UI.showHUD(false); UI.show('s-replay', true);
    this.playT = this.cur.frames[0].t; this.pauseT = 0; this.rate = 1; this.fi = 0;
    this.clipBlob = null;
    this.setupCam();
    const f0 = this.cur.frames[0].d;
    this.focusS = -f0[3];
    world.update(this.focusS, 0); world.flush(this.focusS + 300);
    if (yeti.root) yeti.root.visible = false;
    this.ui();
  },
  close() {
    if (Game.state !== 'replay') return;
    this.stopClip(true);
    UI.show('s-replay', false);
    Game.state = this.back || 'results';
    if (yeti.root) yeti.root.visible = yeti.active;
    if (Game.state === 'results') UI.show('s-results', true);
    world.update(player.s, 0); world.flush(player.s + 300);
  },
  // the party leader started a new run (or you left): drop the replay without going back to results
  stop() { if (Game.state === 'replay') { this.stopClip(true); UI.show('s-replay', false); if (yeti.root) yeti.root.visible = true; } },
  // a filmer standing somewhere with a clear view of the trick, panning to follow you. A few dozen spots
  // around the jump are tried, and the one that sees the take-off, the top and the landing best wins
  // (snow, jumps, pipe walls and trees can all block the view).
  setupCam() {
    const m = this.cur, F = m.frames;
    let apex = F[Math.floor(F.length / 2)], hmax = 0, iA = 0;
    F.forEach((f, i) => {
      if (f.t < m.t0 || f.t > m.t1) return;
      const h = f.d[2] - groundH(f.d[1], f.d[3]);
      if (h > hmax) { hmax = h; apex = f; iA = i; }
    });
    const at = (t) => { let best = F[0]; for (const f of F) if (Math.abs(f.t - t) < Math.abs(best.t - t)) best = f; return best; };
    const keys = [[at(m.t0), 2], [apex, 3], [at((apex.t + m.t1) / 2), 2], [at(m.t1), 2], [F[0], 1], [F[F.length - 1], 1]];
    for (const [f] of keys) getSeg(Math.floor(-f.d[3] / ZONE_LEN));
    const s0 = -apex.d[3], t0 = trailDir(s0), off0 = (apex.d[1] - cx(s0)) * t0.lx + (apex.d[3] + s0) * t0.lz, w = runHW(s0);
    let best = null, bestScore = -1;
    for (const ahead of [-12, 0, 8, 18, 30]) for (const lat of [0, -8, 8, -13, 13, -19, 19]) for (const up of [1.7, 4.5, 8]) {
      const cs = s0 + ahead, ct = trailDir(cs), co = clamp(off0 + lat, -w * 1.15, w * 1.15);
      const x = cx(cs) + ct.lx * co, z = -cs + ct.lz * co, y = groundH(x, z) + up;
      let inTree = false;
      forNearColliders(x, z, 2.5, () => { inTree = true; return true; });
      if (inTree) continue;
      _rc.set(x, y, z);
      let score = 0;
      for (const [f, wt] of keys) if (this.sees(_rc, f.d[1], f.d[2] + 0.9, f.d[3])) score += wt;
      if (!this.sees(_rc, apex.d[1], apex.d[2] + 0.9, apex.d[3])) score -= 4;
      const d = _rc.distanceTo(_rv.set(apex.d[1], apex.d[2], apex.d[3]));
      score += 2 - Math.min(2, Math.abs(d - 15) / 8) + (ahead >= 0 && ahead <= 20 ? 0.5 : 0) - up * 0.04;
      if (score > bestScore) { bestScore = score; best = [x, y, z]; }
    }
    if (best) this.cam.set(best[0], best[1], best[2]);
    else { const x = apex.d[1] + 12 * t0.lx, z = apex.d[3] + 12 * t0.lz; this.cam.set(x, groundH(x, z) + 2, z); }
    this.look.set(apex.d[1], apex.d[2] + 0.8, apex.d[3]);
  },
  // nothing between the camera and the skier: snow (and jumps / pipe walls) or a tree's crown
  sees(c, px, py, pz) {
    const n = 26;
    for (let i = 1; i < n; i++) {
      const f = i / n, x = c.x + (px - c.x) * f, z = c.z + (pz - c.z) * f;
      if (groundH(x, z) > c.y + (py - c.y) * f - 0.15) return false;
    }
    const dx = px - c.x, dz = pz - c.z, L2 = dx * dx + dz * dz || 1, L = Math.sqrt(L2);
    let blocked = false;
    forNearColliders((c.x + px) / 2, (c.z + pz) / 2, L / 2 + 3, (o) => {
      if (o.kind !== 'tree') return false;
      const u = clamp(((o.x - c.x) * dx + (o.z - c.z) * dz) / L2, 0, 1);
      if (u < 0.04 || u > 0.97) return false;
      const qx = c.x + dx * u - o.x, qz = c.z + dz * u - o.z, base = groundH(o.x, o.z);
      const yRel = c.y + (py - c.y) * u - base, sc = (o.r - 0.55) / 0.5, crown = 0.9 + 2.2 * sc;
      if (yRel < o.h && qx * qx + qz * qz < (crown * (1 - Math.max(0, yRel) / o.h)) ** 2) { blocked = true; return true; }
      return false;
    });
    return !blocked;
  },
  update(dt) {
    const m = this.cur, F = m.frames;
    // while recording a clip, run on the wall clock so the video plays at the right speed on a slow device
    if (this.clip) { const now = performance.now(); dt = Math.min(0.25, (now - (this.lastNow || now)) / 1000) || dt; this.lastNow = now; }
    // slow motion while you're in the air (eases in and out)
    const air = this.playT > m.t0 + 0.1 && this.playT < m.t1 - 0.04;
    this.rate = damp(this.rate, this.slow && air ? REPLAY_SLOW : 1, 7, dt);
    if (this.pauseT > 0) {
      this.pauseT -= dt;
      if (this.pauseT <= 0) { this.playT = F[0].t; this.fi = 0; }
    } else {
      this.playT += dt * this.rate;
      if (this.playT >= F[F.length - 1].t) { this.playT = F[F.length - 1].t; this.pauseT = 0.9; if (this.clip) this.stopClip(false); }
    }
    let i = this.fi;
    if (i >= F.length - 1 || F[i].t > this.playT) i = 0;
    while (i < F.length - 2 && F[i + 1].t <= this.playT) i++;
    this.fi = i;
    const A = F[i], B = F[Math.min(i + 1, F.length - 1)];
    const u = B.t > A.t ? clamp((this.playT - A.t) / (B.t - A.t), 0, 1) : 0;
    const P = applySnapPose(player.rig, A.d, B.d, u, this.upN, dt);
    player.rig.root.visible = true;
    this.focusS = -P.z;
    // snow spray off the skis, like when it happened
    const sp = B.d[17];
    if (P.state === 'ground' && sp > 4) {
      const sk = this.sk || (this.sk = { grounded: true, speed: 0, turnRate: 0, skid: 0, skidSide: 1, input: { brake: false }, heading: 0, pos: player.rig.root.position, vel: { x: 0, z: 0 } });
      sk.speed = sp; sk.heading = P.yaw; sk.input.brake = B.d[13] > 0.5; sk.turnRate = wrapPi(B.d[4] - A.d[4]) * REPLAY_HZ;
      sk.vel.x = -Math.sin(P.yaw) * sp; sk.vel.z = -Math.cos(P.yaw) * sp;
      FX.spray(sk, dt * this.rate);
    }
    // camera: stay put, pan smoothly after the skier, zoom so they stay a good size
    _rv.set(P.x, P.y + 0.8, P.z);
    this.look.lerp(_rv, 1 - Math.exp(-9 * dt));
    camera.position.copy(this.cam);
    camera.lookAt(this.look);
    const d = this.cam.distanceTo(this.look);
    camera.fov = damp(camera.fov, clamp(2 * Math.atan(4.3 / d) * 180 / Math.PI, 14, 62), 4, dt);
    camera.updateProjectionMatrix();
    const pr = $('rp-bar');
    if (pr) pr.style.width = (clamp((this.playT - F[0].t) / (F[F.length - 1].t - F[0].t), 0, 1) * 100).toFixed(1) + '%';
  },
  ui() {
    const m = this.cur;
    $('rp-name').textContent = m.name;
    $('rp-score').textContent = 'JUDGES ' + m.score.toFixed(1) + (this.moments.length > 1 ? '   ·   TRICK ' + (this.idx + 1) + ' OF ' + this.moments.length : '');
    $('rp-slow').firstElementChild.textContent = this.slow ? 'SLOW-MO: ON' : 'SLOW-MO: OFF';
    UI.show('rp-prev', this.moments.length > 1); UI.show('rp-next', this.moments.length > 1);
    const ok = this.clipOk();
    UI.show('rp-clip', ok && !this.clip && !this.clipBlob);
    UI.show('rp-rec', !!this.clip);
    UI.show('rp-got', !!this.clipBlob);
    UI.show('rp-sharec', !!this.clipBlob && this.canShareFile());
  },
  // ---------- clips ----------
  clipOk() { return !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream) && !window.MistyApp; },
  canShareFile() {
    if (!this.clipBlob || !navigator.canShare) return false;
    try { return navigator.canShare({ files: [new File([this.clipBlob], this.clipName, { type: this.clipBlob.type })] }); } catch (e) { return false; }
  },
  startClip() {
    if (!this.clipOk() || this.clip) return;
    const g = renderer.domElement, k = Math.min(1, 1280 / Math.max(g.width, g.height));
    const c = this.comp || (this.comp = document.createElement('canvas'));
    c.width = Math.max(2, Math.round(g.width * k / 2) * 2); c.height = Math.max(2, Math.round(g.height * k / 2) * 2);
    this.cctx = c.getContext('2d');
    let rec;
    try {
      const stream = c.captureStream(30);
      const types = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
      const mt = types.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
      rec = new MediaRecorder(stream, mt ? { mimeType: mt, videoBitsPerSecond: 6000000 } : undefined);
    } catch (e) { UI.toast('CLIP', 'This browser can\'t record clips'); return; }
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      if (rec.discard || !chunks.length) return;
      const type = rec.mimeType || chunks[0].type || 'video/webm';
      this.clipBlob = new Blob(chunks, { type });
      const slug = this.cur ? this.cur.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : 'trick';
      this.clipName = 'misty5-' + (slug || 'trick') + (type.includes('mp4') ? '.mp4' : '.webm');
      this.ui();
      UI.toast('CLIP SAVED', 'Share it or download it');
    };
    this.clip = rec; this.lastNow = 0;
    this.playT = this.cur.frames[0].t; this.pauseT = 0; this.fi = 0; this.rate = 1;
    rec.start(250);
    this.ui();
  },
  stopClip(discard) {
    const r = this.clip; this.clip = null;
    if (r) { r.discard = !!discard; if (r.state !== 'inactive') r.stop(); }
    if (!discard && Game.state === 'replay') this.ui();
  },
  // drawn right after the 3D frame: the picture plus the trick name, the judges and the game's name
  drawClip() {
    if (!this.clip || Game.state !== 'replay') return;
    const c = this.comp, x = this.cctx, W = c.width, H = c.height, m = this.cur;
    x.drawImage(renderer.domElement, 0, 0, W, H);
    const s = H / 720;
    x.textBaseline = 'alphabetic';
    x.shadowColor = 'rgba(0,0,0,0.55)'; x.shadowBlur = 10 * s;
    x.fillStyle = '#ffffff'; x.font = Math.round(64 * s) + "px 'Bebas Neue', Impact, sans-serif";
    x.fillText(m.name, 36 * s, H - 70 * s);
    x.fillStyle = '#ffd93b'; x.font = Math.round(34 * s) + "px 'Bebas Neue', Impact, sans-serif";
    x.fillText('JUDGES ' + m.score.toFixed(1), 38 * s, H - 30 * s);
    x.textAlign = 'right'; x.fillStyle = '#ffffff'; x.font = Math.round(44 * s) + "px 'Bebas Neue', Impact, sans-serif";
    x.fillText('MISTY 5', W - 32 * s, 58 * s);
    if (SITE) { x.font = Math.round(20 * s) + 'px system-ui, sans-serif'; x.fillText(siteURL().replace(/^https?:\/\//, '').replace(/\/$/, ''), W - 32 * s, 86 * s); }
    x.textAlign = 'left'; x.shadowBlur = 0;
  },
  shareClip() {
    if (!this.clipBlob) return;
    const f = new File([this.clipBlob], this.clipName, { type: this.clipBlob.type });
    navigator.share({ files: [f], title: 'MISTY 5', text: 'Check out my ' + this.cur.name + ' in MISTY 5!' + (SITE ? ' ' + siteURL() : '') }).catch(() => {});
  },
  downloadClip() {
    if (!this.clipBlob) return;
    const url = URL.createObjectURL(this.clipBlob), a = document.createElement('a');
    a.href = url; a.download = this.clipName; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
  initUI() {
    $('r-replay').addEventListener('click', () => { AudioSys.play('click'); this.play(0); });
    $('rp-done').addEventListener('click', () => { AudioSys.play('click'); this.close(); });
    $('rp-slow').addEventListener('click', () => { AudioSys.play('click'); this.slow = !this.slow; this.ui(); });
    $('rp-prev').addEventListener('click', () => { AudioSys.play('click'); this.stopClip(true); this.play(this.idx - 1); });
    $('rp-next').addEventListener('click', () => { AudioSys.play('click'); this.stopClip(true); this.play(this.idx + 1); });
    $('rp-clip').addEventListener('click', () => { AudioSys.play('click'); this.startClip(); });
    $('rp-dl').addEventListener('click', () => { AudioSys.play('click'); this.downloadClip(); });
    $('rp-sharec').addEventListener('click', () => { AudioSys.play('click'); this.shareClip(); });
  },
};
const _rv = new THREE.Vector3(), _rc = new THREE.Vector3();
