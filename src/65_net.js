// ============================================================
//  Multiplayer parties: friends join with a 4-letter code and ski
//  the same mountain together. Peer-to-peer (WebRTC, found through
//  public Nostr relays by the Trystero library in play/), so it
//  works on GitHub Pages with no server. No chat, no typed names:
//  everyone gets a random fun name.
// ============================================================
const NAME_A = ['Frosty', 'Turbo', 'Sneaky', 'Mega', 'Icy', 'Sonic', 'Lucky', 'Cosmic', 'Fluffy', 'Wild', 'Blazing', 'Misty', 'Snowy', 'Hyper', 'Chill', 'Epic', 'Speedy', 'Jumbo'];
const NAME_B = ['Yeti', 'Penguin', 'Fox', 'Otter', 'Goat', 'Wolf', 'Owl', 'Moose', 'Panda', 'Llama', 'Tiger', 'Bear', 'Hawk', 'Bunny', 'Shark', 'Comet', 'Rocket', 'Ninja'];
function randomName() { const R = Math.random; return NAME_A[Math.floor(R() * NAME_A.length)] + ' ' + NAME_B[Math.floor(R() * NAME_B.length)] + ' ' + (10 + Math.floor(R() * 90)); }
const CODE_CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomCode() { let c = ''; for (let i = 0; i < 4; i++) c += CODE_CH[Math.floor(Math.random() * CODE_CH.length)]; return c; }
const NET_HZ = 12, PARTY_MAX = 8;
const RUN_STATES = ['countdown', 'playing', 'caught', 'results', 'paused'];
const ST_CODE = { ground: 0, air: 1, grind: 2, crash: 3, idle: 4 };
const ST_NAME = ['ground', 'air', 'grind', 'crash', 'idle'];
// grab code: 1-6 = which grab, +8 = left hand, +16 = tweaked (older clients just show no grab for those)
const NET_GRAB_CODE = { safety: 1, mute: 2, tail: 3, japan: 4, indy: 5, truck: 6 };
const NET_GRAB_NAME = [null, 'safety', 'mute', 'tail', 'japan', 'indy', 'truck', null];
function netGrabCode(p) { const c = NET_GRAB_CODE[p.grabType] || 0; return c ? c + ((p.grabHand || 1) < 0 ? 8 : 0) + ((p.grabTweak || 0) > 0.5 ? 16 : 0) : 0; }
const r2 = (v) => Math.round(v * 100) / 100;

const Net = {
  lib: null, room: null, code: '', isHost: false, joinedAt: 0, peers: new Map(), acts: null, sendT: 0, hbT: 0, ends: new Map(), tag: '',
  available() { return SITE && typeof RTCPeerConnection !== 'undefined'; },
  name() { if (!save.netName) { save.netName = randomName(); persist(); } return save.netName; },
  shuffleName() { save.netName = randomName(); persist(); this.sendHello(); return save.netName; },
  inParty() { return !!this.room; },
  // a short random id for me in this party (races use it to say whose snowball or ice patch it is)
  selfTag() { return this.tag || 'me'; },
  count() { return this.room ? this.peers.size + 1 : 0; },
  async load() { if (!this.lib) this.lib = await import('./trystero.min.mjs'); return this.lib; },
  create() { return this.join(randomCode(), true); },
  async join(raw, host) {
    const code = normCode(raw).slice(0, 4);
    if (code.length !== 4) return { ok: false, msg: 'Party codes have 4 letters or numbers' };
    if (this.room) await this.leave();
    let lib;
    try { lib = await this.load(); } catch (e) { return { ok: false, msg: 'Could not load multiplayer. Check your internet connection.' }; }
    try {
      // 10 signalling relays (the library's first 5 plus 5 more) so a few being down doesn't stop parties
      this.room = lib.joinRoom({ appId: 'misty5.' + location.host, password: 'misty5-party-' + code, maxUsers: PARTY_MAX, relayConfig: { redundancy: 10 } }, 'party-' + code);
    } catch (e) { this.room = null; return { ok: false, msg: 'Multiplayer does not work in this browser' }; }
    this.code = code; this.isHost = !!host; this.joinedAt = Date.now(); this.ends.clear();
    this.tag = hexOf(crypto.getRandomValues(new Uint8Array(4)));
    const R = this.room;
    this.acts = { hi: R.makeAction('hi'), st: R.makeAction('st'), ev: R.makeAction('ev') };
    this.acts.hi.onMessage((d, c) => this.onHello(c.peerId, d));
    this.acts.st.onMessage((d, c) => this.onState(c.peerId, d));
    this.acts.ev.onMessage((d, c) => this.onEvent(c.peerId, d));
    R.onPeerJoin(({ peerId }) => this.sendHello(peerId));
    R.onPeerLeave(({ peerId }) => this.dropPeer(peerId));
    UI.refreshParty();
    return { ok: true, code };
  },
  async leave() {
    const R = this.room; if (!R) return;
    this.room = null; this.acts = null;
    for (const id of [...this.peers.keys()]) this.dropPeer(id, true);
    this.code = ''; this.isHost = false; this.ends.clear();
    try { await R.leave(); } catch (e) { /* ignore */ }
    UI.refreshParty();
  },
  send(act, data, target) { if (!this.acts) return; this.acts[act].send(data, target ? { target } : undefined).catch(() => {}); },
  hello() { return { n: this.name(), eq: myEquip(), h: this.isHost ? 1 : 0, j: this.joinedAt, s: Game.state === 'lobby' ? 'lobby' : 'run', a: Account.isAdmin() ? Account.pk : undefined, t: this.tag }; },
  // what other players call me (admins show their admin name)
  displayName() { return Account.isAdmin() ? '★ ' + Account.adminName().toUpperCase() : this.name(); },
  // someone says they're an admin: make them prove it by signing a random challenge
  checkAdmin(id, pr, pk) {
    if (typeof pk !== 'string' || !/^[0-9a-f]{64}$/.test(pk)) {
      if (pr.admin || pr.adminPk) { pr.admin = ''; pr.adminPk = ''; pr.admNonce = ''; pr.name = pr.baseName || pr.name; this.makeTag(pr); UI.refreshParty(); }
      return;
    }
    if (pr.adminPk === pk) return;
    const known = Object.entries(ADMINS).find(([, v]) => String(v || '').trim().toLowerCase() === pk);
    if (!known) return;
    pr.adminPk = pk; pr.admin = '';
    pr.admNonce = hexOf(crypto.getRandomValues(new Uint8Array(16)));
    this.sendEvent({ k: 'admq', n: pr.admNonce }, id);
  },
  sendHello(target) { this.send('hi', this.hello(), target); },
  sendEvent(d, target) { this.send('ev', d, target); },
  sendLobby(target) { if (this.isHost) this.sendEvent({ k: 'lobby', map: MAP.id, mode: Game.mode, w: Game.weather }, target); },
  // ---------- incoming ----------
  onHello(id, d) {
    if (!d || typeof d !== 'object') return;
    let pr = this.peers.get(id);
    const name = typeof d.n === 'string' ? d.n.slice(0, 24) : 'Skier';
    const eq = Object.assign({}, DEFAULT_EQUIP);
    if (d.eq && typeof d.eq === 'object') for (const k of Object.keys(DEFAULT_EQUIP)) if (ITEM[d.eq[k]] && ITEM[d.eq[k]].type === k) eq[k] = d.eq[k];
    if (!pr) {
      if (this.peers.size >= PARTY_MAX - 1) return;
      pr = { id, name, eq, host: false, joinedAt: 0, rig: buildRig(), tag: null, buf: [], visible: false, mode: 'lobby', lastT: 0, rx: 0, ry: 0, rz: 0, state: 'idle', dist: 0, score: 0, wave: 1.5 };
      applyEquip(pr.rig, eq);
      pr.rig.root.visible = false;
      scene.add(pr.rig.root);
      this.peers.set(id, pr);
      this.sendHello(id);
      if (this.isHost) this.sendLobby(id);
      UI.toast('PARTY', name + ' joined');
    } else if (JSON.stringify(pr.eq) !== JSON.stringify(eq)) { pr.eq = eq; applyEquip(pr.rig, eq); }
    pr.baseName = name;
    const shown = pr.admin ? '★ ' + pr.admin.toUpperCase() : name;
    if (pr.name !== shown || !pr.tag) { pr.name = shown; this.makeTag(pr); }
    this.checkAdmin(id, pr, d.a);
    pr.host = !!d.h; pr.joinedAt = typeof d.j === 'number' ? d.j : 0;
    if (typeof d.t === 'string' && /^[0-9a-f]{8}$/.test(d.t)) pr.tag = d.t;
    if (d.s === 'lobby' || d.s === 'run') pr.mode = d.s;
    pr.lastT = performance.now() / 1000;
    if (pr.host && this.isHost && pr.joinedAt < this.joinedAt) this.isHost = false;
    UI.refreshParty();
  },
  onState(id, d) {
    const pr = this.peers.get(id);
    if (!pr || !Array.isArray(d)) return;
    const now = performance.now() / 1000;
    pr.lastT = now;
    if (d[0] === 0) { pr.mode = 'lobby'; pr.buf.length = 0; return; }
    pr.mode = 'run';
    pr.buf.push({ t: now, d });
    if (pr.buf.length > 12) pr.buf.shift();
    pr.dist = d[20] || 0; pr.score = d[21] || 0; pr.inv = !!d[23]; pr.elims = +d[24] || 0; pr.deaths = +d[25] || 0; pr.best3 = clamp(+d[33] || 0, 0, 300);
    // races: finish time (1/100 s, 0 = still racing) and star power
    pr.raceFin = +d[26] > 0 ? +d[26] / 100 : null; pr.raceStar = !!((+d[27] || 0) & 1);
  },
  onEvent(id, d) {
    const pr = this.peers.get(id);
    if (!d || typeof d !== 'object' || !pr) return;
    switch (d.k) {
      case 'lobby': if (pr.host) this.applyLobby(d); break;
      case 'start':
        if (!pr.host) break;
        this.applyLobby(d);
        this.ends.clear();
        Game.startRun(true);
        UI.toast('PARTY', pr.name + ' dropped in. GO!');
        break;
      case 'hit': Game.damagePlayer(+d.dmg || 1, pr.name, id, null); break;
      case 'elim': if (Game.mode === 'battle' && Game.state === 'playing') Game.onElim(pr.name); break;
      case 'admq':
        if (Account.isAdmin() && typeof d.n === 'string' && /^[0-9a-f]{32}$/.test(d.n)) Account.signText('misty5-admin:' + d.n).then((s) => this.sendEvent({ k: 'adms', s }, id)).catch(() => {});
        break;
      case 'adms': {
        const nonce = pr.admNonce, pk = pr.adminPk;
        if (!nonce || !pk || typeof d.s !== 'string' || !/^[0-9a-f]{128}$/.test(d.s)) break;
        pr.admNonce = '';
        Account.verifyText(pk, 'misty5-admin:' + nonce, d.s).then((ok) => {
          if (!ok || pr.adminPk !== pk || this.peers.get(id) !== pr) return;
          const known = Object.entries(ADMINS).find(([, v]) => String(v || '').trim().toLowerCase() === pk);
          if (!known) return;
          pr.admin = known[0];
          pr.name = '★ ' + pr.admin.toUpperCase();
          this.makeTag(pr);
          UI.toast('PARTY', pr.name + ' (ADMIN) is in your party');
          UI.refreshParty();
        });
        break;
      }
      case 'feed': if (Game.mode === 'battle' && Game.state === 'playing' && typeof d.a === 'string' && d.a.toUpperCase() !== this.name().toUpperCase() && d.a.toUpperCase() !== this.displayName().toUpperCase()) UI.feed(d.a.slice(0, 24), pr.name); break;
      case 'fire':
        if (Array.isArray(d.o) && Array.isArray(d.d) && Game.state !== 'lobby') {
          const G = GUNS[d.g] || GUNS.pistol, L = { shot: d.sh === 'snowball' ? 'snowball' : 'bolt', bolt: /^#[0-9a-f]{6}$/i.test(d.c) ? d.c : '#ffffff' };
          _sp.set(+d.o[0] || 0, +d.o[1] || 0, +d.o[2] || 0); _sd.set(+d.d[0] || 0, +d.d[1] || 0, +d.d[2] || 1).normalize();
          const n = clamp(Math.round(+d.n || 1), 1, 8);
          for (let i = 0; i < n; i++) BLAST.spawn(_sp, spreadDir(_sd, G.spread), L, false, G, 'remote');
        }
        break;
      case 'token': UI.toast('MIST TOKEN!', pr.name + ' found a Mist Token!'); AudioSys.play('checkpoint'); break;
      case 'rball': case 'rice': case 'rpop': case 'rblz': case 'rbox': case 'rfin': Race.onNet(id, pr, d); break;
      case 'end': this.ends.set(id, { dist: +d.dist || 0, score: +d.score || 0, elims: +d.elims || 0, deaths: +d.deaths || 0, best3: clamp(+d.b3 || 0, 0, 300) }); UI.refreshPartyResults(); break;
      default: break;
    }
  },
  applyLobby(d) {
    if (MAPS[d.map] && d.map !== MAP.id && Game.state !== 'playing') { applyMap(d.map); UI.toast(MAP.name, 'Your party leader picked this map'); }
    if (['yeti', 'free', 'battle', 'race', 'trick'].includes(d.mode)) Game.mode = d.mode;
    if (d.w === 'random' || PRESETS[d.w]) Game.weather = d.w;
    this.startWeather = PRESETS[d.pw] ? d.pw : '';
    UI.refreshLobbyChoices();
  },
  dropPeer(id, quiet) {
    const pr = this.peers.get(id);
    if (!pr) return;
    scene.remove(pr.rig.root);
    pr.rig.root.traverse((o) => { if (o.isMesh && o.material && o.material.map && o.material.map.isCanvasTexture) o.material.map.dispose(); });
    if (pr.tracks) pr.tracks.dispose();
    this.peers.delete(id);
    this.ends.delete(id);
    if (!quiet) {
      UI.toast('PARTY', pr.name + ' left');
      if (pr.host) this.pickHost();
    }
    UI.refreshParty();
  },
  // the earliest player still here becomes the leader
  pickHost() {
    let best = { id: 'me', j: this.joinedAt };
    for (const pr of this.peers.values()) if (pr.joinedAt && (pr.joinedAt < best.j)) best = { id: pr.id, j: pr.joinedAt };
    const was = this.isHost;
    this.isHost = best.id === 'me';
    for (const pr of this.peers.values()) pr.host = pr.id === best.id;
    if (this.isHost && !was) { UI.toast('PARTY', 'You are the party leader now'); this.sendHello(); }
  },
  // where to respawn in a party battle: just behind the nearest player who is far ahead
  catchUpS(s) {
    let best = s;
    for (const pr of this.peers.values()) {
      if (pr.mode !== 'run' || !pr.buf.length) continue;
      const ps = -pr.rz;
      if (ps > s + 40 && (best === s || ps - 14 < best)) best = ps - 14;
    }
    return best;
  },
  // ---------- outgoing ----------
  sendFire(o, d, L, g, n) { if (this.room) this.sendEvent({ k: 'fire', o: [r2(o.x), r2(o.y), r2(o.z)], d: [r2(d.x), r2(d.y), r2(d.z)], c: L.bolt, sh: L.shot, g, n }); },
  sendHit(id, dmg) { this.sendEvent({ k: 'hit', dmg: r2(dmg || 1) }, id); },
  // I got knocked out: tell the shooter, and everyone else for their kill feed
  sendKnockout(byId, byName) { if (!this.room) return; this.sendEvent({ k: 'elim' }, byId); this.sendEvent({ k: 'feed', a: String(byName).slice(0, 24) }); },
  onLocalStart() { if (this.room && this.isHost) { this.ends.clear(); this.sendEvent({ k: 'start', map: MAP.id, mode: Game.mode, w: Game.weather, pw: Game.presetKey }); } },
  onLocalEnd(r) { if (this.room) this.sendEvent({ k: 'end', dist: Math.round(r.dist), score: Math.round(r.score), elims: r.elims || 0, deaths: r.deaths || 0, b3: r2(r.best3 || 0) }); },
  snapshot() {
    const p = player, r = p.rig, A = r.A, run = Game.run || { dist: 0, score: 0, elims: 0, deaths: 0 };
    const ar = p.netAir || r.air.rotation;   // a ragdoll is sent as a tumble around the hips
    return [1, r2(p.pos.x), r2(p.drawY), r2(p.pos.z), r2(p.drawYaw), r2(ar.x), r2(ar.y), r2(ar.z),
      r2(A.crouch), r2(A.tuck), r2(A.air), netGrabCode(p), r2(A.lean), r2(A.brake), r2(A.flail), r2(A.skiYaw), A.push ? 1 : 0, r2(p.speed),
      p.aimT > 0 ? 1 : 0, r2(p.aimYaw), Math.round(run.dist), Math.round(run.score), ST_CODE[p.state] ?? 0, p.invuln > 0 ? 1 : 0, run.elims || 0, run.deaths || 0, ...Race.netExtra(),
      // 28-32: trick and skid body language (older clients ignore these)
      r2(A.fold), r2(A.open), r2(A.lead), r2(A.absorb), r2(A.twist),
      // 33: Trick Battle total (best 3 judged tricks)
      r2(run.best3 || 0)];
  },
  tick(dt) {
    if (!this.room) return;
    if (RUN_STATES.includes(Game.state)) {
      this.sendT -= dt;
      if (this.sendT <= 0) { this.sendT = 1 / NET_HZ; this.send('st', this.snapshot()); }
    } else {
      this.hbT -= dt;
      if (this.hbT <= 0) { this.hbT = 1.5; this.send('st', [0]); }
    }
    if (Game.state === 'results') { this.resT = (this.resT || 0) - dt; if (this.resT <= 0) { this.resT = 1; UI.refreshPartyResults(); } }
    this.updateRemotes(dt);
  },
  // ---------- remote skiers ----------
  makeTag(pr) {
    if (pr.tag) { pr.rig.root.remove(pr.tag); pr.tag.material.map.dispose(); pr.tag.material.dispose(); }
    const c = makeCanvas(256, 64), g = c.getContext('2d');
    g.fillStyle = 'rgba(4,10,30,0.7)'; g.beginPath(); if (g.roundRect) g.roundRect(4, 8, 248, 48, 18); else g.rect(4, 8, 248, 48); g.fill();
    if (pr.admin) { g.strokeStyle = '#ffd23f'; g.lineWidth = 4; g.stroke(); }
    g.fillStyle = pr.admin ? '#ffd23f' : '#ffffff'; g.font = '800 26px Nunito, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(pr.name, 128, 33, 236);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.scale.set(1.9, 0.48, 1); sp.position.y = 2.25; sp.renderOrder = 10;
    pr.tag = sp; pr.rig.root.add(sp);
  },
  updateRemotes(dt) {
    const now = performance.now() / 1000, inLobby = Game.state === 'lobby';
    let slot = 0;
    for (const pr of this.peers.values()) {
      const rig = pr.rig;
      let show = false, blink = false;
      pr.visible = false;
      if (inLobby) {
        if (pr.mode === 'lobby') {
          show = true;
          const off = [1.9, -1.9, 3.8, -3.8, 5.7, -5.7, 7.6][slot++ % 7];
          const f = lobbyFwd, rx = -f.fz, rz = f.fx;
          const x = lobbySpot.x + rx * off + f.fx * Math.abs(off) * 0.25, z = lobbySpot.z + rz * off + f.fz * Math.abs(off) * 0.25;
          rig.root.position.set(x, groundH(x, z), z);
          rig.root.rotation.set(0, lobbyYaw + Math.sin(Game.time * 0.4 + slot) * 0.06, 0);
          rig.air.rotation.set(0, 0, 0);
          pr.wave = Math.max(0, pr.wave - dt * 0.5);
          poseRig(rig, { idle: true, wave: pr.wave > 0.05 ? 1 : 0, speed: 0 }, dt);
        }
      } else if (pr.mode === 'run' && pr.buf.length && now - pr.lastT < 2) {
        show = true;
        const rt = now - 0.15, b = pr.buf;
        let A = b[0], B = b[b.length - 1];
        for (let i = 0; i < b.length - 1; i++) if (b[i].t <= rt && b[i + 1].t >= rt) { A = b[i]; B = b[i + 1]; break; }
        const u = B.t > A.t ? clamp((rt - A.t) / (B.t - A.t), 0, 1) : 1;
        const a = A.d, c = B.d;
        pr.rx = lerp(a[1], c[1], u); pr.ry = lerp(a[2], c[2], u); pr.rz = lerp(a[3], c[3], u);
        if (b.length > 1) { const p0 = b[b.length - 2], p1 = b[b.length - 1], dtb = Math.max(0.03, p1.t - p0.t); pr.vx = (p1.d[1] - p0.d[1]) / dtb; pr.vz = (p1.d[3] - p0.d[3]) / dtb; }
        rig.root.position.set(pr.rx, pr.ry, pr.rz);
        const yaw = a[4] + wrapPi(c[4] - a[4]) * u;
        pr.state = ST_NAME[c[22]] || 'ground';
        // stand them square to the snow like the local skier (halfpipe walls)
        if (!pr.upN) pr.upN = new THREE.Vector3(0, 1, 0);
        alignRigUp(rig, pr.upN, yaw, pr.state === 'ground' ? groundInfo(pr.rx, pr.rz, _GIL).n : null, dt);
        rig.air.rotation.set(c[5], c[6], c[7]);
        poseRig(rig, { crouch: c[8], tuck: c[9], air: c[10], grab: NET_GRAB_NAME[c[11] & 7] || null, grabHand: c[11] & 8 ? -1 : 1, grabTweak: c[11] & 16 ? 1 : 0, lean: c[12], brake: c[13], flail: c[14], skiYaw: c[15], push: c[16], speed: c[17], aim: c[18], aimYaw: c[19],
          fold: +c[28] || 0, open: +c[29] || 0, lead: +c[30] || 0, absorb: +c[31] || 0, twist: +c[32] || 0 }, dt);
        pr.visible = pr.state !== 'crash';
        blink = !!c[23] && Math.floor(now * 12) % 2 === 0;
        // friends pack the snow too
        if (!pr.tracks) pr.tracks = new SkierTracks(260);
        pr.tracks.setKind(rideKindOf(rig.equip));
        if (pr.state === 'ground') pr.tracks.step(pr.rx, pr.rz, yaw, c[17], c[13] > 0.5); else pr.tracks.cut();
        if (pr.state === 'ground' && c[17] > 4) {
          const sk = pr.sk || (pr.sk = { grounded: true, speed: 0, turnRate: 0, input: { brake: false }, heading: 0, pos: rig.root.position, vel: { x: 0, z: 0 } });
          sk.speed = c[17]; sk.heading = yaw; sk.input.brake = c[13] > 0.5;
          sk.vel.x = -Math.sin(yaw) * c[17]; sk.vel.z = -Math.cos(yaw) * c[17];
          FX.spray(sk, dt);
        }
      }
      rig.root.visible = show && !blink;
    }
  },
};
