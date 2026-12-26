// ============================================================
//  Parks: HALFPIPE, BIG AIR, RAIL JAM and BACKCOUNTRY layouts.
//  Original designs for Misty 5. Each map in 05_maps.js names its
//  zone type, and PARK_GEN (bottom of this file) builds that zone.
// ============================================================

// ---------- HALFPIPE ----------
// A superpipe built up out of the snow along the run: flat floor, round walls that go nearly
// vertical at the top (the coping), a flat deck on each side and a back slope down to the snow.
const PIPE = { F: 4.5, R: 7.2, top: 0.985, deck: 5, back: 12 };
PIPE.uMax = PIPE.R * PIPE.top;                                       // across the round part of the wall
PIPE.hTop = PIPE.R - Math.sqrt(PIPE.R * PIPE.R - PIPE.uMax * PIPE.uMax); // wall height (about 6 m)
PIPE.lip = PIPE.F + PIPE.uMax;                                       // centre line to the coping
PIPE.outer = PIPE.lip + PIPE.deck + PIPE.back;                       // centre line to the outside edge

// how much pipe there is at distance s: 0 between pipes, 1 inside one, ramping at both ends (MAP.halfpipe)
function pipeEnv(s) {
  const P = MAP.halfpipe;
  if (!P || s < P.start) return 0;
  const u = (s - P.start) % P.every;
  if (u > P.len) return 0;
  return smoothstep(0, P.ramp, u) * (1 - smoothstep(P.len - P.ramp, P.len, u));
}
// height of the pipe surface a metres to the side of the centre line
function pipeProfile(a) {
  if (a <= PIPE.F) return 0;
  const u = a - PIPE.F;
  if (u <= PIPE.uMax) return PIPE.R - Math.sqrt(PIPE.R * PIPE.R - u * u);
  const d = u - PIPE.uMax;
  if (d <= PIPE.deck) return PIPE.hTop;
  return Math.max(0, PIPE.hTop * (1 - (d - PIPE.deck) / PIPE.back));
}
function pipeH(x, z) {
  const s = -z, e = pipeEnv(s);
  if (e <= 0) return 0;
  const a = Math.abs(x - cx(s));
  return a < PIPE.outer ? pipeProfile(a) * e : 0;
}
// up by the coping of a pipe wall? +1 / -1 for the wall on that side, 0 if not
function pipeWallSide(x, z) {
  if (!MAP.halfpipe || pipeEnv(-z) < 0.5) return 0;
  const off = x - cx(-z), a = Math.abs(off);
  return a > PIPE.lip - 2.2 && a < PIPE.lip + 1.4 ? Math.sign(off) : 0;
}
// right at the coping (the top edge of a pipe wall)? Going up here launches you
function pipeLip(x, z) {
  if (!MAP.halfpipe || pipeEnv(-z) < 0.5) return false;
  const a = Math.abs(x - cx(-z));
  return a > PIPE.lip - 0.12 && a < PIPE.lip + 1.2;
}
function genHalfpipe(seg, R, rng) {
  const P = MAP.halfpipe;
  // orbs floating over the copings (you have to air out to get them) and rings higher up
  for (let s = seg.s0 + 20; s < seg.s1 - 10; s += R(28, 40)) {
    if (pipeEnv(s) < 0.99) continue;
    const side = rng() < 0.5 ? -1 : 1, t = trailDir(s);
    const x = cx(s) + t.lx * side * (PIPE.lip - 1.1), z = -s;
    const y = terrainH(x, z) + PIPE.hTop + R(1.2, 2.4);
    if (rng() < 0.22) addRing(seg, x, y + 1.2, z, t.fx, t.fz, 2.6);
    else addOrb(seg, x, y, z);
  }
  // a line of orbs down the middle at each drop-in
  const u0 = ((seg.s0 - P.start) % P.every + P.every) % P.every;
  const sIn = seg.s0 - u0 + P.every;
  for (const sd of [sIn - P.every, sIn]) if (sd + 10 >= seg.s0 && sd + 70 < seg.s1) addOrbLine(seg, sd + 10, sd + 70, 0, 0, 7, 60);
  addExcl(seg, seg.s0, seg.s1, 0, PIPE.outer + 2);
}

// ---------- BIG AIR ----------
// The jump itself is part of the slope shape (MAP.profile); here go the extras: a drop-in arch,
// orbs down the in-run and a ring at the top of a normal-speed flight.
function bigAirLip(seg) { return seg.s0 + MAP.bigair.lip; }
function genBigAir(seg, R, rng) {
  const B = MAP.bigair, s0 = seg.s0;
  const sIn = s0 + B.start;
  if (seg.k > 0) seg.arches.push({ s: sIn, km: 0, x: cx(sIn), z: -sIn, label: 'DROP IN' });
  addOrbLine(seg, s0 + B.lip - 105, s0 + B.lip - 35, 0, 0, 9, 80);
  // the flight at the groomed speed: about 4 m over the lip, 13 m out
  const sl = bigAirLip(seg), yl = terrainH(cx(sl), -sl), t = trailDir(sl + 13);
  addRing(seg, cx(sl + 13), yl + 4.0, -(sl + 13), t.fx, t.fz, 3.2);
  addExcl(seg, s0, s0 + B.lip + 175, 0, runHW(sl) + 4);
  // the long run-out: a couple of rail lines and small kickers to play on before the next drop-in
  const w = runHW(sl);
  for (let s = s0 + B.lip + 190; s < seg.s1 - 40; s += R(34, 48)) {
    const lf = rng() < 0.5 ? -0.5 : 0.5;
    if (rng() < 0.65) makeRail(seg, s, lf * w + R(-2, 2), rng() < 0.4 ? 'box' : 'rail', R(10, 16));
    else addKickerWithArc(seg, s, -lf * w * 0.6, R(7, 9), R(1.4, 2.0), R(6, 8), R, rng, 0.3);
  }
}

// ---------- RAIL JAM ----------
// Rails and boxes made of several straight pieces you slide from one to the next.
// pts = [metres along, height over the snow]; the first piece starts off a small take-off ramp.
const JIBS = {
  kink:    { type: 'rail', name: 'KINK',      pts: [[0, 0.85], [5, 1.35], [13, 0.85], [18, 0.85]] },
  rainbow: { type: 'rail', name: 'RAINBOW',   pts: [[0, 0.7], [3, 1.35], [6, 1.7], [9, 1.7], [12, 1.35], [15, 0.7]] },
  down:    { type: 'rail', name: 'DOWN RAIL', pts: [[0, 1.55], [12, 0.55]] },
  flat:    { type: 'rail', name: '',          pts: [[0, 0.8], [14, 0.8]] },
  ubox:    { type: 'box',  name: 'UP BOX',    pts: [[0, 0.5], [5, 1.25], [12, 1.25]] },
  wide:    { type: 'box',  name: 'WIDE BOX',  pts: [[0, 0.55], [15, 0.55]], w: 0.75, bw: 1.5 },
  box:     { type: 'box',  name: 'BOX',       pts: [[0, 0.55], [12, 0.55]] },
  tube:    { type: 'rail', name: 'TUBE',      pts: [[0, 0.55], [10, 0.55]], w: 0.3, rad: 0.32 },
};
const RAIL_COLS = ['#ffb020', '#3b82f6', '#f43f5e', '#22c55e', '#a855f7', '#14b8a6'];
function makeJib(seg, s, off, kind, rng) {
  const J = JIBS[kind], t = trailDir(s), rampL = 4.2;
  const h0 = J.pts[0][1], ramp = makeKicker(s, off, rampL, h0, J.type === 'box' ? (J.bw || 1) + 1 : 1.6, 'ramp');
  seg.kickers.push(ramp);
  const pos = (du, h) => { const ss = s + rampL + du, tt = trailDir(ss), x = cx(ss) + tt.lx * off, z = -ss + tt.lz * off; return [x, terrainH(x, z) + h, z, ss]; };
  const color = RAIL_COLS[Math.floor(rng() * RAIL_COLS.length)];
  let prev = null;
  for (let i = 1; i < J.pts.length; i++) {
    const [ax, ay, az, sa] = pos(J.pts[i - 1][0], J.pts[i - 1][1]), [bx, by, bz, sb] = pos(J.pts[i][0], J.pts[i][1]);
    const dx = bx - ax, dy = by - ay, dz = bz - az, L3 = Math.hypot(dx, dy, dz);
    const r = { type: J.type, ax, ay, az, bx, by, bz, dx: dx / L3, dy: dy / L3, dz: dz / L3, len: L3, s: sa, sEnd: sb,
      w: J.w || (J.type === 'box' ? 0.5 : 0.06), bw: J.bw, rad: J.rad, color, jib: J.name, next: null };
    if (prev) prev.next = r;
    seg.rails.push(r);
    prev = r;
  }
  addExcl(seg, s - 12, s + rampL + J.pts[J.pts.length - 1][0] + 14, off, (J.bw || 1) + 6);
}
function genRailJam(seg, R, rng) {
  const lanes = [-0.6, -0.3, 0, 0.3, 0.6], kinds = Object.keys(JIBS);
  lanes.forEach((lf, li) => {
    let s = seg.s0 + 30 + li * 7 + R(0, 14);
    while (s < seg.s1 - 40) {
      const off = lf * 1.1 * runHW(s);
      if (li === 2 && rng() < 0.4) addKickerWithArc(seg, s, off, R(7, 9.5), R(1.3, 2.1), R(6, 8), R, rng, 0.4);
      else if (!isExcluded(seg, s, off) && !isExcluded(seg, s + 24, off)) makeJib(seg, s, off, kinds[Math.floor(rng() * kinds.length)], rng);
      s += R(28, 40);
    }
  });
  for (let i = 0; i < 3; i++) {
    const sa = seg.s0 + 40 + i * 180 + R(0, 60);
    addOrbLine(seg, sa, sa + 60, R(-0.45, 0.45) * runHW(sa), R(2, 5), 10, 50);
  }
}

// ---------- BACKCOUNTRY ----------
// cliff: the snow builds up so gently you keep rolling downhill, the top rolls off at the slope's
// own angle, then a rock face drops H metres. The run-up is long enough to stay downhill (L from H).
function slopeAt(s, off) {
  const p = (ss) => { const t = trailDir(ss), x = cx(ss) + t.lx * off, z = -ss + t.lz * off; return terrainH(x, z); };
  return (p(s - 8) - p(s + 8)) / 16;
}
function makeCliff(seg, s, off, H, W) {
  const g = clamp(slopeAt(s + 20, off), 0.16, 0.7), L = clamp(1.5 * H / (0.55 * g), 14, 64);
  const k = makeKicker(s, off, L, H, W, 'cliff');
  k.D = Math.max(0.8, H * 0.28); k.taper = W * 0.3; k.reach = L + k.D + W + 6;
  seg.kickers.push(k);
  addExcl(seg, s - 10, s + L + 40, off, W / 2 + 8);
  return k;
}
// pillow: a round mound of snow (a few in a row make a pillow line)
function makePillow(seg, s, off, Rad, H) {
  const k = makeKicker(s - Rad, off, 2 * Rad, H, 2 * Rad, 'pillow');
  k.D = 0.01; k.Rad = Rad; k.reach = Rad * 2 + 4;
  k.cx = k.x0 + k.dx * Rad; k.cz = k.z0 + k.dz * Rad;
  seg.kickers.push(k);
  addExcl(seg, s - Rad - 2, s + Rad + 3, off, Rad + 2);
}
function genBackcountry(seg, R, rng) {
  const w = runHW(seg.s0 + 300);
  // cliff bands: drop them or ride around the ends (they shrink to nothing at both ends)
  for (let i = 0; i < 3; i++) {
    const s = seg.s0 + 40 + i * 185 + R(0, 50), off = R(-0.5, 0.5) * w;
    if (!isExcluded(seg, s, off) && !isExcluded(seg, s + 50, off)) makeCliff(seg, s, off, R(2.5, 6.5), R(16, 34));
  }
  // pillow lines: soft round mounds to pop from one to the next
  for (let i = 0; i < 2; i++) {
    let s = seg.s0 + R(30, 240) + i * 290, off = R(-0.6, 0.6) * w;
    if (isExcluded(seg, s, off) || isExcluded(seg, s + 25, off) || isExcluded(seg, s + 50, off)) continue;
    for (let j = 0; j < 7; j++) {
      makePillow(seg, s, off, R(2.2, 3.2), R(0.8, 1.4));
      s += R(6, 8); off += R(-1.5, 1.5);
    }
  }
  // wind lips: natural jumps along a ridge, wide and soft
  for (let i = 0; i < 3; i++) {
    const s = seg.s0 + 70 + i * 190 + R(0, 60), off = R(-0.5, 0.5) * w;
    if (isExcluded(seg, s, off)) continue;
    const k = makeKicker(s, off, R(8, 11), R(1.6, 2.6), R(12, 20), 'lip');
    k.D = k.H * 0.9; k.taper = 4;
    seg.kickers.push(k);
    addExcl(seg, s - 20, s + k.L + 30, off, k.W / 2 + 6);
  }
  for (let i = 0; i < 3; i++) {
    const sa = R(seg.s0 + 20, seg.s1 - 90);
    addOrbLine(seg, sa, sa + R(50, 80), R(-0.5, 0.5) * w, R(5, 12), 12, R(40, 70));
  }
}

const PARK_GEN = { halfpipe: genHalfpipe, bigair: genBigAir, railjam: genRailJam, backcountry: genBackcountry };
