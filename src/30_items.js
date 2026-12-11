// ============================================================
//  Item helpers + pattern textures (the item list is in game-items.js)
// ============================================================
const ITEM = Object.fromEntries(ITEMS.map((it) => [it.id, it]));
const DEFAULT_EQUIP = { outfit: 'o_rookie', skis: 's_classic', trail: 't_none', hat: 'h_none', blaster: 'b_mist', ride: 'r_skis' };
// what someone is riding: 'skis', 'snowmobile', 'sled', 'tube' or 'snowboard'
function rideKindOf(eq) { const it = eq && ITEM[eq.ride]; const k = it && it.look && it.look.kind; return RIDES[k] ? k : 'skis'; }
function rideStats(kind) { return RIDES[kind] || RIDES.skis; }
// one ride's handling: its kind's RIDES numbers times the item's own stats (the faster snowmobiles)
const rideStatCache = new Map();
function rideStatsOf(id) {
  let r = rideStatCache.get(id);
  if (r) return r;
  const it = ITEM[id];
  r = Object.assign({}, rideStats(rideKindOf({ ride: id })));
  if (it && it.stats) for (const key of Object.keys(it.stats)) if (typeof r[key] === 'number' && typeof it.stats[key] === 'number') r[key] *= it.stats[key];
  rideStatCache.set(id, r);
  return r;
}
// what the local player has on right now: RACE mode swaps in a snowmobile (see src/59_race.js)
let raceEquip = null;
function myEquip() { return raceEquip || save.equip; }

// ---------------- Pattern textures ----------------
const patCache = new Map();
function patternTexture(kind, base, c2, c3, w = 256, h = 128) {
  const key = [kind, base, c2, c3, w, h].join('|');
  if (patCache.has(key)) return patCache.get(key);
  const cv = makeCanvas(w, h), g = cv.getContext('2d');
  const rnd = mulberry32(key.length * 97 + kind.charCodeAt(0) * 13);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  let emissive = null;
  switch (kind) {
    case 'dots':
      g.fillStyle = c2;
      for (let i = 0; i < 70; i++) { const x = rnd() * w, y = rnd() * h, r = 2 + rnd() * 3; g.beginPath(); g.ellipse(x, y, r * 1.2, r, rnd() * 3, 0, TAU); g.fill(); }
      break;
    case 'stripes':
      g.fillStyle = c2; for (const y of [0.28, 0.36, 0.62, 0.7]) g.fillRect(0, y * h, w, h * 0.035);
      break;
    case 'gingham':
      // checked shirt: see-through bands both ways, darker where they cross
      // (the jacket stretches the picture up and down, so the rows are packed tighter to look square)
      g.fillStyle = c2; g.globalAlpha = 0.55;
      for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 8, h);
      for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 3);
      g.globalAlpha = 1;
      break;
    case 'diag':
      g.fillStyle = c2;
      for (let x = -h; x < w + h; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 16, 0); g.lineTo(x + 16 + h, h); g.lineTo(x + h, h); g.fill(); }
      break;
    case 'zigzag':
      g.strokeStyle = c2; g.lineWidth = 10;
      for (let row = 0; row < 3; row++) { g.beginPath(); const y0 = h * (0.25 + row * 0.25); for (let x = 0; x <= w; x += 16) g.lineTo(x, y0 + ((x / 16) % 2 ? -9 : 9)); g.stroke(); }
      break;
    case 'crystal':
      for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(92,200,255,${0.18 + rnd() * 0.35})`; const x = rnd() * w, y = rnd() * h, s = 8 + rnd() * 22; g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s * 0.5, y); g.lineTo(x, y + s); g.lineTo(x - s * 0.5, y); g.fill(); }
      g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1.5; for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(rnd() * w, rnd() * h); g.lineTo(rnd() * w, rnd() * h); g.stroke(); }
      break;
    case 'camo':
      for (const [col, n] of [[c2, 26], [c3, 18]]) { g.fillStyle = col; for (let i = 0; i < n; i++) { const x = rnd() * w, y = rnd() * h; g.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * TAU, r = 6 + rnd() * 12; g.lineTo(x + Math.cos(a) * r * 1.4, y + Math.sin(a) * r); } g.fill(); } }
      break;
    case 'icing':
      g.strokeStyle = c2; g.lineWidth = 5; g.lineCap = 'round';
      for (const y0 of [h * 0.12, h * 0.88]) { g.beginPath(); for (let x = 0; x <= w; x += 4) g.lineTo(x, y0 + Math.sin(x / 8) * 5); g.stroke(); }
      g.fillStyle = c2; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(w * 0.5, h * (0.35 + i * 0.15), 5, 0, TAU); g.fill(); }
      break;
    case 'belly':
      g.fillStyle = c2; g.beginPath(); g.ellipse(w * 0.5, h * 0.55, w * 0.17, h * 0.55, 0, 0, TAU); g.fill();
      break;
    case 'flames': {
      const draw = (col, sc) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 12) { const t = rnd(); g.lineTo(x, h - h * sc * (0.35 + t * 0.55)); g.lineTo(x + 6, h - h * sc * (0.15 + t * 0.2)); } g.lineTo(w, h); g.fill(); };
      draw(c2, 1.0); draw(c3 || '#ffd23f', 0.6);
      emissive = true;
      break;
    }
    case 'circuit':
      g.strokeStyle = c2; g.lineWidth = 2.5;
      for (let i = 0; i < 22; i++) { let x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { if (rnd() < 0.5) x += (rnd() - 0.5) * 60; else y += (rnd() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); g.fillStyle = c2; g.beginPath(); g.arc(x, y, 3.5, 0, TAU); g.fill(); }
      emissive = true;
      break;
    case 'gradient': {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, c2); gr.addColorStop(1, c3 || base); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(w * 0.2, 0, w * 0.04, h); g.fillRect(w * 0.7, 0, w * 0.04, h);
      break;
    }
    case 'galaxy': {
      for (let i = 0; i < 9; i++) { const x = rnd() * w, y = rnd() * h, r = 20 + rnd() * 50; const gr = g.createRadialGradient(x, y, 0, x, y, r); const cs = ['rgba(168,85,247,0.55)', 'rgba(59,130,246,0.5)', 'rgba(236,72,153,0.45)']; gr.addColorStop(0, cs[i % 3]); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
      g.fillStyle = '#fff'; for (let i = 0; i < 120; i++) { const s = rnd() < 0.1 ? 2.2 : 1; g.fillRect(rnd() * w, rnd() * h, s, s); }
      emissive = true;
      break;
    }
    case 'diamond': {
      const cols = ['rgba(255,255,255,0.8)', 'rgba(186,230,253,0.65)', 'rgba(125,211,252,0.5)', 'rgba(240,171,252,0.45)', 'rgba(255,255,255,0.3)', 'rgba(167,243,208,0.4)'];
      for (let i = 0; i < 110; i++) {
        const x = rnd() * w, y = rnd() * h, sz = 8 + rnd() * 24;
        g.fillStyle = cols[i % cols.length]; g.beginPath();
        g.moveTo(x, y - sz); g.lineTo(x + sz * (0.4 + rnd() * 0.4), y + rnd() * sz * 0.3); g.lineTo(x - sz * (0.3 + rnd() * 0.4), y + sz * 0.6); g.closePath(); g.fill();
      }
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1.2;
      for (let i = 0; i < 46; i++) { const x = rnd() * w, y = rnd() * h, r = 2 + rnd() * 4; g.beginPath(); g.moveTo(x - r, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y + r); g.stroke(); }
      emissive = true;
      break;
    }
    case 'fur':
      for (let i = 0; i < 900; i++) { const x = rnd() * w, y = rnd() * h; g.strokeStyle = rnd() < 0.5 ? 'rgba(170,200,230,0.5)' : 'rgba(255,255,255,0.8)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 4, y + 5 + rnd() * 5); g.stroke(); }
      break;
    case 'gold': {
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#fff2a8'); gr.addColorStop(0.4, '#ffcc33'); gr.addColorStop(0.7, '#d99a00'); gr.addColorStop(1, '#ffe27a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.5)'; for (let i = 0; i < 60; i++) g.fillRect(rnd() * w, rnd() * h, 2, 2);
      break;
    }
    case 'iridescent': {
      const gr = g.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, '#5eead4'); gr.addColorStop(0.33, '#a78bfa'); gr.addColorStop(0.66, '#f0abfc'); gr.addColorStop(1, '#5eead4');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 3;
      for (let i = 0; i < 6; i++) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, h * (i + 0.5) / 6 + Math.sin(x / 20 + i) * 6); g.stroke(); }
      emissive = true;
      break;
    }
    // ski-top patterns
    case 'stripe': g.fillStyle = c2 || '#111'; g.fillRect(0, h * 0.4, w, h * 0.2); g.fillStyle = c3 || '#2f6fe4'; g.fillRect(w * 0.3, 0, w * 0.06, h); g.fillRect(w * 0.64, 0, w * 0.06, h); break;
    case 'wood': g.strokeStyle = c2; g.lineWidth = 2; for (let i = 0; i < 14; i++) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, (i / 14) * h + Math.sin(x / 30 + i) * 3); g.stroke(); } break;
    case 'checker': { const s = 16; for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { if (((x + y) / s) % 2 === 0) { g.fillStyle = ((x / s) % 3 === 0) ? c2 : c3; g.fillRect(x, y, s, s); } } break; }
    case 'bolt': g.fillStyle = c2; for (const x0 of [w * 0.25, w * 0.7]) { g.beginPath(); g.moveTo(x0 - 20, 0); g.lineTo(x0 + 12, h * 0.45); g.lineTo(x0 - 4, h * 0.5); g.lineTo(x0 + 22, h); g.lineTo(x0 - 14, h * 0.55); g.lineTo(x0 + 2, h * 0.5); g.fill(); } break;
    case 'ribbon': g.fillStyle = c2; g.fillRect(w * 0.45, 0, w * 0.1, h); g.fillRect(0, h * 0.42, w, h * 0.16); g.fillStyle = c3; g.beginPath(); g.arc(w * 0.5, h * 0.5, 16, 0, TAU); g.fill(); break;
    case 'rainbow': { const cs = ['#ff3b3b', '#ff9d1f', '#ffe81f', '#2bd65c', '#2ba7ff', '#a35cff']; cs.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * w / 6, 0, w / 6 + 1, h); }); break; }
    // rainbow bands that go round the body, so every side shows all six colours
    case 'prism': { const cs = ['#7c3aed', '#2563eb', '#16a34a', '#facc15', '#f97316', '#dc2626']; cs.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * h / 6, w, h / 6 + 1); }); emissive = true; break; }
    default: break;
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  const out = { tex, emissive };
  patCache.set(key, out);
  return out;
}
