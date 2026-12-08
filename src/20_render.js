// ============================================================
//  Renderer, quality tiers, sky, backdrop mountains, lights,
//  procedural textures, shared materials & geometries
// ============================================================
const isTouch = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window);
const isChromebook = /CrOS/.test(navigator.userAgent);
const QUALITY = {
  low:  { key: 'low',  label: 'PERFORMANCE', pr: 0.75, ds: 4,   dx: 4,   viewDist: 760,  shadows: 0,    treeDensity: 0.45, particles: 0.5, mist: false, snow: 600 },
  med:  { key: 'med',  label: 'BALANCED',    pr: 1.0,  ds: 3.2, dx: 3.2, viewDist: 920,  shadows: 1024, treeDensity: 0.62, particles: 0.8, mist: true,  snow: 1400 },
  high: { key: 'high', label: 'ULTRA',       pr: Math.min(window.devicePixelRatio || 1, 1.75), ds: 2, dx: 2, viewDist: 1120, shadows: 2048, treeDensity: 1.0, particles: 1, mist: true, snow: 2400 },
};
let Q = QUALITY.med;
let renderer, scene, camera, hemi, sun, sky, backdrop, lake = null;
let dynPR = 1;           // dynamic resolution scale
const MAT = {}, GEO = {}, TEX = {};

const PRESETS = {
  bluebird: { name: 'BLUEBIRD', sunEl: 34, sunAz: 28, sunCol: 0xfff3df, sunInt: 3.1, hemiSky: 0xa9cfff, hemiGround: 0xeef3ff, hemiInt: 1.05,
    zenith: 0x2463c9, horizon: 0xc4ddf6, fog: 0xcfe1f4, fogD: 0.00105, cloud: 0.28, cloudCol: 0xdfe8f3, snow: 0.15, mist: 0xe8f1fb, exposure: 0.95 },
  golden:   { name: 'GOLDEN HOUR', sunEl: 10, sunAz: 62, sunCol: 0xffb36b, sunInt: 2.8, hemiSky: 0x93a9da, hemiGround: 0xffd9bf, hemiInt: 0.95,
    zenith: 0x2b3d7c, horizon: 0xffc596, fog: 0xf1c6a6, fogD: 0.00115, cloud: 0.38, cloudCol: 0xffb48a, snow: 0, mist: 0xffd9c0, exposure: 1.0 },
  misty:    { name: 'MISTY MORNING', sunEl: 22, sunAz: 40, sunCol: 0xfff1e6, sunInt: 1.7, hemiSky: 0xc4d0e4, hemiGround: 0xf2f4f8, hemiInt: 1.35,
    zenith: 0x8fa5c6, horizon: 0xdde5ee, fog: 0xdbe3ec, fogD: 0.0026, cloud: 0.85, cloudCol: 0xe9edf2, snow: 0.85, mist: 0xf4f7fb, exposure: 1.0 },
  // big soft flakes coming straight down under a grey sky
  powder:   { name: 'POWDER DAY', sunEl: 30, sunAz: 35, sunCol: 0xf2f4fa, sunInt: 1.25, hemiSky: 0xc9d4e6, hemiGround: 0xf4f6fa, hemiInt: 1.45,
    zenith: 0x9aaecb, horizon: 0xe2e8f0, fog: 0xdde4ed, fogD: 0.0021, cloud: 0.95, cloudCol: 0xe3e8ef, snow: 1.0, mist: 0xf2f5f9, exposure: 1.02, flake: 1.8, wind: 0.12, haze: 0.35, flurry: 0.45 },
  // sideways snow, gusts that white everything out, and thundersnow
  blizzard: { name: 'BLIZZARD', sunEl: 26, sunAz: 30, sunCol: 0xdde5f2, sunInt: 0.85, hemiSky: 0xb3c0d4, hemiGround: 0xe2e8f0, hemiInt: 1.55,
    zenith: 0x667790, horizon: 0xc3cddb, fog: 0xc5cfdc, fogD: 0.0062, cloud: 1.0, cloudCol: 0xb8c3d2, snow: 1.0, mist: 0xe3e9f1, exposure: 1.0, flake: 1.25, wind: 1, gusts: true, storm: true, haze: 0.8, flurry: 1 },
  // moonlit night with stars and the aurora
  night:    { name: 'NORTHERN LIGHTS', sunEl: 34, sunAz: -38, sunCol: 0xa9c1ff, sunInt: 0.95, hemiSky: 0x40569a, hemiGround: 0x8a9bcc, hemiInt: 0.95,
    zenith: 0x040a22, horizon: 0x1b2d60, fog: 0x1b2850, fogD: 0.00125, cloud: 0.08, cloudCol: 0x27365f, snow: 0.08, mist: 0x2b3b68, exposure: 1.18, stars: 1, aurora: 1 },
};
let preset = PRESETS.bluebird;
const sunDir = new THREE.Vector3(0.4, 0.6, 0.7).normalize();

function initRenderer() {
  const canvas = document.getElementById('gl');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !isChromebook, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Q.pr * dynPR);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.25, 3300);
  scene.fog = new THREE.FogExp2(0xcfe1f4, 0.0011);
  hemi = new THREE.HemisphereLight(0xa9cfff, 0xeef3ff, 1.0);
  scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff3df, 3);
  sun.castShadow = Q.shadows > 0;
  sun.shadow.mapSize.set(Q.shadows || 512, Q.shadows || 512);
  const sc = sun.shadow.camera;
  sc.left = -62; sc.right = 62; sc.top = 62; sc.bottom = -62; sc.near = 1; sc.far = 420;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);
  makeTextures();
  makeMaterials();
  makeSharedGeometry();
  sky = makeSky(); scene.add(sky);
  backdrop = makeBackdrop(); scene.add(backdrop);
  makeLake();
  window.addEventListener('resize', onResize);
  onResize();
}
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (typeof FX !== 'undefined' && FX.onResize) FX.onResize();
}
function setQualityRender(q) {
  Q = q;
  renderer.setPixelRatio(Q.pr * dynPR);
  sun.castShadow = Q.shadows > 0;
  if (Q.shadows > 0 && sun.shadow.mapSize.x !== Q.shadows) {
    sun.shadow.mapSize.set(Q.shadows, Q.shadows);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
}

function applyPreset(p) {
  preset = p;
  const el = p.sunEl * DEG, az = p.sunAz * DEG;
  sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
  sun.color.setHex(p.sunCol); sun.intensity = p.sunInt;
  hemi.color.setHex(p.hemiSky); hemi.groundColor.setHex(p.hemiGround); hemi.intensity = p.hemiInt;
  scene.fog.color.setHex(p.fog); scene.fog.density = p.fogD;
  renderer.toneMappingExposure = p.exposure;
  const u = sky.material.uniforms;
  u.uZenith.value.copy(srgb(p.zenith)); u.uHorizon.value.copy(srgb(p.horizon)); u.uGround.value.copy(srgb(p.fog));
  u.uSunDir.value.copy(sunDir); u.uSunCol.value.copy(srgb(p.sunCol)); u.uCloud.value = p.cloud; u.uCloudCol.value.copy(srgb(p.cloudCol));
  u.uStars.value = p.stars || 0; u.uAurora.value = p.aurora || 0;
  backdrop.material.uniforms.uFog.value.copy(srgb(p.fog));
  backdrop.material.uniforms.uSun.value.copy(sunDir);
  backdrop.material.uniforms.uWarm.value.copy(srgb(p.sunCol));
  backdrop.material.uniforms.uHaze.value = p.haze || 0;
  if (lake) {
    const lu = lake.material.uniforms;
    lu.uFog.value.copy(srgb(p.fog)); lu.uSky.value.copy(srgb(p.horizon)); lu.uSun.value.copy(sunDir); lu.uSunCol.value.copy(srgb(p.sunCol));
    lu.uFogD.value = p.fogD;
  }
  if (MAT.mist) MAT.mist.color.setHex(p.mist);
}

// ---------------- Sky ----------------
function makeSky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: V3() }, uHorizon: { value: V3() }, uGround: { value: V3() },
      uSunDir: { value: V3() }, uSunCol: { value: V3() }, uCloudCol: { value: V3() },
      uCloud: { value: 0.3 }, uTime: { value: 0 }, uStars: { value: 0 }, uAurora: { value: 0 }, uFlash: { value: 0 },
    },
    vertexShader: `varying vec3 vDir;
      void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = vec4(p.xy, p.w * 0.99998, p.w); }`,
    fragmentShader: `uniform vec3 uZenith, uHorizon, uGround, uSunDir, uSunCol, uCloudCol; uniform float uCloud, uTime, uStars, uAurora, uFlash; varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vDir); float y = d.y;
        vec3 col = mix(uHorizon, uZenith, pow(clamp(y, 0.0, 1.0), 0.5));
        col = mix(col, uGround, smoothstep(0.02, -0.05, y));
        float sd = max(dot(d, uSunDir), 0.0);
        if (y > 0.0 && uCloud > 0.01) {
          vec2 uv = d.xz / (y + 0.35) * 1.4 + vec2(uTime * 0.006, uTime * 0.002);
          float n = fbm(uv);
          float c = smoothstep(0.62 - uCloud * 0.32, 0.95, n) * smoothstep(0.05, 0.32, y);
          vec3 cc = mix(uCloudCol, vec3(1.0), pow(sd, 3.0) * 0.6);
          col = mix(col, cc, c * 0.85);
        }
        // stars that twinkle
        if (uStars > 0.0 && y > 0.0) {
          vec2 sp = d.xz / (y + 0.18) * 70.0, ip = floor(sp);
          float h = hash(ip), tw = 0.6 + 0.4 * sin(uTime * (1.5 + h * 3.0) + h * 40.0);
          float star = step(0.986, h) * smoothstep(0.42, 0.0, length(fract(sp) - 0.5)) * tw;
          col += vec3(0.85, 0.9, 1.0) * star * uStars * smoothstep(0.02, 0.2, y);
        }
        // northern lights: slow green and violet curtains
        if (uAurora > 0.0 && y > 0.03) {
          vec2 ap = d.xz / (y + 0.45);
          float band = fbm(vec2(ap.x * 1.2 + uTime * 0.025, ap.y * 0.35 - uTime * 0.01));
          float curtain = smoothstep(0.42, 0.7, band) * smoothstep(0.06, 0.28, y) * smoothstep(0.95, 0.45, y);
          float rays = 0.55 + 0.45 * sin(ap.x * 14.0 + band * 7.0 + uTime * 0.5);
          vec3 ac = mix(vec3(0.15, 1.0, 0.55), vec3(0.6, 0.35, 1.0), smoothstep(0.25, 0.7, y));
          col += ac * curtain * rays * uAurora * 0.6;
        }
        col += uSunCol * (pow(sd, 1400.0) * 3.0 + pow(sd, 60.0) * 0.28 + pow(sd, 7.0) * 0.10);
        col = mix(col, vec3(0.95, 0.97, 1.0), uFlash);
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  m.scale.setScalar(3000);
  m.renderOrder = -100;
  m.frustumCulled = false;
  return m;
}

// ---------------- Distant mountain ring ----------------
function makeBackdrop() {
  const pos = [], col = [], haze = [], idx = [];
  const bd = MAP.backdrop;
  const rings = [{ R: 2350, base: bd[0].base, amp: bd[0].amp, hz: [1, 0.62, 0.38], seed: bd[0].seed }, { R: 2750, base: bd[1].base, amp: bd[1].amp, hz: [1, 0.78, 0.56], seed: bd[1].seed }];
  const bottom = MAP.lake ? -(MAP.lake.depth + 380) : -260;
  let vbase = 0;
  for (const rg of rings) {
    const N = 220;
    for (let i = 0; i <= N; i++) {
      const th = (i / N) * TAU;
      const ca = Math.cos(th), sa = Math.sin(th);
      const n = ridged2(ca * 2.2 + rg.seed, sa * 2.2 - rg.seed, 4);
      const h = rg.base + rg.amp * Math.pow(n, 1.7);
      const facet = 0.78 + 0.22 * Math.sin(th * 23 + n * 9);
      const rows = [[bottom, rg.hz[0], 0.55, 1], [rg.base * 0.55, rg.hz[1], 0.62, 1], [h, rg.hz[2], 1.0, facet]];
      for (const [y, hz, snow, fc] of rows) {
        pos.push(ca * rg.R, y, sa * rg.R);
        const rock = [0.42, 0.48, 0.60], white = [0.93, 0.95, 1.0];
        const t = snow * fc;
        col.push(lerp(rock[0], white[0], t), lerp(rock[1], white[1], t), lerp(rock[2], white[2], t));
        haze.push(hz);
      }
    }
    for (let i = 0; i < N; i++) {
      for (let r = 0; r < 2; r++) {
        const a = vbase + i * 3 + r, b = a + 1, c = vbase + (i + 1) * 3 + r, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    vbase += (N + 1) * 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aHaze', new THREE.Float32BufferAttribute(haze, 1));
  g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uFog: { value: V3() }, uSun: { value: V3() }, uWarm: { value: V3() }, uHaze: { value: 0 } },
    vertexShader: `attribute vec3 aCol; attribute float aHaze; varying vec3 vCol; varying float vHaze; varying vec3 vP;
      void main(){ vCol = aCol; vHaze = aHaze; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uFog, uSun, uWarm; uniform float uHaze; varying vec3 vCol; varying float vHaze; varying vec3 vP;
      void main(){ vec3 dir = normalize(vec3(vP.x, 0.0, vP.z)); float lit = 0.82 + 0.18 * dot(dir, normalize(vec3(uSun.x, 0.0, uSun.z)));
        vec3 c = vCol * lit * mix(vec3(1.0), uWarm, 0.18); gl_FragColor = vec4(mix(c, uFog, clamp(vHaze + uHaze * (1.0 - vHaze), 0.0, 1.0)), 1.0); }`,
    side: THREE.DoubleSide, fog: false, toneMapped: false, depthWrite: true,
  });
  const m = new THREE.Mesh(g, mat);
  m.renderOrder = -90;
  m.frustumCulled = false;
  return m;
}

// swap the distant mountains (and lake) when the map changes
function rebuildBackdrop() {
  scene.remove(backdrop); backdrop.geometry.dispose(); backdrop.material.dispose();
  backdrop = makeBackdrop(); scene.add(backdrop);
  makeLake();
  applyPreset(preset);
}

// ---------------- Lake (Mt. Rose: Lake Tahoe far below) ----------------
function makeLake() {
  if (lake) { scene.remove(lake); lake.geometry.dispose(); lake.material.dispose(); lake = null; }
  if (!MAP.lake) return;
  const g = new THREE.CircleGeometry(3200, 96);
  g.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uFog: { value: V3() }, uSky: { value: V3() }, uDeep: { value: srgb(0x0a4796) }, uSun: { value: V3() }, uSunCol: { value: V3() }, uTime: { value: 0 }, uFogD: { value: 0.001 } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 uFog, uSky, uDeep, uSun, uSunCol; uniform float uTime, uFogD; varying vec3 vW;
      void main(){
        vec3 v = cameraPosition - vW; float d = length(v); v /= d;
        float w1 = sin(vW.x * 0.045 + uTime * 0.7) * sin(vW.z * 0.05 - uTime * 0.5);
        float w2 = sin(vW.x * 0.13 - uTime * 1.1 + vW.z * 0.07);
        vec3 n = normalize(vec3(w1 * 0.035 + w2 * 0.02, 1.0, w2 * 0.03));
        float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 col = mix(uDeep, uSky, 0.12 + 0.7 * fres);
        vec3 r = reflect(-v, n);
        col += uSunCol * pow(max(dot(r, uSun), 0.0), 220.0) * 2.0;
        float f = uFogD * 0.36 * d;
        gl_FragColor = vec4(mix(col, uFog, clamp(1.0 - exp(-f * f), 0.0, 0.9)), 1.0);
      }`,
    fog: false, toneMapped: false,
  });
  lake = new THREE.Mesh(g, mat);
  lake.frustumCulled = false;
  scene.add(lake);
}
function lakeLevel(s) { return baseH(Math.max(0, s)) - MAP.lake.depth; }

// ---------------- Procedural textures ----------------
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tileNoise(N, octaves, seed) {
  // periodic value noise, values 0..1
  const out = new Float32Array(N * N);
  let amp = 1, tot = 0;
  for (let o = 0; o < octaves; o++) {
    const P = 4 << o;
    const lat = new Float32Array(P * P);
    for (let i = 0; i < P * P; i++) lat[i] = hash1(i * 31 + o * 977 + seed * 7919);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = x / N * P, fy = y / N * P;
      const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = lat[(iy % P) * P + (ix % P)], b = lat[(iy % P) * P + ((ix + 1) % P)];
      const c = lat[((iy + 1) % P) * P + (ix % P)], d = lat[((iy + 1) % P) * P + ((ix + 1) % P)];
      out[y * N + x] += amp * lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
    }
    tot += amp; amp *= 0.55;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function makeTextures() {
  const N = 256;
  const hgt = tileNoise(N, 5, 11);
  const c = makeCanvas(N, N), g = c.getContext('2d'), img = g.createImageData(N, N);
  const cn = makeCanvas(N, N), gn = cn.getContext('2d'), imn = gn.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, h = hgt[i];
    const sp = hash2(x, y) > 0.9965 ? 1 : 0;
    const v = Math.min(255, 228 + h * 27 + sp * 30);
    img.data[i * 4] = v - 3; img.data[i * 4 + 1] = v - 1; img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = 255;
    const hl = hgt[y * N + ((x + N - 1) % N)], hr = hgt[y * N + ((x + 1) % N)];
    const hu = hgt[((y + N - 1) % N) * N + x], hd = hgt[((y + 1) % N) * N + x];
    let nx = (hl - hr) * 3.2, ny = (hu - hd) * 3.2, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    imn.data[i * 4] = (nx * 0.5 + 0.5) * 255; imn.data[i * 4 + 1] = (ny * 0.5 + 0.5) * 255; imn.data[i * 4 + 2] = (nz * 0.5 + 0.5) * 255; imn.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0); gn.putImageData(imn, 0, 0);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  TEX.snow = new THREE.CanvasTexture(c);
  TEX.snow.colorSpace = THREE.SRGBColorSpace;
  TEX.snowN = new THREE.CanvasTexture(cn);
  for (const t of [TEX.snow, TEX.snowN]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; }
  // packed snow in a ski track: fine streaks running along the track (u = across, v = along)
  {
    const W = 64, H = 256, tc = makeCanvas(W, H), tg = tc.getContext('2d'), ti = tg.createImageData(W, H);
    const streak = []; for (let x = 0; x < W; x++) streak.push(0.9 + hash1(x * 13 + 7) * 0.1 - (hash1(x * 5 + 1) > 0.82 ? 0.07 : 0));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, n = hash2(x * 3 + 11, y * 7 + 5);
      const v = Math.min(255, 255 * (streak[x] + (n - 0.5) * 0.05 + (n > 0.993 ? 0.12 : 0)));
      ti.data[i] = v - 2; ti.data[i + 1] = v; ti.data[i + 2] = 255; ti.data[i + 3] = 255;
    }
    tg.putImageData(ti, 0, 0);
    TEX.track = new THREE.CanvasTexture(tc);
    TEX.track.colorSpace = THREE.SRGBColorSpace;
    TEX.track.wrapS = THREE.ClampToEdgeWrapping; TEX.track.wrapT = THREE.RepeatWrapping; TEX.track.anisotropy = aniso;
  }
  // soft cloud puff for mist wisps
  const m = makeCanvas(256, 128), mg = m.getContext('2d');
  const mn = tileNoise(128, 4, 5);
  const mi = mg.createImageData(256, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) {
    const dx = (x - 128) / 128, dy = (y - 64) / 64;
    const r = Math.sqrt(dx * dx + dy * dy);
    const a = clamp(1 - r, 0, 1) ** 1.6 * (0.45 + 0.55 * mn[(y % 128) * 128 + (x % 128)]);
    const i = (y * 256 + x) * 4;
    mi.data[i] = mi.data[i + 1] = mi.data[i + 2] = 255; mi.data[i + 3] = a * 255;
  }
  mg.putImageData(mi, 0, 0);
  TEX.mist = new THREE.CanvasTexture(m);
  TEX.mist.colorSpace = THREE.SRGBColorSpace;
  // particle atlas 4x2: circle, sparkle, heart, square, snowflake, ring, star, smoke
  const A = makeCanvas(512, 256), ag = A.getContext('2d');
  const cell = (i) => [(i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 64];
  ag.fillStyle = '#fff'; ag.strokeStyle = '#fff';
  { const [x, y] = cell(0); const gr = ag.createRadialGradient(x, y, 0, x, y, 60); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ag.fillStyle = gr; ag.fillRect(x - 64, y - 64, 128, 128); }
  { const [x, y] = cell(1); ag.fillStyle = '#fff'; ag.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 9 : 58; ag.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ag.closePath(); ag.fill(); const gr = ag.createRadialGradient(x, y, 0, x, y, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ag.fillStyle = gr; ag.fillRect(x - 32, y - 32, 64, 64); }
  { const [x, y] = cell(2); ag.fillStyle = '#fff'; ag.beginPath(); ag.moveTo(x, y + 44); ag.bezierCurveTo(x - 70, y - 4, x - 34, y - 58, x, y - 22); ag.bezierCurveTo(x + 34, y - 58, x + 70, y - 4, x, y + 44); ag.fill(); }
  { const [x, y] = cell(3); ag.fillStyle = '#fff'; ag.fillRect(x - 34, y - 22, 68, 44); }
  { const [x, y] = cell(4); ag.lineWidth = 9; ag.lineCap = 'round'; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; const ex = x + Math.cos(a) * 54, ey = y + Math.sin(a) * 54; ag.beginPath(); ag.moveTo(x, y); ag.lineTo(ex, ey); ag.stroke(); for (const f of [0.55, 0.78]) { const bx = x + Math.cos(a) * 54 * f, by = y + Math.sin(a) * 54 * f; for (const sgn of [-1, 1]) { ag.beginPath(); ag.moveTo(bx, by); ag.lineTo(bx + Math.cos(a + sgn * 0.8) * 16, by + Math.sin(a + sgn * 0.8) * 16); ag.stroke(); } } } }
  { const [x, y] = cell(5); ag.lineWidth = 7; ag.beginPath(); ag.arc(x, y, 50, 0, TAU); ag.stroke(); ag.fillStyle = 'rgba(255,255,255,0.18)'; ag.fill(); ag.fillStyle = 'rgba(255,255,255,0.9)'; ag.beginPath(); ag.arc(x - 20, y - 20, 9, 0, TAU); ag.fill(); }
  { const [x, y] = cell(6); ag.fillStyle = '#fff'; ag.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 22 : 56; ag.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ag.closePath(); ag.fill(); }
  { const [x, y] = cell(7); for (let i = 0; i < 9; i++) { const ox = x + (hash1(i * 3) - 0.5) * 50, oy = y + (hash1(i * 7 + 1) - 0.5) * 50, r = 22 + hash1(i * 11) * 22; const gr = ag.createRadialGradient(ox, oy, 0, ox, oy, r); gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ag.fillStyle = gr; ag.beginPath(); ag.arc(ox, oy, r, 0, TAU); ag.fill(); } }
  TEX.atlas = new THREE.CanvasTexture(A);
}

// ---------------- Materials ----------------
function makeMaterials() {
  MAT.terrain = new THREE.MeshStandardMaterial({ vertexColors: true, map: TEX.snow, normalMap: TEX.snowN, normalScale: new THREE.Vector2(0.75, 0.75), roughness: 0.9, metalness: 0 });
  MAT.terrain.userData.sun = { value: sunDir };
  MAT.terrain.onBeforeCompile = (sh) => {
    sh.uniforms.uSunD = MAT.terrain.userData.sun;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGroom; varying float vGroom; varying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGroom = aGroom; vWP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGroom; varying vec3 vWP; uniform vec3 uSunD;\nfloat h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float camD = length(vWP - cameraPosition);
        float fadeN = 1.0 - smoothstep(25.0, 140.0, camD);
        float cord = 0.5 + 0.5 * sin(vWP.x * 7.0 + sin(vWP.z * 0.031) * 3.0);
        diffuseColor.rgb *= 1.0 - 0.06 * vGroom * cord * fadeN;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 gc = floor(vWP.xz * 14.0);
        float glint = step(0.9965, h21(gc)) * (1.0 - smoothstep(4.0, 45.0, camD));
        vec3 vdir = normalize(cameraPosition - vWP);
        float facing = pow(max(dot(normalize(vdir + uSunD), vec3(0.0, 1.0, 0.0)), 0.0), 6.0);
        totalEmissiveRadiance += vec3(glint * facing * 2.2);`);
  };
  MAT.tree = new THREE.MeshLambertMaterial({ vertexColors: true });
  MAT.rock = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  MAT.kicker = new THREE.MeshStandardMaterial({ vertexColors: true, map: TEX.snow, roughness: 0.82, metalness: 0 });
  MAT.prop = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 });
  MAT.orb = new THREE.MeshStandardMaterial({ color: 0x8ff7ea, emissive: 0x2ee6d0, emissiveIntensity: 1.25, roughness: 0.25, metalness: 0.1, flatShading: true });
  MAT.orb.userData.uTime = { value: 0 };
  MAT.orb.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = MAT.orb.userData.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21;
        #else
          float ph = 0.0;
        #endif
        float ang = uTime * 2.2 + ph; float ca = cos(ang), sa = sin(ang);
        transformed = vec3(ca * transformed.x + sa * transformed.z, transformed.y + sin(uTime * 3.0 + ph) * 0.14, -sa * transformed.x + ca * transformed.z);`);
  };
  MAT.ring = new THREE.MeshBasicMaterial({ color: 0xffd23f, toneMapped: false });
  MAT.ringGlow = new THREE.MeshBasicMaterial({ color: 0xffa21f, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  MAT.banner = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  MAT.mist = new THREE.MeshBasicMaterial({ map: TEX.mist, transparent: true, opacity: 0.3, depthWrite: false, color: 0xffffff });
  // packed-snow tracks: glossier than fresh snow, with optional snowmobile tread bars
  MAT.track = new THREE.MeshStandardMaterial({ vertexColors: true, map: TEX.track, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, roughness: 0.5, metalness: 0 });
  MAT.track.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTread; varying float vTread;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTread = aTread;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTread;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 1.0 - vTread * 0.2 * step(0.5, fract(vMapUv.y * 18.0)) * smoothstep(0.12, 0.3, vMapUv.x) * smoothstep(0.88, 0.7, vMapUv.x);');
  };
}

// ---------------- Shared geometry ----------------
function makePineGeometry(tiers, seg) {
  const P = [], C = [], I = [];
  const add = (x, y, z, c) => { P.push(x, y, z); C.push(c[0], c[1], c[2]); return P.length / 3 - 1; };
  const bark = lin('#4a3324'), green = lin('#1d4a2c'), dark = lin('#11301d'), snow = lin('#f2f7ff');
  // trunk
  const tb = [], tt = [];
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; tb.push(add(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3, bark)); tt.push(add(Math.cos(a) * 0.17, 3.2, Math.sin(a) * 0.17, bark)); }
  for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; I.push(tb[i], tt[i], tb[j], tb[j], tt[i], tt[j]); }
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers;
    const y0 = 1.4 + f * 7.6, top = y0 + 3.3 * (1 - f * 0.25), r = 2.6 * (1 - f * 0.78);
    const snowAmt = 0.55 + f * 0.35;
    const mixc = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
    const apex = add(0, top, 0, mixc(green, snow, snowAmt));
    const ringU = [], ringB = [], ringS = [], ringIn = [];
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * TAU + t * 0.7;
      const j1 = 0.85 + 0.3 * hash1(t * 131 + i * 17), j2 = 0.9 + 0.2 * hash1(t * 71 + i * 29);
      const ca = Math.cos(a), sa = Math.sin(a);
      ringU.push(add(ca * r * 0.42 * j2, y0 + (top - y0) * 0.58, sa * r * 0.42 * j2, mixc(green, snow, snowAmt * 0.9)));
      ringB.push(add(ca * r * j1, y0 + 0.05, sa * r * j1, mixc(green, snow, 0.12)));
      ringS.push(add(ca * r * j1 * 1.03, y0 - 0.32, sa * r * j1 * 1.03, green));
      ringIn.push(add(ca * r * 0.22, y0 + 0.25, sa * r * 0.22, dark));
    }
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      I.push(apex, ringU[j], ringU[i]);
      I.push(ringU[i], ringU[j], ringB[i], ringB[i], ringU[j], ringB[j]);
      I.push(ringB[i], ringB[j], ringS[i], ringS[i], ringB[j], ringS[j]);
      I.push(ringS[i], ringS[j], ringIn[i], ringIn[i], ringS[j], ringIn[j]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}
function makeRockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  const cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = Math.round(x * 100) * 7 + Math.round(y * 100) * 131 + Math.round(z * 100) * 977 + seed;
    const j = 0.78 + 0.4 * hash1(k);
    p.setXYZ(i, x * j, Math.max(y * j * 0.8, -0.35), z * j);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal;
  const rock = lin('#5f5b57'), rock2 = lin('#7a746d'), snow = lin('#f0f5ff');
  for (let i = 0; i < p.count; i++) {
    const tri = Math.floor(i / 3);
    const ny = n.getY(i);
    const s = ny > 0.5 ? 1 : 0;
    const v = hash1(tri * 13 + seed);
    const base = [lerp(rock[0], rock2[0], v), lerp(rock[1], rock2[1], v), lerp(rock[2], rock2[2], v)];
    cols[i * 3] = s ? snow[0] : base[0]; cols[i * 3 + 1] = s ? snow[1] : base[1]; cols[i * 3 + 2] = s ? snow[2] : base[2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}
function makeSharedGeometry() {
  GEO.treeHi = makePineGeometry(5, 9);
  GEO.treeMid = makePineGeometry(4, 7);
  GEO.treeLo = makePineGeometry(3, 6);
  GEO.treeMin = makePineGeometry(2, 5);
  GEO.rock = makeRockGeometry(5);
  GEO.orb = new THREE.OctahedronGeometry(0.42, 0);
  GEO.ring = new THREE.TorusGeometry(1, 0.07, 10, 48);
  GEO.ringGlow = new THREE.TorusGeometry(1, 0.2, 8, 48);
}
function treeGeoFor(near) {
  if (Q.key === 'high') return near ? GEO.treeHi : GEO.treeLo;
  if (Q.key === 'med') return near ? GEO.treeMid : GEO.treeLo;
  return near ? GEO.treeLo : GEO.treeMin;
}
