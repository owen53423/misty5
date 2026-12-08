// ============================================================
//  Leaderboard: the best players everywhere, in a few categories.
//  No server: every player posts a tiny signed note with their
//  numbers to the public relays that keep online saves (see
//  src/66_account.js), and the game reads everyone's notes back.
//  Only the random party name is shown: nobody can type a name
//  onto the board, and a note without one of our generated names
//  is ignored. Players can switch it off in Settings.
// ============================================================
const LB_D = 'misty5-lb-v1';
const LB_KEY = 'misty5_lbkey_v1';
// what's ranked: id in the note, title, how to show the number, and whether lower is better
const LB_CATS = [
  { id: 'play', name: 'TIME PLAYED', show: (v) => playTimeText(v) },
  { id: 'mm', name: 'MIST MONEY EARNED', show: (v) => fmt(v) },
  { id: 'run', name: 'LONGEST RUN', show: (v) => fmt(v) + ' m' },
  { id: 'rw', name: 'RACE WINS', show: (v) => fmt(v) },
  { id: 'ko', name: 'KNOCKOUTS', show: (v) => fmt(v) },
  { id: 'm5', name: 'MISTY 5s', show: (v) => fmt(v) },
  { id: 'lap', name: 'FASTEST LAP', low: true, show: (v) => clockMs(v) },
];
// the biggest believable numbers (a note with more is ignored), and the fastest believable lap
const LB_MAX = { play: 3.6e7, mm: 1e10, run: 5e6, rw: 1e6, ko: 1e7, m5: 1e6, lap: 3600 };
const LB_MIN_LAP = 12;
function playTimeText(sec) { const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60); return h ? h + 'h ' + m + 'm' : m + 'm'; }
// only names the game itself makes up (like "Frosty Penguin 42") can be shown
function isGenName(n) {
  const m = typeof n === 'string' && /^([A-Z][a-z]+) ([A-Z][a-z]+) (\d{2})$/.exec(n);
  return !!m && NAME_A.includes(m[1]) && NAME_B.includes(m[2]);
}

const Leaderboard = {
  relays: SAVE_RELAYS.slice(0, 5), rows: [], loadedAt: 0, loading: null, sentKey: '', sentAt: 0, timer: null, devSk: null, devPk: '', status: '', players: 0,
  on() { return save.settings.lb !== false; },
  available() { return Account.available(); },
  mine() {
    return { n: Net.name(), play: Math.floor(save.stats.playSec || 0), mm: Math.floor(save.lifetimeMM), run: Math.floor(Math.max(save.best.yeti, save.best.free)),
      rw: save.stats.raceWins || 0, ko: save.stats.elims || 0, m5: save.stats.misty5 || 0, lap: save.best.lap || 0 };
  },
  // your key: your account's if you're logged in, otherwise one made for this device
  async key() {
    const { schnorr } = await Account.kit();
    if (Account.loggedIn()) return { sk: Account.sk, pk: Account.pk };
    if (!this.devSk) {
      let hex = '';
      try { hex = localStorage.getItem(LB_KEY) || ''; } catch (e) { /* ignore */ }
      if (!/^[0-9a-f]{64}$/.test(hex)) {
        const k = BigInt('0x' + hexOf(crypto.getRandomValues(new Uint8Array(32)))) % (SECP_N - 1n) + 1n;
        hex = k.toString(16).padStart(64, '0');
        try { localStorage.setItem(LB_KEY, hex); } catch (e) { /* ignore */ }
      }
      this.devSk = bytesOf(hex); this.devPk = hexOf(schnorr.getPublicKey(this.devSk));
    }
    return { sk: this.devSk, pk: this.devPk };
  },
  async sign(k, data) {
    const { schnorr } = await Account.kit();
    const ev = { pubkey: k.pk, created_at: Math.floor(Date.now() / 1000), kind: 30078, tags: [['d', LB_D]], content: JSON.stringify(data) };
    ev.id = await Account.eventId(ev);
    ev.sig = hexOf(await schnorr.signAsync(bytesOf(ev.id), k.sk));
    return ev;
  },
  async send(ev) {
    const res = await Promise.all(this.relays.map((url) => Account.relay(url, (ws) => ws.send(JSON.stringify(['EVENT', ev])), (m, fin) => { if (m[0] === 'OK' && m[1] === ev.id) fin(!!m[2]); }, 8000)));
    return res.some((r) => r === true);
  },
  pushSoon(ms) { clearTimeout(this.timer); this.timer = setTimeout(() => this.push(), ms || 4000); },
  // post your numbers (only after your first run, and at most once a minute)
  async push(force) {
    if (!this.available() || save.stats.runs < 1) return false;
    const data = this.on() ? this.mine() : { hide: 1 };
    const sig = JSON.stringify(data) + (Account.loggedIn() ? Account.pk : '');
    if (sig === this.sentKey) return true;
    const wait = 60000 - (Date.now() - this.sentAt);
    if (!force && wait > 0) { this.pushSoon(wait + 500); return false; }
    this.sentAt = Date.now();
    try {
      const k = await this.key();
      const ok = await this.send(await this.sign(k, data));
      if (ok) this.sentKey = sig;
      // logged in now: take down the note this device posted as a guest
      if (ok && Account.loggedIn()) {
        let retired = '';
        try { retired = localStorage.getItem(LB_KEY + '_off') || ''; } catch (e) { /* ignore */ }
        let dev = '';
        try { dev = localStorage.getItem(LB_KEY) || ''; } catch (e) { /* ignore */ }
        if (/^[0-9a-f]{64}$/.test(dev) && retired !== dev) {
          const { schnorr } = await Account.kit();
          const sk = bytesOf(dev);
          if (await this.send(await this.sign({ sk, pk: hexOf(schnorr.getPublicKey(sk)) }, { hide: 1 }))) { try { localStorage.setItem(LB_KEY + '_off', dev); } catch (e) { /* ignore */ } }
        }
      }
      return ok;
    } catch (e) { return false; }
  },
  // read everyone's notes (kept for a minute)
  load(force) {
    if (this.loading) return this.loading;
    if (!force && Date.now() - this.loadedAt < 60000 && this.rows.length) return Promise.resolve(this.rows);
    this.status = 'loading';
    this.loading = this.fetch().then((rows) => {
      this.loading = null;
      if (rows) { this.rows = rows; this.loadedAt = Date.now(); this.status = 'ok'; } else this.status = this.rows.length ? 'ok' : 'offline';
      return this.rows;
    });
    return this.loading;
  },
  async fetch() {
    if (!this.available()) return null;
    const sub = 'lb' + Math.random().toString(36).slice(2, 9);
    const filter = { kinds: [30078], '#d': [LB_D], limit: 500 };
    const results = await Promise.all(this.relays.map((url) => {
      const evs = [];
      return Account.relay(url, (ws) => ws.send(JSON.stringify(['REQ', sub, filter])),
        (m, fin) => { if (m[0] === 'EVENT' && m[1] === sub) evs.push(m[2]); else if ((m[0] === 'EOSE' || m[0] === 'CLOSED') && m[1] === sub) fin(evs); }, 4500)
        .then((r) => (r === undefined && evs.length ? evs : r));
    }));
    if (!results.some(Array.isArray)) return null;
    // newest note per player
    const newest = new Map();
    for (const ev of results.filter(Array.isArray).flat()) {
      if (!ev || ev.kind !== 30078 || typeof ev.pubkey !== 'string' || !/^[0-9a-f]{64}$/.test(ev.pubkey) || typeof ev.content !== 'string' || ev.content.length > 600) continue;
      if (!Array.isArray(ev.tags) || !ev.tags.some((t) => Array.isArray(t) && t[0] === 'd' && t[1] === LB_D)) continue;
      const old = newest.get(ev.pubkey);
      if (!old || ev.created_at > old.created_at) newest.set(ev.pubkey, ev);
    }
    const rows = [];
    for (const ev of newest.values()) {
      let d;
      try { d = JSON.parse(ev.content); } catch (e) { continue; }
      if (!d || typeof d !== 'object' || d.hide || !isGenName(d.n)) continue;
      const row = { pk: ev.pubkey, name: d.n, admin: '', t: ev.created_at };
      let ok = true;
      for (const c of LB_CATS) {
        const v = +d[c.id] || 0;
        if (!(v >= 0 && v <= LB_MAX[c.id])) { ok = false; break; }
        row[c.id] = c.id === 'lap' ? (v >= LB_MIN_LAP ? v : 0) : Math.floor(v);
      }
      if (!ok) continue;
      // admins get their ★ name, but only if the note really is signed by them
      const adm = Object.entries(ADMINS).find(([, id]) => String(id || '').trim().toLowerCase() === ev.pubkey);
      if (adm && await this.verify(ev)) row.admin = adm[0];
      rows.push(row);
    }
    return rows;
  },
  async verify(ev) {
    try {
      const { schnorr } = await Account.kit();
      const id = await Account.eventId(ev);
      return id === ev.id && await schnorr.verifyAsync(bytesOf(ev.sig), bytesOf(id), bytesOf(ev.pubkey));
    } catch (e) { return false; }
  },
  // the board for one category: top n, plus where you are
  board(catId, n) {
    const cat = LB_CATS.find((c) => c.id === catId) || LB_CATS[0];
    const myPk = Account.loggedIn() ? Account.pk : this.devPk;
    const me = Object.assign({ pk: myPk || 'me', me: true, admin: Account.isAdmin() ? Account.adminName() : '' }, this.mine());
    me.name = me.n;
    // one row per name (a guest note and an account note from the same player look the same)
    const byName = new Map();
    for (const r of this.rows) {
      if (r.pk === myPk || r.name === me.name) continue;
      const o = byName.get(r.name);
      if (!o || r.t > o.t) byName.set(r.name, r);
    }
    const list = [...byName.values()];
    if (this.on() && save.stats.runs > 0) list.push(me);
    const has = (r) => (r[cat.id] || 0) > 0;
    const sorted = list.filter(has).sort((a, b) => (cat.low ? a[cat.id] - b[cat.id] : b[cat.id] - a[cat.id]));
    this.players = list.length;
    const rank = sorted.findIndex((r) => r.me) + 1;
    return { cat, top: sorted.slice(0, n), rank, me, total: sorted.length };
  },
};
