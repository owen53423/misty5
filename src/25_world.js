// ============================================================
//  World streaming: terrain chunks + instanced scenery + features
// ============================================================
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = V3(), _s = V3(), _col = new THREE.Color();
const ZERO_M4 = new THREE.Matrix4().makeScale(0, 0, 0);

function buildColumnOffsets(dx) {
  const inner = [];
  const FW = 180;
  for (let o = -FW; o <= FW + 1e-6; o += dx) inner.push(+o.toFixed(3));
  const outer = [];
  let o = FW, step = dx;
  while (o < 1750) { step = Math.min(step * 1.18, 95); o += step; outer.push(o); }
  return Float32Array.from([...outer.map((v) => -v).reverse(), ...inner, ...outer]);
}

const world = {
  chunks: new Map(), jobs: [], cols: null, idx: null, nR: 0, nC: 0, focusS: 0,
  init() {
    this.cols = buildColumnOffsets(Q.dx);
    this.nC = this.cols.length;
    this.nR = Math.round(CHUNK_LEN / Q.ds) + 1;
    const nR = this.nR, nC = this.nC;
    const idx = new (nR * nC > 65000 ? Uint32Array : Uint16Array)((nR - 1) * (nC - 1) * 6);
    let k = 0;
    for (let r = 0; r < nR - 1; r++) for (let j = 0; j < nC - 1; j++) {
      const a = r * nC + j, b = a + 1, c = a + nC, d = c + 1;
      idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = b; idx[k++] = d; idx[k++] = c;
    }
    this.idx = new THREE.BufferAttribute(idx, 1);
  },
  rebuildAll() {
    for (const ch of [...this.chunks.values()]) this.disposeChunk(ch);
    this.jobs = [];
    segCache.clear();
    this.init();
  },
  update(focusS, budgetMs) {
    this.focusS = focusS;
    const cMin = Math.floor((focusS - 200) / CHUNK_LEN), cMax = Math.floor((focusS + Q.viewDist) / CHUNK_LEN);
    for (let c = cMin; c <= cMax; c++) if (!this.chunks.has(c)) this.createChunk(c);
    for (const ch of [...this.chunks.values()]) if (ch.c < cMin - 1 || ch.c > cMax + 1) this.disposeChunk(ch);
    if (this.jobs.length) {
      this.jobs.sort((a, b) => Math.abs(a.s0 + 80 - focusS) - Math.abs(b.s0 + 80 - focusS));
      const t0 = performance.now();
      while (this.jobs.length && performance.now() - t0 < budgetMs) {
        const ch = this.jobs[0];
        if (this.stepChunk(ch, budgetMs - (performance.now() - t0))) this.jobs.shift();
      }
    }
    for (const ch of this.chunks.values()) {
      if (!ch.treeMeshes) continue;
      const dist = Math.max(0, ch.s0 - focusS, focusS - ch.s1);
      const near = dist < 260;
      if (ch.treesNear !== near) { ch.treesNear = near; for (const m of ch.treeMeshes) m.geometry = treeGeoFor(near); }
    }
    evictSegs(focusS);
  },
  flush(maxS) {
    // synchronously finish every queued chunk starting before maxS
    let guard = 0;
    while (guard++ < 400) {
      const job = this.jobs.find((c) => c.s0 < maxS);
      if (!job) break;
      while (!this.stepChunk(job, 1000)) { /* keep going */ }
      this.jobs.splice(this.jobs.indexOf(job), 1);
    }
  },
  createChunk(c) {
    const ch = { c, s0: c * CHUNK_LEN, s1: (c + 1) * CHUNK_LEN, group: new THREE.Group(), ready: false, row: -1, H: null, trees: null, treesNear: null, orbMesh: null, orbHalo: null, rings: [] };
    ch.H = new Float32Array((this.nR + 2) * this.nC);
    this.chunks.set(c, ch);
    this.jobs.push(ch);
    scene.add(ch.group);
  },
  disposeChunk(ch) {
    scene.remove(ch.group);
    ch.group.traverse((o) => {
      if (o.isInstancedMesh) { o.dispose(); }
      else if (o.isMesh || o.isPoints) { if (!o.userData.sharedGeo && o.geometry) o.geometry.dispose(); }
    });
    if (ch.bannerTex) ch.bannerTex.dispose();
    for (const seg of segsForRange(ch.s0, ch.s1)) {
      for (const o of seg.orbs) if (o.ch === ch) { o.ch = null; o.i = -1; o.tobj = null; }
      if (seg.balloons) for (const b of seg.balloons) if (b.ch === ch) { b.ch = null; b.i = -1; }
      if (seg.boxes) for (const b of seg.boxes) if (b.ch === ch) { b.ch = null; b.i = -1; }
    }
    this.chunks.delete(ch.c);
    const j = this.jobs.indexOf(ch);
    if (j >= 0) this.jobs.splice(j, 1);
  },
  stepChunk(ch, budget) {
    const t0 = performance.now();
    const nRv = this.nR, nC = this.nC, cols = this.cols, ds = Q.ds, H = ch.H;
    while (ch.row <= nRv) {
      const r = ch.row, s = ch.s0 + r * ds, c = cx(s), z = -s, base = (r + 1) * nC;
      for (let j = 0; j < nC; j++) H[base + j] = terrainH(c + cols[j], z);
      ch.row++;
      if (performance.now() - t0 > budget && ch.row <= nRv) return false;
    }
    // finish in stages so a slow device never spends one long frame on a chunk
    ch.stage = (ch.stage || 0) + 1;
    const segs = segsForRange(ch.s0, ch.s1);
    if (ch.stage === 1) { buildTerrainMesh(ch); return budget > 1000 ? this.stepChunk(ch, budget) : false; }
    if (ch.stage === 2) { buildTreeMesh(ch, segs); return budget > 1000 ? this.stepChunk(ch, budget) : false; }
    if (ch.stage === 3) { buildRockMesh(ch, segs); buildOrbMesh(ch, segs); buildBalloonMesh(ch, segs); buildBoxMesh(ch, segs); buildRings(ch, segs); return budget > 1000 ? this.stepChunk(ch, budget) : false; }
    buildKickersAndRails(ch, segs);
    if (MAP.halfpipe) buildPipe(ch);
    if (MAP.bigair) buildBigAir(ch, segs);
    buildArches(ch, segs);
    if (MAP.lap) buildRaceTrack(ch, segs);
    if (ch.c === 0) buildStartArea(ch);
    ch.ready = true;
    ch.H = null;
    return true;
  },
  resetForRun() {
    for (const seg of segCache.values()) {
      for (const o of seg.orbs) { o.taken = false; o.token = rollToken(); }
      for (const r of seg.rings) r.passed = false;
      if (seg.balloons) for (const b of seg.balloons) b.popped = false;
      if (seg.boxes) for (const b of seg.boxes) b.taken = false;
    }
    for (const ch of this.chunks.values()) {
      if (!ch.ready) continue;
      const segs = segsForRange(ch.s0, ch.s1);
      if (ch.orbMesh) { ch.group.remove(ch.orbMesh, ch.orbHalo); ch.orbMesh.dispose(); ch.orbHalo.geometry.dispose(); ch.orbMesh = ch.orbHalo = null; }
      for (const t of ch.tokens || []) ch.group.remove(t);
      ch.tokens = [];
      buildOrbMesh(ch, segs);
      if (ch.balloonMesh) { ch.group.remove(ch.balloonMesh); ch.balloonMesh.dispose(); ch.balloonMesh = null; }
      buildBalloonMesh(ch, segs);
      if (ch.boxMesh) { ch.group.remove(ch.boxMesh); ch.boxMesh.dispose(); ch.boxMesh = null; }
      buildBoxMesh(ch, segs);
      for (const r of ch.rings) { r.obj.visible = true; r.obj.scale.setScalar(r.r); }
    }
  },
};

// Exact height of the rendered terrain mesh (triangle interpolation)
function visualH(x, z) {
  const s = -z, ds = Q.ds;
  const i = Math.floor(s / ds), v = s / ds - i;
  const sA = i * ds, sB = sA + ds;
  const cA = cx(sA), cB = cx(sB);
  const off = x - (cA + (cB - cA) * v);
  const offs = world.cols, n = offs.length;
  let lo, hi;
  if (off <= offs[0]) { lo = 0; hi = 1; }
  else if (off >= offs[n - 1]) { lo = n - 2; hi = n - 1; }
  else { lo = 0; hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (offs[m] <= off) lo = m; else hi = m; } }
  const u = clamp((off - offs[lo]) / (offs[hi] - offs[lo]), 0, 1);
  const ha = terrainH(cA + offs[lo], -sA), hb = terrainH(cA + offs[hi], -sA);
  const hc = terrainH(cB + offs[lo], -sB), hd = terrainH(cB + offs[hi], -sB);
  return (u + v <= 1) ? ha + u * (hb - ha) + v * (hc - ha) : hd + (1 - u) * (hc - hd) + (1 - v) * (hb - hd);
}

const SNOW_A = lin('#f6f9ff'), SNOW_B = lin('#dfe8f5'), ROCK_A = lin('#5a5552'), ROCK_B = lin('#837a72'), ICE = lin('#cfe3f7');
function buildTerrainMesh(ch) {
  const nR = world.nR, nC = world.nC, cols = world.cols, ds = Q.ds, H = ch.H;
  const N = nR * nC;
  const pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), colr = new Float32Array(N * 3), uv = new Float32Array(N * 2), groomA = new Float32Array(N);
  const cxr = new Float32Array(nR + 2);
  for (let r = -1; r <= nR; r++) cxr[r + 1] = cx(ch.s0 + r * ds);
  for (let r = 0; r < nR; r++) {
    const s = ch.s0 + r * ds, z = -s, c = cxr[r + 1];
    const cP = cxr[r], cN = cxr[r + 2];
    const runHWr = runHW(s);
    for (let j = 0; j < nC; j++) {
      const vi = r * nC + j;
      const x = c + cols[j], h = H[(r + 1) * nC + j];
      pos[vi * 3] = x; pos[vi * 3 + 1] = h; pos[vi * 3 + 2] = z;
      // tangent across (x) and along (s)
      const jl = j > 0 ? j - 1 : j, jr = j < nC - 1 ? j + 1 : j;
      const txx = cols[jr] - cols[jl], txy = H[(r + 1) * nC + jr] - H[(r + 1) * nC + jl];
      const tsx = (cN + cols[j]) - (cP + cols[j]), tsy = H[(r + 2) * nC + j] - H[r * nC + j], tsz = -2 * ds;
      // n = Tx × Ts, Tx = (txx, txy, 0)
      let nx = txy * tsz, ny = -txx * tsz, nz = txx * tsy - txy * tsx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      nor[vi * 3] = nx; nor[vi * 3 + 1] = ny; nor[vi * 3 + 2] = nz;
      const nv = noise2(x / 38, s / 38);
      let rock = smoothstep(0.84, 0.6, ny) * (0.7 + 0.5 * nv);
      const ac = Math.abs(cols[j]);
      if (ac > 600) rock = Math.max(rock, smoothstep(0.9, 0.7, ny) * (0.6 + 0.4 * nv));
      rock = clamp(rock, 0, 1);
      const sv = 0.5 + 0.5 * nv;
      const groom = ac < 30 ? 0.04 : 0;
      for (let k = 0; k < 3; k++) {
        const snow = lerp(SNOW_A[k], SNOW_B[k], sv * 0.55 + groom) * (k === 2 ? 1 : 1);
        const rk = lerp(ROCK_A[k], ROCK_B[k], sv);
        colr[vi * 3 + k] = lerp(snow, rk, rock);
      }
      uv[vi * 2] = x / 7; uv[vi * 2 + 1] = z / 7;
      groomA[vi] = (1 - smoothstep(0.55, 0.9, ac / runHWr)) * (1 - rock);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aGroom', new THREE.BufferAttribute(groomA, 1));
  g.setIndex(world.idx);
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, MAT.terrain);
  m.receiveShadow = true;
  ch.group.add(m);
  ch.terrain = m;
}

function buildTreeMesh(ch, segs) {
  const near = [], far = [];
  for (const seg of segs) {
    const t = seg.trees;
    for (let i = 0; i < seg.treeN; i++) {
      const s = -t[i * 5 + 1];
      if (s < ch.s0 || s >= ch.s1) continue;
      const off = Math.abs(t[i * 5] - cx(s));
      (off < runHW(s) + 45 ? near : far).push(i * 5, seg);
    }
  }
  const nearLod = Math.max(0, ch.s0 - world.focusS, world.focusS - ch.s1) < 260;
  ch.treeMeshes = [];
  for (const [list, shadow] of [[near, true], [far, false]]) {
    const n = list.length / 2;
    if (!n) continue;
    const mesh = new THREE.InstancedMesh(treeGeoFor(nearLod), MAT.tree, n);
    for (let k = 0; k < n; k++) {
      const o = list[k * 2], t = list[k * 2 + 1].trees;
      const x = t[o], z = t[o + 1], sc = t[o + 2], yaw = t[o + 3], tint = t[o + 4];
      const y = visualH(x, z) - 0.25;
      const wv = 0.85 + (tint - 0.82) * 0.9;
      _e.set((hash1(o + 3) - 0.5) * 0.08, yaw, (hash1(o + 9) - 0.5) * 0.08);
      _q.setFromEuler(_e);
      _m4.compose(_p.set(x, y, z), _q, _s.set(sc * wv, sc, sc * wv));
      mesh.setMatrixAt(k, _m4);
      mesh.setColorAt(k, _col.setRGB(tint, tint * (0.96 + hash1(o) * 0.08), tint));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = shadow;
    mesh.computeBoundingSphere();
    mesh.userData.sharedGeo = true;
    ch.treeMeshes.push(mesh);
    ch.group.add(mesh);
  }
  ch.trees = ch.treeMeshes.length ? ch.treeMeshes[0] : null;
  ch.treesNear = nearLod;
}
function buildRockMesh(ch, segs) {
  const list = [];
  for (const seg of segs) {
    const t = seg.rocks;
    for (let i = 0; i < seg.rockN; i++) { const s = -t[i * 5 + 1]; if (s >= ch.s0 && s < ch.s1) list.push(i * 5, seg); }
  }
  const n = list.length / 2;
  if (!n) return;
  const mesh = new THREE.InstancedMesh(GEO.rock, MAT.rock, n);
  for (let k = 0; k < n; k++) {
    const o = list[k * 2], t = list[k * 2 + 1].rocks;
    const x = t[o], z = t[o + 1], sc = t[o + 2], yaw = t[o + 3], sy = t[o + 4];
    const y = visualH(x, z) - sc * 0.25;
    _e.set(0, yaw, 0); _q.setFromEuler(_e);
    _m4.compose(_p.set(x, y, z), _q, _s.set(sc, sc * sy, sc * (0.8 + hash1(o) * 0.4)));
    mesh.setMatrixAt(k, _m4);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  mesh.userData.sharedGeo = true;
  ch.group.add(mesh);
}

let haloMat = null;
function buildOrbMesh(ch, segs) {
  const list = [];
  for (const seg of segs) for (const o of seg.orbs) if (o.s >= ch.s0 && o.s < ch.s1) list.push(o);
  if (!list.length) return;
  const mesh = new THREE.InstancedMesh(GEO.orb, MAT.orb, list.length);
  const hp = new Float32Array(list.length * 3);
  ch.tokens = ch.tokens || [];
  list.forEach((o, i) => {
    o.ch = ch; o.i = i; o.tobj = null;
    if (o.token && !o.taken) { o.tobj = makeTokenObj(o); ch.tokens.push(o.tobj); ch.group.add(o.tobj); }
    if (o.taken || o.token) { mesh.setMatrixAt(i, ZERO_M4); hp[i * 3 + 1] = -1e5; }
    else { _m4.makeTranslation(o.x, o.y, o.z); mesh.setMatrixAt(i, _m4); hp[i * 3] = o.x; hp[i * 3 + 1] = o.y; hp[i * 3 + 2] = o.z; }
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.userData.sharedGeo = true;
  if (!haloMat) {
    haloMat = new THREE.ShaderMaterial({
      uniforms: { uTime: MAT.orb.userData.uTime, uAtlas: { value: TEX.atlas }, uScale: { value: 600 } },
      vertexShader: `uniform float uTime, uScale; void main(){ vec3 p = position; float ph = p.x * 0.37 + p.z * 0.21; p.y += sin(uTime * 3.0 + ph) * 0.14;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = 1.7 * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uAtlas; void main(){ vec2 uv = gl_PointCoord; uv.y = 1.0 - uv.y; vec4 t = texture2D(uAtlas, uv * vec2(0.25, 0.5) + vec2(0.0, 0.5));
        gl_FragColor = vec4(vec3(0.35, 1.0, 0.92) * t.a * 0.55, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
  }
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.BufferAttribute(hp, 3));
  hg.computeBoundingSphere();
  const halo = new THREE.Points(hg, haloMat);
  halo.frustumCulled = false;
  ch.orbMesh = mesh; ch.orbHalo = halo;
  ch.group.add(mesh, halo);
}
function hideOrb(o) {
  if (o.tobj) { o.tobj.visible = false; o.tobj = null; }
  const ch = o.ch;
  if (!ch || !ch.orbMesh) return;
  ch.orbMesh.setMatrixAt(o.i, ZERO_M4);
  ch.orbMesh.instanceMatrix.needsUpdate = true;
  const a = ch.orbHalo.geometry.attributes.position;
  a.setY(o.i, -1e5); a.needsUpdate = true;
}
// ---------------- Mist Token (a spinning gold coin with a light beam you can see from far away) ----------------
let tokenGeo = null, tokenMats = null;
function makeTokenObj(o) {
  if (!tokenGeo) {
    tokenGeo = {
      coin: new THREE.CylinderGeometry(0.62, 0.62, 0.14, 32).rotateX(Math.PI / 2),
      rim: new THREE.TorusGeometry(0.64, 0.07, 10, 36),
      emblem: new THREE.TorusGeometry(0.3, 0.075, 8, 24, Math.PI * 1.3),
      beam: new THREE.CylinderGeometry(0.42, 0.42, 80, 16, 1, true).translate(0, 40, 0),
    };
    tokenMats = {
      coin: new THREE.MeshStandardMaterial({ color: 0xffcc33, metalness: 0.9, roughness: 0.22, emissive: 0x5b2bd6, emissiveIntensity: 0.35 }),
      rim: new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0xa855f7, emissiveIntensity: 1.4, roughness: 0.3 }),
      beam: new THREE.MeshBasicMaterial({ color: 0xc9a8ff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    };
  }
  const g = new THREE.Group(), spin = new THREE.Group();
  const coin = new THREE.Mesh(tokenGeo.coin, tokenMats.coin), rim = new THREE.Mesh(tokenGeo.rim, tokenMats.rim);
  const em1 = new THREE.Mesh(tokenGeo.emblem, tokenMats.rim), em2 = new THREE.Mesh(tokenGeo.emblem, tokenMats.rim);
  em1.position.z = 0.08; em1.rotation.z = -0.5; em2.position.z = -0.08; em2.rotation.z = -0.5;
  spin.add(coin, rim, em1, em2);
  const beam = new THREE.Mesh(tokenGeo.beam, tokenMats.beam);
  g.add(spin, beam);
  for (const m of [coin, rim, em1, em2, beam]) { m.userData.sharedGeo = true; }
  coin.castShadow = true;
  g.position.set(o.x, o.y + 0.35, o.z);
  g.userData.spin = spin;
  return g;
}
function animateTokens(dt, time) {
  if (tokenMats) tokenMats.beam.opacity = 0.22 + 0.12 * Math.sin(time * 3);
  for (const ch of world.chunks.values()) if (ch.tokens) for (const t of ch.tokens) if (t.visible) { t.userData.spin.rotation.y += dt * 2.6; t.userData.spin.position.y = Math.sin(time * 2.2) * 0.15; }
}

// ---------------- Balloon targets ----------------
let balloonMat = null;
function buildBalloonMesh(ch, segs) {
  const list = [];
  for (const seg of segs) if (seg.balloons) for (const b of seg.balloons) if (b.s >= ch.s0 && b.s < ch.s1) list.push(b);
  if (!list.length) return;
  if (!GEO.balloon) { GEO.balloon = new THREE.SphereGeometry(0.75, 14, 10); GEO.balloon.scale(1, 1.22, 1); }
  if (!balloonMat) {
    balloonMat = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.05 });
    balloonMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = MAT.orb.userData.uTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.y += sin(uTime * 1.7 + instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.17) * 0.3;');
    };
  }
  const mesh = new THREE.InstancedMesh(GEO.balloon, balloonMat, list.length);
  list.forEach((b, i) => {
    b.ch = ch; b.i = i;
    if (b.popped) mesh.setMatrixAt(i, ZERO_M4);
    else { _m4.makeTranslation(b.x, b.y, b.z); mesh.setMatrixAt(i, _m4); }
    _col.set(b.col); mesh.setColorAt(i, _col);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.castShadow = true;
  mesh.userData.sharedGeo = true;
  ch.balloonMesh = mesh;
  ch.group.add(mesh);
}
function hideBalloon(b) {
  const ch = b.ch;
  if (!ch || !ch.balloonMesh) return;
  ch.balloonMesh.setMatrixAt(b.i, ZERO_M4);
  ch.balloonMesh.instanceMatrix.needsUpdate = true;
}
// ---------------- Mystery boxes ----------------
let boxMat = null;
function boxTexture() {
  const c = makeCanvas(128, 128), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 128, 128); gr.addColorStop(0, '#a855f7'); gr.addColorStop(1, '#ec4899');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#ffd23f'; g.lineWidth = 10; g.strokeRect(5, 5, 118, 118);
  g.font = '900 92px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = '#3b0764'; g.strokeText('?', 64, 70);
  g.fillStyle = '#ffffff'; g.fillText('?', 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function buildBoxMesh(ch, segs) {
  if (Game.mode === 'trick') return;   // no guns in a trick battle, so no ? boxes
  const list = [];
  for (const seg of segs) if (seg.boxes) for (const b of seg.boxes) if (b.s >= ch.s0 && b.s < ch.s1) list.push(b);
  if (!list.length) return;
  if (!GEO.mbox) GEO.mbox = new THREE.BoxGeometry(1.4, 1.4, 1.4);
  if (!boxMat) {
    const tex = boxTexture();
    boxMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.35, metalness: 0.1 });
    // spin and bob on the GPU so hundreds of boxes cost nothing
    boxMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = MAT.orb.userData.uTime;
      sh.vertexShader = 'uniform float uTime;\nmat2 mbRot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }\n' + sh.vertexShader
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  float mbA = uTime * 1.7 + instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;\n  objectNormal.xz = mbRot(mbA) * objectNormal.xz;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.xz = mbRot(mbA) * transformed.xz;\n  transformed.y += sin(uTime * 2.3 + mbA) * 0.16;');
    };
  }
  const mesh = new THREE.InstancedMesh(GEO.mbox, boxMat, list.length);
  list.forEach((b, i) => {
    b.ch = ch; b.i = i;
    if (b.taken) mesh.setMatrixAt(i, ZERO_M4);
    else { _m4.makeTranslation(b.x, b.y, b.z); mesh.setMatrixAt(i, _m4); }
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.userData.sharedGeo = true;
  ch.boxMesh = mesh;
  ch.group.add(mesh);
}
function hideBox(b) {
  const ch = b.ch;
  if (!ch || !ch.boxMesh) return;
  ch.boxMesh.setMatrixAt(b.i, ZERO_M4);
  ch.boxMesh.instanceMatrix.needsUpdate = true;
}
// race boxes come back a moment after someone drives through them
function showBox(b) {
  const ch = b.ch;
  if (!ch || !ch.boxMesh) return;
  _m4.makeTranslation(b.x, b.y, b.z);
  ch.boxMesh.setMatrixAt(b.i, _m4);
  ch.boxMesh.instanceMatrix.needsUpdate = true;
}
// ---------------- Race track: boost pads and edge flags ----------------
let padMat = null;
function padTexture() {
  const c = makeCanvas(128, 256), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#ff7a00'); gr.addColorStop(1, '#ffd23f');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 256);
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 2; i++) {
    const y = i * 128 + 24;
    g.beginPath(); g.moveTo(14, y + 70); g.lineTo(64, y + 14); g.lineTo(114, y + 70); g.lineTo(114, y + 100); g.lineTo(64, y + 44); g.lineTo(14, y + 100); g.closePath(); g.fill();
  }
  g.strokeStyle = 'rgba(120,40,0,0.55)'; g.lineWidth = 8; g.strokeRect(4, -10, 120, 276);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
function buildRaceTrack(ch, segs) {
  // boost pads: a small grid that hugs the snow
  for (const seg of segs) for (const p of seg.pads) {
    if (p.s < ch.s0 || p.s >= ch.s1) continue;
    if (!padMat) padMat = new THREE.MeshBasicMaterial({ map: padTexture(), toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const nl = 6, nw = 3, pos = [], uv = [], idx = [];
    for (let i = 0; i <= nl; i++) for (let j = 0; j <= nw; j++) {
      const a = (i / nl * 2 - 1) * p.hl, b = (j / nw * 2 - 1) * p.hw;
      const x = p.x + p.fx * a + p.lx * b, z = p.z + p.fz * a + p.lz * b;
      pos.push(x, visualH(x, z) + 0.06, z);
      uv.push(j / nw, 1 - i / nl);
    }
    for (let i = 0; i < nl; i++) for (let j = 0; j < nw; j++) {
      const a = i * (nw + 1) + j, b = a + nw + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, padMat);
    m.receiveShadow = true;
    ch.group.add(m);
  }
  // red and blue race flags along both edges of the track
  const pb = GB(), POLE = lin('#e5e7eb'), RED = lin('#ef4444'), BLUE = lin('#2563eb');
  for (let s = Math.ceil(ch.s0 / 18) * 18; s < ch.s1; s += 18) {
    if (s < 4) continue;
    const t = trailDir(s), w = runHW(s);
    for (const sgn of [-1, 1]) {
      const off = sgn * (w + 2.5), px = cx(s) + t.lx * off, pz = -s + t.lz * off, py = visualH(px, pz);
      gbCylinder(pb, px, py - 0.2, pz, px, py + 2.0, pz, 0.05, POLE);
      gbBox(pb, px + t.lx * sgn * 0.48, py + 1.7, pz + t.lz * sgn * 0.48, Math.atan2(t.fx, t.fz), 0, 0.9, 0.55, 0.03, (Math.round(s / 18) + (sgn > 0 ? 1 : 0)) % 2 ? RED : BLUE);
    }
  }
  if (pb.p.length) { const m = new THREE.Mesh(gbFinish(pb), MAT.prop); m.castShadow = true; ch.group.add(m); }
}
function buildRings(ch, segs) {
  for (const seg of segs) for (const r of seg.rings) {
    if (r.s < ch.s0 || r.s >= ch.s1) continue;
    const g = new THREE.Group();
    const m1 = new THREE.Mesh(GEO.ring, MAT.ring), m2 = new THREE.Mesh(GEO.ringGlow, MAT.ringGlow);
    m1.userData.sharedGeo = m2.userData.sharedGeo = true;
    g.add(m1, m2);
    g.position.set(r.x, r.y, r.z);
    g.rotation.y = Math.atan2(r.fx, r.fz);
    g.scale.setScalar(r.r);
    g.visible = !r.passed;
    r.obj = g;
    ch.rings.push(r);
    ch.group.add(g);
  }
}

// --- geometry builder helpers (merged, vertex coloured) ---
function GB() { return { p: [], n: [], c: [], i: [] }; }
function gbFinish(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
  g.setIndex(b.i);
  if (b.n.length === b.p.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
  else g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
function gbAddGeometry(b, geo, matrix, color) {
  const g = geo.index ? geo : geo;
  const p = g.attributes.position, n = g.attributes.normal;
  const base = b.p.length / 3;
  const nm = new THREE.Matrix3().getNormalMatrix(matrix);
  const v = V3(), w = V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(matrix);
    w.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
    b.p.push(v.x, v.y, v.z); b.n.push(w.x, w.y, w.z);
    const c = typeof color === 'function' ? color(i, v, w) : color;
    b.c.push(c[0], c[1], c[2]);
  }
  if (g.index) for (let i = 0; i < g.index.count; i++) b.i.push(base + g.index.getX(i));
  else for (let i = 0; i < p.count; i++) b.i.push(base + i);
}
const _cyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1);
const _box = new THREE.BoxGeometry(1, 1, 1);
function gbCylinder(b, ax, ay, az, bx, by, bz, r, color) {
  const d = V3().set(bx - ax, by - ay, bz - az), len = d.length();
  const up = V3().set(0, 1, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize());
  const m = new THREE.Matrix4().compose(V3().set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), q, V3().set(r, len, r));
  gbAddGeometry(b, _cyl, m, color);
}
function gbBox(b, cxp, cyp, czp, yaw, pitch, sx, sy, sz, color) {
  const m = new THREE.Matrix4().compose(V3().set(cxp, cyp, czp), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')), V3().set(sx, sy, sz));
  gbAddGeometry(b, _box, m, color);
}

const C_PACK = lin('#eef4fd'), C_SIDE = lin('#d7e2f0'), C_LIP = lin('#2f7bff'), C_FLAG = lin('#ff6a1a'), C_POLE = lin('#20242c'), C_METAL = lin('#c3cad4');
const C_ROCK = [lin('#5b5f66'), lin('#6e6a64'), lin('#4a4d53'), lin('#7b7f86')], C_POW = lin('#f7faff');
// cliffs, pillows and wind lips are the mountain's own: plain snow, no paint, no flags
const NATURAL = { cliff: 1, pillow: 1, lip: 1 };
function buildKickersAndRails(ch, segs) {
  const kb = GB(), pb = GB();
  let nk = 0;
  for (const seg of segs) for (const k of seg.kickers) {
    if (k.s < ch.s0 || k.s >= ch.s1) continue;
    nk++;
    const us = [];
    const n1 = Math.max(6, Math.ceil(k.L / 0.5));
    for (let i = 0; i <= n1; i++) us.push(-0.5 + (k.L + 0.5) * (i / n1));
    const n2 = Math.max(2, Math.ceil((k.D + 0.6) / 0.45));
    for (let i = 1; i <= n2; i++) us.push(k.L + (k.D + 0.6) * (i / n2));
    const hw = k.W / 2 + 1.0, nv = Math.max(4, Math.ceil((hw * 2) / 0.6));
    const base = kb.p.length / 3;
    for (let a = 0; a < us.length; a++) {
      const u = us[a];
      for (let bI = 0; bI <= nv; bI++) {
        const v = -hw + 2 * hw * (bI / nv);
        const x = k.x0 + k.dx * u + k.lx * v, z = k.z0 + k.dz * u + k.lz * v;
        const hr = kickerH(k, x, z);
        const y = visualH(x, z) + (hr > 0.02 ? hr + 0.03 : -0.08);
        if (NATURAL[k.kind]) {
          // the rock face of a cliff: broken up a little so it doesn't look poured
          const face = k.kind === 'cliff' && u > k.L + 0.05 && hr > 0.3;
          const j = face ? 0.25 * noise2(x * 0.9, z * 0.9 + y) : 0;
          kb.p.push(x - k.dx * j, y, z - k.dz * j);
          kb.c.push(...(face ? C_ROCK[(Math.floor(noise2(x * 0.5, y * 1.7) * 7 + 7) & 3)] : C_POW));
          continue;
        }
        kb.p.push(x, y, z);
        const lip = u > k.L - 0.5 && u <= k.L + 0.01 && hr > 0.25 && k.kind !== 'ramp';
        const side = Math.abs(v) > k.W / 2 - 0.7;
        kb.c.push(...(lip ? C_LIP : side ? C_SIDE : C_PACK));
      }
    }
    for (let a = 0; a < us.length - 1; a++) for (let bI = 0; bI < nv; bI++) {
      const i0 = base + a * (nv + 1) + bI, i1 = i0 + 1, i2 = i0 + nv + 1, i3 = i2 + 1;
      kb.i.push(i0, i1, i2, i1, i3, i2);
    }
    if (k.kind !== 'ramp' && !NATURAL[k.kind]) {
      for (const sgn of [-1, 1]) {
        const v = sgn * (k.W / 2 + 0.6), u = k.L;
        const x = k.x0 + k.dx * u + k.lx * v, z = k.z0 + k.dz * u + k.lz * v, y = visualH(x, z);
        gbCylinder(pb, x, y - 0.2, z, x, y + 2.1, z, 0.03, C_POLE);
        gbBox(pb, x + k.lx * sgn * 0.28, y + 1.85, z + k.lz * sgn * 0.28, Math.atan2(k.lx, k.lz) + Math.PI / 2, 0, 0.02, 0.36, 0.55, C_FLAG);
      }
    }
  }
  if (nk) {
    const g = gbFinish(kb);
    // UVs for snow texture
    const p = g.attributes.position, uvs = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uvs[i * 2] = p.getX(i) / 7; uvs[i * 2 + 1] = p.getZ(i) / 7; }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    const m = new THREE.Mesh(g, MAT.kicker);
    m.receiveShadow = true; m.castShadow = true;
    ch.group.add(m);
  }
  for (const seg of segs) for (const r of seg.rails) {
    if (r.s < ch.s0 || r.s >= ch.s1) continue;
    const top = lin(r.color);
    if (r.type === 'rail') gbCylinder(pb, r.ax, r.ay - (r.rad ? r.rad - 0.06 : 0), r.az, r.bx, r.by - (r.rad ? r.rad - 0.06 : 0), r.bz, r.rad || 0.055, r.rad ? top : C_METAL);
    else {
      const yaw = Math.atan2(r.dx, r.dz), pitch = -Math.asin(r.dy);
      gbBox(pb, (r.ax + r.bx) / 2, (r.ay + r.by) / 2 - 0.12, (r.az + r.bz) / 2, yaw, pitch, r.bw || 0.95, 0.24, r.len, (i, v, w) => (w.y > 0.7 ? top : C_POLE));
    }
    if (r.rad) continue;   // tubes lie on the snow
    const nPost = Math.max(2, Math.ceil(r.len / 3.5));
    for (let i = 0; i <= nPost; i++) {
      const f = i / nPost;
      const x = lerp(r.ax, r.bx, f), y = lerp(r.ay, r.by, f), z = lerp(r.az, r.bz, f);
      gbCylinder(pb, x, visualH(x, z) - 0.2, z, x, y - (r.type === 'box' ? 0.2 : 0.04), z, r.type === 'box' ? 0.07 : 0.04, r.type === 'box' ? C_POLE : top);
    }
  }
  if (pb.p.length) {
    const m = new THREE.Mesh(gbFinish(pb), MAT.prop);
    m.castShadow = true; m.receiveShadow = true;
    ch.group.add(m);
  }
}

// HALFPIPE walls: one smooth mesh per chunk that follows the pipe shape (PIPE in 12_parks.js)
const C_COPING = lin('#2f7bff'), C_DECK = lin('#f4f8ff'), C_BACK = lin('#dfe8f4');
function buildPipe(ch) {
  // columns across the pipe [offset, colour or null]. The coping is a thin crisp stripe: the top 0.3 m
  // of the wall and 0.16 m of deck, with doubled columns so the colour doesn't bleed down the wall.
  const nArc = 24, aMax = Math.asin(PIPE.top), half = [[0, null], [1.5, null], [3, null], [PIPE.F, null]];
  const aC = PIPE.F + Math.sqrt(PIPE.R * PIPE.R - (PIPE.R * Math.cos(aMax) + 0.3) ** 2);
  for (let i = 1; i < nArc; i++) { const a = PIPE.F + PIPE.R * Math.sin(aMax * i / nArc); if (a < aC - 0.01) half.push([a, null]); }
  half.push([aC, C_SIDE], [aC, C_COPING], [PIPE.lip, C_COPING], [PIPE.lip + 0.16, C_COPING], [PIPE.lip + 0.16, C_DECK]);
  for (const a of [PIPE.lip + 0.3, PIPE.lip + PIPE.deck * 0.5, PIPE.lip + PIPE.deck, PIPE.lip + PIPE.deck + PIPE.back * 0.5, PIPE.outer, PIPE.outer + 1.5]) half.push([a, null]);
  const offs = [...half.slice(1).map(([v, c]) => [-v, c]).reverse(), ...half], nC = offs.length;
  const rows = [];
  for (let s = ch.s0; s <= ch.s1 + 0.01; s += 1) if (pipeEnv(s) > 0 || pipeEnv(s - 1) > 0 || pipeEnv(s + 1) > 0) rows.push(s);
  if (rows.length < 2) return;
  const b = GB();
  for (const s of rows) {
    const e = pipeEnv(s), t = trailDir(s), c = cx(s);
    for (let j = 0; j < nC; j++) {
      const [o, col] = offs[j], a = Math.abs(o);
      const x = c + t.lx * o, z = -s + t.lz * o;
      b.p.push(x, terrainH(x, z) + pipeProfile(a) * e + 0.04, z);
      const u = a - PIPE.F;
      b.c.push(...(col || (a > PIPE.lip + PIPE.deck + 0.1 ? C_BACK : a > PIPE.lip ? C_DECK : u > 0 && u > PIPE.uMax - 1.2 ? C_SIDE : C_PACK)));
    }
  }
  for (let r = 0; r < rows.length - 1; r++) {
    if (rows[r + 1] - rows[r] > 1.5) continue;
    for (let j = 0; j < nC - 1; j++) {
      const i0 = r * nC + j, i1 = i0 + 1, i2 = i0 + nC, i3 = i2 + 1;
      b.i.push(i0, i1, i2, i1, i3, i2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
  const p = g.attributes.position, uvs = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uvs[i * 2] = p.getX(i) / 7; uvs[i * 2 + 1] = (p.getZ(i) + p.getY(i)) / 7; }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(b.i);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, MAT.kicker);
  m.receiveShadow = true; m.castShadow = true;
  ch.group.add(m);
}

// BIG AIR: a fine snow mesh over the kicker, table and knuckle (the normal terrain mesh is too coarse
// for a sharp lip), with dye lines on the lip and knuckle and flags at the sides of the lip
const C_DYE = lin('#2f7bff'), C_DYE2 = lin('#7fb4ff');
function buildBigAir(ch, segs) {
  const B = MAP.bigair;
  for (const seg of segs) {
    const sa = seg.s0 + B.mesh[0], sb = seg.s0 + B.mesh[1], lip = bigAirLip(seg);
    if (sb < ch.s0 || sa >= ch.s1) continue;
    const a = Math.max(sa, ch.s0), bEnd = Math.min(sb, ch.s1);
    const rows = [];
    for (let s = a; s <= bEnd + 1e-6;) { rows.push(s); s += Math.abs(s - lip - 0.5) < 2.5 ? 0.2 : 0.5; }
    const w = runHW(lip), offs = [];
    for (let o = -(w + 4); o <= w + 4 + 1e-6; o += 1) offs.push(o);
    const nC = offs.length, b = GB();
    for (const s of rows) {
      const t = trailDir(s), c = cx(s), u = s - seg.s0;
      const lipBand = u > B.lip - 0.45 && u < B.lip + 0.05, knuckle = Math.abs(u - (B.lip + 19)) < 0.3;
      const mark = u > B.lip + 30 && u < B.lip + 115 && ((u - B.lip) % 10) < 0.5;
      for (const o of offs) {
        const x = c + t.lx * o, z = -s + t.lz * o;
        b.p.push(x, terrainH(x, z) + 0.05, z);
        const edge = Math.abs(o) > w - 0.5;
        b.c.push(...(lipBand && !edge ? C_DYE : knuckle && Math.abs(o) % 4 < 2.5 ? C_DYE : mark && Math.abs(o) % 6 < 1.2 ? C_DYE2 : edge ? C_SIDE : C_PACK));
      }
    }
    for (let r = 0; r < rows.length - 1; r++) for (let j = 0; j < nC - 1; j++) {
      const i0 = r * nC + j, i1 = i0 + 1, i2 = i0 + nC, i3 = i2 + 1;
      b.i.push(i0, i1, i2, i1, i3, i2);
    }
    const g = gbFinish(b), pa = g.attributes.position, uvs = new Float32Array(pa.count * 2);
    for (let i = 0; i < pa.count; i++) { uvs[i * 2] = pa.getX(i) / 7; uvs[i * 2 + 1] = (pa.getZ(i) - pa.getY(i)) / 7; }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    const m = new THREE.Mesh(g, MAT.kicker);
    m.receiveShadow = true;
    ch.group.add(m);
    // flags on both sides of the lip
    if (lip >= ch.s0 && lip < ch.s1) {
      const pb = GB(), t = trailDir(lip);
      for (const sgn of [-1, 1]) for (const du of [-6, 0]) {
        const o = sgn * (w - 1.2), x = cx(lip + du) + t.lx * o, z = -(lip + du) + t.lz * o, y = terrainH(x, z);
        gbCylinder(pb, x, y - 0.3, z, x, y + 4.2, z, 0.05, C_POLE);
        gbBox(pb, x - t.lx * sgn * 0.45, y + 3.7, z - t.lz * sgn * 0.45, Math.atan2(t.lx, t.lz) + Math.PI / 2, 0, 0.03, 0.7, 0.9, C_FLAG);
      }
      const pm = new THREE.Mesh(gbFinish(pb), MAT.prop);
      pm.castShadow = true;
      ch.group.add(pm);
    }
  }
}

function makeBannerTexture(big, small, bg, fg) {
  const c = makeCanvas(1024, 128), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, bg[0]); gr.addColorStop(1, bg[1]);
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, 0, 1024, 10); g.fillRect(0, 118, 1024, 10);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  // shrink long names so they never run into the small side labels
  let fs = 82;
  g.font = '900 ' + fs + 'px "Bebas Neue", Impact, "Arial Black", sans-serif';
  const room = small ? 600 : 960;
  while (fs > 40 && g.measureText(big).width > room) { fs -= 4; g.font = '900 ' + fs + 'px "Bebas Neue", Impact, "Arial Black", sans-serif'; }
  g.fillText(big, 512, 68);
  g.font = '700 30px "Nunito", Arial, sans-serif';
  if (small) { g.fillText(small, 140, 66); g.fillText(small, 884, 66); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function buildArchMesh(ch, x, z, s, label, small, bg) {
  const t = trailDir(s);
  const pb = GB();
  const span = MAP.archSpan || 34, hgt = MAP.archH || 9.5;
  const yaw = Math.atan2(t.fx, t.fz);
  const stripeA = lin(bg[0]), stripeB = lin('#ffffff');
  for (const sgn of [-1, 1]) {
    const px = x + t.lx * sgn * span / 2, pz = z + t.lz * sgn * span / 2, py = visualH(px, pz);
    gbCylinder(pb, px, py - 0.5, pz, px, py + hgt, pz, 0.9, (i, v) => (Math.floor((v.y - py) / 1.4) % 2 ? stripeA : stripeB));
  }
  const m = new THREE.Mesh(gbFinish(pb), MAT.prop);
  m.castShadow = true;
  ch.group.add(m);
  const yl = visualH(x + t.lx * -span / 2, z + t.lz * -span / 2), yr = visualH(x + t.lx * span / 2, z + t.lz * span / 2);
  const tex = makeBannerTexture(label, small, bg, '#ffffff');
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(span + 1.6, 4.4), mat);
  banner.position.set(x, Math.max(yl, yr) + hgt - 1.2, z);
  banner.rotation.y = yaw + Math.PI;
  banner.castShadow = true;
  ch.group.add(banner);
  ch.bannerTex = tex;
}
function buildArches(ch, segs) {
  for (const seg of segs) for (const a of seg.arches) {
    if (a.s < ch.s0 || a.s >= ch.s1) continue;
    if (a.label) { buildArchMesh(ch, a.x, a.z, a.s, a.label, MAP.archSmall, a.finish ? ['#dc2626', '#7f1d1d'] : ['#7c3aed', '#4c1d95']); continue; }
    const names = MAP.archNames;
    const label = names ? names[(a.km - 1) % names.length] : a.km + ' KM';
    const small = names ? a.km + ' KM' : MAP.archSmall;
    buildArchMesh(ch, a.x, a.z, a.s, label, small, a.km % 5 === 0 ? ['#ff8a00', '#d9480f'] : ['#2563eb', '#1e3a8a']);
  }
}
function buildStartArea(ch) {
  buildArchMesh(ch, cx(12), -12, 12, MAP.start[0], MAP.start[1], ['#ffcf1f', '#ff8a00']);
  // little wooden start hut with a snowy roof
  const t = trailDir(-10), pb = GB();
  const hx = cx(-10) + t.lx * 24, hz = 10 + t.lz * 24, hy = visualH(hx, hz);
  const yaw = Math.atan2(t.fx, t.fz);
  const wood = lin('#7a4a2a'), wood2 = lin('#5e3820'), snowc = lin('#f4f8ff'), win = lin('#ffd98a');
  gbBox(pb, hx, hy + 1.6, hz, yaw, 0, 6, 3.6, 5, (i, v, w) => (Math.abs(w.y) > 0.5 ? wood2 : (Math.floor(v.y * 2.2) % 2 ? wood : wood2)));
  gbBox(pb, hx, hy + 3.9, hz, yaw, 0, 6.8, 0.5, 5.8, snowc);
  gbBox(pb, hx, hy + 4.6, hz, yaw, 0, 5.6, 0.9, 4.6, snowc);
  gbBox(pb, hx + t.fx * 2.55, hy + 1.9, hz + t.fz * 2.55, yaw, 0, 1.4, 1.1, 0.1, win);
  gbCylinder(pb, hx + 2, hy + 4, hz - 1, hx + 2, hy + 6, hz - 1, 0.25, lin('#3a3a3a'));
  // flags along the start
  for (let i = 0; i < 6; i++) {
    const s = -14 + i * 7, tt = trailDir(s);
    for (const sgn of [-1, 1]) {
      const px = cx(s) + tt.lx * sgn * 9, pz = -s + tt.lz * sgn * 9, py = visualH(px, pz);
      gbCylinder(pb, px, py - 0.2, pz, px, py + 2.2, pz, 0.035, C_POLE);
      gbBox(pb, px + tt.lx * sgn * 0.3, py + 1.95, pz + tt.lz * sgn * 0.3, Math.atan2(tt.lx, tt.lz) + Math.PI / 2, 0, 0.02, 0.4, 0.6, i % 2 ? lin('#ffd23f') : lin('#2f7bff'));
    }
  }
  const m = new THREE.Mesh(gbFinish(pb), MAT.prop);
  m.castShadow = true; m.receiveShadow = true;
  ch.group.add(m);
}
