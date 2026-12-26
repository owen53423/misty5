// ============================================================
//  Save data (local + cloud for signed-in owner), item shop
//  rotation, daily challenges, milestones
// ============================================================
const SAVE_KEY = 'misty5_save_v1';
function dayIndex(d = new Date()) { return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000); }
function msToMidnight() { const d = new Date(); const m = new Date(d); m.setHours(24, 0, 0, 0); return m - d; }
function defaultSave() {
  return {
    v: 1, mm: SETTINGS.startingMistMoney, lifetimeMM: 0, welcomed: false, map: 'misty',
    owned: ITEMS.filter((i) => i.def).map((i) => i.id),
    equip: Object.assign({}, DEFAULT_EQUIP),
    best: { yeti: 0, free: 0, score: 0, speed: 0, battle: 0, lap: 0, trick: 0 },
    stats: { runs: 0, misty5: 0, tricks: 0, distance: 0, orbs: 0, elims: 0, wins: 0, boxes: 0, races: 0, raceWins: 0, onlineRaces: 0, playSec: 0 },
    daily: { day: -1, ids: [], prog: {}, done: {} },
    milestones: {},
    seenShopDay: -1, seenItems: [],
    tokens: 0, codes: [], creator: '', netName: '',
    pass: { season: 1, owned: false, xp: 0, claimed: [], bonus: 0 },
    settings: { quality: 'auto', music: 0.55, sfx: 0.8, shake: true, fps: false, lb: true, keys: 'shred' },
    updatedAt: 0,
  };
}
let save = defaultSave();
function sanitizeSave(d) {
  const s = defaultSave();
  if (!d || typeof d !== 'object') return s;
  if (typeof d.mm === 'number' && isFinite(d.mm)) s.mm = Math.max(0, Math.floor(d.mm));
  if (typeof d.lifetimeMM === 'number') s.lifetimeMM = Math.max(0, d.lifetimeMM);
  s.welcomed = !!d.welcomed;
  if (typeof d.map === 'string' && MAPS[d.map] && !MAPS[d.map].raceOnly) s.map = d.map;
  if (Array.isArray(d.owned)) for (const id of d.owned) if (ITEM[id] && !s.owned.includes(id)) s.owned.push(id);
  if (d.equip && typeof d.equip === 'object') for (const k of Object.keys(DEFAULT_EQUIP)) if (ITEM[d.equip[k]] && s.owned.includes(d.equip[k])) s.equip[k] = d.equip[k];
  for (const grp of ['best', 'stats']) if (d[grp]) for (const k of Object.keys(s[grp])) if (typeof d[grp][k] === 'number') s[grp][k] = d[grp][k];
  if (d.daily && typeof d.daily.day === 'number') { s.daily.day = d.daily.day; s.daily.ids = Array.isArray(d.daily.ids) ? d.daily.ids.filter((x) => typeof x === 'string') : []; s.daily.prog = Object.assign({}, d.daily.prog || {}); s.daily.done = Object.assign({}, d.daily.done || {}); }
  if (d.milestones && typeof d.milestones === 'object') s.milestones = Object.assign({}, d.milestones);
  if (typeof d.seenShopDay === 'number') s.seenShopDay = d.seenShopDay;
  if (typeof d.tokens === 'number') s.tokens = Math.max(0, Math.floor(d.tokens));
  if (Array.isArray(d.codes)) s.codes = d.codes.filter((c) => typeof c === 'string').slice(0, 50);
  if (typeof d.creator === 'string') s.creator = d.creator.slice(0, 24);
  if (typeof d.netName === 'string') s.netName = d.netName.slice(0, 32);
  if (d.pass && typeof d.pass === 'object') {
    s.pass.season = typeof d.pass.season === 'number' ? d.pass.season : 1;
    s.pass.owned = !!d.pass.owned;
    s.pass.xp = typeof d.pass.xp === 'number' && isFinite(d.pass.xp) ? Math.max(0, d.pass.xp) : 0;
    s.pass.claimed = Array.isArray(d.pass.claimed) ? d.pass.claimed.filter((t) => typeof t === 'number') : [];
    s.pass.bonus = typeof d.pass.bonus === 'number' && isFinite(d.pass.bonus) ? Math.max(0, Math.floor(d.pass.bonus)) : 0;
  }
  if (d.settings) {
    if (['auto', 'low', 'med', 'high'].includes(d.settings.quality)) s.settings.quality = d.settings.quality;
    for (const k of ['music', 'sfx']) if (typeof d.settings[k] === 'number') s.settings[k] = clamp(d.settings[k], 0, 1);
    s.settings.shake = d.settings.shake !== false; s.settings.fps = !!d.settings.fps; s.settings.lb = d.settings.lb !== false;
    if (d.settings.keys === 'classic') s.settings.keys = 'classic';
  }
  if (typeof d.updatedAt === 'number') s.updatedAt = d.updatedAt;
  return s;
}
function loadSave() {
  try { const raw = localStorage.getItem(SAVE_KEY); if (raw) save = sanitizeSave(JSON.parse(raw)); } catch (e) { /* storage unavailable */ }
  ensureDaily();
}
// just this device (no cloud sync): used for the time-played counter
function saveLocal() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }
function persist() {
  save.updatedAt = Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ }
  Cloud.soon();
  if (typeof Account !== 'undefined') Account.pushSoon();
}

// ---- cloud sync (works only for signed-in viewers who can write) ----
const Cloud = {
  ref: null, writing: false, dirty: false, timer: null, ok: false,
  async init() {
    try {
      if (!window.claude || typeof window.claude.use !== 'function') return;
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      if (!db || !user) return;
      const uid = await user.id();
      if (!uid) return;
      const ref = db.doc('data/users/' + uid + '/save');
      const snap = await Promise.race([ref.get(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 10000))]);
      this.ref = ref;
      if (snap && snap.exists) {
        const d = snap.data();
        const remote = d && d.save ? sanitizeSave(d.save) : null;
        if (remote && remote.updatedAt > save.updatedAt) {
          const owned = new Set([...remote.owned, ...save.owned]);
          save = remote; save.owned = [...owned];
          ensureDaily();
          try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ }
          if (typeof UI !== 'undefined') UI.refreshAll();
          if (typeof player !== 'undefined' && player.rig) applyEquip(player.rig, save.equip);
        } else if (save.updatedAt > 0) this.soon();
      } else if (save.updatedAt > 0) this.soon();
      this.ok = true;
    } catch (e) { this.ref = null; }
  },
  soon() {
    if (!this.ref) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.write(), 1500);
  },
  async write() {
    if (!this.ref) return;
    if (this.writing) { this.dirty = true; return; }
    this.writing = true;
    try { await this.ref.set({ save: JSON.parse(JSON.stringify(save)), updatedAt: save.updatedAt }); }
    catch (e) {
      const code = e && e.code;
      if (code === 'unavailable') setTimeout(() => this.soon(), 2000 + Math.random() * 2000);
      else this.ref = null;
    }
    this.writing = false;
    if (this.dirty) { this.dirty = false; this.soon(); }
  },
};

// ---- item shop rotation (same for everyone each day) ----
function shopFor(day) {
  const rnd = mulberry32(day * 1013 + 77);
  const pick = (arr) => arr.splice(Math.floor(rnd() * arr.length), 1)[0];
  const pool = ITEMS.filter((i) => !i.def && !i.always && !i.exclusive && !i.pass);
  const isDec = new Date().getMonth() === 11;
  const featPool = pool.filter((i) => ['epic', 'legendary', 'mythic'].includes(i.rarity) && i.type === 'outfit');
  const featured = [pick(featPool)];
  const feat2Pool = pool.filter((i) => ['legendary', 'mythic', 'epic'].includes(i.rarity) && !featured.includes(i));
  featured.push(pick(feat2Pool));
  const rest = pool.filter((i) => !featured.includes(i) && !(isDec && i.holiday));
  const daily = [];
  for (const type of ['outfit', 'outfit', 'skis', 'trail', 'hat', 'blaster']) {
    const cand = rest.filter((i) => i.type === type && !daily.includes(i));
    if (cand.length) daily.push(pick(cand));
  }
  daily.sort((a, b) => RARITY[b.rarity].order - RARITY[a.rarity].order);
  let winter = [];
  if (isDec) {
    const hol = pool.filter((i) => i.holiday && !featured.includes(i));
    while (winter.length < 4 && hol.length) winter.push(pick(hol));
  }
  const byPrice = (a, b) => itemPrice(a) - itemPrice(b);
  const vault = ITEMS.filter((i) => i.always && !i.luxe && i.type !== 'ride');
  const rides = ITEMS.filter((i) => i.always && !i.luxe && i.type === 'ride').sort(byPrice);
  const luxe = ITEMS.filter((i) => i.luxe).sort(byPrice);
  return { featured, daily, winter, vault, rides, luxe };
}
// ---- Support-a-Creator codes (from game-settings.js) ----
function normCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function redeemCode(raw) {
  const code = normCode(raw);
  if (!code) return { ok: false, msg: 'Type a creator code first' };
  let reward = 0;
  for (const k of Object.keys(CREATOR_CODES)) if (normCode(k) === code) reward = CREATOR_CODES[k];
  if (!reward) return { ok: false, msg: 'That creator code doesn\'t exist' };
  if (save.codes.includes(code)) { save.creator = code; persist(); return { ok: false, msg: 'You already used ' + code + '. You\'re still supporting them!' }; }
  save.codes.push(code); save.creator = code;
  let item = null;
  if (typeof reward === 'string') { item = ITEM[reward] || null; if (item && !save.owned.includes(item.id)) save.owned.push(item.id); }
  else { save.mm += reward; save.lifetimeMM += reward; }
  persist();
  return { ok: true, code, reward: item ? 0 : reward, item };
}

// ---- daily challenges & milestones ----
const CHALLENGES = [
  { id: 'dist3k', text: 'Ski 3,000 m in one run', type: 'runDist', target: 3000, perRun: true, reward: 300 },
  { id: 'dist5k', text: 'Ski 5,000 m in one run', type: 'runDist', target: 5000, perRun: true, reward: 500 },
  { id: 'orbs75', text: 'Collect 75 Mist orbs', type: 'orbs', target: 75, reward: 250 },
  { id: 'orbs150', text: 'Collect 150 Mist orbs', type: 'orbs', target: 150, reward: 400 },
  { id: 'back3', text: 'Land 3 backflips', type: 'backflips', target: 3, reward: 300 },
  { id: 'front3', text: 'Land 3 frontflips', type: 'frontflips', target: 3, reward: 300 },
  { id: 'spin720', text: 'Land a 720 or bigger', type: 'bigspin', target: 1, reward: 350 },
  { id: 'misty5', text: 'Land a MISTY 5', type: 'misty5', target: 1, reward: 500 },
  { id: 'grind60', text: 'Grind 60 m of rails', type: 'grind', target: 60, reward: 300 },
  { id: 'rings10', text: 'Fly through 10 boost rings', type: 'rings', target: 10, reward: 250 },
  { id: 'speed110', text: 'Hit 110 km/h', type: 'speed', target: 110, perRun: true, reward: 250 },
  { id: 'combo5', text: 'Reach a x5 combo', type: 'combo', target: 5, perRun: true, reward: 350 },
  { id: 'grabs5', text: 'Land 5 grabs', type: 'grabs', target: 5, reward: 250 },
  { id: 'yeti120', text: 'Survive 2 minutes with the Yeti chasing', type: 'yetiTime', target: 120, perRun: true, reward: 400 },
  { id: 'tricks20', text: 'Land 20 tricks', type: 'tricks', target: 20, reward: 300 },
  { id: 'pop15', text: 'Pop 15 balloons with your blaster', type: 'balloons', target: 15, reward: 300 },
  { id: 'stun3', text: 'Stun the Yeti 3 times', type: 'stuns', target: 3, reward: 350 },
  { id: 'elim5', text: 'Knock out 5 skiers in Battle mode', type: 'elims', target: 5, reward: 400 },
  { id: 'box5', text: 'Open 5 mystery boxes', type: 'boxes', target: 5, reward: 250 },
];
const CH = Object.fromEntries(CHALLENGES.map((c) => [c.id, c]));
const MILESTONES = [
  { id: 'm_first', text: 'Finish your first run', type: 'runs', target: 1, reward: 200 },
  { id: 'm_misty5', text: 'Land your first MISTY 5', type: 'misty5', target: 1, reward: 1000 },
  { id: 'm_3k', text: 'Reach 3 km in one run', type: 'bestDist', target: 3000, reward: 400 },
  { id: 'm_5k', text: 'Reach 5 km in one run', type: 'bestDist', target: 5000, reward: 800 },
  { id: 'm_10k', text: 'Reach 10 km in one run', type: 'bestDist', target: 10000, reward: 2000 },
  { id: 'm_items', text: 'Own 10 items', type: 'owned', target: 10, reward: 600 },
  { id: 'm_tricks', text: 'Land 250 tricks', type: 'lifeTricks', target: 250, reward: 1500 },
  // long-term trophies (item = a trophy-only reward on top of the Mist Money)
  { id: 'm_runs50', text: 'Finish 50 runs', type: 'runs', target: 50, reward: 3000 },
  { id: 'm_dist100', text: 'Ski 100 km in total', type: 'lifeDist', target: 100000, reward: 5000 },
  { id: 'm_15k', text: 'Reach 15 km in one run', type: 'bestDist', target: 15000, reward: 5000 },
  { id: 'm_misty25', text: 'Land 25 MISTY 5s', type: 'misty5', target: 25, reward: 5000 },
  { id: 'm_items40', text: 'Own 40 items', type: 'owned', target: 40, reward: 4000 },
  { id: 'm_tricks1k', text: 'Land 1,000 tricks', type: 'lifeTricks', target: 1000, reward: 6000 },
  { id: 'm_elims100', text: 'Knock out 100 skiers in Battle', type: 'elims', target: 100, reward: 6000 },
  { id: 'm_boxes50', text: 'Open 50 mystery boxes', type: 'boxes', target: 50, reward: 3000 },
  { id: 'm_wins25', text: 'Win 25 battles', type: 'wins', target: 25, reward: 10000, item: 'b_champion' },
  { id: 'm_items75', text: 'Own 75 items', type: 'owned', target: 75, reward: 10000, item: 'h_trophy' },
  { id: 'm_25k', text: 'Reach 25 km in one run', type: 'bestDist', target: 25000, reward: 15000 },
  { id: 'm_dist500', text: 'Ski 500 km in total', type: 'lifeDist', target: 500000, reward: 25000 },
  { id: 'm_misty100', text: 'Land 100 MISTY 5s', type: 'misty5', target: 100, reward: 20000, item: 'o_legend' },
  // snowmobile races
  { id: 'm_race1', text: 'Win a snowmobile race', type: 'raceWins', target: 1, reward: 1000 },
  { id: 'm_race25', text: 'Win 25 snowmobile races', type: 'raceWins', target: 25, reward: 12000 },
  { id: 'm_online10', text: 'Finish 10 online races', type: 'onlineRaces', target: 10, reward: 10000 },
];
function ensureDaily() {
  const d = dayIndex();
  if (save.daily.day === d && save.daily.ids.length === 3 && save.daily.ids.every((id) => CH[id])) return;
  const rnd = mulberry32(d * 7717 + 3);
  const pool = CHALLENGES.slice(), ids = [], types = new Set();
  while (ids.length < 3 && pool.length) {
    const c = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
    if (types.has(c.type)) continue;
    types.add(c.type); ids.push(c.id);
  }
  save.daily = { day: d, ids, prog: {}, done: {} };
}
function milestoneValue(m) {
  switch (m.type) {
    case 'runs': return save.stats.runs;
    case 'misty5': return save.stats.misty5;
    case 'bestDist': return Math.max(save.best.yeti, save.best.free);
    case 'owned': return save.owned.length;
    case 'lifeTricks': return save.stats.tricks;
    case 'lifeDist': return Math.floor(save.stats.distance);
    case 'elims': return save.stats.elims;
    case 'wins': return save.stats.wins;
    case 'boxes': return save.stats.boxes;
    case 'raceWins': return save.stats.raceWins;
    case 'onlineRaces': return save.stats.onlineRaces;
    default: return 0;
  }
}
