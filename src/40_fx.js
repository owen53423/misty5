// ============================================================
//  FX: particles, cosmetic trails, ski tracks, snowfall, mist
// ============================================================
const PARTICLE_VS = `attribute vec4 aColor; attribute float aSize; attribute float aShape; uniform float uScale;
  varying vec4 vColor; varying float vShape;
  void main(){ vColor = aColor; vShape = aShape; vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`;
const PARTICLE_FS = `uniform sampler2D uAtlas; varying vec4 vColor; varying float vShape;
  void main(){ vec2 uv = gl_PointCoord; uv.y = 1.0 - uv.y;
    float col = mod(vShape, 4.0), row = floor(vShape / 4.0);
    vec4 t = texture2D(uAtlas, uv * vec2(0.25, 0.5) + vec2(col * 0.25, (1.0 - row) * 0.5));
    float a = vColor.a * t.a; if (a < 0.01) discard;
    gl_FragColor = vec4(vColor.rgb * t.rgb, a); }`;

class ParticleSys {
  constructor(max, additive) {
    this.max = max; this.head = 0; this.alive = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max); this.grow = new Float32Array(max);
    this.grav = new Float32Array(max); this.drag = new Float32Array(max); this.a0 = new Float32Array(max);
    this.aCol = new Float32Array(max * 4); this.aSize = new Float32Array(max); this.aShape = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.pa = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.ca = new THREE.BufferAttribute(this.aCol, 4).setUsage(THREE.DynamicDrawUsage);
    this.sa = new THREE.BufferAttribute(this.aSize, 1).setUsage(THREE.DynamicDrawUsage);
    this.ha = new THREE.BufferAttribute(this.aShape, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pa); g.setAttribute('aColor', this.ca); g.setAttribute('aSize', this.sa); g.setAttribute('aShape', this.ha);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uAtlas: { value: TEX.atlas }, uScale: { value: 600 } },
      vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS,
      transparent: true, depthWrite: false, toneMapped: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
  }
  emit(x, y, z, vx, vy, vz, life, size, r, g, b, a, shape, grav, drag, grow) {
    const i = this.head; this.head = (this.head + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = this.maxLife[i] = life; this.size0[i] = size; this.grow[i] = grow || 0;
    this.grav[i] = grav || 0; this.drag[i] = drag || 0; this.a0[i] = a;
    this.aCol[i * 4] = r; this.aCol[i * 4 + 1] = g; this.aCol[i * 4 + 2] = b; this.aCol[i * 4 + 3] = 0;
    this.aShape[i] = shape || 0;
  }
  update(dt) {
    const P = this.pos, V = this.vel;
    let alive = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { if (this.aSize[i] !== 0) this.aSize[i] = 0; continue; }
      alive++;
      this.life[i] -= dt;
      const t = 1 - Math.max(0, this.life[i]) / this.maxLife[i];
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      V[i * 3] *= dr; V[i * 3 + 1] = V[i * 3 + 1] * dr - this.grav[i] * dt; V[i * 3 + 2] *= dr;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      this.aSize[i] = Math.max(0, this.size0[i] * (1 + this.grow[i] * t));
      this.aCol[i * 4 + 3] = this.a0[i] * Math.min(1, t * 10) * (1 - t);
      if (this.life[i] <= 0) this.aSize[i] = 0;
    }
    this.alive = alive;
    this.pa.needsUpdate = this.ca.needsUpdate = this.sa.needsUpdate = this.ha.needsUpdate = true;
  }
}

// ---------------- packed-snow tracks ----------------
// Each point of a ribbon is a groove across the track: a raised lip of pushed-up snow on each
// side and smoother, packed snow in the middle. Points live in a ring buffer and are written
// once, so a long trail costs almost nothing per frame.
const TRK_U = [0, 0.18, 0.34, 0.66, 0.82, 1];
const TRK_PACK = lin('#aebfdb'), TRK_LIP = lin('#ffffff'), TRK_SCRAPE = lin('#d3def0');
class TrackRibbon {
  constructor(max) {
    this.max = max; this.slot = -1; this.prev = -1; this.v = 0; this.lastX = 0; this.lastZ = 0;
    const V = max * 6, g = new THREE.BufferGeometry();
    this.pos = new Float32Array(V * 3); this.col = new Float32Array(V * 4); this.nrm = new Float32Array(V * 3);
    this.uv = new Float32Array(V * 2); this.tread = new Float32Array(V);
    this.idx = new Uint16Array(max * 30);
    const attr = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
    this.pa = attr(this.pos, 3); this.ca = attr(this.col, 4); this.na = attr(this.nrm, 3); this.ua = attr(this.uv, 2); this.ta = attr(this.tread, 1);
    this.ia = attr(this.idx, 1);
    g.setAttribute('position', this.pa); g.setAttribute('color', this.ca); g.setAttribute('normal', this.na); g.setAttribute('uv', this.ua); g.setAttribute('aTread', this.ta);
    g.setIndex(this.ia);
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, MAT.track);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    this.count = 0;
  }
  clear() { this.slot = -1; this.prev = -1; this.count = 0; this.idx.fill(0); this.ia.needsUpdate = true; this.mesh.geometry.setDrawRange(0, 0); }
  // st: track style (half width hw, lip width bw, tread), deep 0..1 (powder = deep), scrape 0..1 (braking)
  add(x, y, z, lx, lz, brk, st, deep, scrape) {
    const s = (this.slot + 1) % this.max, base = s * 6;
    const hw = st.hw * (1 + scrape * 1.4), bw = st.bw * (0.7 + deep * 0.8) * (1 + scrape * 0.6);
    const lip = 0.012 + deep * 0.05 * (st.lift || 1), pack = deep * 0.55 + 0.3;
    const offs = [-(hw + bw), -hw, -hw * 0.45, hw * 0.45, hw, hw + bw];
    const ys = [0.01, lip + 0.012, 0.016, 0.016, lip + 0.012, 0.01];
    // normals: lips face outward, the walls of the groove face inward
    const tilt = [-0.35, 0, 0.55, -0.55, 0, 0.35];
    if (!brk && this.prev >= 0) this.v += Math.hypot(x - this.lastX, z - this.lastZ) / 2;
    this.lastX = x; this.lastZ = z;
    const C = scrape > 0.5 ? TRK_SCRAPE : TRK_PACK;
    for (let j = 0; j < 6; j++) {
      const k = base + j, o = offs[j];
      this.pos[k * 3] = x + lx * o; this.pos[k * 3 + 1] = y + ys[j]; this.pos[k * 3 + 2] = z + lz * o;
      const t = -tilt[j] * (0.6 + deep * 0.6), nl = Math.hypot(t, 1);
      this.nrm[k * 3] = lx * t / nl; this.nrm[k * 3 + 1] = 1 / nl; this.nrm[k * 3 + 2] = lz * t / nl;
      const edge = j === 0 || j === 5, lipV = j === 1 || j === 4;
      const c = edge || lipV ? TRK_LIP : C, a = edge ? 0 : lipV ? 0.75 : pack * (scrape > 0.5 ? 0.7 : 1);
      this.col[k * 4] = c[0]; this.col[k * 4 + 1] = c[1]; this.col[k * 4 + 2] = c[2]; this.col[k * 4 + 3] = a;
      this.uv[k * 2] = TRK_U[j]; this.uv[k * 2 + 1] = this.v;
      this.tread[k] = st.tread ? 1 : 0;
    }
    // join to the previous point (5 quads across), or leave a gap after a jump
    const I = this.idx, q = s * 30;
    if (!brk && this.prev >= 0) {
      const a0 = this.prev * 6, b0 = base;
      for (let j = 0; j < 5; j++) {
        const o = q + j * 6;
        // wound so the top faces the sky
        I[o] = a0 + j; I[o + 1] = a0 + j + 1; I[o + 2] = b0 + j;
        I[o + 3] = a0 + j + 1; I[o + 4] = b0 + j + 1; I[o + 5] = b0 + j;
      }
    } else I.fill(0, q, q + 30);
    // the oldest point is gone, so the point after it can't join to it any more
    const nx = ((s + 1) % this.max) * 30;
    I.fill(0, nx, nx + 30);
    this.slot = s; this.prev = s; this.count = Math.min(this.max, this.count + 1);
    for (const at of [this.pa, this.ca, this.na, this.ua, this.ta]) at.needsUpdate = true;
    this.ia.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, this.max * 30);
  }
  dispose() { this.mesh.geometry.dispose(); }
}
// how each kind of ride marks the snow: lines across (metres from the middle), groove half width, lip width
const TRACK_STYLE = {
  skis:       { lines: [-0.13, 0.13], hw: 0.05, bw: 0.04 },
  snowboard:  { lines: [0], hw: 0.15, bw: 0.06 },
  sled:       { lines: [0], hw: 0.25, bw: 0.07 },
  tube:       { lines: [0], hw: 0.42, bw: 0.1, lift: 0.6 },
  snowmobile: { lines: [0], hw: 0.3, bw: 0.09, tread: true, lift: 1.3 },
};
// powder stays deep, groomed park snow barely dents
const TRACK_DEEP = { powder: 1, forest: 0.75, canyon: 0.6, moguls: 0.45, park: 0.3, backcountry: 1.25, halfpipe: 0.2, bigair: 0.25, railjam: 0.3 };
// all the tracks one skier leaves behind
class SkierTracks {
  constructor(maxPts) {
    this.ribbons = [new TrackRibbon(maxPts), new TrackRibbon(maxPts)];
    for (const r of this.ribbons) scene.add(r.mesh);
    this.lx = 0; this.lz = 0; this.brk = true; this.kind = 'skis'; this.zk = -999; this.deep = 0.5;
  }
  setKind(kind) { if (TRACK_STYLE[kind] && kind !== this.kind) { this.kind = kind; this.brk = true; } }
  clear() { for (const r of this.ribbons) r.clear(); this.brk = true; }
  cut() { this.brk = true; }
  // call every frame while the skier is on the snow
  step(x, z, heading, speed, brake) {
    if (speed < 1) return;
    const dx = x - this.lx, dz = z - this.lz;
    if (!this.brk && dx * dx + dz * dz < 0.45) return;
    if (!this.brk && dx * dx + dz * dz > 64) this.brk = true;   // teleported (respawn): start a new track
    const st = TRACK_STYLE[this.kind] || TRACK_STYLE.skis;
    const k = Math.floor(-z / ZONE_LEN);
    if (k !== this.zk) { this.zk = k; this.deep = TRACK_DEEP[zoneTypeOf(k)] ?? 0.5; }
    const fx = -Math.sin(heading), fz = -Math.cos(heading), lx = -fz, lz = fx;
    const scrape = brake && speed > 4 ? 1 : 0;
    st.lines.forEach((off, i) => {
      const px = x + lx * off, pz = z + lz * off;
      this.ribbons[i].add(px, visualH(px, pz) + featureH(px, pz), pz, lx, lz, this.brk, st, this.deep, scrape);
    });
    this.lx = x; this.lz = z; this.brk = false;
  }
  dispose() { for (const r of this.ribbons) { scene.remove(r.mesh); r.dispose(); } }
}

const TRAIL_DEF = {
  sparkle:    { sys: 'A', shape: 1, rate: 45, life: [0.5, 1.0], size: [0.22, 0.45], grav: -0.3, drag: 1.5, spread: 0.6, up: 0.4, grow: -0.3, a: 1 },
  hearts:     { sys: 'N', shape: 2, rate: 16, life: [0.9, 1.4], size: [0.3, 0.55], grav: -0.8, drag: 1.2, spread: 0.5, up: 0.8, grow: 0.2, a: 0.95 },
  snowflakes: { sys: 'A', shape: 4, rate: 26, life: [0.8, 1.3], size: [0.3, 0.5], grav: 0.4, drag: 1.5, spread: 0.7, up: 0.6, grow: 0, a: 0.9 },
  bubbles:    { sys: 'A', shape: 5, rate: 18, life: [0.8, 1.5], size: [0.25, 0.6], grav: -0.9, drag: 1.0, spread: 0.6, up: 0.7, grow: 0.4, a: 0.85 },
  confetti:   { sys: 'N', shape: 3, rate: 50, life: [0.8, 1.4], size: [0.12, 0.2], grav: 3.0, drag: 1.2, spread: 2.0, up: 2.2, grow: 0, a: 1 },
  fire:       { sys: 'A', shape: 0, rate: 80, life: [0.25, 0.55], size: [0.45, 0.9], grav: -2.5, drag: 2.0, spread: 0.4, up: 0.8, grow: -0.6, a: 0.9 },
  lightning:  { sys: 'A', shape: 1, rate: 40, life: [0.15, 0.35], size: [0.3, 0.6], grav: 0, drag: 0, spread: 1.4, up: 0.3, grow: 0, a: 1 },
  rainbow:    { sys: 'A', shape: 0, rate: 90, life: [0.6, 1.0], size: [0.35, 0.5], grav: 0, drag: 2.5, spread: 0.1, up: 0, grow: -0.2, a: 0.7, seq: true },
  stars:      { sys: 'A', shape: 6, rate: 30, life: [0.7, 1.2], size: [0.2, 0.4], grav: 0.5, drag: 1.0, spread: 0.8, up: 0.6, grow: -0.4, a: 1 },
  gold:       { sys: 'A', shape: 1, rate: 55, life: [0.6, 1.0], size: [0.18, 0.35], grav: 3.5, drag: 0.8, spread: 1.2, up: 1.5, grow: 0, a: 1 },
  mist:       { sys: 'N', shape: 7, rate: 28, life: [0.9, 1.6], size: [0.9, 1.7], grav: -0.3, drag: 1.5, spread: 0.5, up: 0.3, grow: 1.2, a: 0.75 },
};
const hexRGB = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

const FX = {
  sysN: null, sysA: null, snow: null, mist: [], tracks: null, pointScale: 600, trailAcc: 0, trailSeq: 0,
  init() {
    const pm = Q.particles;
    this.sysN = new ParticleSys(Math.round(1800 * pm), false);
    this.sysA = new ParticleSys(Math.round(1600 * pm), true);
    scene.add(this.sysN.points, this.sysA.points);
    this.tracks = new SkierTracks(900);
    this.initSnow();
    this.initMist();
  },
  rebuild() {
    for (const s of [this.sysN, this.sysA]) { scene.remove(s.points); s.points.geometry.dispose(); s.mat.dispose(); }
    scene.remove(this.snow); this.snow.geometry.dispose();
    if (this.flurry) { scene.remove(this.flurry); this.flurry.geometry.dispose(); this.flurry.material.dispose(); }
    for (const m of this.mist) scene.remove(m);
    if (this.tracks) this.tracks.dispose();
    this.mist = [];
    this.init();
  },
  initSnow() {
    const N = Q.snow, box = [80, 46, 80];
    const p = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { p[i * 3] = Math.random() * box[0]; p[i * 3 + 1] = Math.random() * box[1]; p[i * 3 + 2] = Math.random() * box[2]; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uCam: { value: V3() }, uTime: { value: 0 }, uScale: { value: 600 }, uAmt: { value: 0.3 }, uBox: { value: new THREE.Vector3(...box) }, uAtlas: { value: TEX.atlas },
        uWind: { value: 0 }, uSize: { value: 1 } },
      vertexShader: `uniform vec3 uCam, uBox; uniform float uTime, uScale, uWind, uSize;
        void main(){ vec3 p = position + vec3(sin(uTime * 0.7 + position.y) * 0.8 + uTime * (1.6 + uWind * 16.0), -uTime * (2.4 + uWind * 3.0), cos(uTime * 0.5 + position.x) * 0.6 + uTime * (0.7 + uWind * 5.0));
          p = mod(p - uCam + uBox * 0.5, uBox) + uCam - uBox * 0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = max(1.5, 0.11 * uSize * uScale / max(0.1, -mv.z)); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uAtlas; uniform float uAmt; void main(){ vec2 uv = gl_PointCoord; uv.y = 1.0 - uv.y; vec4 t = texture2D(uAtlas, uv * vec2(0.25, 0.5) + vec2(0.0, 0.5)); if (t.a * uAmt < 0.01) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, t.a * uAmt); }`,
      transparent: true, depthWrite: false, toneMapped: false,
    });
    this.snow = new THREE.Points(g, mat);
    this.snow.frustumCulled = false;
    this.snow.renderOrder = 7;
    scene.add(this.snow);
    // close-up flurry: lots of flakes right around the camera, only when it's really snowing
    const N2 = Math.round(Q.snow * 1.2), box2 = [26, 16, 26];
    const p2 = new Float32Array(N2 * 3);
    for (let i = 0; i < N2; i++) { p2[i * 3] = Math.random() * box2[0]; p2[i * 3 + 1] = Math.random() * box2[1]; p2[i * 3 + 2] = Math.random() * box2[2]; }
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.BufferAttribute(p2, 3));
    const mat2 = mat.clone();
    mat2.uniforms = THREE.UniformsUtils.clone(mat.uniforms);
    mat2.uniforms.uBox.value.set(...box2); mat2.uniforms.uAtlas.value = TEX.atlas; mat2.uniforms.uAmt.value = 0;
    this.flurry = new THREE.Points(g2, mat2);
    this.flurry.frustumCulled = false;
    this.flurry.renderOrder = 7;
    scene.add(this.flurry);
  },
  initMist() {
    if (!Q.mist) return;
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), MAT.mist);
      m.userData.sharedGeo = false;
      m.scale.set(40 + Math.random() * 40, 10 + Math.random() * 8, 1);
      m.position.set(0, -9999, 0);
      m.renderOrder = 4;
      this.mist.push(m);
      scene.add(m);
    }
  },
  setScale() {
    this.pointScale = renderer.domElement.height / (2 * Math.tan(camera.fov * DEG / 2));
    this.sysN.mat.uniforms.uScale.value = this.sysA.mat.uniforms.uScale.value = this.pointScale;
    this.snow.material.uniforms.uScale.value = this.pointScale;
    if (haloMat) haloMat.uniforms.uScale.value = this.pointScale;
  },
  update(dt, time, focusS, zoneMist) {
    this.setScale();
    this.sysN.update(dt); this.sysA.update(dt);
    const su = this.snow.material.uniforms;
    su.uCam.value.copy(camera.position); su.uTime.value = time; su.uAmt.value = 0.15 + preset.snow * 0.7;
    su.uWind.value = Weather.wind; su.uSize.value = preset.flake || 1;
    const fu = this.flurry.material.uniforms, fl = (preset.flurry || 0) * (0.65 + Weather.gust * 0.35);
    this.flurry.visible = fl > 0.01;
    fu.uCam.value.copy(camera.position); fu.uTime.value = time * 1.15; fu.uAmt.value = fl * 0.9;
    fu.uWind.value = Weather.wind * 1.2; fu.uSize.value = (preset.flake || 1) * 0.8; fu.uScale.value = su.uScale.value;
    if (this.mist.length) {
      const fwd = V3(); camera.getWorldDirection(fwd);
      const yaw = Math.atan2(fwd.x, fwd.z);
      MAT.mist.opacity = clamp((0.16 + zoneMist * 0.3) * (preset === PRESETS.misty ? 1.5 : 1), 0, 0.6);
      for (const m of this.mist) {
        const dx = m.position.x - camera.position.x, dz = m.position.z - camera.position.z;
        const along = dx * fwd.x + dz * fwd.z;
        if (along < -30 || dx * dx + dz * dz > 330 * 330 || m.position.y < -9000) {
          const d = 60 + Math.random() * 240, side = (Math.random() - 0.5) * 240;
          const x = camera.position.x + fwd.x * d + fwd.z * side, z = camera.position.z + fwd.z * d - fwd.x * side;
          m.position.set(x, terrainH(x, z) + 3 + Math.random() * 8, z);
        }
        m.rotation.y = yaw + Math.PI;
        m.position.x += dt * 1.2;
      }
    }
  },
  burst(kind, x, y, z, o = {}) {
    const N = this.sysN, A = this.sysA, R = Math.random, pm = Q.particles;
    if (kind === 'land') {
      const n = Math.round((18 + (o.power || 1) * 16) * pm);
      for (let i = 0; i < n; i++) { const a = R() * TAU, v = 1.5 + R() * 4 * (o.power || 1); N.emit(x, y + 0.1, z, Math.cos(a) * v + (o.vx || 0) * 0.3, 0.8 + R() * 2.5, Math.sin(a) * v + (o.vz || 0) * 0.3, 0.6 + R() * 0.7, 0.35 + R() * 0.5, 1, 1, 1, 0.85, 7, 4, 2, 1.8); }
    } else if (kind === 'crash') {
      for (let i = 0; i < 70 * pm; i++) { const a = R() * TAU, v = 2 + R() * 7; N.emit(x, y + 0.5, z, Math.cos(a) * v, 1 + R() * 6, Math.sin(a) * v, 0.8 + R() * 0.9, 0.4 + R() * 0.7, 1, 1, 1, 0.9, 7, 6, 1.5, 1.6); }
    } else if (kind === 'orb') {
      for (let i = 0; i < 12; i++) { const a = R() * TAU, v = 1 + R() * 2.5; A.emit(x, y, z, Math.cos(a) * v, R() * 3 - 0.5, Math.sin(a) * v, 0.45 + R() * 0.3, 0.25 + R() * 0.2, 0.35, 1, 0.9, 1, 1, 1, 2, -0.5); }
    } else if (kind === 'ring') {
      for (let i = 0; i < 46; i++) { const a = R() * TAU, r = o.r || 3.4; A.emit(x + Math.cos(a) * r * (o.lx || 1), y + Math.sin(a) * r, z + Math.cos(a) * r * (o.lz || 0), Math.cos(a) * 2, Math.sin(a) * 2, R() - 0.5, 0.5 + R() * 0.4, 0.4 + R() * 0.3, 1, 0.78, 0.25, 1, 1, 0, 2, -0.3); }
    } else if (kind === 'trick') {
      const cols = o.cols || [[1, 0.85, 0.2], [0.4, 1, 0.9], [1, 0.4, 0.8]];
      for (let i = 0; i < 40 * pm; i++) { const a = R() * TAU, v = 2 + R() * 5, c = cols[i % cols.length]; A.emit(x, y + 0.8, z, Math.cos(a) * v, 1 + R() * 5, Math.sin(a) * v, 0.6 + R() * 0.6, 0.25 + R() * 0.3, c[0], c[1], c[2], 1, R() < 0.5 ? 1 : 6, 3, 1.2, -0.3); }
    } else if (kind === 'confetti') {
      const cs = ['#f43f5e', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#5eead4'].map(hexRGB);
      for (let i = 0; i < 90 * pm; i++) { const a = R() * TAU, v = 2 + R() * 6, c = cs[i % cs.length]; N.emit(x, y + 1, z, Math.cos(a) * v, 3 + R() * 6, Math.sin(a) * v, 1.2 + R() * 0.8, 0.15 + R() * 0.1, c[0], c[1], c[2], 1, 3, 4, 1.2, 0); }
    } else if (kind === 'roar') {
      for (let i = 0; i < 40 * pm; i++) { const a = R() * TAU, v = 3 + R() * 6; N.emit(x, y + 1.5, z, Math.cos(a) * v, R() * 3, Math.sin(a) * v, 0.8 + R() * 0.6, 0.6 + R() * 0.8, 1, 1, 1, 0.8, 7, 2, 1.5, 1.5); }
    } else if (kind === 'grind') {
      for (let i = 0; i < 3; i++) A.emit(x, y, z, (R() - 0.5) * 3, R() * 2.5, (R() - 0.5) * 3, 0.2 + R() * 0.2, 0.12 + R() * 0.1, 1, 0.85, 0.5, 1, 1, 6, 0.5, -0.5);
    }
  },
  // Snow spray while carving / braking
  // snow thrown up behind a snowmobile track
  rooster(x, y, z, heading, speed, dt) {
    if (speed < 5) return;
    const n = clamp(speed / 40, 0.2, 1) * 70 * dt * Q.particles;
    let cnt = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    const fx = -Math.sin(heading), fz = -Math.cos(heading);
    while (cnt-- > 0) {
      const lat = (Math.random() - 0.5) * 0.35, back = 1.15 + Math.random() * 0.2;
      const px = x - fx * back + fz * lat, pz = z - fz * back - fx * lat;
      const up = 2 + Math.random() * 2.5, bv = 2 + Math.random() * 3;
      this.sysN.emit(px, y + 0.1, pz, fx * speed * 0.55 - fx * bv, up, fz * speed * 0.55 - fz * bv,
        0.5 + Math.random() * 0.5, 0.2 + Math.random() * 0.3, 1, 1, 1, 0.7, 7, 5, 2.2, 1.4);
    }
  },
  spray(sk, dt) {
    if (!sk.grounded || sk.speed < 4) return;
    const carve = Math.abs(sk.turnRate) * sk.speed, skid = sk.skid || 0;
    const pw = MAP.powder || 0;   // deep snow: a plume follows you even running straight
    const amt = clamp(carve / 30, 0, 1) * 0.8 * (1 + pw * 0.6) + (sk.input.brake ? 0.9 : 0) + skid * 1.3 + clamp((sk.speed - 18) / 30, 0, 0.3) + pw * (0.25 + 0.45 * clamp(sk.speed / 25, 0, 1));
    const n = amt * 90 * dt * Q.particles;
    let cnt = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    const fx = -Math.sin(sk.heading), fz = -Math.cos(sk.heading);
    // a skid throws snow the way the skis are sliding
    const side = skid > 0.15 ? sk.skidSide : sk.turnRate > 0 ? 1 : -1;
    while (cnt-- > 0) {
      const back = 0.6 + Math.random() * 0.4, lat = (Math.random() - 0.5) * 0.3;
      const x = sk.pos.x - fx * back + fz * lat, z = sk.pos.z - fz * back - fx * lat;
      const sv = 1.5 + Math.random() * 3 + sk.speed * 0.08;
      this.sysN.emit(x, sk.pos.y + 0.05, z,
        sk.vel.x * 0.35 + fz * side * sv * (1 - pw * 0.4), 1 + Math.random() * (2.2 + pw * 2), sk.vel.z * 0.35 - fx * side * sv * (1 - pw * 0.4),
        0.35 + Math.random() * (0.5 + pw * 0.4), 0.18 + Math.random() * (0.32 + pw * 0.25), 1, 1, 1, 0.75, 7, 6, 2, 1.6);
    }
  },
  trail(sk, dt, kind, colors) {
    const d = TRAIL_DEF[kind];
    if (!d) return;
    if (sk.speed < 3 && sk.grounded) return;
    const sys = d.sys === 'A' ? this.sysA : this.sysN;
    this.trailAcc += d.rate * dt * Q.particles;
    const fx = -Math.sin(sk.heading), fz = -Math.cos(sk.heading);
    const cols = colors.map(hexRGB);
    while (this.trailAcc >= 1) {
      this.trailAcc -= 1;
      const R = Math.random;
      const life = lerp(d.life[0], d.life[1], R()), size = lerp(d.size[0], d.size[1], R());
      const back = sk.grounded ? 0.7 : 0.1, h = sk.grounded ? 0.25 : 0.9;
      const lat = (R() - 0.5) * 0.35;
      const x = sk.pos.x - fx * back + fz * lat, y = sk.pos.y + h + (R() - 0.5) * 0.2, z = sk.pos.z - fz * back - fx * lat;
      let c = cols[Math.floor(R() * cols.length)];
      if (d.seq) { c = cols[this.trailSeq++ % cols.length]; }
      const sp = d.spread;
      sys.emit(x, y, z, sk.vel.x * 0.15 + (R() - 0.5) * sp, d.up * R() + (R() - 0.5) * 0.3, sk.vel.z * 0.15 + (R() - 0.5) * sp,
        life, size, c[0], c[1], c[2], d.a, d.shape, d.grav, d.drag, d.grow);
      if (kind === 'lightning' && R() < 0.08) {
        let px = x, py = y, pz = z;
        for (let k = 0; k < 8; k++) { px += (R() - 0.5) * 0.7; py += (R() - 0.2) * 0.4; pz += (R() - 0.5) * 0.7; sys.emit(px, py, pz, 0, 0, 0, 0.16, 0.35, 0.8, 0.95, 1, 1, 1, 0, 0, 0); }
      }
    }
  },
};
