// ============================================================
//  Terrain & world layout — deterministic, endless mountain
//  Downhill = -Z.  s = -z is distance down the mountain.
// ============================================================
const CHUNK_LEN = 160;
const ZONE_LEN = 600;

const ZONE_INFO = {
  powder: { name: 'POWDER FIELDS', color: '#7dd3fc' },
  park:   { name: 'TERRAIN PARK',  color: '#ffd93b' },
  forest: { name: 'PINE FOREST',   color: '#4ade80' },
  moguls: { name: 'MOGUL ALLEY',   color: '#f472b6' },
  canyon: { name: 'MISTY CANYON',  color: '#c4b5fd' },
  race:   { name: 'RACEWAY',       color: '#fb923c' },
  halfpipe:    { name: 'HALFPIPE',    color: '#93c5fd' },
  bigair:      { name: 'BIG AIR',     color: '#fca5a5' },
  railjam:     { name: 'RAIL JAM',    color: '#fde68a' },
  backcountry: { name: 'BACKCOUNTRY', color: '#a7f3d0' },
};
const zoneCache = new Map();
let zoneTop = -1;   // highest zone worked out so far
function zoneTypeOf(k) {
  if (!(k >= 0 && k < 1e7)) return 'powder';
  if (k < MAP.seq0.length) return MAP.seq0[k];
  const v = zoneCache.get(k);
  if (v) return v;
  // work out every zone up to k in order (each one depends on the one before)
  const opts = MAP.zonePool, n0 = MAP.seq0.length;
  for (let j = Math.max(n0, zoneTop + 1); j <= k; j++) {
    const prev = j - 1 < n0 ? MAP.seq0[j - 1] || 'powder' : zoneCache.get(j - 1);
    let t = opts[Math.floor(hash1(j * 7919 + MAP.seed) * opts.length)];
    if (t === prev && !MAP.allowRepeat) t = opts[Math.floor(hash1(j * 104729 + 31) * opts.length)];
    if (t === prev && !MAP.allowRepeat) t = prev === 'park' ? 'powder' : 'park';
    zoneCache.set(j, t); zoneTop = j;
  }
  return zoneCache.get(k);
}
function zoneAmount(type, s) {
  const k = Math.floor(s / ZONE_LEN), u = s - k * ZONE_LEN;
  const w = zoneTypeOf(k) === type ? 1 : 0;
  if (u < 45) {
    const wp = zoneTypeOf(k - 1) === type ? 1 : 0;
    if (wp !== w) return lerp(wp, w, smoothstep(-45, 45, u));
  } else if (u > ZONE_LEN - 45) {
    const wn = zoneTypeOf(k + 1) === type ? 1 : 0;
    if (wn !== w) return lerp(w, wn, smoothstep(-45, 45, u - ZONE_LEN));
  }
  return w;
}

// Trail centre line, its slope and half-width.
// Race tracks (MAP.lap) use waves that fit a lap exactly, so every lap has the same bends.
function cx(s) {
  const c = MAP.curve;
  if (MAP.lap) { const w = TAU / MAP.lap; return c[0] * Math.sin(w * s) + c[1] * Math.sin(3 * w * s + 1.7) + c[2] * Math.sin(7 * w * s + 0.4); }
  return c[0] * Math.sin(s / 950) + c[1] * Math.sin(s / 380 + 1.7) + c[2] * Math.sin(s / 170 + 0.4);
}
function cxd(s) {
  const c = MAP.curve;
  if (MAP.lap) { const w = TAU / MAP.lap; return w * (c[0] * Math.cos(w * s) + 3 * c[1] * Math.cos(3 * w * s + 1.7) + 7 * c[2] * Math.cos(7 * w * s + 0.4)); }
  return (c[0] / 950) * Math.cos(s / 950) + (c[1] / 380) * Math.cos(s / 380 + 1.7) + (c[2] / 170) * Math.cos(s / 170 + 0.4);
}
const RUN_W = [118, 38];
function runHW(s) { const W = MAP.runW || RUN_W; return (W[0] + W[1] * noise2(s / 520, 3.3)) * (1 - 0.58 * zoneAmount('canyon', s)); }
// laps on a race track: which lap a distance is in (1 = first) and where in the lap it is
function lapLen() { return MAP.lap || 0; }
function lapSegs() { return MAP.lap ? Math.max(1, Math.round(MAP.lap / ZONE_LEN)) : 0; }
// Extra drop inside steep canyon zones (The Chutes on Mt. Rose): steepness ramps in and out over 60 m
const CHUTE_FULL = 540;  // integral of the steepness profile across one zone
const chuteBaseCache = new Map();
function chuteBase(k) {
  if (!(k > 0 && k < 1e7)) return 0;
  let v = chuteBaseCache.get(k);
  if (v === undefined) { v = chuteBase(k - 1) + (zoneTypeOf(k - 1) === 'canyon' ? CHUTE_FULL : 0); chuteBaseCache.set(k, v); }
  return v;
}
function chuteDrop(s) {
  if (!MAP.chuteGrade || s <= 0) return 0;
  const k = Math.floor(s / ZONE_LEN), u = s - k * ZONE_LEN;
  let part = 0;
  if (zoneTypeOf(k) === 'canyon') part = u < 60 ? 0.5 * u * u / 60 : u <= 540 ? 30 + (u - 60) : CHUTE_FULL - 0.5 * (600 - u) * (600 - u) / 60;
  return MAP.chuteGrade * (chuteBase(k) + part);
}
function rawBaseH(s) {
  if (MAP.lap) { const w = TAU / MAP.lap; return -(MAP.grade * s + 9 * Math.sin(3 * w * s) + 5 * Math.sin(8 * w * s + 2.1) + 1.5 * Math.sin(19 * w * s + 0.7)); }
  if (PROF) return -profileDrop(s);
  const wv = MAP.wave ?? 1;   // how rolling the slope is (parks keep it smooth)
  return -(MAP.grade * s + wv * (30 * Math.sin(s / 520) + 14 * Math.sin(s / 210 + 2.1) + 6 * Math.sin(s / 95 + 0.7))) - chuteDrop(s);
}
// MAP.profile: the same slope shape over and over (Big Air). pts = [metres into the lap, steepness],
// joined by straight lines, so the slope bends smoothly from one steepness to the next
let PROF = null;
function profileSetup() {
  const P = MAP.profile;
  if (!P) { PROF = null; return; }
  const pts = P.pts, cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + (pts[i][0] - pts[i - 1][0]) * (pts[i][1] + pts[i - 1][1]) / 2);
  PROF = { len: P.len, pts, cum, lapDrop: cum[cum.length - 1] };
}
// how far the slope has dropped after s metres
function profileDrop(s) {
  const P = PROF, pts = P.pts;
  if (s < 0) return s * pts[0][1];
  const k = Math.floor(s / P.len), u = s - k * P.len;
  let i = 1;
  while (i < pts.length - 1 && pts[i][0] < u) i++;
  const u0 = pts[i - 1][0], g0 = pts[i - 1][1], t = u - u0;
  const g = g0 + (pts[i][1] - g0) * t / (pts[i][0] - u0);
  return k * P.lapDrop + P.cum[i - 1] + t * (g0 + g) / 2;
}
// steepness of the slope at s (drop per metre)
function profileGrade(s) {
  if (!PROF) return MAP.grade;
  const u = ((s % PROF.len) + PROF.len) % PROF.len, pts = PROF.pts;
  let i = 1;
  while (i < pts.length - 1 && pts[i][0] < u) i++;
  return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * (u - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
}
let BASE_TOP = 0;
// call after changing MAP: clears everything cached from the old mountain
function terrainMapChanged() {
  zoneCache.clear(); zoneTop = -1;
  chuteBaseCache.clear();
  profileSetup();
  BASE_TOP = rawBaseH(-12);
}
function baseH(s) {
  if (s >= -12) return rawBaseH(s);
  // flat summit plateau above the start (top station), then the peak rises behind it
  const plateau = BASE_TOP + 0.04 * (-12 - s) + (s < -150 ? 0.45 * (-150 - s) * smoothstep(-150, -260, s) : 0);
  return lerp(rawBaseH(s), plateau, smoothstep(-12, -30, s));
}
function wallW(s, side) { return (150 + 50 * noise2(s / 330, side * 3.1 + 11)) * (1 - zoneAmount('canyon', s) * 0.45) * (MAP.wallW || 1); }
function trailDir(s) {
  const d = cxd(s), len = Math.sqrt(1 + d * d);
  return { fx: d / len, fz: -1 / len, lx: 1 / len, lz: d / len };
}

function terrainH(x, z) {
  const s = -z;
  const c = cx(s), dx = x - c, adx = dx < 0 ? -dx : dx;
  const canyon = zoneAmount('canyon', s);
  const RW = MAP.runW || RUN_W, w = (RW[0] + RW[1] * noise2(s / 520, 3.3)) * (1 - 0.58 * canyon);
  let h = baseH(s);
  const r = adx / w;
  h += MAP.flat ? (r < 1 ? 0 : (adx - w) * 0.3) : r < 1 ? 7 * r * r : 7 + 14 * (r - 1);
  const side = dx < 0 ? -1 : 1;
  const wH = (58 + 48 * (0.5 + 0.5 * noise2(s / 420, side * 7.7))) * (1 + canyon * 0.7);
  const wW = (150 + 50 * noise2(s / 330, side * 3.1 + 11)) * (1 - canyon * 0.45) * (MAP.wallW || 1);
  h += wH * smoothstep(w, w + wW, adx);
  if (adx > w + wW * 0.5) {
    const f = smoothstep(w + wW * 0.5, w + wW + 520, adx);
    h += f * (110 + 330 * ridged2(x / 850 + 31.7, s / 850, 4));
  }
  let calm = s < 140 ? lerp(0.3, 1, smoothstep(-30, 140, s)) : 1;
  // groomed parks (MAP.calm): smooth snow on the run, natural bumps only off to the sides
  if (MAP.calm != null) calm *= lerp(MAP.calm, 1, smoothstep(w * 0.85, w * 1.3, adx));
  h += calm * (5.0 * fbm2(x / 115, s / 115, 3) + 0.45 * noise2(x / 13, s / 13));
  const inRun = adx < w * 1.6 + 40 ? 1 - smoothstep(w * 1.05, w * 1.6 + 40, adx) : 0;
  if (inRun > 0) {
    const pw = zoneAmount('powder', s);
    if (pw > 0.001) h += pw * inRun * 1.5 * Math.sin(s * 0.115 + 0.6 * noise2(x / 60, s / 200) + 1.3);
    const mg = zoneAmount('moguls', s);
    if (mg > 0.001) h += mg * inRun * 0.85 * Math.sin(x * 0.62 + 0.9 * Math.sin(s * 0.21)) * Math.sin(s * 0.58 + 0.7 * Math.sin(x * 0.17));
  }
  return h;
}

// ---------------- Features (kickers, rails, rings, orbs, trees, rocks) ----------------
function kickerH(k, x, z) {
  if (k.kind === 'pillow') { const dx = x - k.cx, dz = z - k.cz, d2 = (dx * dx + dz * dz) / (k.Rad * k.Rad); return d2 < 1 ? k.H * (1 - d2) * (1 - d2) : 0; }
  const rx = x - k.x0, rz = z - k.z0;
  const u = rx * k.dx + rz * k.dz;
  if (u < 0 || u > k.L + k.D) return 0;
  const v = rx * k.lx + rz * k.lz, av = v < 0 ? -v : v, hw = k.W * 0.5;
  if (av > hw + 0.8) return 0;
  // cliffs and wind lips fade out gradually at their ends (taper metres)
  const side = k.taper ? 1 - smoothstep(hw - k.taper, hw, av) : 1 - smoothstep(hw - 0.6, hw + 0.8, av);
  let h;
  if (u <= k.L) { const t = u / k.L; h = k.kind === 'cliff' ? k.H * t * t * (3 - 2 * t) : k.H * t * t; }
  else h = k.H * (1 - (u - k.L) / k.D);
  return h * side;
}

const segCache = new Map();
function getSeg(k) {
  let seg = segCache.get(k);
  if (!seg) { seg = genSeg(k); segCache.set(k, seg); }
  return seg;
}
function featureH(x, z) {
  const s = -z, k = Math.floor(s / ZONE_LEN);
  let h = 0;
  for (let kk = k - 1; kk <= k; kk++) {
    const seg = segCache.get(kk) || getSeg(kk);
    const ks = seg.kickers;
    for (let i = 0; i < ks.length; i++) {
      const kick = ks[i];
      if (Math.abs(kick.sMid - s) > kick.reach) continue;
      const v = kickerH(kick, x, z);
      if (v > h) h = v;
    }
  }
  if (MAP.halfpipe) { const v = pipeH(x, z); if (v > h) h = v; }
  return h;
}
function groundH(x, z) { return terrainH(x, z) + featureH(x, z); }
const GI = { h: 0, n: new THREE.Vector3(0, 1, 0) };
function groundInfo(x, z, out = GI) {
  const e = 0.3;
  const h = groundH(x, z), hx = groundH(x + e, z), hz = groundH(x, z + e);
  out.h = h;
  out.n.set(-(hx - h) / e, 1, -(hz - h) / e).normalize();
  return out;
}

function makeKicker(s, off, L, H, W, kind) {
  const t = trailDir(s);
  const x0 = cx(s) + t.lx * off, z0 = -s + t.lz * off;
  const D = kind === 'ramp' ? 0.35 : Math.max(0.9, H * 0.42);
  return { x0, z0, dx: t.fx, dz: t.fz, lx: t.lx, lz: t.lz, L, H, W, D, s, sMid: s + L * 0.5, reach: L + W + 6, kind, off };
}
function addExcl(seg, sa, sb, off, rad) { seg.excl.push({ sa, sb, off, rad }); }
function isExcluded(seg, s, off) {
  const ex = seg.excl;
  for (let i = 0; i < ex.length; i++) {
    const e = ex[i];
    if (s < e.sa - e.rad || s > e.sb + e.rad) continue;
    if (Math.abs(off - e.off) < e.rad) return true;
  }
  return false;
}
function segFeatureH(seg, x, z) {
  let h = 0;
  const lists = [seg.kickers];
  const prev = segCache.get(seg.k - 1);
  if (prev) lists.push(prev.kickers);
  for (const ks of lists) for (const k of ks) { const v = kickerH(k, x, z); if (v > h) h = v; }
  if (MAP.halfpipe) { const v = pipeH(x, z); if (v > h) h = v; }
  return h;
}
function bestKickerSpot(s, L) {
  let best = s, bestG = -1;
  for (let c = s - 25; c <= s + 25; c += 5) {
    const g = (baseH(c + L + 8) - baseH(c + L + 45)) / 37;
    if (g > bestG) { bestG = g; best = c; }
  }
  return best;
}
// Ballistic arc off a kicker lip at a typical speed
function jumpArc(k, v0) {
  const lipX = k.x0 + k.dx * k.L, lipZ = k.z0 + k.dz * k.L;
  const lipY = terrainH(lipX, lipZ) + k.H;
  const g0 = (terrainH(k.x0, k.z0) - terrainH(lipX, lipZ)) / k.L;
  const ang = Math.atan(2 * k.H / k.L - g0);
  const vh = v0 * Math.cos(ang), vy = v0 * Math.sin(ang);
  const pts = [];
  for (let t = 0.1; t < 4; t += 0.1) {
    const x = lipX + k.dx * vh * t, z = lipZ + k.dz * vh * t;
    const y = lipY + vy * t - 4.905 * t * t;
    const gh = terrainH(x, z);
    if (y < gh + 0.6) break;
    pts.push({ x, y, z, t, agl: y - gh });
  }
  return pts;
}
// 1 in SETTINGS.mistTokenChance orbs is secretly a Mist Token (re-rolled every run)
function rollToken() { return Math.random() < 1 / Math.max(1, SETTINGS.mistTokenChance); }
function addOrb(seg, x, y, z) { seg.orbs.push({ x, y, z, s: -z, taken: false, token: rollToken(), ch: null, i: -1, tobj: null }); }
function addOrbLine(seg, sa, sb, off, amp, n, period) {
  for (let i = 0; i < n; i++) {
    const s = lerp(sa, sb, n > 1 ? i / (n - 1) : 0);
    if (s < seg.s0 || s >= seg.s1) continue;
    const t = trailDir(s);
    const o = off + amp * Math.sin((s - sa) / period * TAU);
    const x = cx(s) + t.lx * o, z = -s + t.lz * o;
    addOrb(seg, x, terrainH(x, z) + segFeatureH(seg, x, z) + 1.15, z);
  }
  addExcl(seg, sa, sb, off, Math.abs(amp) + 3.5);
}
function addRing(seg, x, y, z, fx, fz, r) { seg.rings.push({ x, y, z, fx, fz, r, s: -z, passed: false, obj: null }); addExcl(seg, -z - 4, -z + 4, x - cx(-z), r + 5); }
function makeRail(seg, s, off, type, len) {
  const t = trailDir(s);
  const rampL = 4.2, rampH = type === 'box' ? 0.55 : 0.8, rampW = type === 'box' ? 2.0 : 1.6;
  const ramp = makeKicker(s, off, rampL, rampH, rampW, 'ramp');
  seg.kickers.push(ramp);
  const ax = ramp.x0 + t.fx * rampL, az = ramp.z0 + t.fz * rampL;
  const ay = terrainH(ax, az) + rampH;
  const bx = ax + t.fx * len, bz = az + t.fz * len;
  let by = terrainH(bx, bz) + rampH;
  let minClear = 1e9;
  for (let i = 1; i <= 10; i++) {
    const f = i / 10, px = lerp(ax, bx, f), pz = lerp(az, bz, f);
    minClear = Math.min(minClear, lerp(ay, by, f) - terrainH(px, pz));
  }
  if (minClear < 0.4) by += (0.4 - minClear) * 1.6;
  const dx = bx - ax, dy = by - ay, dz = bz - az, L3 = Math.hypot(dx, dy, dz);
  seg.rails.push({ type, ax, ay, az, bx, by, bz, dx: dx / L3, dy: dy / L3, dz: dz / L3, len: L3, s: s + rampL, sEnd: s + rampL + len, w: type === 'box' ? 0.5 : 0.06, color: ['#ffb020', '#3b82f6', '#f43f5e', '#22c55e'][Math.floor(Math.abs(s * 7.3)) % 4] });
  addExcl(seg, s - 12, s + rampL + len + 14, off, 7);
}

function genSeg(k) {
  const s0 = k * ZONE_LEN, s1 = s0 + ZONE_LEN;
  const type = zoneTypeOf(k);
  // race tracks: every lap gets the same random numbers, so every lap looks the same
  const nL = lapSegs(), lk = nL && k >= 0 ? k % nL : k;
  const rng = mulberry32(lk * 9973 + MAP.seed * 131 + 7);
  const R = (a, b) => a + (b - a) * rng();
  const seg = { k, lk, type, s0, s1, kickers: [], rails: [], rings: [], orbs: [], arches: [], excl: [], pads: [],
    trees: null, treeN: 0, rocks: null, rockN: 0, cols: [], colBins: null };
  if (nL) {
    // lap arches: LAP 2, FINAL LAP, FINISH
    const laps = Math.max(1, SETTINGS.raceLaps | 0);
    for (let n = 1; n <= laps; n++) {
      const s = n * MAP.lap;
      if (s < s0 || s >= s1) continue;
      seg.arches.push({ s, km: n, x: cx(s), z: -s, label: n === laps ? 'FINISH' : n === laps - 1 ? 'FINAL LAP' : 'LAP ' + (n + 1), finish: n === laps });
    }
    if (k >= 0 && lk === 0) addExcl(seg, s0 - 40, s0 + 60, 0, 48);
    if (k >= 0 && lk === nL - 1) addExcl(seg, s1 - 40, s1 + 40, 0, 48);
  } else if (!MAP.noKm) {
    for (let km = Math.max(1, Math.ceil(s0 / 1000)); km * 1000 < s1; km++) {
      const s = km * 1000;
      seg.arches.push({ s, km, x: cx(s), z: -s });
      addExcl(seg, s - 12, s + 12, 0, 26);
    }
  }
  if (k === 0 || k === -1) addExcl(seg, -90, 70, 0, 48);
  if (k >= 0) {
    if (PARK_GEN[type]) PARK_GEN[type](seg, R, rng);
    else if (type === 'race') genRace(seg, R, rng);
    else if (type === 'park') genPark(seg, R, rng);
    else if (type === 'powder') genPowder(seg, R, rng);
    else if (type === 'forest') genForest(seg, R, rng);
    else if (type === 'moguls') genMoguls(seg, R, rng);
    else genCanyon(seg, R, rng);
  }
  genTrees(seg, rng);
  genRocks(seg, R, rng);
  buildColBins(seg);
  if (nL) { seg.balloons = []; if (!seg.boxes) seg.boxes = []; }
  else { genBalloons(seg); genBoxes(seg); }
  return seg;
}
// ---------------- Race track (MAP.lap) ----------------
// One layout per part of the lap: [boost pads (metres into the zone, across: -1 left .. 1 right)], item box row, big jump
const RACE_LAYOUT = [
  { pads: [[150, -0.35], [430, 0.4]], boxes: 290 },
  { pads: [[110, 0.3]], boxes: 210, jump: 390 },
  { pads: [[90, -0.3], [250, 0.35], [470, -0.15]], boxes: 360 },
];
function genRace(seg, R, rng) {
  const L = RACE_LAYOUT[seg.lk % RACE_LAYOUT.length];
  seg.boxes = [];
  for (const [u, a] of L.pads) {
    const s = seg.s0 + u + R(-15, 15), w = runHW(s), off = clamp(a + R(-0.1, 0.1), -0.7, 0.7) * w;
    addPad(seg, s, off);
  }
  // a row of ? boxes right across the track
  if (L.boxes) {
    const s = seg.s0 + L.boxes, w = runHW(s), t = trailDir(s), n = 7;
    for (let i = 0; i < n; i++) {
      const off = (i / (n - 1) * 2 - 1) * w * 0.66;
      const x = cx(s) + t.lx * off, z = -s + t.lz * off;
      seg.boxes.push({ x, y: terrainH(x, z) + 1.35, z, s: -z, off, taken: false, ch: null, i: -1, back: 0 });
    }
    addExcl(seg, s - 8, s + 8, 0, w);
  }
  // one big jump each lap, with a boost ring at the top
  if (L.jump) {
    const s = seg.s0 + L.jump;
    const kick = makeKicker(s, R(-4, 4), 11, 1.5, 15, 'kicker');
    seg.kickers.push(kick);
    addExcl(seg, s - 20, s + 140, kick.off, 12);
    const arc = jumpArc(kick, 46);
    let apex = null;
    for (const p of arc) if (!apex || p.agl > apex.agl) apex = p;
    if (apex && apex.agl > 2.5 && -apex.z < seg.s1) addRing(seg, apex.x, apex.y, apex.z, kick.dx, kick.dz, 4.2);
  }
}
// boost pad: drive over it for a burst of speed
function addPad(seg, s, off) {
  const t = trailDir(s);
  seg.pads.push({ s, off, x: cx(s) + t.lx * off, z: -s + t.lz * off, fx: t.fx, fz: t.fz, lx: t.lx, lz: t.lz, hw: 3.2, hl: 4.5 });
  addExcl(seg, s - 6, s + 6, off, 5);
}
// is (x, z) on a boost pad? (checks this zone and the one before)
function padAt(x, z) {
  const s = -z, k = Math.floor(s / ZONE_LEN);
  for (let kk = k - 1; kk <= k; kk++) {
    const seg = segCache.get(kk);
    if (!seg || !seg.pads.length) continue;
    for (const p of seg.pads) {
      if (Math.abs(p.s - s) > 7) continue;
      const dx = x - p.x, dz = z - p.z;
      if (Math.abs(dx * p.fx + dz * p.fz) < p.hl && Math.abs(dx * p.lx + dz * p.lz) < p.hw) return p;
    }
  }
  return null;
}
// Balloon targets for blasters (own random stream so the rest of the mountain doesn't change)
const BALLOON_COLS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#facc15'];
function genBalloons(seg) {
  seg.balloons = [];
  if (seg.k < 1) return;
  const rng = mulberry32(seg.k * 7121 + MAP.seed * 17 + 3);
  const n = 7 + Math.floor(rng() * 4);
  for (let i = 0; i < n; i++) {
    const s = seg.s0 + 40 + (i + rng() * 0.8) * ((ZONE_LEN - 80) / n);
    const w = runHW(s), off = (rng() * 2 - 1) * w * 0.32;
    const t = trailDir(s), x = cx(s) + t.lx * off, z = -s + t.lz * off;
    seg.balloons.push({ x, y: terrainH(x, z) + segFeatureH(seg, x, z) + 3.5 + rng() * 3, z, s, col: BALLOON_COLS[Math.floor(rng() * BALLOON_COLS.length)], popped: false, ch: null, i: -1 });
  }
}

// Mystery boxes: ski through one to get a random gun (own random stream too)
function genBoxes(seg) {
  seg.boxes = [];
  if (seg.k < 0) return;
  const rng = mulberry32(seg.k * 4973 + MAP.seed * 29 + 11);
  const n = Math.max(0, Math.round(SETTINGS.mysteryBoxesPerZone + rng() * 2 - 1));
  for (let i = 0; i < n; i++) {
    const s = Math.max(seg.s0 + 30, 120) + (i + 0.2 + rng() * 0.6) * ((seg.s1 - Math.max(seg.s0 + 30, 120) - 30) / n);
    const w = runHW(s);
    let off = (rng() * 2 - 1) * w * 0.2;
    for (let tries = 0; tries < 5; tries++) {
      const t = trailDir(s), x = cx(s) + t.lx * off, z = -s + t.lz * off;
      let blocked = false;
      forNearColliders(x, z, 3, () => { blocked = true; return true; });
      if (!blocked) { seg.boxes.push({ x, y: terrainH(x, z) + segFeatureH(seg, x, z) + 1.35, z, s, taken: false, ch: null, i: -1 }); break; }
      off *= 0.5;
    }
  }
}

function addKickerWithArc(seg, s, off, L, H, W, R, rng, ringChance) {
  const kick = makeKicker(s, off, L, H, W, 'kicker');
  seg.kickers.push(kick);
  addExcl(seg, s - 30, s + L + 55, off, W / 2 + 7);
  addOrbLine(seg, s - 32, s - 8, off, 0, 5, 50);
  const arc = jumpArc(kick, 19 + H * 1.2);
  let apex = null;
  for (let i = 1; i < arc.length; i += 2) {
    const p = arc[i];
    if (-p.z >= seg.s0 && -p.z < seg.s1) addOrb(seg, p.x, p.y, p.z);
    if (!apex || p.agl > apex.agl) apex = p;
  }
  if (apex && apex.agl > 2.8 && rng() < ringChance && -apex.z < seg.s1) addRing(seg, apex.x, apex.y, apex.z, kick.dx, kick.dz, 3.4);
  return kick;
}

function genPark(seg, R, rng) {
  const P = MAP.park || {};
  const kg = P.kickGap || [115, 150], kh = P.kickH || [2.2, 3.2], rg = P.railGap || [65, 100];
  const w = runHW(seg.s0 + 300);
  const lineOff = R(-0.15, 0.15) * w;
  let s = seg.s0 + R(60, 90), n = 0;
  while (s < seg.s1 - 90) {
    const big = P.bigAirEvery && ++n % P.bigAirEvery === 0;
    const L = big ? R(14, 16) : R(10.5, 13.5);
    s = bestKickerSpot(s, L);
    addKickerWithArc(seg, s, lineOff + R(-6, 6), L, big ? R(4.2, 5.2) : R(kh[0], kh[1]), big ? R(12, 14) : R(9, 12), R, rng, big ? 1 : 0.7);
    s += R(kg[0], kg[1]) + (big ? 30 : 0);
  }
  const side = rng() < 0.5 ? -1 : 1;
  if (!MAP.park) {
    // one rail line down the side (Misty Peak, Mt. Rose)
    let rs = seg.s0 + R(70, 120);
    while (rs < seg.s1 - 60) {
      makeRail(seg, rs, side * R(0.36, 0.52) * runHW(rs), rng() < 0.4 ? 'box' : 'rail', R(12, 18));
      rs += R(65, 100);
    }
    return;
  }
  // a terrain park map: several rail lines across the run
  const lines = [side * R(0.36, 0.52), -side * R(0.34, 0.5), side * R(0.2, 0.26)].slice(0, P.railLines || 1);
  for (const lf of lines) {
    let rs = seg.s0 + R(50, 110);
    while (rs < seg.s1 - 60) {
      const off = lf * runHW(rs);
      if (!isExcluded(seg, rs, off) && !isExcluded(seg, rs + 22, off)) makeRail(seg, rs, off, rng() < 0.45 ? 'box' : 'rail', R(12, 20));
      rs += R(rg[0], rg[1]);
    }
  }
  addOrbLine(seg, seg.s0 + R(40, 200), seg.s0 + R(260, 380), -side * R(0.2, 0.45) * w, 8, 14, 60);
}
function genPowder(seg, R, rng) {
  const w = runHW(seg.s0 + 300);
  for (let i = 0; i < 3; i++) {
    const s = seg.s0 + 70 + i * 170 + R(0, 60);
    addKickerWithArc(seg, s, R(-0.45, 0.45) * w, R(7, 9), R(1.4, 2.1), R(6.5, 8.5), R, rng, 0.35);
  }
  for (let i = 0; i < 3; i++) {
    const s = R(seg.s0 + 40, seg.s1 - 40), off = R(-0.5, 0.5) * w, t = trailDir(s);
    const x = cx(s) + t.lx * off, z = -s + t.lz * off;
    if (!isExcluded(seg, s, off)) addRing(seg, x, terrainH(x, z) + 3.0, z, t.fx, t.fz, 3.4);
  }
  for (let i = 0; i < 4; i++) {
    const sa = R(seg.s0 + 20, seg.s1 - 100);
    addOrbLine(seg, sa, sa + R(50, 85), R(-0.55, 0.55) * w, R(4, 12), 12, R(40, 70));
  }
}
function genForest(seg, R, rng) {
  const w = runHW(seg.s0 + 300);
  for (let i = 0; i < 5; i++) {
    const sa = seg.s0 + 15 + i * 115;
    addOrbLine(seg, sa, sa + R(70, 100), R(-0.5, 0.5) * w, R(6, 14), 14, R(50, 80));
  }
  for (let i = 0; i < 2; i++) {
    const s = seg.s0 + 120 + i * 260 + R(0, 60);
    addKickerWithArc(seg, s, R(-0.3, 0.3) * w, R(7, 9), R(1.4, 2.0), R(6, 8), R, rng, 0.3);
  }
}
function genMoguls(seg, R, rng) {
  const w = runHW(seg.s0 + 300);
  for (let i = 0; i < 4; i++) {
    const sa = R(seg.s0 + 40, seg.s1 - 120);
    addOrbLine(seg, sa, sa + R(50, 80), R(-0.5, 0.5) * w, R(3, 8), 12, R(30, 50));
  }
  const s = seg.s1 - R(110, 140);
  addKickerWithArc(seg, s, R(-0.2, 0.2) * w, 11, R(2.4, 3.0), 10, R, rng, 0.8);
}
function genCanyon(seg, R, rng) {
  const sm = seg.s0 + R(220, 320);
  for (let i = 0; i < 5; i++) {
    const s = sm + i * 32, t = trailDir(s), x = cx(s), z = -s;
    addRing(seg, x, terrainH(x, z) + 3.2, z, t.fx, t.fz, 3.6);
  }
  addOrbLine(seg, sm - 40, sm + 150, 0, 0, 22, 100);
  for (let i = 0; i < 2; i++) {
    const s = seg.s0 + 80 + i * 360 + R(0, 40);
    addKickerWithArc(seg, s, R(-0.2, 0.2) * runHW(s), R(7.5, 9), R(1.6, 2.2), R(6, 8), R, rng, 0.5);
  }
  for (let i = 0; i < 2; i++) {
    const sa = R(seg.s0 + 20, seg.s0 + 160) + i * 330;
    addOrbLine(seg, sa, sa + 60, R(-0.4, 0.4) * runHW(sa), R(3, 7), 10, 40);
  }
}

function runTreeDensity(type, x, s) {
  switch (type) {
    case 'forest': { const n = noise2(x / 36, s / 70); return n > 0.12 ? 0.3 : n > -0.12 ? 0.05 : 0; }
    case 'powder': return 0.012;
    case 'moguls': return 0.01;
    case 'canyon': return 0.006;
    case 'backcountry': { const n = noise2(x / 45, s / 85); return n > 0.28 ? 0.16 : n > 0.08 ? 0.025 : 0.004; }
    default: return 0;
  }
}
function genTrees(seg, rng) {
  const cell = 9, arr = [], cols = seg.cols;
  const dens = (typeof Q !== 'undefined' && Q) ? Q.treeDensity : 0.75;
  for (let s = seg.s0 + cell * 0.5; s < seg.s1; s += cell) {
    const c = cx(s), w = runHW(s);
    const wl = wallW(s, -1), wr = wallW(s, 1);
    const reach = w + Math.max(wl, wr) + 170;
    for (let o = -reach; o < reach; o += cell) {
      const ss = clamp(s + (rng() - 0.5) * cell * 0.9, seg.s0, seg.s1 - 0.01);
      const oo = o + (rng() - 0.5) * cell * 0.9;
      const r1 = rng(), r2 = rng(), r3 = rng(), r4 = rng();
      const ado = Math.abs(oo), wW = oo < 0 ? wl : wr, wallEnd = w + wW;
      const inRun = ado < w * 0.93;
      let d;
      const sideMul = MAP.trees.sides;
      if (inRun) d = seg.k === 0 ? 0 : runTreeDensity(seg.type, c + oo, ss) * (MAP.trees[seg.type] ?? 1) * rampAt(ss, 'trees') + (rampAt(ss, 'treeAdd') - 1);
      else if (ado < w * 1.12) d = 0.34 * dens * sideMul * (MAP.trees.edge ?? 1);
      else if (ado < wallEnd) d = (0.5 + 0.28 * noise2((c + oo) / 70, ss / 70)) * dens * sideMul;
      else d = clamp(0.5 * (1 - (ado - wallEnd) / 170), 0, 0.5) * dens * sideMul;
      if (r1 >= d) continue;
      if (isExcluded(seg, ss, oo)) continue;
      const x = c + oo, z = -ss;
      const scale = (inRun ? 0.8 : 0.72) + r2 * 0.75 + (r3 < 0.08 ? 0.45 : 0);
      arr.push(x, z, scale, r4 * TAU, 0.82 + r3 * 0.3);
      if (ado < w + wW * 0.85) cols.push({ x, z, r: 0.55 + 0.5 * scale, h: 9.5 * scale, kind: 'tree' });
    }
  }
  seg.trees = Float32Array.from(arr);
  seg.treeN = arr.length / 5;
}
// harder the farther you go (maps with a ramp, like Mt. Rose): 1 at the top, up to MAP.ramp[key]
function rampAt(s, key) {
  const R = MAP.ramp;
  if (!R) return 1;
  return 1 + clamp((s - R.start) / (R.full - R.start), 0, 1) * ((R[key] || 1) - 1);
}
function genRocks(seg, R, rng) {
  const arr = [], cols = seg.cols;
  if (seg.k >= 0) {
    const n = seg.k === 0 ? 0 : Math.round(({ powder: 6, park: 0, forest: 5, moguls: 3, canyon: 22, backcountry: 9 }[seg.type] || 0) * MAP.rocks * rampAt(seg.s0 + ZONE_LEN / 2, 'rocks'));
    for (let i = 0; i < n; i++) {
      const s = R(seg.s0 + 20, seg.s1 - 20), w = runHW(s), off = R(-0.88, 0.88) * w;
      if (isExcluded(seg, s, off)) continue;
      const sc = seg.type === 'canyon' ? R(1.2, 3.4) : R(1.0, 2.4), sy = R(0.6, 0.95);
      const x = cx(s) + off, z = -s;
      arr.push(x, z, sc, R(0, TAU), sy);
      cols.push({ x, z, r: 0.8 * sc, h: 1.2 * sc * sy, kind: 'rock' });
    }
  }
  const outcrops = Math.round((seg.type === 'canyon' ? 55 : 22) * Math.max(1, MAP.rocks * 0.8));
  for (let i = 0; i < outcrops; i++) {
    const s = R(seg.s0, seg.s1 - 0.01), w = runHW(s), side = rng() < 0.5 ? -1 : 1;
    const ado = w + R(0.15, 0.95) * wallW(s, side);
    arr.push(cx(s) + side * ado, -s, R(3, 8), R(0, TAU), R(0.5, 0.9));
  }
  seg.rocks = Float32Array.from(arr);
  seg.rockN = arr.length / 5;
}
function buildColBins(seg) {
  const bins = new Array(Math.ceil(ZONE_LEN / 10) + 1);
  for (let i = 0; i < bins.length; i++) bins[i] = [];
  for (const c of seg.cols) {
    const b = clamp(Math.floor((-c.z - seg.s0) / 10), 0, bins.length - 1);
    bins[b].push(c);
  }
  seg.colBins = bins;
}
// Iterate colliders near (x, z)
function forNearColliders(x, z, rad, fn) {
  const s = -z;
  const k = Math.floor(s / ZONE_LEN);
  for (let kk = k - 1; kk <= k + 1; kk++) {
    const seg = segCache.get(kk);
    if (!seg || !seg.colBins) continue;
    const b0 = Math.floor((s - rad - seg.s0) / 10), b1 = Math.floor((s + rad - seg.s0) / 10);
    for (let b = Math.max(0, b0); b <= Math.min(seg.colBins.length - 1, b1); b++) {
      const bin = seg.colBins[b];
      for (let i = 0; i < bin.length; i++) {
        const c = bin[i];
        const dx = c.x - x, dz = c.z - z;
        if (dx * dx + dz * dz < (rad + c.r) * (rad + c.r)) { if (fn(c) === true) return; }
      }
    }
  }
}
function segsForRange(sa, sb) {
  const out = [];
  for (let k = Math.floor(sa / ZONE_LEN); k <= Math.floor((sb - 0.001) / ZONE_LEN); k++) out.push(getSeg(k));
  return out;
}
function evictSegs(sNow) {
  const kNow = Math.floor(sNow / ZONE_LEN);
  for (const k of [...segCache.keys()]) if (k < kNow - 2 || k > kNow + 4) segCache.delete(k);
}
terrainMapChanged();
