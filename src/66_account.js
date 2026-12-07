// ============================================================
//  Accounts: log in with a username and password to save your
//  progress online and keep playing on any device.
//  No email and no server: your save is encrypted with a key made
//  from your password, signed, and stored on several public Nostr
//  relays (the same network multiplayer uses to find friends).
//  Nobody can read or change it without your username + password.
// ============================================================
const ACCOUNT_KEY = 'misty5_account_v1';
const SAVE_D = 'misty5-save-v1';
const SAVE_RELAYS = ['wss://nos.lol', 'wss://relay.primal.net', 'wss://offchain.pub', 'wss://relay.snort.social', 'wss://nostr.oxtr.dev', 'wss://relay.nostr.net', 'wss://nostr.bitcoiner.social', 'wss://relay.damus.io'];
const SECP_N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141n;
const hexOf = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const bytesOf = (h) => Uint8Array.from(String(h).match(/../g) || [], (x) => parseInt(x, 16));
const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); };
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function isFreshSave(s) {
  return s.stats.runs === 0 && s.lifetimeMM === 0 && !s.codes.length && !s.pass.owned && !s.tokens && s.owned.length <= ITEMS.filter((i) => i.def).length;
}
// guest progress made on this device gets added to the account you log into
function mergeSaves(acc, guest) {
  const s = sanitizeSave(JSON.parse(JSON.stringify(acc)));
  s.owned = [...new Set([...acc.owned, ...guest.owned])].filter((id) => ITEM[id]);
  s.mm = Math.max(acc.mm, guest.mm); s.lifetimeMM = Math.max(acc.lifetimeMM, guest.lifetimeMM);
  for (const k of Object.keys(s.best)) s.best[k] = Math.max(acc.best[k] || 0, guest.best[k] || 0);
  for (const k of Object.keys(s.stats)) s.stats[k] = Math.max(acc.stats[k] || 0, guest.stats[k] || 0);
  s.tokens = Math.max(acc.tokens || 0, guest.tokens || 0);
  s.codes = [...new Set([...acc.codes, ...guest.codes])];
  s.pass.owned = acc.pass.owned || guest.pass.owned;
  s.pass.xp = Math.max(acc.pass.xp, guest.pass.xp);
  s.pass.claimed = [...new Set([...acc.pass.claimed, ...guest.pass.claimed])];
  s.milestones = Object.assign({}, guest.milestones, acc.milestones);
  s.updatedAt = Date.now();
  return s;
}

const Account = {
  lib: null, user: '', sk: null, pk: '', aes: null, timer: null, lastPush: 0, lastCreated: 0, lastOk: 0, dirtyAt: 0, status: '',
  available() { return SITE && !!(window.crypto && crypto.subtle) && typeof WebSocket !== 'undefined'; },
  loggedIn() { return !!this.sk && !this.verifying; },
  async kit() { if (!this.lib) this.lib = await import('./nostrkit.min.mjs'); return this.lib; },
  normUser(u) { return String(u || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20); },
  async derive(user, pass) {
    const enc = new TextEncoder();
    const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode('misty5-account:' + user), iterations: 200000, hash: 'SHA-256' }, base, 512));
    const k = BigInt('0x' + hexOf(bits.slice(0, 32))) % (SECP_N - 1n) + 1n;
    return { sk: bytesOf(k.toString(16).padStart(64, '0')), aesRaw: bits.slice(32) };
  },
  async setKeys(user, sk, aesRaw) {
    const { schnorr } = await this.kit();
    this.user = user; this.sk = sk; this.pk = hexOf(schnorr.getPublicKey(sk));
    this.aesRaw = aesRaw;
    this.aes = await crypto.subtle.importKey('raw', aesRaw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  },
  remember() { try { localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ u: this.user, k: hexOf(this.sk), a: hexOf(this.aesRaw) })); } catch (e) { /* ignore */ } },
  clearKeys() { this.user = ''; this.sk = null; this.pk = ''; this.aes = null; this.aesRaw = null; },
  setStatus(s) { this.status = s; UI.refreshAccount(); },
  // ---------- admins (ADMINS in game-settings.js) ----------
  // the admin name whose PLAYER ID matches this account, or ''
  adminName() {
    if (!this.pk || this.verifying) return '';
    for (const [name, id] of Object.entries(ADMINS)) if (String(id || '').trim().toLowerCase() === this.pk) return name;
    return '';
  },
  isAdmin() { return this.loggedIn() && !!this.adminName(); },
  // logged in with a username from the admin list that has no PLAYER ID yet
  adminSetupPending() {
    if (!this.loggedIn() || this.isAdmin()) return '';
    for (const [name, id] of Object.entries(ADMINS)) if (this.normUser(name) === this.user && !String(id || '').trim()) return name;
    return '';
  },
  async sha(text) { return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))); },
  async signText(text) { const { schnorr } = await this.kit(); return hexOf(await schnorr.signAsync(await this.sha(text), this.sk)); },
  async verifyText(pk, text, sig) {
    try { const { schnorr } = await this.kit(); return await schnorr.verifyAsync(bytesOf(sig), await this.sha(text), bytesOf(pk)); }
    catch (e) { return false; }
  },
  // tell the party and the screens when who-we-are changes
  changed() { UI.refreshAccount(); if (Net.inParty()) Net.sendHello(); },
  // ---------- on startup: stay logged in and sync ----------
  async init() {
    if (!this.available()) { UI.refreshAccount(); return; }
    let d = null;
    try { d = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null'); } catch (e) { /* ignore */ }
    if (!d || !d.u || !d.k || !d.a) { UI.refreshAccount(); return; }
    try { await this.setKeys(d.u, bytesOf(d.k), bytesOf(d.a)); } catch (e) { this.clearKeys(); UI.refreshAccount(); return; }
    this.setStatus('Syncing…');
    this.changed();
    const remote = await this.pull();
    if (remote === undefined) { this.setStatus('Offline: saving on this device for now'); return; }
    if (remote && remote.updatedAt > save.updatedAt) { this.adopt(remote, false); this.setStatus('Synced ✓'); }
    else if (!remote || save.updatedAt > remote.updatedAt) await this.push();
    else this.setStatus('Synced ✓');
  },
  // ---------- log in / create ----------
  async login(rawUser, pass, create) {
    const user = this.normUser(rawUser);
    if (user.length < 3) return { ok: false, msg: 'Usernames need at least 3 letters or numbers.' };
    if (String(pass).length < 6) return { ok: false, msg: 'Passwords need at least 6 characters.' };
    let keys;
    try { keys = await this.derive(user, String(pass)); } catch (e) { return { ok: false, msg: 'This browser can\'t do secure logins.' }; }
    const wasGuest = !this.loggedIn();
    this.verifying = true;
    await this.setKeys(user, keys.sk, keys.aesRaw);
    const remote = await this.pull();
    this.verifying = false;
    if (remote === undefined) { this.clearKeys(); return { ok: false, msg: 'Couldn\'t reach the save servers. Check your internet and try again.' }; }
    if (!remote && !create) { this.clearKeys(); return { ok: false, msg: 'Wrong username or password. New here? Tap CREATE ACCOUNT.' }; }
    this.remember();
    if (remote) this.adopt(remote, wasGuest && !isFreshSave(save));
    else { save.updatedAt = Date.now(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }
    this.changed();
    const pushed = await this.push();
    return { ok: true, created: !remote, pushed };
  },
  adopt(remote, mergeGuest) {
    let s = sanitizeSave(remote);
    if (mergeGuest) s = mergeSaves(s, save);
    save = s;
    ensureDaily();
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ }
    if (save.map && MAPS[save.map] && Game.state === 'lobby') applyMap(save.map);
    applyEquip(player.rig, save.equip);
    UI.refreshAll();
  },
  async logout() {
    clearTimeout(this.timer);
    if (this.loggedIn() && this.dirtyAt > this.lastOk) {
      const ok = await this.push();
      if (!ok) return { ok: false, msg: 'Couldn\'t save to your account right now, so you\'re still logged in. Try again when you\'re online.' };
    }
    try { localStorage.removeItem(ACCOUNT_KEY); localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
    this.clearKeys();
    location.reload();
    return { ok: true };
  },
  // ---------- syncing ----------
  pushSoon() {
    if (!this.loggedIn()) return;
    this.dirtyAt = Date.now();
    clearTimeout(this.timer);
    const wait = Math.max(4000, 12000 - (Date.now() - this.lastPush));
    this.timer = setTimeout(() => this.push(), wait);
  },
  async encrypt(text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.aes, new TextEncoder().encode(text)));
    return 'v1:' + toB64(iv) + ':' + toB64(ct);
  },
  async decrypt(content) {
    try {
      const [v, iv, ct] = String(content).split(':');
      if (v !== 'v1') return null;
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, this.aes, fromB64(ct));
      return JSON.parse(new TextDecoder().decode(pt));
    } catch (e) { return null; }
  },
  async eventId(ev) {
    const ser = JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]);
    return hexOf(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ser))));
  },
  relay(url, onOpen, onMsg, ms) {
    return new Promise((resolve) => {
      let ws = null, done = false;
      const finish = (v) => { if (done) return; done = true; clearTimeout(t); try { if (ws) ws.close(); } catch (e) { /* ignore */ } resolve(v); };
      const t = setTimeout(() => finish(undefined), ms);
      try { ws = new WebSocket(url); } catch (e) { finish(undefined); return; }
      ws.onopen = () => { try { onOpen(ws); } catch (e) { finish(undefined); } };
      ws.onerror = () => finish(undefined);
      ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (er) { return; } if (Array.isArray(m)) onMsg(m, finish); };
    });
  },
  // newest save for this account: undefined = no relay reachable, null = no save yet
  async pull() {
    const sub = 'm5' + Math.random().toString(36).slice(2, 9);
    const filter = { kinds: [30078], authors: [this.pk], '#d': [SAVE_D], limit: 2 };
    const results = await Promise.all(SAVE_RELAYS.map((url) => {
      const evs = [];
      return this.relay(url, (ws) => ws.send(JSON.stringify(['REQ', sub, filter])),
        (m, fin) => { if (m[0] === 'EVENT' && m[1] === sub) evs.push(m[2]); else if ((m[0] === 'EOSE' || m[0] === 'CLOSED') && m[1] === sub) fin(evs); }, 7000)
        .then((r) => (r === undefined && evs.length ? evs : r));
    }));
    if (!results.some(Array.isArray)) return undefined;
    const { schnorr } = await this.kit();
    const evs = results.filter(Array.isArray).flat()
      .filter((ev) => ev && ev.pubkey === this.pk && ev.kind === 30078 && typeof ev.content === 'string' && typeof ev.sig === 'string')
      .sort((a, b) => b.created_at - a.created_at);
    for (const ev of evs) {
      try {
        const id = await this.eventId(ev);
        if (id !== ev.id || !(await schnorr.verifyAsync(bytesOf(ev.sig), bytesOf(id), bytesOf(this.pk)))) continue;
      } catch (e) { continue; }
      const data = await this.decrypt(ev.content);
      if (data && typeof data === 'object') { this.lastCreated = Math.max(this.lastCreated, ev.created_at); return data; }
    }
    return null;
  },
  async push() {
    if (!this.loggedIn()) return false;
    clearTimeout(this.timer);
    this.lastPush = Date.now();
    const started = Date.now();
    this.setStatus('Saving…');
    try {
      const { schnorr } = await this.kit();
      const ev = { pubkey: this.pk, created_at: Math.floor(Date.now() / 1000), kind: 30078, tags: [['d', SAVE_D]], content: await this.encrypt(JSON.stringify(save)) };
      if (ev.created_at <= this.lastCreated) ev.created_at = this.lastCreated + 1;
      this.lastCreated = ev.created_at;
      ev.id = await this.eventId(ev);
      ev.sig = hexOf(await schnorr.signAsync(bytesOf(ev.id), this.sk));
      const res = await Promise.all(SAVE_RELAYS.map((url) => this.relay(url, (ws) => ws.send(JSON.stringify(['EVENT', ev])), (m, fin) => { if (m[0] === 'OK' && m[1] === ev.id) fin(!!m[2]); }, 8000)));
      const ok = res.filter((r) => r === true).length;
      if (ok > 0) { this.lastOk = started; this.setStatus('Saved ✓'); return true; }
    } catch (e) { /* fall through */ }
    this.setStatus('Couldn\'t reach the save servers. Progress is safe on this device and will sync later.');
    return false;
  },
};
