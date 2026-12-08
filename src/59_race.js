// ============================================================
//  RACE mode: snowmobile races on FROSTY RACEWAY, kart-racer style.
//  Everyone rides a snowmobile. Laps: raceLaps in game-settings.js.
//  ? boxes give items, orange pads and the jump ring give a boost,
//  and a trick off the big jump (HOP in the air) gives a turbo.
//  On your own you race computer racers. In a party of 4 or more
//  real players it's an online race (no bots) that pays
//  onlineRaceReward Mist Money.
// ============================================================
const RACE_ITEMS = {
  turbo:    { name: 'TURBO',        icon: '🚀', uses: 1 },
  turbo3:   { name: 'TRIPLE TURBO', icon: '🚀', uses: 3 },
  snowball: { name: 'SNOWBALL',     icon: '⚪', uses: 1 },
  ice:      { name: 'ICE PATCH',    icon: '🧊', uses: 1 },
  star:     { name: 'STAR POWER',   icon: '⭐', uses: 1 },
  blizzard: { name: 'BLIZZARD',     icon: '🌨️', uses: 1 },
};
// how likely each item is: [when you're in the lead, when you're in last place]
const RACE_ODDS = { snowball: [42, 10], ice: [38, 4], turbo: [20, 22], turbo3: [0, 22], star: [0, 24], blizzard: [0, 18] };
function rollRaceItem(f) {
  const w = {};
  let tot = 0;
  for (const k of Object.keys(RACE_ODDS)) { w[k] = lerp(RACE_ODDS[k][0], RACE_ODDS[k][1], clamp(f, 0, 1)); tot += w[k]; }
  let r = Math.random() * tot;
  for (const k of Object.keys(w)) { r -= w[k]; if (r <= 0) return k; }
  return 'turbo';
}
// where (x, z) is along the track: s = distance, lat = metres right of the middle
function trackPos(x, z, out = { s: 0, lat: 0 }) {
  let s = -z, lat = 0;
  for (let i = 0; i < 3; i++) { const t = trailDir(s); lat = (x - cx(s)) * t.lx + (z + s) * t.lz; s = -z + t.lz * lat; }
  out.s = s; out.lat = lat;
  return out;
}
// how sharply the track bends at s (+ = bends to the right)
function raceCurv(s) { return (cxd(s + 2) - cxd(s - 2)) / 4; }
function clockMs(sec) { sec = Math.max(0, sec); const m = Math.floor(sec / 60), r = sec - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1); }
const RACE_SLED_COLORS = [['#2563eb', '#f8fafc'], ['#16a34a', '#111827'], ['#f59e0b', '#111827'], ['#9333ea', '#f0abfc'], ['#0ea5e9', '#082f49'], ['#f43f5e', '#ffffff'], ['#84cc16', '#1a2e05'], ['#f97316', '#111827'], ['#e5e7eb', '#dc2626']];
let raceBallGeo = null, raceBallMat = null, raceIceGeo = null, raceIceMat = null;
const _rp = { s: 0, lat: 0 };

const Race = {
  on: false, online: false, laps: 3, L: 1800, t: 0, going: false, lap: 1, lapStart: 0, bestLap: 0, lastLap: 0,
  me: { s: 0, lat: 0 }, myFin: null, done: false, dnf: false, endT: 0, place: 1, count: 1, startN: 1, hurry: -1,
  item: null, uses: 0, rollT: 0, rollIco: 0, prevFire: false, lastPad: null, bumpT: 0,
  rocket: false, early: false, bots: [], balls: [], ices: [], boxBack: [], iceN: 0, board: [], stats: {},
  // ---------- start / stop ----------
  start() {
    this.stop();
    this.on = true;
    this.online = Net.inParty();
    this.laps = Math.max(1, SETTINGS.raceLaps | 0);
    this.L = MAP.lap || 1800;
    this.t = 0; this.going = false; this.lap = 1; this.lapStart = 0; this.bestLap = 0; this.lastLap = 0;
    this.myFin = null; this.done = false; this.dnf = false; this.endT = 0; this.hurry = -1;
    this.item = null; this.uses = 0; this.rollT = 0; this.prevFire = true; this.lastPad = null; this.bumpT = 0;
    this.rocket = false; this.early = false; this.iceN = 0; this.stats = { items: 0, balls: 0, ices: 0, spins: 0, botItems: 0 };
    for (const pr of Net.peers.values()) { pr.raceFin = null; pr.raceStar = false; }
    // everyone races a snowmobile: yours if you have one on, else your best one, else a loaner
    raceEquip = Object.assign({}, save.equip, { ride: this.pickRide() });
    applyEquip(player.rig, raceEquip);
    // starting grid: two columns, staggered
    let slot = 5;
    if (this.online) {
      const order = [{ me: true, j: Net.joinedAt }].concat([...Net.peers.values()].map((p) => ({ me: false, j: p.joinedAt || 0 })));
      order.sort((a, b) => a.j - b.j);
      slot = order.findIndex((o) => o.me);
      this.startN = order.length;
    } else {
      const n = clamp(SETTINGS.raceBots | 0, 0, 11);
      this.startN = n + 1;
      slot = Math.min(n, Math.floor(this.startN * 0.6));
      const slots = [];
      for (let i = 0; i < this.startN; i++) if (i !== slot) slots.push(i);
      this.spawnBots(slots);
    }
    const g = this.gridSpot(slot), t = trailDir(g.s);
    player.reset(g.s);
    player.pos.x = cx(g.s) + t.lx * g.lat; player.pos.z = -g.s + t.lz * g.lat;
    player.pos.y = groundH(player.pos.x, player.pos.z); player.drawY = player.pos.y;
    this.me = trackPos(player.pos.x, player.pos.z);
    this.count = this.startN;
    if (this.online) Net.sendHello();
  },
  stop() {
    if (!this.on && !this.bots.length && !this.balls.length && !this.ices.length) return;
    for (const b of this.bots) {
      scene.remove(b.rig.root);
      if (b.tracks) b.tracks.dispose();
      b.rig.root.traverse((o) => { if (o.material && o.material.map && o.material.map.isCanvasTexture) o.material.map.dispose(); });
    }
    this.bots.length = 0;
    for (const o of this.balls) scene.remove(o.mesh);
    for (const o of this.ices) scene.remove(o.mesh);
    this.balls.length = 0; this.ices.length = 0;
    for (const e of this.boxBack) { e.b.taken = false; showBox(e.b); }
    this.boxBack.length = 0;
    this.on = false;
    if (raceEquip) { raceEquip = null; applyEquip(player.rig, save.equip); if (Net.inParty()) Net.sendHello(); }
  },
  pickRide() {
    const sled = (id) => ITEM[id] && ITEM[id].type === 'ride' && ITEM[id].look.kind === 'snowmobile';
    if (sled(save.equip.ride)) return save.equip.ride;
    const mine = save.owned.filter(sled).sort((a, b) => itemPrice(ITEM[b]) - itemPrice(ITEM[a]));
    return mine[0] || 'r_snowmobile';
  },
  gridSpot(i) { const row = Math.floor(i / 2), col = i % 2; return { s: -3 - row * 7 - col * 3.5, lat: col ? 5 : -5 }; },
  // ---------- computer racers ----------
  spawnBots(slots) {
    const names = BOT_NAMES.slice();
    const pool = (type) => ITEMS.filter((i) => i.type === type && !i.pass && !i.exclusive && !i.always && !i.codeOnly).map((i) => i.id);
    const outfits = pool('outfit'), hats = pool('hat');
    slots.forEach((slot, i) => {
      const nm = names.splice(Math.floor(Math.random() * names.length), 1)[0] || 'RACER ' + (i + 1);
      const eq = Object.assign({}, DEFAULT_EQUIP, { outfit: pickOf(outfits), hat: Math.random() < 0.5 ? pickOf(hats) : 'h_none', ride: 'r_snowmobile' });
      const rig = buildRig(); applyEquip(rig, eq);
      const col = RACE_SLED_COLORS[(i * 3 + Math.floor(Math.random() * 3)) % RACE_SLED_COLORS.length];
      setRide(rig, { look: { kind: 'snowmobile', body: col[0], accent: '#111827', seat: '#1f2937', stripe: col[1], turbo: Math.random() < 0.3 } });
      scene.add(rig.root);
      const g = this.gridSpot(slot);
      // skill: how close to flat-out this racer drives (the first ones on the grid are a bit quicker)
      const b = { kind: 'bot', name: 'BOT ' + nm, rig, s: g.s, lat: g.lat, v: 0, x: 0, y: 0, z: 0, vy: 0, air: false, yaw: 0, steer: 0,
        skill: clamp(0.93 - slot * 0.01 - Math.random() * 0.05, 0.8, 0.93), line: (Math.random() * 2 - 1) * 0.35, lineT: 3 + Math.random() * 4,
        item: null, uses: 0, rollT: 0, useT: 0, boostT: 0, starT: 0, spinT: 0, spinA: 0, fin: null, lastPad: null, seed: Math.random() * 100, launch: 0.5 + Math.random() * 0.45 };
      b.tag = makeNameTag(b.name, '#fdba74'); rig.root.add(b.tag);
      b.tracks = new SkierTracks(260); b.tracks.setKind('snowmobile');
      this.placeBot(b, 0, true);
      this.bots.push(b);
    });
  },
  placeBot(b, dt, snap) {
    const t = trailDir(b.s), x = cx(b.s) + t.lx * b.lat, z = -b.s + t.lz * b.lat;
    b.x = x; b.z = z;
    const st = clamp(b.steer, -0.7, 0.7);
    b.yaw = Math.atan2(-(t.fx + t.lx * st), -(t.fz + t.lz * st));
    const gh = groundH(x, z), g = SETTINGS.gravity;
    if (snap) { b.y = gh; b.vy = 0; b.air = false; return; }
    if (!b.air) {
      const yP = b.y + b.vy * dt;
      // leaving the lip of the jump (or a bump) at speed: fly
      if (yP - gh > 0.3 && b.vy > 1) { b.air = true; b.y = yP; }
      else { b.vy = dt > 0 ? clamp((gh - b.y) / dt, -30, 30) : 0; b.y = gh; }
    } else {
      b.vy -= g * dt; b.y += b.vy * dt;
      if (b.y <= gh) {
        b.y = gh; b.air = false; b.vy = 0;
        if (this.nearMe(b, 60)) { FX.burst('land', b.x, b.y, b.z, { power: 0.6 }); AudioSys.play('land', 0.4); }
      }
    }
  },
  nearMe(o, d) { return Math.abs(o.x - player.pos.x) < d && Math.abs(o.z - player.pos.z) < d; },
  updateBots(dt, racing) {
    // about as fast as a normal Snowmobile flat out (faster sleds can leave them behind)
    const top = MAX_SPEED;
    for (const b of this.bots) {
      if (b.boostT > 0) b.boostT -= dt;
      if (b.starT > 0) b.starT -= dt;
      if (b.spinT > 0) { b.spinT -= dt; b.spinA = (1 - Math.pow(clamp(b.spinT / 1.0, 0, 1), 2)) * 2 * TAU; if (b.spinT <= 0) b.spinA = 0; }
      if (racing) {
        // speed: flat out, a touch slower in tight bends, rubber band around you (bot races only)
        let want = top * b.skill;
        const k = Math.abs(raceCurv(b.s + b.v * 0.5));
        if (k > 1e-4) want = Math.min(want, Math.sqrt(36 / k));
        if (!this.online && !this.done) {
          const d = b.s - this.me.s;
          if (d > 50) want *= 1 - clamp((d - 50) / 260, 0, 0.2);
          else if (d < -30) want *= 1 + clamp((-d - 30) / 260, 0, 0.09);
        }
        if (b.fin !== null) want = Math.min(want, 22);
        if (b.boostT > 0) want *= 1.3;
        if (b.starT > 0) want *= 1.15;
        if (b.spinT > 0) b.v *= Math.max(0, 1 - 1.0 * dt);
        else if (this.t < b.launch * 0.4) b.v = approach(b.v, 6, 6 * dt);
        else b.v = approach(b.v, want, (b.boostT > 0 ? 26 : want > b.v ? 8 + b.skill * 3 : 14) * dt);
        b.s += b.v * dt;
        // steering: hug the inside of bends, grab boxes, dodge ice and other racers
        const w = runHW(b.s);
        b.lineT -= dt;
        if (b.lineT <= 0) { b.lineT = 3 + Math.random() * 5; b.line = (Math.random() * 2 - 1) * 0.4; }
        let tgt = (b.line + clamp(raceCurv(b.s + 35) * 45, -0.45, 0.45)) * w;
        if (!b.item && b.rollT <= 0) { const bx = this.boxAhead(b.s, 75, b.lat); if (bx) tgt = bx.off; }
        for (const ic of this.ices) { const ds = ic.s - b.s; if (ds > 0 && ds < 38 && Math.abs(ic.lat - tgt) < 3.6) tgt = ic.lat + (b.lat >= ic.lat ? 4.8 : -4.8); }
        for (const o of this.board) {
          if (o.ref === b) continue;
          const ds = o.s - b.s;
          if (ds > 0 && ds < 10 && Math.abs(o.lat - b.lat) < 2.6) tgt = o.lat + (b.lat >= o.lat ? 3.4 : -3.4);
        }
        tgt = clamp(tgt, -w * 0.84, w * 0.84);
        if (b.spinT <= 0 && !b.air) {
          const prev = b.lat;
          b.lat = damp(b.lat, tgt, 1.5, dt);
          b.steer = damp(b.steer, (b.lat - prev) / Math.max(0.05, b.v * dt), 6, dt);
        }
        // pads and the boost ring
        if (!b.air) { const p = padAt(b.x, b.z); if (p && p !== b.lastPad) this.boost(b, 0.9, true); b.lastPad = p; }
        // finish line
        if (b.fin === null && b.s >= this.laps * this.L) b.fin = this.t - (b.s - this.laps * this.L) / Math.max(1, b.v);
        this.botItems(b, dt);
        this.botBoxes(b);
      }
      this.placeBot(b, dt, false);
      const r = b.rig;
      r.root.position.set(b.x, b.y, b.z);
      r.root.rotation.set(0, b.yaw + b.spinA, 0);
      r.air.rotation.set(0, 0, 0);
      poseRig(r, { tuck: b.v > 20 ? 0.5 : 0.2, lean: clamp(-b.steer * 2.5, -0.6, 0.6), speed: b.v, air: b.air ? 1 : 0 }, dt);
      r.root.visible = true;
      const near = this.nearMe(b, 90);
      if (racing && !b.air) b.tracks.step(b.x, b.z, b.yaw, b.v, false); else b.tracks.cut();
      if (racing && near && !b.air && b.v > 6 && Q.particles > 0.4) {
        if (this.nearMe(b, 45)) FX.rooster(b.x, b.y, b.z, b.yaw, b.v, dt);
        const sk = b.sk || (b.sk = { grounded: true, speed: 0, turnRate: 0, input: { brake: false }, heading: 0, pos: r.root.position, vel: { x: 0, z: 0 } });
        sk.speed = b.v; sk.heading = b.yaw; sk.vel.x = -Math.sin(b.yaw) * b.v; sk.vel.z = -Math.cos(b.yaw) * b.v; sk.turnRate = b.steer * 3;
        FX.spray(sk, dt);
      }
      if (b.starT > 0 && near) this.sparkle(b.x, b.y, b.z, dt, b);
      if (b.boostT > 0 && near) this.flame(b.x, b.y, b.z, b.yaw, dt, b);
    }
  },
  boxAhead(s, range, lat) {
    let best = null, bd = 1e9;
    const k = Math.floor(s / ZONE_LEN);
    for (let kk = k; kk <= k + 1; kk++) {
      const seg = segCache.get(kk);
      if (!seg || !seg.boxes) continue;
      for (const bx of seg.boxes) {
        const ds = bx.s - s;
        if (bx.taken || ds < 8 || ds > range) continue;
        const d = Math.abs(bx.off - lat);
        if (d < bd) { bd = d; best = bx; }
      }
    }
    return best;
  },
  botBoxes(b) {
    if (b.air) return;
    const k = Math.floor(b.s / ZONE_LEN);
    for (let kk = k - 1; kk <= k; kk++) {
      const seg = segCache.get(kk);
      if (!seg || !seg.boxes) continue;
      for (const bx of seg.boxes) {
        if (bx.taken || Math.abs(bx.s - b.s) > 2.5) continue;
        if ((bx.x - b.x) ** 2 + (bx.z - b.z) ** 2 < 9) { this.takeBox(bx, seg); if (!b.item && b.rollT <= 0) b.rollT = 1.2; }
      }
    }
  },
  botItems(b, dt) {
    if (b.rollT > 0) {
      b.rollT -= dt;
      if (b.rollT <= 0) { b.item = rollRaceItem(this.placeFrac(b)); b.uses = RACE_ITEMS[b.item].uses; b.useT = 0.5 + Math.random() * 2.5; }
      return;
    }
    if (!b.item || b.spinT > 0) return;
    b.useT -= dt;
    let go = b.useT <= 0;
    if (b.item === 'snowball') go = (b.useT <= 0 && this.targetAhead(b, 85)) || b.useT < -8;
    else if (b.item === 'ice') go = (b.useT <= 0 && this.racerBehind(b, 30)) || b.useT < -7;
    if (!go) return;
    this.useItem(b, b.item);
    b.uses--;
    if (b.uses <= 0) b.item = null; else b.useT = 0.9;
  },
  placeFrac(b) { const i = this.board.findIndex((o) => o.ref === b); return this.board.length > 1 ? Math.max(0, i) / (this.board.length - 1) : 0; },
  // ---------- everyone in the race ----------
  racers() {
    const out = [{ kind: 'me', ref: player, name: 'YOU', s: this.me.s, lat: this.me.lat, x: player.pos.x, y: player.pos.y, z: player.pos.z, fin: this.myFin, star: player.rx.starT > 0, air: player.state === 'air' }];
    for (const b of this.bots) out.push({ kind: 'bot', ref: b, name: b.name, s: b.s, lat: b.lat, x: b.x, y: b.y, z: b.z, fin: b.fin, star: b.starT > 0, air: b.air });
    if (this.online) for (const [id, pr] of Net.peers) {
      // a finish time from before this race started can't be real (clocks start within a second of each other)
      const fin = pr.raceFin && pr.raceFin <= this.t + 5 ? pr.raceFin : null;
      if (pr.mode === 'run' && pr.buf.length) {
        trackPos(pr.rx, pr.rz, _rp);
        out.push({ kind: 'peer', ref: pr, id, name: pr.name, s: _rp.s, lat: _rp.lat, x: pr.rx, y: pr.ry, z: pr.rz, fin, star: !!pr.raceStar, air: pr.state === 'air' });
      } else if (fin) out.push({ kind: 'peer', ref: pr, id, name: pr.name, s: 1e9, lat: 0, x: 0, y: -1e5, z: 0, fin, star: false, air: false });
    }
    return out;
  },
  sortBoard(list) {
    return list.sort((a, b) => {
      if (a.fin !== null && b.fin !== null) return a.fin - b.fin;
      if (a.fin !== null) return -1;
      if (b.fin !== null) return 1;
      return b.s - a.s;
    });
  },
  targetAhead(from, range) {
    let best = null, bd = 1e9;
    for (const o of this.board) {
      if (o.ref === from || (from === 'me' && o.kind === 'me')) continue;
      const fs = from === 'me' ? this.me.s : from.s, ds = o.s - fs;
      if (ds > 2 && ds < range && o.fin === null && ds < bd) { bd = ds; best = o; }
    }
    return best;
  },
  racerBehind(b, range) { return this.board.some((o) => o.ref !== b && o.s < b.s && b.s - o.s < range); },
  racerPos(key) {
    if (!key) return null;
    if (key.kind === 'me') return this.me;
    if (key.kind === 'bot') return this.bots.includes(key.ref) ? key.ref : null;
    const pr = Net.peers.get(key.id);
    return pr && pr.buf.length ? trackPos(pr.rx, pr.rz, { s: 0, lat: 0 }) : null;
  },
  // ---------- items ----------
  givePlayerItem() {
    if (this.item || this.rollT > 0) return;
    this.rollT = 1.2;
    AudioSys.play('buy');
  },
  useItem(who, it) {
    const me = who === 'me', src = me ? this.me : who;
    this.stats[me ? 'items' : 'botItems']++;
    if (it === 'snowball') this.stats.balls++; else if (it === 'ice') this.stats.ices++;
    const nm = me ? 'YOU' : who.name;
    if (it === 'turbo' || it === 'turbo3') this.boost(who, 1.25);
    else if (it === 'star') {
      if (me) { player.rx.starT = 7; Music.setIntensity(2); AudioSys.play('misty5'); UI.popup('STAR POWER!', 'NOTHING CAN STOP YOU', 'info'); }
      else who.starT = 7;
    } else if (it === 'snowball') {
      const tg = this.targetAhead(who, 160);
      const key = tg ? { kind: tg.kind, ref: tg.ref, id: tg.id } : null;
      const v = Math.max(62, (me ? player.speed : who.v) + 26);
      this.addBall(src.s + 3, src.lat, v, me ? { kind: 'me' } : { kind: 'bot', ref: who }, key);
      if (me) { AudioSys.play('snowshot'); if (this.online) Net.sendEvent({ k: 'rball', s: r2(src.s + 3), l: r2(src.lat), v: r2(v), t: key && key.kind === 'peer' ? (Net.peers.get(key.id) || {}).tag || '' : '' }); }
      else if (this.nearMe(who, 60)) AudioSys.play('snowshot');
    } else if (it === 'ice') {
      const n = ++this.iceN;
      this.addIce(src.s - 5, src.lat, (me ? Net.selfTag() : 'bot') + ':' + n);
      if (me && this.online) Net.sendEvent({ k: 'rice', s: r2(src.s - 5), l: r2(src.lat), n });
    } else if (it === 'blizzard') {
      // everyone ahead of you spins out
      for (const o of this.board) if (o.s > src.s && o.ref !== who) { if (o.kind === 'me') this.spinMe(nm + "'S BLIZZARD"); else if (o.kind === 'bot') this.spinBot(o.ref); }
      if (me && this.online) Net.sendEvent({ k: 'rblz', s: r2(src.s) });
      this.blizzardFx();
    }
  },
  boost(who, sec, pad) {
    if (who === 'me' || who === player) {
      player.rx.boostT = Math.max(player.rx.boostT, sec);
      Cam.boost = 1; AudioSys.play('ring');
      if (!pad) UI.flash('fx-flash', 0.2, 0.3);
    } else who.boostT = Math.max(who.boostT, sec);
  },
  onTrickLanded() {
    if (!this.on) return;
    this.boost('me', 0.85);
    UI.popup('TRICK!', 'TURBO', 'info');
  },
  // a racer touched by a snowball, an ice patch, a blizzard or a star
  spinMe(by) {
    const X = player.rx;
    if (X.starT > 0 || X.spinT > 0 || player.invuln > 0 || player.state === 'crash' || this.myFin !== null) return false;
    X.spinT = 1.0; X.boostT = 0; this.stats.spins++;
    AudioSys.play('sketchy'); Cam.shake(0.25); UI.flash('fx-yeti', 0.35, 0.4);
    UI.popup('SPUN OUT!', by ? 'BY ' + String(by).toUpperCase() : '', 'sketchy');
    return true;
  },
  spinBot(b) {
    if (b.starT > 0 || b.spinT > 0 || b.fin !== null) return false;
    b.spinT = 1.0; b.boostT = 0; this.stats.spins++;
    if (this.nearMe(b, 60)) AudioSys.play('hit');
    return true;
  },
  addBall(s, lat, v, owner, key, remote) {
    if (!raceBallGeo) { raceBallGeo = new THREE.SphereGeometry(0.42, 14, 10); raceBallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, emissive: 0x8fb8ff, emissiveIntensity: 0.25 }); }
    const mesh = new THREE.Mesh(raceBallGeo, raceBallMat);
    mesh.castShadow = true;
    scene.add(mesh);
    this.balls.push({ s, lat, v, owner, key, remote: !!remote, life: 3.2, mesh, fxT: 0 });
  },
  addIce(s, lat, id) {
    if (!raceIceGeo) { raceIceGeo = new THREE.CircleGeometry(2.2, 24); raceIceMat = new THREE.MeshStandardMaterial({ color: 0x9be7ff, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.8, emissive: 0x2aa8ff, emissiveIntensity: 0.35, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); }
    const t = trailDir(s), x = cx(s) + t.lx * lat, z = -s + t.lz * lat;
    groundInfo(x, z);
    const mesh = new THREE.Mesh(raceIceGeo, raceIceMat);
    mesh.position.set(x, GI.h + 0.05, z);
    mesh.quaternion.setFromUnitVectors(V3().set(0, 0, 1), GI.n);
    scene.add(mesh);
    this.ices.push({ s, lat, id, mesh });
  },
  removeIce(id) {
    const i = this.ices.findIndex((o) => o.id === id);
    if (i < 0) return;
    scene.remove(this.ices[i].mesh);
    this.ices.splice(i, 1);
  },
  updateShots(dt) {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const o = this.balls[i];
      o.life -= dt;
      o.s += o.v * dt;
      const tp = this.racerPos(o.key);
      if (tp && tp.s > o.s - 3) o.lat = approach(o.lat, tp.lat, 24 * dt);
      const w = runHW(o.s);
      o.lat = clamp(o.lat, -w * 1.05, w * 1.05);
      const t = trailDir(o.s), x = cx(o.s) + t.lx * o.lat, z = -o.s + t.lz * o.lat, y = groundH(x, z) + 0.75;
      o.mesh.position.set(x, y, z);
      o.fxT -= dt;
      if (o.fxT <= 0 && Math.abs(x - player.pos.x) < 80) { o.fxT = 0.05; FX.burst('land', x, y - 0.5, z, { power: 0.12 }); }
      let hit = false;
      for (const r of this.board) {
        if (r.fin !== null) continue;
        if (o.owner.kind === 'me' ? r.kind === 'me' : o.owner.kind === 'bot' ? r.ref === o.owner.ref : r.kind === 'peer' && r.id === o.owner.id) continue;
        if (Math.abs(r.s - o.s) > 2.4 || Math.abs(r.lat - o.lat) > 1.9 || Math.abs(r.y - y) > 3) continue;
        // each player decides their own hits; bots are decided here
        if (r.kind === 'me') this.spinMe(o.owner.kind === 'me' ? '' : o.owner.kind === 'bot' ? o.owner.ref.name : (Net.peers.get(o.owner.id) || {}).name);
        else if (r.kind === 'bot') this.spinBot(r.ref);
        hit = true; break;
      }
      if (hit || o.life <= 0) {
        if (hit || Math.abs(x - player.pos.x) < 80) FX.burst('crash', x, y - 0.4, z);
        scene.remove(o.mesh); this.balls.splice(i, 1);
      }
    }
    for (let i = this.ices.length - 1; i >= 0; i--) {
      const o = this.ices[i];
      for (const r of this.board) {
        if (r.air || r.fin !== null || Math.abs(r.s - o.s) > 2.4 || Math.abs(r.lat - o.lat) > 2.3) continue;
        if (r.kind === 'peer') continue;   // they tell us when they hit it
        const spun = r.kind === 'me' ? this.spinMe('AN ICE PATCH') : this.spinBot(r.ref);
        if (r.kind === 'me' || spun || r.star) {
          FX.burst('land', o.mesh.position.x, o.mesh.position.y, o.mesh.position.z, { power: 0.8 });
          if (r.kind === 'me' && this.online) Net.sendEvent({ k: 'rpop', id: o.id });
          this.removeIce(o.id);
          break;
        }
      }
    }
  },
  // ? boxes: anyone can take one, it comes back in a moment
  takeBox(bx, seg) {
    bx.taken = true; hideBox(bx);
    this.boxBack.push({ b: bx, t: Game.time + 2.5 });
    if (this.nearMe(bx, 80)) FX.burst('trick', bx.x, bx.y, bx.z, { cols: [[0.66, 0.33, 0.97], [0.93, 0.28, 0.6], [1, 0.82, 0.25]] });
    if (seg && this.online) Net.sendEvent({ k: 'rbox', g: seg.k, i: seg.boxes.indexOf(bx) });
  },
  onPlayerBox(bx) {
    const k = Math.floor(bx.s / ZONE_LEN), seg = segCache.get(k);
    this.boxBack.push({ b: bx, t: Game.time + 2.5 });
    if (seg && this.online) Net.sendEvent({ k: 'rbox', g: seg.k, i: seg.boxes.indexOf(bx) });
    this.givePlayerItem();
  },
  // ---------- network ----------
  onNet(id, pr, d) {
    if (!this.on) return;
    const owner = { kind: 'peer', id };
    switch (d.k) {
      case 'rball': {
        const tp = d.t ? [...Net.peers.values()].find((p) => p.tag === d.t) : null;
        const key = d.t && d.t === Net.selfTag() ? { kind: 'me' } : tp ? { kind: 'peer', id: tp.id } : null;
        this.addBall(+d.s || 0, +d.l || 0, clamp(+d.v || 60, 20, 140), owner, key, true);
        break;
      }
      case 'rice': this.addIce(+d.s || 0, +d.l || 0, (pr.tag || id) + ':' + (d.n | 0)); break;
      case 'rpop': if (typeof d.id === 'string') this.removeIce(d.id); break;
      case 'rblz': this.blizzardFx(); if (this.me.s > (+d.s || 0)) this.spinMe(pr.name + "'S BLIZZARD"); break;
      case 'rbox': {
        const seg = segCache.get(d.g | 0), bx = seg && seg.boxes && seg.boxes[d.i | 0];
        if (bx && !bx.taken) { bx.taken = true; hideBox(bx); this.boxBack.push({ b: bx, t: Game.time + 2.5 }); }
        break;
      }
      case 'rfin': if (typeof d.t === 'number' && d.t > 0) pr.raceFin = d.t; break;
      default: break;
    }
  },
  // snapshot extras: [finish time in 1/100 s, flags (1 star, 2 spun out)]
  netExtra() { return [this.on && this.myFin !== null ? Math.round(this.myFin * 100) : 0, this.on ? (player.rx.starT > 0 ? 1 : 0) | (player.rx.spinT > 0 ? 2 : 0) : 0]; },
  // ---------- effects ----------
  blizzardFx() {
    Weather.flash = 1; Weather.thunderT = 0.25; Weather.gustLen = Math.max(Weather.gustLen, 2.2);
    UI.flash('fx-flash', 0.65, 0.8);
  },
  sparkle(x, y, z, dt, o) {
    o.fxT = (o.fxT || 0) - dt;
    if (o.fxT > 0) return;
    o.fxT = 0.09;
    const h = (Game.time * 0.9) % 1;
    const c = new THREE.Color().setHSL(h, 1, 0.6), c2 = new THREE.Color().setHSL((h + 0.33) % 1, 1, 0.6);
    FX.burst('trick', x, y + 0.8, z, { cols: [[c.r, c.g, c.b], [c2.r, c2.g, c2.b], [1, 1, 1]] });
  },
  flame(x, y, z, yaw, dt, o) {
    o.flT = (o.flT || 0) - dt;
    if (o.flT > 0) return;
    o.flT = 0.05;
    FX.burst('trick', x + Math.sin(yaw) * 1.3, y + 0.45, z + Math.cos(yaw) * 1.3, { cols: [[1, 0.55, 0.1], [1, 0.85, 0.25], [1, 0.3, 0.05]] });
  },
  // ---------- per frame ----------
  countdown(dt, left) {
    // hold GAS right as it says GO for a rocket start; too early and you get nothing
    const gas = player.input.y < -0.3;
    if (gas && left > 1.0) this.early = true;
    this.rocket = gas && left < 0.75 && !this.early;
    if (!gas && left > 0.75) this.early = false;
    this.updateBots(dt, false);
    this.board = this.sortBoard(this.racers());
  },
  go() {
    this.going = true; this.t = 0; this.lapStart = 0;
    player.vel.set(0, 0, 0);
    if (this.rocket) { this.boost('me', 1.1); UI.popup('ROCKET START!', 'PERFECT TIMING', 'info'); }
    this.prevFire = true;
  },
  update(dt, playing) {
    if (!this.on) return;
    if (this.going) this.t += dt;
    trackPos(player.pos.x, player.pos.z, this.me);
    this.board = this.sortBoard(this.racers());
    this.updateBots(dt, this.going);
    this.updateShots(dt);
    // boxes come back
    for (let i = this.boxBack.length - 1; i >= 0; i--) { const e = this.boxBack[i]; if (Game.time >= e.t) { e.b.taken = false; showBox(e.b); this.boxBack.splice(i, 1); } }
    if (padMat && padMat.map) padMat.map.offset.y = (padMat.map.offset.y - dt * 1.6) % 1;
    // bumping into each other (a star spins whoever it touches)
    this.bumpT -= dt;
    const list = this.board;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (Math.abs(a.s - b.s) > 2.6 || Math.abs(a.lat - b.lat) > 1.9 || Math.abs(a.y - b.y) > 2) continue;
      if (a.star !== b.star) { const v = a.star ? b : a; if (v.kind === 'me') this.spinMe('STAR POWER'); else if (v.kind === 'bot') this.spinBot(v.ref); continue; }
      const dir = a.lat >= b.lat ? 1 : -1;
      for (const [o, sg] of [[a, dir], [b, -dir]]) {
        if (o.kind === 'bot') o.ref.lat += sg * 4 * dt * 10;
        else if (o.kind === 'me' && this.bumpT <= 0) {
          const t = trailDir(this.me.s);
          player.vel.x += t.lx * sg * 3.2; player.vel.z += t.lz * sg * 3.2;
          this.bumpT = 0.35; AudioSys.play('hit'); Cam.shake(0.08);
        }
      }
    }
    if (!playing) return;
    const X = player.rx;
    // your item
    if (this.rollT > 0) {
      this.rollT -= dt;
      if (this.rollT <= 0) {
        const i = this.board.findIndex((o) => o.kind === 'me');
        this.item = rollRaceItem(this.board.length > 1 ? i / (this.board.length - 1) : 0);
        this.uses = RACE_ITEMS[this.item].uses;
        AudioSys.play('orb', 3);
      }
    }
    const fire = !!player.input.fire;
    if (fire && !this.prevFire && this.item && X.spinT <= 0 && player.state !== 'crash' && !this.done) {
      const it = this.item;
      this.uses--;
      if (this.uses <= 0) this.item = null;
      this.useItem('me', it);
    }
    this.prevFire = fire;
    // boost pads
    const pad = player.state === 'ground' ? padAt(player.pos.x, player.pos.z) : null;
    if (pad && pad !== this.lastPad) this.boost('me', 0.95, true);
    this.lastPad = pad;
    if (X.starT > 0) { this.sparkle(player.pos.x, player.pos.y, player.pos.z, dt, X); if (X.starT <= dt * 2) Music.setIntensity(1); }
    if (X.boostT > 0) this.flame(player.pos.x, player.drawY, player.pos.z, player.heading, dt, X);
    // laps and the finish
    if (!this.done && this.going) {
      const lap = clamp(Math.floor(this.me.s / this.L) + 1, 1, this.laps + 1);
      if (lap > this.lap) {
        const lt = this.t - this.lapStart;
        this.lastLap = lt; this.lapStart = this.t;
        if (!this.bestLap || lt < this.bestLap) this.bestLap = lt;
        this.lap = lap;
        if (lap > this.laps) { this.finish(false); return; }
        UI.center(lap === this.laps ? 'FINAL LAP!' : 'LAP ' + lap, lap === this.laps ? 'warn' : '', 'LAST LAP ' + clockMs(lt));
        setTimeout(() => { const c = $('h-center').textContent; if (c.startsWith('LAP') || c.startsWith('FINAL')) UI.center(''); }, 1600);
        AudioSys.play('checkpoint');
      }
      // everyone else is done: hurry up (online: after the first one finishes)
      const others = this.board.filter((o) => o.kind !== 'me');
      const someDone = others.some((o) => o.fin !== null), allDone = others.length > 0 && others.every((o) => o.fin !== null);
      if (this.hurry < 0 && (this.online ? someDone : allDone)) { this.hurry = this.online ? 45 : 20; UI.popup('HURRY UP!', Math.round(this.hurry) + ' SECONDS LEFT', 'sketchy'); }
      if (this.hurry >= 0) { this.hurry -= dt; if (this.hurry <= 0) { this.finish(true); return; } }
    }
    if (this.done) {
      this.endT -= dt;
      if (this.endT <= 0 && Game.state === 'playing') Game.endRun('race');
    }
  },
  finish(dnf) {
    this.dnf = dnf; this.done = true;
    this.myFin = dnf ? null : this.t;
    const pl = this.myPlace();
    this.place = pl;
    if (dnf) UI.center('TIME UP!', 'warn', ordinal(pl) + ' PLACE');
    else {
      UI.center(pl === 1 ? 'YOU WIN!' : 'FINISH!', pl === 1 ? '' : 'warn', ordinal(pl) + ' PLACE · ' + clockMs(this.t));
      AudioSys.play(pl === 1 ? 'misty5' : 'checkpoint');
      if (pl <= 3) { const p = player.pos; FX.burst('confetti', p.x, p.y, p.z); UI.flash('fx-gold', 0.8, 1.2); }
    }
    if (this.online && !dnf) Net.sendEvent({ k: 'rfin', t: Math.round(this.myFin * 100) / 100 });
    this.endT = 1.8;
  },
  myPlace() {
    if (this.myFin !== null) return 1 + this.board.filter((o) => o.kind !== 'me' && o.fin !== null && o.fin < this.myFin).length;
    const me = this.me.s;
    return 1 + this.board.filter((o) => o.kind !== 'me' && (o.fin !== null || o.s > me)).length;
  },
  // drive yourself after the finish line (aim at a spot on the track ahead)
  autopilot(inp, gas) {
    const t = this.me, w = runHW(t.s), a = t.s + 24, tl = clamp(t.lat, -w * 0.3, w * 0.3) * 0.6;
    const td = trailDir(a), tx = cx(a) + td.lx * tl, tz = -a + td.lz * tl;
    const err = wrapPi(Math.atan2(-(tx - player.pos.x), -(tz - player.pos.z)) - player.heading);
    inp.x = clamp(-err * 2.5, -1, 1);
    inp.y = gas || player.speed < 24 ? -1 : 0; inp.jump = false; inp.grab = false; inp.fire = false;
  },
  updateResults(dt) {
    this.autopilot(player.input);
    player.frameInput(dt);
    const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
    for (let i = 0; i < n; i++) player.step(h);
    player.updateVisual(dt);
    this.update(dt, false);
    // keep the results list up to date as the others cross the line
    this.resT = (this.resT || 0) - dt;
    if (this.resT <= 0) { this.resT = 0.5; UI.refreshPartyResults(); }
  },
  // results: everyone in order
  standings() {
    return this.sortBoard(this.racers()).map((o, i) => ({ place: i + 1, name: o.kind === 'me' ? (Net.inParty() ? Net.displayName() : 'YOU') : o.name, me: o.kind === 'me', fin: o.fin, s: o.s }));
  },
};
