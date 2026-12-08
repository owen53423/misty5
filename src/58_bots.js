// ============================================================
//  Battle bots: computer skiers that ride next to you in BATTLE
//  mode when you play on your own. They shoot you and each other.
// ============================================================
const BOT_NAMES = ['FROSTY', 'BLIZZARD', 'AVALANCHE', 'ICICLE', 'SNOWBALL', 'GLACIER', 'SLEET', 'FLURRY', 'POWDER', 'SLUSH', 'HAILSTORM', 'CHILLY'];
const BOT_GUNS = ['pistol', 'pistol', 'pistol', 'rapid', 'shotgun', 'burst'];
const pickOf = (arr) => arr[Math.floor(Math.random() * arr.length)];
const _bo = V3(), _bd = V3();

// a floating name tag above a skier
function makeNameTag(name, color) {
  const c = makeCanvas(256, 64), g = c.getContext('2d');
  g.fillStyle = 'rgba(4,10,30,0.7)'; g.beginPath(); if (g.roundRect) g.roundRect(4, 8, 248, 48, 18); else g.rect(4, 8, 248, 48); g.fill();
  g.fillStyle = color || '#ffffff'; g.font = '800 26px Nunito, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, 128, 33, 236);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(1.9, 0.48, 1); sp.position.y = 2.25; sp.renderOrder = 10;
  return sp;
}

const Bots = {
  list: [],
  spawn(n) {
    this.clear();
    const names = BOT_NAMES.slice();
    const pool = (type) => ITEMS.filter((i) => i.type === type && !i.pass && !i.exclusive && !i.always).map((i) => i.id);
    const outfits = pool('outfit'), skis = pool('skis'), hats = pool('hat'), blasters = pool('blaster');
    for (let i = 0; i < n; i++) {
      const nm = names.splice(Math.floor(Math.random() * names.length), 1)[0];
      const rides = ITEMS.filter((it) => it.type === 'ride' && !it.def).map((it) => it.id);
      const eq = Object.assign({}, DEFAULT_EQUIP, { outfit: pickOf(outfits), skis: pickOf(skis), hat: Math.random() < 0.6 ? pickOf(hats) : 'h_none', blaster: pickOf(blasters), ride: Math.random() < 0.35 ? pickOf(rides) : 'r_skis' });
      const rig = buildRig(); applyEquip(rig, eq); scene.add(rig.root);
      const b = {
        name: 'BOT ' + nm, rig, look: ITEM[eq.blaster].look, gun: pickOf(BOT_GUNS),
        s: 2 + i * 4, lat: (i - (n - 1) / 2) * 9, v: 0, steer: 0, yaw: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0, placed: false,
        hp: SETTINGS.battleHearts, state: 'ski', crashT: 0, invuln: 0, cd: 2.5 + Math.random() * 2, burst: 0, burstT: 0, target: null,
        elims: 0, deaths: 0, aimT: 0, aimYaw: 0, seed: Math.random() * 100, offS: 0, tumble: V3(),
        fight: i < 2, phaseT: 4 + i * 5 + Math.random() * 4, dodge: 0, dodgeDir: 1,
      };
      b.offS = b.fight ? -10 + Math.random() * 30 : 90 + Math.random() * 40;
      b.tag = makeNameTag(b.name, '#fca5a5'); rig.root.add(b.tag);
      b.tracks = new SkierTracks(260); b.tracks.setKind(rideKindOf(eq));
      this.place(b, 0);
      this.list.push(b);
    }
    this.update(0, false);
  },
  clear() {
    for (const b of this.list) {
      scene.remove(b.rig.root);
      if (b.tracks) b.tracks.dispose();
      b.rig.root.traverse((o) => { if (o.material && o.material.map && o.material.map.isCanvasTexture) o.material.map.dispose(); });
    }
    this.list.length = 0;
  },
  // put the bot on the snow at (s, lat) and face it the way it's moving
  place(b, dt) {
    const t = trailDir(b.s), x = cx(b.s) + t.lx * b.lat, z = -b.s + t.lz * b.lat;
    if (b.placed && dt > 0) { b.vx = (x - b.x) / dt; b.vz = (z - b.z) / dt; }
    b.x = x; b.z = z; b.y = groundH(x, z); b.placed = true;
    const st = clamp(b.steer, -0.7, 0.7);
    b.yaw = Math.atan2(-(t.fx + t.lx * st), -(t.fz + t.lz * st));
  },
  update(dt, playing) {
    for (const b of this.list) {
      const r = b.rig;
      if (b.state === 'crash') {
        b.tracks.cut();
        b.crashT += dt;
        b.v = Math.max(0, b.v - 14 * dt); b.s += b.v * dt;
        this.place(b, dt);
        b.tumble.x += dt * 6; b.tumble.z += dt * 3.5;
        r.root.position.set(b.x, b.y + 0.3, b.z);
        r.air.rotation.set(b.tumble.x, 0, b.tumble.z);
        poseRig(r, { flail: 1, speed: 0 }, dt);
        r.root.visible = true;
        if (b.crashT > 2.2) this.respawn(b);
        continue;
      }
      if (playing) {
        // bots take turns: fight near you for a while, then roam further away
        b.phaseT -= dt;
        if (b.phaseT <= 0) {
          b.fight = !b.fight || Math.random() < 0.35;
          b.phaseT = b.fight ? 10 + Math.random() * 8 : 5 + Math.random() * 5;
          b.offS = b.fight ? -18 + Math.random() * 40 : Math.random() < 0.65 ? 95 + Math.random() * 60 : -60 - Math.random() * 30;
        }
        // rubber band around the player
        const target = player.s + b.offS + Math.sin(Game.time * 0.23 + b.seed) * 12;
        const want = clamp(player.speed + (target - b.s) * 0.45, 6, MAX_SPEED * Admin.speedMul() * 0.97);
        b.v = approach(b.v, want, 9 * dt);
        b.s += b.v * dt;
        // weave across the run and steer around trees and rocks
        const w = runHW(b.s);
        let latT = Math.sin(Game.time * 0.31 + b.seed * 2.1) * w * 0.42;
        const ta = trailDir(b.s + 12), ax = cx(b.s + 12) + ta.lx * b.lat, az = -(b.s + 12) + ta.lz * b.lat;
        let push = 0;
        forNearColliders(ax, az, 5, (c) => { push += ((c.x - ax) * ta.lx + (c.z - az) * ta.lz) > 0 ? -1 : 1; });
        if (b.dodge > 0) { b.dodge -= dt; latT = b.lat + b.dodgeDir * 16; }
        if (push) latT = b.lat + Math.sign(push) * 10;
        const prev = b.lat;
        b.lat = damp(b.lat, clamp(latT, -w * 0.85, w * 0.85), push ? 3.2 : b.dodge > 0 ? 3.5 : 1.1, dt);
        b.steer = damp(b.steer, (b.lat - prev) / Math.max(0.05, b.v * dt), 6, dt);
        if (b.invuln > 0) b.invuln -= dt;
        this.think(b, dt);
      }
      this.place(b, dt);
      r.root.position.set(b.x, b.y, b.z);
      r.root.rotation.set(0, b.yaw, 0);
      r.air.rotation.set(0, 0, 0);
      if (b.aimT > 0) b.aimT -= dt;
      poseRig(r, { crouch: 0.15, tuck: b.v > 26 ? 0.6 : 0.15, lean: clamp(-b.steer * 2.5, -0.6, 0.6), speed: b.v, aim: b.aimT > 0 ? 1 : 0, aimYaw: b.aimYaw }, dt);
      r.root.visible = !(b.invuln > 0 && Math.floor(b.invuln * 12) % 2 === 0);
      if (playing) b.tracks.step(b.x, b.z, b.yaw, b.v, false);
      if (playing && b.v > 4 && Q.particles > 0.4) {
        const sk = b.sk || (b.sk = { grounded: true, speed: 0, turnRate: 0, input: { brake: false }, heading: 0, pos: r.root.position, vel: { x: 0, z: 0 } });
        sk.speed = b.v; sk.heading = b.yaw; sk.vel.x = -Math.sin(b.yaw) * b.v; sk.vel.z = -Math.cos(b.yaw) * b.v; sk.turnRate = b.steer * 3;
        FX.spray(sk, dt);
      }
    }
  },
  // pick someone in range: you most of the time, sometimes another bot
  pickTarget(b) {
    let best = null, bestD = 1e9;
    const consider = (o, x, z, w) => {
      const d = Math.hypot(x - b.x, z - b.z);
      if (d < 4 || d > 65) return;
      const sc = d * w * (0.7 + Math.random() * 0.6);
      if (sc < bestD) { bestD = sc; best = o; }
    };
    if (b.fight && player.state !== 'crash' && player.invuln <= 0) consider(player, player.pos.x, player.pos.z, 1);
    for (const o of this.list) if (o !== b && o.state !== 'crash' && o.invuln <= 0) consider(o, o.x, o.z, 1.25);
    return best;
  },
  think(b, dt) {
    const G = GUNS[b.gun] || GUNS.pistol;
    if (b.burst > 0) { b.burstT -= dt; if (b.burstT <= 0) { b.burstT = 0.08; b.burst--; if (b.target) this.fire(b, G, 1, b.target); } return; }
    b.cd -= dt;
    if (b.cd > 0) return;
    if (Game.state !== 'playing') { b.cd = 0.5; return; }
    const t = this.pickTarget(b);
    if (!t) { b.cd = 0.4; return; }
    b.target = t;
    b.cd = (1 / G.rate) * (3 + Math.random() * 3.5) + (G.rate > 5 ? 0.4 : 0);
    if (G.burst) { b.burst = G.pellets - 1; b.burstT = 0.08; this.fire(b, G, 1, t); }
    else this.fire(b, G, G.pellets, t);
  },
  fire(b, G, n, t) {
    const isMe = t === player;
    const tx = isMe ? player.pos.x : t.x, ty = (isMe ? player.pos.y : t.y) + 0.95, tz = isMe ? player.pos.z : t.z;
    const tvx = isMe ? player.vel.x : t.vx, tvz = isMe ? player.vel.z : t.vz;
    const o = _bo.set(b.x, b.y + 1.3, b.z);
    const d = Math.hypot(tx - o.x, tz - o.z), lead = d / G.speed;
    const miss = 1.0 + d * 0.045;   // bots aren't perfect shots
    _bd.set(tx + tvx * lead + (Math.random() - 0.5) * miss * 2, ty + (Math.random() - 0.5) * miss, tz + tvz * lead + (Math.random() - 0.5) * miss * 2).sub(o).normalize();
    o.addScaledVector(_bd, 0.5);
    for (let i = 0; i < n; i++) BLAST.spawn(o, spreadDir(_bd, G.spread), b.look, false, G, b);
    b.aimT = 0.5; b.aimYaw = wrapPi(Math.atan2(-_bd.x, -_bd.z) - b.yaw);
    const near = Math.hypot(b.x - player.pos.x, b.z - player.pos.z);
    if (near < 40) AudioSys.play(b.look.shot === 'snowball' || G.splash ? 'snowshot' : 'zap');
  },
  // a shot hit this bot; true if that knocked it out. by = the bot that shot (null = you)
  damage(b, dmg, by) {
    if (b.state === 'crash' || b.invuln > 0) return false;
    b.hp -= dmg;
    FX.burst('land', b.x, b.y + 1, b.z, { power: 0.4 });
    if (b.hp > 0.001) {
      // jink sideways so the next shots miss
      if (b.dodge <= 0) { b.dodge = 0.7 + Math.random() * 0.5; b.dodgeDir = Math.random() < 0.5 ? -1 : 1; }
      return false;
    }
    b.state = 'crash'; b.crashT = 0; b.deaths++; b.tumble.set(0, 0, 0); b.burst = 0;
    if (by) by.elims++;
    FX.burst('crash', b.x, b.y, b.z);
    if (Math.hypot(b.x - player.pos.x, b.z - player.pos.z) < 60) AudioSys.play('crash');
    if (by && Game.state === 'playing') UI.feed(by.name, b.name);
    return true;
  },
  respawn(b) {
    b.state = 'ski'; b.hp = SETTINGS.battleHearts; b.invuln = 1.6; b.cd = 1.5 + Math.random() * 2; b.burst = 0; b.dodge = 0;
    // come back somewhere else for a bit before joining the fight again
    b.fight = false; b.phaseT = 3 + Math.random() * 4; b.offS = Math.random() < 0.5 ? 100 + Math.random() * 50 : -60 - Math.random() * 25;
    b.s = Math.max(0, player.s + b.offS * 0.6);
    b.lat = (Math.random() - 0.5) * runHW(b.s);
    b.v = Math.max(8, player.speed * 0.9);
    b.tumble.set(0, 0, 0);
    b.placed = false;
  },
};
