// ============================================================
//  Game flow, camera, scoring, main loop, boot
// ============================================================
const _look = V3(), _orbitP = V3();
const lobbySpot = V3();
let lobbyYaw = 0, lobbyFwd = { fx: 0, fz: -1, lx: 1, lz: 0 }, lobbyAng = 0;

const Cam = {
  yaw: 0, y: 0, shakeAmt: 0, fov: 68, pull: 0, boost: 0, orbit: 0,
  shake(a) { if (save.settings.shake) this.shakeAmt = Math.min(1, this.shakeAmt + a); },
  reset(sk) { this.yaw = sk.heading; this.y = sk.pos.y; this.pull = 0; this.boost = 0; },
  applyShake(dt) {
    if (this.shakeAmt > 0.001) {
      const a = this.shakeAmt;
      camera.position.x += (Math.random() - 0.5) * a * 0.5;
      camera.position.y += (Math.random() - 0.5) * a * 0.5;
      camera.position.z += (Math.random() - 0.5) * a * 0.5;
      this.shakeAmt = Math.max(0, a - dt * 1.6);
    }
  },
  setFov(f, dt) {
    const portrait = camera.aspect < 0.9;
    this.fov = damp(this.fov, f + (portrait ? 14 : 0), 3, dt);
    if (Math.abs(camera.fov - this.fov) > 0.01) { camera.fov = this.fov; camera.updateProjectionMatrix(); }
  },
  follow(dt, sk) {
    const vh = Math.hypot(sk.vel.x, sk.vel.z);
    let tgt = vh > 2 ? Math.atan2(-sk.vel.x, -sk.vel.z) : sk.heading;
    if (sk.state === 'crash') tgt = this.yaw;
    // halfpipe: keep looking down the pipe instead of swinging from wall to wall
    const inPipe = MAP.halfpipe ? pipeEnv(sk.s) : 0, td = inPipe > 0 ? trailDir(sk.s) : null;
    if (td) tgt += wrapPi(Math.atan2(-td.fx, -td.fz) - tgt) * 0.85 * inPipe;
    this.yaw = dampAngle(this.yaw, tgt, sk.state === 'air' ? 2.2 : 4.0, dt);
    const sf = clamp(sk.speed / 40, 0, 1);
    const yp = yeti.active && sk.state !== 'crash' ? clamp(1 - (yeti.gap - 12) / 30, 0, 1) : 0;
    this.pull = damp(this.pull, yp, 1.6, dt);
    this.boost = damp(this.boost, 0, 2.5, dt);
    const portrait = camera.aspect < 0.9;
    let dist = 5.6 + sf * 1.9 + (portrait ? 2.5 : 0);
    let height = 2.2 + sf * 0.6 + (portrait ? 0.8 : 0);
    if (this.pull > 0.01) { dist = lerp(dist, Math.max(dist, yeti.gap + 9), this.pull); height = lerp(height, 4 + Math.min(yeti.gap, 30) * 0.28, this.pull); }
    this.y = damp(this.y, sk.pos.y, sk.state === 'air' ? 3.2 : 10, dt);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    camera.position.set(sk.pos.x - fx * dist, this.y + height, sk.pos.z - fz * dist);
    if (td) {
      // and sit a bit nearer the middle of the pipe, a bit higher, so you see both walls
      const off = (sk.pos.x - cx(sk.s)) * td.lx + (sk.pos.z + sk.s) * td.lz;
      camera.position.x -= td.lx * off * 0.45 * inPipe; camera.position.z -= td.lz * off * 0.45 * inPipe;
      camera.position.y += 1.4 * inPipe;
    }
    const gh = MAP.halfpipe ? groundH(camera.position.x, camera.position.z) : terrainH(camera.position.x, camera.position.z);
    if (camera.position.y < gh + 1.8) camera.position.y = gh + 1.8;
    const la = 4 + sf * 4;
    _look.set(sk.pos.x + fx * la * (1 - this.pull * 0.6), this.y + 1.0, sk.pos.z + fz * la * (1 - this.pull * 0.6));
    this.applyShake(dt);
    camera.lookAt(_look);
    this.setFov(64 + sf * 17 + this.boost * 12, dt);
  },
  orbitAround(dt, p, rad, h) {
    this.orbit += dt * 0.35;
    camera.position.set(p.x + Math.sin(this.orbit) * rad, p.y + h, p.z + Math.cos(this.orbit) * rad);
    const gh = terrainH(camera.position.x, camera.position.z);
    if (camera.position.y < gh + 1.5) camera.position.y = gh + 1.5;
    this.applyShake(dt);
    camera.lookAt(p.x, p.y + 1.2, p.z);
    this.setFov(55, dt);
  },
  lobby(dt) {
    const t = Game.time, f = lobbyFwd;
    const view = Game.lobbyView;
    const portrait = camera.aspect < 0.9;
    const sway = Math.sin(t * 0.17) * 0.14;
    const dist = portrait ? 5.6 : 4.1;
    const rx = -f.fz, rz = f.fx;
    const ox = Math.cos(sway) * dist, oy = Math.sin(sway) * dist;
    const side = view === 'locker' ? (portrait ? 0 : 1.15) : view === 'challenges' ? 0 : (portrait ? 0 : -0.7);
    const tx = lobbySpot.x - f.fx * ox + rx * oy, tz = lobbySpot.z - f.fz * ox + rz * oy;
    camera.position.x = damp(camera.position.x, tx, 3, dt);
    camera.position.z = damp(camera.position.z, tz, 3, dt);
    const gy = Math.max(lobbySpot.y, terrainH(camera.position.x, camera.position.z));
    camera.position.y = damp(camera.position.y, gy + (portrait ? 1.25 : 1.0), 3, dt);
    this.lookX = damp(this.lookX ?? lobbySpot.x, lobbySpot.x + rx * side, 3, dt);
    this.lookZ = damp(this.lookZ ?? lobbySpot.z, lobbySpot.z + rz * side, 3, dt);
    camera.lookAt(this.lookX, lobbySpot.y + (portrait ? (view === 'play' ? 0.15 : 0.0) : 1.0), this.lookZ);
    this.setFov(portrait ? 52 : 44, dt);
  },
};

const LOBBY_ANG = 0;
function setLobby(s, lat, ang) {
  const t = trailDir(s);
  const ca = Math.cos(ang), sa = Math.sin(ang);
  lobbyAng = ang;
  lobbyFwd = { fx: t.fx * ca + t.fz * sa, fz: -t.fx * sa + t.fz * ca };
  lobbySpot.set(cx(s) + t.lx * lat, 0, -s + t.lz * lat);
  lobbySpot.y = groundH(lobbySpot.x, lobbySpot.z);
  lobbyYaw = Math.atan2(-lobbyFwd.fx, -lobbyFwd.fz) + Math.PI + 0.28;
}
// switch mountains (from the lobby, or when a party host picks a map)
function applyMap(id) {
  const m = MAPS[id] || MAPS.misty;
  if (m === MAP) return false;
  MAP = m;
  terrainMapChanged();
  world.rebuildAll();
  rebuildBackdrop();
  setLobby(-40, -3, LOBBY_ANG);
  if (Game.state === 'lobby' || Game.state === 'loading') player.pos.copy(lobbySpot);
  world.update(0, 0); world.flush(220);
  FX.tracks.clear();
  if (save.map !== m.id && !m.raceOnly) { save.map = m.id; persist(); }
  return true;
}
function pickQualityKey(setting) {
  if (setting && setting !== 'auto' && QUALITY[setting]) return setting;
  return isChromebook ? 'low' : 'med';
}
// RANDOM weather: mostly sunny, sometimes wild
const RANDOM_WEATHER = [['bluebird', 30], ['golden', 18], ['misty', 13], ['powder', 15], ['blizzard', 12], ['night', 12]];
function randomPresetKey() { let r = Math.random() * 100; for (const [k, w] of RANDOM_WEATHER) { r -= w; if (r <= 0) return k; } return 'bluebird'; }
function randomPreset() { return PRESETS[randomPresetKey()]; }
// THE JUDGES: a trick out of 100, the way a freeski contest scores it.
//  D difficulty (up to 50): spin, inversions, switch take-off, a held grab, cork style
//  A amplitude (up to 25): how high above the snow you got
//  E execution (up to 25): stomped 25, clean about 19 (less if a bit crooked), sketchy 4, hard landings lose 5
//  V variety: the same trick again within your last 8 scores 20% less each time (down to 40%)
function judgeTrick(t, name, seen) {
  const nf = Math.abs(t.flips), grabbed = t.grab && t.grabT > 0.2;
  const D = Math.min(50, t.spinDeg / 180 * 3.2 + nf * 9 + (t.sw ? 3 : 0) + (grabbed ? 3 + Math.min(2, t.grabT * 2.5) + (t.tweaked ? 2 : 0) + (t.grab === 'truck' ? 1 : 0) : 0) + (t.cork ? 2 : 0));
  const A = 25 * (1 - Math.exp(-Math.max(0, t.height || 0) / 5));
  let E = t.result === 'sketchy' ? 4 : t.stomp ? 25 : 19 - Math.min(6, ((t.alignErr || 0) + (t.flipErr || 0)) * 12);
  if (t.hard) E -= 5;
  E = Math.max(0, E);
  const n = seen ? seen.filter((x) => x === name).length : 0;
  const V = Math.max(0.4, 1 - 0.2 * n);
  if (seen) { seen.push(name); if (seen.length > 8) seen.shift(); }
  return { D, A, E, V, score: Math.min(99.9, Math.round((D + A + E) * V * 10) / 10) };
}
function runEarnings(r) {
  const S = SETTINGS;
  const e = {
    dist: Math.floor(r.dist / Math.max(1, S.metresPerMistMoney)),
    orbs: r.orbs * S.mistMoneyPerOrb,
    tricks: Math.floor(r.score / Math.max(1, S.trickPointsPerMistMoney)),
    ck: r.checkpoints * S.mistMoneyPerCheckpoint,
  };
  // Mt. Rose danger bonus: the farther you get, the more everything pays
  e.mult = dangerBonus(r.dist);
  e.bonus = Math.round((e.dist + e.orbs + e.tricks + e.ck) * (e.mult - 1));
  return e;
}
function dangerBonus(dist) {
  if (!MAP.ramp) return 1;
  return Math.min(SETTINGS.dangerBonusMax, 1 + Math.floor(dist / 1000) * SETTINGS.dangerBonusPerKm);
}
const CH_FIELD = { elims: 'elims', boxes: 'boxes', balloons: 'balloons', stuns: 'stuns', runDist: 'dist', orbs: 'orbs', backflips: 'backflips', frontflips: 'frontflips', bigspin: 'bigspin', misty5: 'misty5', grind: 'grind', rings: 'rings', speed: 'speedKmh', combo: 'maxCombo', grabs: 'grabs', yetiTime: 'yetiTime', tricks: 'tricks' };

const Game = {
  state: 'loading', mode: 'yeti', weather: 'random', run: null, time: 0, fps: 60, lobbyView: 'play',
  countdown: 0, cdLast: 0, caughtT: 0, slowmo: 0, timeScale: 1, prevState: null, perf: { acc: 0, n: 0, low: 0 }, mapBeforeRace: '',
  // pick a mode; RACE moves you to the race track and back again
  setMode(m) {
    this.mode = m;
    if (m === 'race') { if (MAP.id !== 'race') { this.mapBeforeRace = MAP.id; applyMap('race'); } }
    else if (MAP.raceOnly) applyMap(this.mapBeforeRace || save.map || 'misty');
  },
  startRun(fromNet) {
    if (Net.inParty() && !Net.isHost && !fromNet) { UI.toast('PARTY', 'Waiting for the party leader to drop in'); return; }
    if (this.mode === 'race' && Net.inParty() && !fromNet && Net.count() < SETTINGS.onlineRaceMinPlayers) {
      UI.toast('ONLINE RACE', 'You need ' + SETTINGS.onlineRaceMinPlayers + ' players in the party to race online (' + Net.count() + ' now). Invite more friends, or leave the party to race bots.');
      return;
    }
    if ((this.mode === 'race') !== !!MAP.raceOnly) this.setMode(this.mode);
    Replay.stop(); Replay.reset();
    AudioSys.init();
    UI.show('s-party', false);
    BLAST.reset();
    UI.show('s-results', false); UI.show('s-pause', false); UI.show('s-settings', false);
    if (UI.modalItem) UI.closeModal();
    UI.show('s-shop', false); UI.showLobby(false);
    // a party leader's RANDOM roll is shared so everyone gets the same sky
    const wk = fromNet && PRESETS[Net.startWeather] ? Net.startWeather : this.weather === 'random' ? randomPresetKey() : this.weather;
    this.presetKey = PRESETS[wk] ? wk : 'bluebird';
    applyPreset(PRESETS[this.presetKey]);
    Weather.reset();
    world.resetForRun();
    world.update(0, 0); world.flush(330);
    player.reset(-6);
    yeti.reset(this.mode === 'yeti');
    const battle = this.mode === 'battle', trick = this.mode === 'trick';
    if (battle && !Net.inParty()) Bots.spawn(SETTINGS.battleBots); else Bots.clear();
    if (this.mode === 'race') Race.start(); else Race.stop();
    const best0 = this.mode === 'free' ? save.best.free : battle ? 0 : save.best.yeti;
    this.run = { score: 0, orbs: 0, dist: 0, maxSpeed: 0, speedKmh: 0, combo: 1, comboT: 0, bestTrick: '', bestPts: 0, tricks: 0, misty5: 0, judged: [], bestJudge: 0, bestJudgeName: '',
      backflips: 0, frontflips: 0, grabs: 0, bigspin: 0, grind: 0, rings: 0, checkpoints: 0, yetiTime: 0, maxCombo: 1, crashes: 0,
      nextCk: 1000, mmLive: 0, best0, passedBest: false, lastZoneK: -1, toasted: {}, orbChain: 0, orbChainT: 0, crashLog: [],
      balloons: 0, stuns: 0, hits: 0, tokens: 0, elims: 0, deaths: 0, boxes: 0, timeLeft: battle ? SETTINGS.battleSeconds : trick ? SETTINGS.trickBattleSeconds : 0, lastSec: 0, raceXp: 0,
      trickScores: [], best3: 0 };
    this.state = 'countdown'; this.countdown = 3.0; this.cdLast = 4; this.slowmo = 0; this.timeScale = 1;
    UI.showHUD(true);
    Cam.reset(player);
    Music.setIntensity(1);
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => { $('h-hint').style.opacity = 0; }, save.stats.runs > 2 ? 4000 : 12000);
    if (!fromNet) Net.onLocalStart();
  },
  toLobby(tab) {
    Replay.stop();
    this.state = 'lobby';
    UI.show('s-results', false); UI.show('s-pause', false); UI.showHUD(false);
    yeti.reset(false);
    BLAST.reset();
    Bots.clear();
    Race.stop();
    player.state = 'idle'; player.vel.set(0, 0, 0); player.rig.root.visible = true; player.speed = 0; player.aimT = 0;
    player.pos.copy(lobbySpot);
    world.resetForRun(); world.update(0, 0); world.flush(200);
    FX.tracks.clear();
    applyPreset(this.weather === 'random' ? PRESETS.bluebird : PRESETS[this.weather]);
    UI.showLobby(true);
    UI.setTab(tab || 'play');
    Music.setIntensity(0);
    AudioSys.silenceLoops();
  },
  togglePause() {
    if (this.state === 'playing' || this.state === 'countdown') {
      this.prevState = this.state; this.state = 'paused';
      UI.show('s-pause', true); AudioSys.silenceLoops(); AudioSys.play('click');
    } else if (this.state === 'paused') {
      this.state = this.prevState || 'playing';
      UI.show('s-pause', false); UI.show('s-settings', false); AudioSys.play('click');
    }
  },
  onKey(code) {
    if (code === 'KeyM') { AudioSys.muted = !AudioSys.muted; AudioSys.applyVolumes(); UI.toast(AudioSys.muted ? 'MUTED' : 'SOUND ON', AudioSys.muted ? 'Press M to unmute' : ''); return; }
    const esc = code === 'Escape' || code === 'KeyP' || code === 'PadStart';
    if (esc) {
      if (!$('s-settings').classList.contains('hidden')) { UI.show('s-settings', false); return; }
      if (UI.modalItem) { UI.closeModal(); return; }
      if (this.state === 'lobby' && UI.tab === 'shop') { UI.setTab('play'); return; }
      if (['playing', 'countdown', 'paused'].includes(this.state)) this.togglePause();
      else if (this.state === 'replay') Replay.close();
      return;
    }
    if (code === 'Enter' || code === 'NumpadEnter') {
      if (this.state === 'lobby' && !UI.modalItem && UI.tab !== 'shop' && $('s-settings').classList.contains('hidden')) this.startRun();
      else if (this.state === 'results') this.startRun();
    }
  },
  // ---------- events from the player ----------
  addCombo() { const r = this.run; if (r.comboT > 0) r.combo = Math.min(10, r.combo + 1); else r.combo = 1; r.comboT = 3.2; r.maxCombo = Math.max(r.maxCombo, r.combo); if (r.combo > 1) AudioSys.play('combo', r.combo); },
  onLanding(t) {
    const r = this.run; if (!r || this.mode === 'race') return;
    const nf = Math.abs(t.flips), grabbed = t.grab && t.grabT > 0.2;
    const isTrick = t.spinDeg >= 180 || nf > 0 || grabbed || t.airT > 1.5;
    if (!isTrick) { if (t.hard) UI.popup('HARD LANDING', '', 'sketchy'); return; }
    let name = trickName(t.spinDeg, t.flips, grabbed ? t.grab : null, t.sw, t.cork, t.tweaked);
    if (!name) name = t.airT > 2.4 ? 'MASSIVE AIR' : 'BIG AIR';
    const misty5 = t.flips === 1 && t.spinDeg === 540;
    let pts = 100 * (t.spinDeg / 180) + 450 * nf + (grabbed ? 150 + Math.round(t.grabT * 300) : 0) + Math.round(Math.max(0, t.airT - 0.6) * 120);
    if (misty5) pts += 1200; else if (t.flips > 0 && t.spinDeg >= 540) pts += 400;
    // THE JUDGES score it out of 100 and the points follow: a stomped landing and big air pay more,
    // a sketchy one less, and the same trick again soon is worth less every time (mix it up!)
    const J = judgeTrick(t, name, r.judged);
    pts *= (0.45 + 0.55 * J.E / 25 + 0.3 * J.A / 25) * J.V;
    pts = Math.max(50, Math.round(pts / 10) * 10);
    this.addCombo();
    const gain = pts * r.combo;
    r.score += gain; r.tricks++;
    if (gain > r.bestPts) { r.bestPts = gain; r.bestTrick = name; }
    if (J.score > r.bestJudge) { r.bestJudge = J.score; r.bestJudgeName = name; }
    Replay.onTrick(name, J.score, t.airT);
    if (this.mode === 'trick') this.addTrickScore(J.score);
    if (t.flips < 0) r.backflips += nf; else if (t.flips > 0) r.frontflips += nf;
    if (t.spinDeg >= 720) r.bigspin++;
    if (grabbed) r.grabs++;
    const sub = (t.result === 'sketchy' ? (t.hard ? 'HARD LANDING · ' : 'SKETCHY · ') : t.stomp ? 'STOMPED · ' : '') + 'JUDGES ' + J.score.toFixed(1) + (J.V < 1 ? ' (SEEN IT)' : '') + ' · +' + fmt(gain) + (r.combo > 1 ? '  ×' + r.combo : '');
    const p = player.pos;
    if (misty5) {
      r.misty5++;
      UI.popup('MISTY 5!!', sub, 'mega');
      AudioSys.play('misty5'); UI.flash('fx-gold', 1, 1.6);
      FX.burst('confetti', p.x, p.y, p.z); FX.burst('trick', p.x, p.y, p.z);
      this.slowmo = 0.85;
    } else {
      UI.popup(name, sub, t.result === 'sketchy' ? 'sketchy' : '');
      AudioSys.play(t.result === 'sketchy' ? 'sketchy' : 'trick', Math.min(3, Math.floor(pts / 450)));
      if (t.result === 'clean') FX.burst('trick', p.x, p.y, p.z);
    }
    if (t.result === 'clean' && (t.spinDeg >= 360 || nf > 0)) { const sp = player.vel.length(), top = MAX_SPEED * Admin.speedMul() * curRide().speed; if (sp > 1) player.vel.multiplyScalar(Math.max(sp, Math.min(top, sp + 2.5)) / sp); }
    this.liveChallenges();
  },
  onRailDone(name, dist) {
    const r = this.run; if (!r || dist < 2) return;
    this.addCombo();
    const gain = (Math.round(dist * 18 / 10) * 10 + 100) * r.combo;
    r.score += gain; r.tricks++;
    if (gain > r.bestPts) { r.bestPts = gain; r.bestTrick = name; }
    // the judges score rails too (up to 75, so the biggest airs still win): length, style, a kink or rainbow
    const style = (/SWITCH-UP/.test(name) ? 14 : /BOARDSLIDE|LIPSLIDE/.test(name) ? 9 : 0) + (/PRESS/.test(name) ? 6 : 0), shape = /KINK|RAINBOW|DOWN RAIL|UP BOX/.test(name) ? 8 : 0;
    const n = r.judged.filter((x) => x === name).length, V = Math.max(0, 1 - 0.2 * n);
    r.judged.push(name); if (r.judged.length > 8) r.judged.shift();
    const J = Math.round(Math.min(75, 18 + Math.min(30, dist * 1.6) + style + shape) * Math.max(0.4, V) * 10) / 10;
    if (this.mode === 'trick') this.addTrickScore(J);
    UI.popup(name, Math.round(dist) + ' M · JUDGES ' + J.toFixed(1) + ' · +' + fmt(gain) + (r.combo > 1 ? '  ×' + r.combo : ''));
    AudioSys.play('trick', 1);
    this.liveChallenges();
  },
  // a butter spun round on the snow (from player.endButter)
  onButter(deg, nose) {
    const r = this.run; if (!r || this.state !== 'playing') return;
    const name = (nose ? 'NOSE' : 'TAIL') + ' BUTTER ' + (SHORT_SPIN[deg] || deg);
    this.addCombo();
    const gain = (150 + Math.round(deg / 180) * 120) * r.combo;
    r.score += gain; r.tricks++;
    if (gain > r.bestPts) { r.bestPts = gain; r.bestTrick = name; }
    const n = r.judged.filter((x) => x === name).length;
    r.judged.push(name); if (r.judged.length > 8) r.judged.shift();
    const J = Math.round(Math.min(60, 18 + deg / 180 * 10 + (deg >= 360 ? 6 : 0)) * Math.max(0.4, 1 - 0.2 * n) * 10) / 10;
    if (this.mode === 'trick') this.addTrickScore(J);
    UI.popup(name, 'JUDGES ' + J.toFixed(1) + ' · +' + fmt(gain) + (r.combo > 1 ? '  ×' + r.combo : ''));
    AudioSys.play('trick', 1);
    this.liveChallenges();
  },
  // Trick Battle: keep the best 3 judged scores
  addTrickScore(J) {
    const r = this.run, before = r.best3;
    r.trickScores.push(J); r.trickScores.sort((a, b) => b - a); r.trickScores.length = Math.min(3, r.trickScores.length);
    r.best3 = Math.round(r.trickScores.reduce((a, b) => a + b, 0) * 10) / 10;
    if (r.best3 > before) setTimeout(() => { if (this.state === 'playing') UI.popup('BEST 3: ' + r.best3.toFixed(1), r.trickScores.map((x) => x.toFixed(1)).join(' + '), 'info'); }, 700);
  },
  onGrindTick(m) { const r = this.run; if (!r) return; r.grind += m; r.comboT = Math.max(r.comboT, 1.2); },
  onCrash(reason) {
    const r = this.run; if (!r) return;
    r.crashes++; r.combo = 1; r.comboT = 0; r.crashLog.push(reason + '@' + Math.round(player.s));
    if (this.state === 'playing' && reason !== 'yeti' && reason !== 'blaster') UI.popup(reason === 'landing' ? 'BAILED!' : 'WIPEOUT!', '', 'sketchy');
  },
  // ---------- blasters & Battle mode ----------
  onBox(b) {
    const r = this.run; if (!r) return;
    r.boxes++;
    if (this.mode === 'race') { if (b) Race.onPlayerBox(b); this.liveChallenges(); return; }
    if (this.mode === 'trick') return;
    const G = BLAST.giveRandom();
    UI.popup('MYSTERY BOX!', G.name + ' · ' + G.ammo + ' SHOTS', 'info');
    AudioSys.play('buy'); UI.flash('fx-flash', 0.25, 0.4);
    this.liveChallenges();
  },
  // you got hit by a bot or a party player
  damagePlayer(dmg, byName, peerId, bot) {
    if (this.state !== 'playing' || player.invuln > 0 || player.state === 'crash') return;
    const name = String(byName || 'SOMEONE').toUpperCase();
    if (this.mode !== 'battle') { player.crash('blaster'); UI.popup('BLASTED!', 'BY ' + name, 'sketchy'); return; }
    player.hp = Math.max(0, player.hp - clamp(+dmg || 1, 0, SETTINGS.battleHearts));
    AudioSys.play('sketchy'); UI.flash('fx-yeti', 0.45, 0.5); Cam.shake(0.18);
    if (player.hp > 0.001) return;
    const r = this.run;
    if (r) r.deaths++;
    player.crash('blaster');
    UI.popup('KNOCKED OUT!', 'BY ' + name, 'sketchy');
    UI.feed(name, 'YOU');
    if (bot) bot.elims++;
    if (peerId) Net.sendKnockout(peerId, name);
  },
  // you knocked someone out (a bot, or a party player told us we got them)
  onElim(name, bot) {
    const r = this.run; if (!r) return;
    r.elims++; r.score += 300;
    UI.popup('KNOCKOUT!', String(name).toUpperCase() + ' · +' + fmt(SETTINGS.mistMoneyPerElim) + ' MIST MONEY');
    UI.feed('YOU', String(name).toUpperCase());
    UI.hitmark(true);
    AudioSys.play('checkpoint'); Cam.shake(0.2);
    this.liveChallenges();
  },
  onSkierHit() { UI.hitmark(false); AudioSys.play('hit'); },
  onOrb() {
    const r = this.run; if (!r) return;
    r.orbs++;
    r.orbChain = r.orbChainT > 0 ? r.orbChain + 1 : 0; r.orbChainT = 0.9;
    AudioSys.play('orb', r.orbChain);
    if (r.orbs % 25 === 0) UI.popup(r.orbs + ' ORBS', '+' + fmt(r.orbs * SETTINGS.mistMoneyPerOrb) + ' MIST MONEY', 'info');
    this.liveChallenges();
  },
  onToken() {
    const r = this.run; if (!r) return;
    r.tokens++;
    save.tokens = (save.tokens || 0) + 1;
    const got = [];
    for (const id of ['o_token', 'b_token']) if (ITEM[id] && !save.owned.includes(id)) { save.owned.push(id); got.push(ITEM[id].name); }
    persist();
    UI.popup('MIST TOKEN!', '1 IN ' + fmt(SETTINGS.mistTokenChance) + ' · +' + fmt(SETTINGS.mistTokenReward) + ' MIST MONEY', 'mega');
    if (got.length) setTimeout(() => UI.toast('UNLOCKED', got.join(' + ') + '. Check your Locker!'), 1400);
    AudioSys.play('token'); UI.flash('fx-gold', 1, 2.4); Cam.shake(0.3);
    const p = player.pos;
    FX.burst('confetti', p.x, p.y, p.z); FX.burst('trick', p.x, p.y, p.z, { cols: [[1, 0.8, 0.2], [0.66, 0.33, 0.97], [1, 1, 1]] });
    this.slowmo = 1.2;
    Net.sendEvent({ k: 'token' });
  },
  onBalloon() {
    const r = this.run; if (!r) return;
    r.balloons++;
    const pts = SETTINGS.balloonPoints * r.combo;
    r.score += pts; r.comboT = Math.max(r.comboT, 1.6);
    UI.popup('POP!', '+' + fmt(pts), 'info');
    this.liveChallenges();
  },
  onYetiStun() {
    const r = this.run; if (!r) return;
    r.stuns++; r.score += 200 * r.combo;
    UI.popup('YETI FROZEN!', '+' + fmt(200 * r.combo), 'info');
    Cam.shake(0.15);
    this.liveChallenges();
  },
  onPlayerHit(pr) {
    const r = this.run; if (!r) return;
    if (this.mode === 'battle') { r.hits++; this.onSkierHit(); return; }
    r.hits++; r.score += 300;
    UI.popup('HIT!', pr.name.toUpperCase() + ' WIPED OUT  +300', 'info');
    AudioSys.play('hit');
  },
  onRing() {
    const r = this.run; if (!r) return;
    r.rings++; r.score += 150 * r.combo; r.comboT = Math.max(r.comboT, 3.2);
    AudioSys.play('ring'); Cam.boost = 1; UI.flash('fx-flash', 0.35, 0.35);
    UI.popup('BOOST!', '+' + fmt(150 * r.combo), 'info');
    this.liveChallenges();
  },
  // ---------- challenges ----------
  runValue(c) { const r = this.run; return r ? (r[CH_FIELD[c.type]] || 0) : 0; },
  liveChallenges() {
    const r = this.run; if (!r) return;
    r.speedKmh = r.maxSpeed * 3.6;
    for (const id of save.daily.ids) {
      const c = CH[id]; if (!c || save.daily.done[id] || r.toasted[id]) continue;
      const prog = c.perRun ? Math.max(save.daily.prog[id] || 0, this.runValue(c)) : (save.daily.prog[id] || 0) + this.runValue(c);
      if (prog >= c.target) { r.toasted[id] = true; UI.toast('CHALLENGE DONE', c.text + '  +' + c.reward); AudioSys.play('checkpoint'); }
    }
  },
  finalizeChallenges() {
    const r = this.run, out = [];
    r.speedKmh = r.maxSpeed * 3.6;
    for (const id of save.daily.ids) {
      const c = CH[id]; if (!c || save.daily.done[id]) continue;
      const v = this.runValue(c);
      save.daily.prog[id] = c.perRun ? Math.max(save.daily.prog[id] || 0, v) : (save.daily.prog[id] || 0) + v;
      if (save.daily.prog[id] >= c.target) { save.daily.done[id] = true; out.push(['Challenge: ' + c.text, '', c.reward]); }
    }
    return out;
  },
  checkMilestones(silent) {
    const out = [];
    for (const m of MILESTONES) {
      if (save.milestones[m.id]) continue;
      if (milestoneValue(m) >= m.target) {
        save.milestones[m.id] = true; save.mm += m.reward; save.lifetimeMM += m.reward;
        const it = m.item && ITEM[m.item];
        if (it && !save.owned.includes(it.id)) save.owned.push(it.id);
        out.push(['Trophy: ' + m.text + (it ? ' + ' + it.name : ''), '', m.reward]);
        if (!silent) UI.toast('TROPHY', m.text + '  +' + fmt(m.reward) + (it ? ' + ' + it.name : ''));
      }
    }
    return out;
  },
  endRun(reason) {
    const r = this.run; if (!r) return;
    this.state = 'results';
    Replay.finish();
    this.slowmo = 0; this.timeScale = 1;
    UI.showHUD(false); UI.show('s-pause', false); UI.show('s-settings', false);
    AudioSys.silenceLoops(); Music.setIntensity(0); $('fx-speed').style.opacity = 0;
    const mode = this.mode, battle = mode === 'battle', race = mode === 'race' && Race.on;
    const lines = [];
    const E = runEarnings(r);
    // races pay for the race itself, not for distance or tricks
    if (race) { E.dist = 0; E.tricks = 0; E.orbs = 0; E.ck = 0; E.bonus = 0; }
    const mmDist = E.dist, mmOrbs = E.orbs, mmTricks = E.tricks, mmCk = E.ck;
    let place = 0, won = false, mmBattle = 0, raceTime = 0;
    if (race) {
      if (!Race.done) Race.finish(true);
      place = Race.place; won = place === 1 && !Race.dnf;
      raceTime = Race.myFin || 0;
      if (Race.online) {
        lines.push(['Online race', Race.startN + ' racers · ' + ordinal(place), SETTINGS.onlineRaceReward]);
        mmBattle = SETTINGS.onlineRaceReward;
      } else {
        const pay = Race.dnf ? 0 : (SETTINGS.raceRewards[place - 1] || 0);
        lines.push([ordinal(place) + ' place', Race.dnf ? 'time up' : clockMs(raceTime), pay]);
        mmBattle = pay;
      }
      r.raceXp = Race.online ? 800 : [600, 400, 250][place - 1] || 100;
      save.stats.races++;
      if (Race.online) save.stats.onlineRaces++;
      if (won) save.stats.raceWins++;
      if (Race.bestLap && (!save.best.lap || Race.bestLap < save.best.lap)) save.best.lap = Math.round(Race.bestLap * 10) / 10;
    }
    if (battle) {
      const board = battleBoard();
      place = board.findIndex((row) => row.me) + 1;
      won = place === 1 && r.elims > 0;
      lines.push(['Knockouts', fmt(r.elims), r.elims * SETTINGS.mistMoneyPerElim]);
      mmBattle = r.elims * SETTINGS.mistMoneyPerElim;
      if (won) { lines.push(['Most knockouts!', '1st place', SETTINGS.battleWinBonus]); mmBattle += SETTINGS.battleWinBonus; }
    }
    const trick = mode === 'trick';
    if (trick) {
      // TRICK BATTLE: best 3 judged tricks; beating friends in a party pays a bonus
      const board = trickBoard();
      place = board.findIndex((row) => row.me) + 1;
      won = place === 1 && r.best3 > 0 && board.length > 1;
      lines.push(['Best 3 tricks', r.trickScores.map((x) => x.toFixed(1)).join(' + ') || 'none landed', null]);
      if (won) { lines.push(['Won the trick battle!', '1st of ' + board.length, SETTINGS.trickBattleWinBonus]); mmBattle += SETTINGS.trickBattleWinBonus; }
    }
    if (!race) lines.push(['Distance', fmt(r.dist) + ' m', mmDist]);
    if (!race && (r.orbs || !battle)) lines.push(['Mist orbs', fmt(r.orbs), mmOrbs]);
    if (!race && (r.score || !battle)) lines.push(['Trick score', fmt(r.score) + (r.bestJudge ? '  ·  top judged ' + r.bestJudge.toFixed(1) : ''), mmTricks]);
    if (r.checkpoints) lines.push(['Checkpoints', r.checkpoints, mmCk]);
    if (E.bonus > 0) lines.push([MAP.name + ' danger bonus', '×' + E.mult, E.bonus]);
    const ch = this.finalizeChallenges();
    const prevBest = mode === 'free' ? save.best.free : battle ? save.best.battle : trick ? save.best.trick : save.best.yeti;
    const newBest = race ? !!Race.bestLap && save.best.lap === Math.round(Race.bestLap * 10) / 10 && save.stats.races > 1 : battle ? r.elims > prevBest && r.elims > 0 : trick ? r.best3 > prevBest : r.dist > prevBest && r.dist > 100;
    if (race) { /* race records are saved above */ }
    else if (trick) save.best.trick = Math.max(save.best.trick || 0, r.best3);
    else if (mode === 'free') save.best.free = Math.max(save.best.free, r.dist);
    else if (battle) { save.best.battle = Math.max(save.best.battle, r.elims); save.stats.elims += r.elims; if (won) save.stats.wins++; }
    else save.best.yeti = Math.max(save.best.yeti, r.dist);
    save.stats.boxes += r.boxes;
    save.best.score = Math.max(save.best.score, r.score);
    save.best.speed = Math.max(save.best.speed, r.maxSpeed * 3.6);
    save.stats.runs++; save.stats.misty5 += r.misty5; save.stats.tricks += r.tricks; save.stats.distance += r.dist; save.stats.orbs += r.orbs;
    let total = mmDist + mmOrbs + mmTricks + mmCk + mmBattle + E.bonus;
    if (r.tokens) { const tk = SETTINGS.mistTokenReward * r.tokens; lines.push(['MIST TOKEN', r.tokens > 1 ? r.tokens + ' found!' : '1 in ' + fmt(SETTINGS.mistTokenChance), tk]); total += tk; }
    for (const c of ch) { lines.push(c); total += c[2]; }
    save.mm += total; save.lifetimeMM += total;
    const ms = this.checkMilestones(true);
    for (const m of ms) { lines.push(m); total += m[2]; }
    persist();
    const reason2 = race ? (won ? 'YOU WON THE RACE!' : Race.dnf ? 'TIME UP · ' + ordinal(place) + ' PLACE' : 'RACE OVER · ' + ordinal(place) + ' PLACE')
      : battle ? (won ? 'YOU WON THE BATTLE!' : 'BATTLE OVER · ' + ordinal(place) + ' PLACE')
      : trick ? (won ? 'YOU WON THE TRICK BATTLE!' : trickBoard().length > 1 ? 'TRICK BATTLE OVER · ' + ordinal(place) + ' PLACE' : 'TRICK BATTLE OVER')
      : reason === 'yeti' ? 'THE YETI GOT YOU' : 'RUN COMPLETE';
    const pass = PassSys.addXp(PassSys.runXp(r), ch.length);
    for (const rw of pass.rewards) setTimeout(() => UI.toast('BATTLE PASS TIER ' + rw.tier, rw.text), 900);
    persist();
    Leaderboard.pushSoon(5000);
    Net.onLocalEnd(r);
    UI.showResults({ reason: reason2, dist: r.dist, lines, total, newBest, bestTrick: r.bestTrick, mode, pass, token: r.tokens > 0, elims: r.elims, place, won, raceTime, bestLap: race ? Race.bestLap : 0, online: race && Race.online,
      head: race ? ordinal(place) + ' PLACE' : battle ? r.elims + (r.elims === 1 ? ' KNOCKOUT' : ' KNOCKOUTS') : trick ? r.best3.toFixed(1) + ' POINTS' : null, best3: r.best3 });
    Cam.orbit = Math.atan2(camera.position.x - player.pos.x, camera.position.z - player.pos.z);
  },
  applyQualitySetting() {
    const key = pickQualityKey(save.settings.quality);
    if (key === Q.key) return;
    setQualityRender(QUALITY[key]);
    world.rebuildAll();
    FX.rebuild();
    const s = this.state === 'lobby' ? 0 : player.s;
    world.update(s, 0); world.flush(s + 300);
    UI.toast('GRAPHICS', QUALITY[key].label);
  },
  // ---------- per-state updates ----------
  updateLobby(dt) {
    const r = player.rig;
    player.wave = Math.max(0, (player.wave || 0) - dt * 0.5);
    r.root.position.copy(lobbySpot);
    r.root.rotation.set(0, lobbyYaw + Math.sin(this.time * 0.4) * 0.06, 0);
    r.air.rotation.set(0, 0, 0);
    r.root.visible = true;
    poseRig(r, { idle: true, wave: player.wave > 0.05 ? 1 : 0, speed: 0, aim: player.aimT > 0 ? 1 : 0, aimYaw: 0 }, dt);
    if (player.aimT > 0) player.aimT -= dt;
    Cam.lobby(dt);
  },
  updateCountdown(dt) {
    this.countdown -= dt;
    if (Bots.list.length) Bots.update(dt, false);
    if (Race.on) { Input.read(player.input); Race.countdown(dt, this.countdown); }
    const n = Math.ceil(this.countdown);
    if (n !== this.cdLast && n > 0) { this.cdLast = n; UI.center(String(n)); AudioSys.play('beep', 0); }
    player.updateVisual(dt);
    Cam.follow(dt, player);
    if (this.countdown <= 0) {
      this.state = 'playing';
      UI.center('GO!'); AudioSys.play('beep', 1);
      setTimeout(() => { if ($('h-center').textContent === 'GO!') UI.center(''); }, 700);
      const t = trailDir(-6);
      player.vel.set(t.fx * 7, 0, t.fz * 7);
      if (Race.on) Race.go();
      if (this.mode === 'free') setTimeout(() => { if (this.state === 'playing') UI.popup('FREE RIDE', 'PAUSE (ESC / II) WHEN DONE TO COLLECT', 'info'); }, 900);
      if (this.mode === 'battle') setTimeout(() => { if (this.state === 'playing') UI.popup('BATTLE!', 'MOST KNOCKOUTS WINS · GRAB ? BOXES', 'info'); }, 900);
      if (this.mode === 'trick') setTimeout(() => { if (this.state === 'playing') UI.popup('TRICK BATTLE!', 'YOUR BEST 3 JUDGED TRICKS COUNT · MIX IT UP', 'info'); }, 900);
      if (this.mode === 'race') setTimeout(() => { if (this.state === 'playing') UI.popup(Race.online ? 'ONLINE RACE!' : 'RACE!', Race.laps + ' LAPS · GRAB ? BOXES FOR ITEMS', 'info'); }, 900);
    }
  },
  updatePlaying(dt, realDt) {
    const r = this.run;
    Input.read(player.input);
    if (Race.on && Race.done) Race.autopilot(player.input);
    player.frameInput(dt);
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let i = 0; i < n; i++) { player.step(h); if (this.state !== 'playing') break; }
    if (this.state !== 'playing') return;
    if (!Race.on && this.mode !== 'trick') BLAST.tryFire(dt);
    player.updateVisual(dt);
    if (!Race.on) Replay.record(dt);
    if (Race.on) { Race.update(dt, true); if (this.state !== 'playing') return; }
    if (this.mode === 'battle' || this.mode === 'trick') {
      if (Bots.list.length) Bots.update(dt, true);
      r.timeLeft -= dt;
      const sec = Math.ceil(r.timeLeft);
      if (sec !== r.lastSec) { r.lastSec = sec; if (sec <= 10 && sec > 0) AudioSys.play('beep', 0); }
      if (r.timeLeft <= 0) { r.timeLeft = 0; this.endRun('time'); return; }
    }
    const s = player.s;
    r.dist = Math.max(r.dist, s);
    r.maxSpeed = Math.max(r.maxSpeed, player.speed);
    r.comboT -= dt;
    if (r.comboT <= 0 && player.state !== 'grind' && player.state !== 'air') { r.comboT = 0; r.combo = 1; }
    r.orbChainT -= dt;
    // zones & checkpoints
    const k = Math.floor(s / ZONE_LEN);
    if (k !== r.lastZoneK && s > 2 && !Race.on) {
      r.lastZoneK = k;
      const zt = zoneTypeOf(k);
      UI.zone(zoneName(zt, k), ZONE_INFO[zt].color, k === 0 ? 'WELCOME TO' : 'ENTERING');
    }
    if (s >= r.nextCk && !Race.on) {
      const km = Math.round(r.nextCk / 1000);
      r.checkpoints++; r.nextCk += 1000;
      const db = dangerBonus(km * 1000);
      UI.popup(km + ' KM', MAP.ramp && db > 1 ? 'DANGER BONUS ×' + db + ' · MORE TREES AHEAD' : 'CHECKPOINT  +' + fmt(SETTINGS.mistMoneyPerCheckpoint) + ' MIST MONEY', 'info');
      AudioSys.play('checkpoint');
    }
    if (!r.passedBest && r.best0 > 300 && r.dist > r.best0 && !Race.on) { r.passedBest = true; UI.popup('NEW RECORD!', 'KEEP GOING', 'info'); AudioSys.play('checkpoint'); }
    // yeti
    yeti.record(s, player.pos.x);
    if (yeti.enabled && !yeti.active && s > (MAP.yetiWake || SETTINGS.yetiWakesAt)) {
      yeti.spawn(s);
      UI.center('THE YETI IS AWAKE!', 'warn', 'DON\'T LET IT CATCH YOU');
      setTimeout(() => { if ($('h-center').textContent.startsWith('THE YETI')) UI.center(''); }, 2600);
      AudioSys.play('roar'); Cam.shake(0.45); UI.flash('fx-yeti', 0.9, 1.5);
      FX.burst('roar', yeti.pos.x, yeti.pos.y, yeti.pos.z);
    }
    if (yeti.active) {
      yeti.update(dt, player, player.speed);
      r.yetiTime += dt;
      const fxY = $('fx-yeti');
      fxY.style.opacity = yeti.gap < 45 ? (0.25 + 0.45 * (1 - yeti.gap / 45)) * (0.75 + 0.25 * Math.sin(this.time * 9)) : 0;
      Music.setIntensity(yeti.gap < 60 ? 2 : 1);
      if (yeti.gap < 2.6) { this.startCaught(); return; }
    }
    r.speedKmh = r.maxSpeed * 3.6;
    if ((Math.floor(this.time * 2) % 2) === 0) this.liveChallenges();
    const E = runEarnings(r); r.mmLive = E.dist + E.orbs + E.tricks + E.ck + E.bonus;
    // speed lines & audio
    const sf = clamp((player.speed - 22) / 18, 0, 1);
    $('fx-speed').style.opacity = (sf * 0.55 + Cam.boost * 0.4).toFixed(3);
    const carve = Math.max(clamp(Math.abs(player.turnRate) * player.speed / 35, 0, 1), player.skid);
    AudioSys.loops(player.speed, rideKindOf(myEquip()) === 'snowmobile' ? carve * 0.3 : carve, player.grounded, player.state === 'grind', rideKindOf(myEquip()) === 'snowmobile' && player.state !== 'crash');
    FX.spray(player, dt);
    const tr = ITEM[save.equip.trail];
    if (tr && tr.look.kind !== 'none' && player.state !== 'crash') FX.trail(player, dt, tr.look.kind, tr.look.colors);
    Cam.follow(realDt, player);
    UI.hud(realDt, r, player);
  },
  startCaught() {
    this.state = 'caught'; this.caughtT = 0;
    yeti.mode = 'catch'; yeti.roarT = 2.2;
    player.crash('yeti');
    player.tumbleVel.set(0, 6, 0);
    AudioSys.play('roar'); Cam.shake(0.9); UI.flash('fx-yeti', 1, 1.8);
    $('fx-speed').style.opacity = 0;
    UI.center('THE YETI GOT YOU!', 'warn');
    AudioSys.silenceLoops();
    Cam.orbit = yeti.yaw + Math.PI / 2;
  },
  updateCaught(dt) {
    this.caughtT += dt;
    player.crashStep(dt);
    player.updateVisual(dt);
    yeti.update(dt, player, 0);
    _orbitP.set((yeti.pos.x + player.pos.x) / 2, Math.max(yeti.pos.y, player.pos.y), (yeti.pos.z + player.pos.z) / 2);
    Cam.orbitAround(dt, _orbitP, 12, 4);
    if (this.caughtT > 2.8) { $('fx-yeti').style.opacity = 0; this.endRun('yeti'); }
  },
  updateResults(dt) {
    if (Bots.list.length) Bots.update(dt, false);
    if (Race.on) Race.updateResults(dt);
    else { if (player.state === 'crash') { player.crashStep(dt); } player.updateVisual(dt); }
    if (yeti.active) yeti.update(dt, player, 0);
    Cam.orbitAround(dt, player.pos, 9, 3.2);
  },
  perfTick(dt) {
    if (this.noPerf || (this.state !== 'playing' && this.state !== 'lobby')) return;
    const P = this.perf;
    P.acc += dt; P.n++;
    if (P.acc < 1.5) return;
    const fps = P.n / P.acc; P.acc = 0; P.n = 0;
    if (fps < 40 && dynPR > 0.56) { dynPR = Math.max(0.55, dynPR - 0.1); renderer.setPixelRatio(Q.pr * dynPR); }
    else if (fps > 57 && dynPR < 1) { dynPR = Math.min(1, dynPR + 0.05); renderer.setPixelRatio(Q.pr * dynPR); }
    if (save.settings.quality === 'auto' && Q.key !== 'low' && dynPR <= 0.56 && fps < 34) {
      P.low++;
      if (P.low >= 2 && this.state === 'lobby') { setQualityRender(QUALITY.low); world.rebuildAll(); FX.rebuild(); world.update(0, 0); world.flush(200); dynPR = 0.9; renderer.setPixelRatio(Q.pr * dynPR); UI.toast('GRAPHICS', 'Switched to Performance mode for smoother skiing'); P.low = 0; }
    } else P.low = 0;
  },
};

// Battle scoreboard: you plus the bots (on your own) or your party
function battleBoard() {
  const r = Game.run || { elims: 0, deaths: 0 };
  const rows = [{ name: Net.inParty() ? Net.displayName() : Account.isAdmin() ? '★ YOU' : 'YOU', elims: r.elims, deaths: r.deaths, me: true, done: true }];
  for (const b of Bots.list) rows.push({ name: b.name, elims: b.elims, deaths: b.deaths, done: true });
  for (const [id, p] of Net.peers) { const e = Net.ends.get(id); rows.push({ name: p.name, elims: e ? e.elims : p.elims || 0, deaths: e ? e.deaths : p.deaths || 0, done: !!e }); }
  rows.sort((a, b) => b.elims - a.elims || a.deaths - b.deaths || (b.me ? 1 : 0) - (a.me ? 1 : 0));
  return rows;
}
// Trick Battle scoreboard: best 3 judged tricks for you and everyone in your party
function trickBoard() {
  const r = Game.run || { best3: 0 };
  const rows = [{ name: Net.inParty() ? Net.displayName() : 'YOU', best3: r.best3 || 0, me: true, done: true }];
  for (const [id, p] of Net.peers) { const e = Net.ends.get(id); rows.push({ name: p.name, best3: e ? e.best3 || 0 : p.best3 || 0, done: !!e }); }
  rows.sort((a, b) => b.best3 - a.best3 || (b.me ? 1 : 0) - (a.me ? 1 : 0));
  return rows;
}
function ordinal(n) { const s = ['TH', 'ST', 'ND', 'RD'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function clockText(sec) { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }

// ---------- main loop ----------
let lastT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const realDt = Math.min(0.05, Math.max(0.0001, (now - lastT) / 1000));
  lastT = now;
  Game.fps = lerp(Game.fps, 1 / realDt, 0.05);
  Game.time += realDt;
  // time played (for the leaderboard), written to this device once a minute
  if (Game.state !== 'loading' && !document.hidden) {
    save.stats.playSec = (save.stats.playSec || 0) + realDt;
    Game.localT = (Game.localT || 0) + realDt;
    if (Game.localT > 60) { Game.localT = 0; saveLocal(); }
  }
  Game.perfTick(realDt);
  if (Game.slowmo > 0) { Game.slowmo -= realDt; Game.timeScale = damp(Game.timeScale, 0.32, 14, realDt); }
  else Game.timeScale = damp(Game.timeScale, 1, 6, realDt);
  const dt = realDt * Game.timeScale;
  let fxDt = dt;
  if (!Game.debugHold) switch (Game.state) {
    case 'lobby': Game.updateLobby(realDt); break;
    case 'countdown': Game.updateCountdown(realDt); break;
    case 'playing': Game.updatePlaying(dt, realDt); break;
    case 'caught': Game.updateCaught(dt); break;
    case 'results': Game.updateResults(realDt); break;
    case 'replay': Replay.update(realDt); break;
    case 'paused': fxDt = 0; break;
    default: break;
  }
  const focusS = Game.state === 'lobby' ? 0 : Game.state === 'replay' ? Replay.focusS : player.s;
  world.update(focusS, Game.state === 'playing' ? 3 : 6);
  const fp = Game.state === 'lobby' ? lobbySpot : Game.state === 'replay' ? player.rig.root.position : player.pos;
  const snap = Q.shadows ? 124 / Q.shadows : 1;
  const tx = Math.round(fp.x / snap) * snap, tz = Math.round(fp.z / snap) * snap;
  sun.target.position.set(tx, fp.y, tz);
  sun.position.set(tx + sunDir.x * 220, fp.y + sunDir.y * 220, tz + sunDir.z * 220);
  sky.position.copy(camera.position);
  backdrop.position.set(camera.position.x, camera.position.y - 70, camera.position.z);
  if (lake) { lake.position.set(camera.position.x, lakeLevel(focusS), camera.position.z); lake.material.uniforms.uTime.value = Game.time; }
  sky.material.uniforms.uTime.value = Game.time;
  MAT.orb.userData.uTime.value = Game.time;
  const zoneMist = zoneAmount('canyon', Math.max(0, focusS));
  scene.fog.density = preset.fogD * (1 + zoneMist * 0.9);
  if (fxDt > 0) { Weather.update(fxDt, Game.state === 'playing'); FX.update(fxDt, Game.time, focusS, zoneMist); BLAST.update(fxDt); animateTokens(fxDt, Game.time); }
  Net.tick(realDt);
  for (const ch of world.chunks.values()) for (const rg of ch.rings) if (rg.obj && rg.obj.visible) rg.obj.scale.setScalar(rg.r * (1 + Math.sin(Game.time * 4 + rg.s) * 0.04));
  if (Game.state === 'lobby') { Preview.pump(2); Preview.renderLive(realDt); }
  else if (Game.state === 'results') Preview.pump(1);
  renderer.render(scene, camera);
  Replay.drawClip();
}

// ---------- boot ----------
const nextFrame = () => new Promise((res) => requestAnimationFrame(() => res()));
function setLoad(f, tip) { $('load-fill').style.width = Math.round(f * 100) + '%'; if (tip) $('load-tip').textContent = tip; }
const TIPS = ['Front flip + 540 spin = MISTY 5', 'Hold SPACE for a bigger pop', 'The Yeti follows your exact line', 'Tuck (↑) to go faster', 'Grab Mist orbs for Mist Money', 'New Item Shop drops every day at midnight', 'Hold SHIFT in the air to grab your skis'];
async function boot() {
  setLoad(0.05, 'Waking up the mountain…');
  loadSave();
  MAP = MAPS[save.map] || MAPS.misty; terrainMapChanged();
  Q = QUALITY[pickQualityKey(save.settings.quality)];
  try { initRenderer(); }
  catch (e) { $('load-tip').textContent = 'Your browser could not start 3D graphics. Try Chrome or turn on hardware acceleration.'; throw e; }
  initSkierGeo();
  world.init();
  FX.init();
  BLAST.init();
  player.init();
  applyEquip(player.rig, save.equip);
  yeti.build();
  AudioSys.musicVol = save.settings.music; AudioSys.sfxVol = save.settings.sfx;
  applyPreset(PRESETS.bluebird);
  setLobby(-40, -3, LOBBY_ANG);
  player.pos.copy(lobbySpot);
  camera.position.set(lobbySpot.x - lobbyFwd.fx * 5, lobbySpot.y + 1.6, lobbySpot.z - lobbyFwd.fz * 5);
  UI.init();
  world.update(0, 0);
  const total = Math.max(1, world.jobs.length);
  let tipI = 0, lastTip = 0;
  while (world.jobs.length) {
    world.update(0, 28);
    if (performance.now() - lastTip > 900) { lastTip = performance.now(); tipI++; }
    setLoad(0.12 + 0.8 * (1 - world.jobs.length / total), TIPS[tipI % TIPS.length]);
    await nextFrame();
  }
  Preview.init();
  const sh = shopFor(dayIndex());
  Preview.queue = [...sh.vault, ...sh.featured, ...sh.winter, ...sh.daily, ...ITEMS.filter((i) => !sh.vault.includes(i) && !sh.featured.includes(i) && !sh.daily.includes(i) && !sh.winter.includes(i))];
  setLoad(1, 'Ready!');
  await nextFrame();
  Game.toLobby('play');
  UI.syncSettings();
  $('s-loading').classList.add('hidden');
  lastT = performance.now();
  requestAnimationFrame(frame);
  if (!save.welcomed) {
    save.welcomed = true; persist();
    if (SETTINGS.startingMistMoney > 0) setTimeout(() => UI.toast('WELCOME!', 'Here are ' + fmt(SETTINGS.startingMistMoney) + ' Mist Money to spend in the Item Shop'), 600);
  }
  setInterval(() => { if (UI.tab === 'shop' && !$('s-shop').classList.contains('hidden')) UI.tickShopTimer(); }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveLocal(); if (document.hidden && (Game.state === 'playing' || Game.state === 'countdown')) Game.togglePause(); });
  Cloud.init().then(() => UI.syncSettings());
  Account.init();
  // party links: play/?party=CODE joins straight away
  const partyCode = new URLSearchParams(location.search).get('party');
  if (partyCode && Net.available()) {
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
    UI.openParty();
    Net.join(partyCode, false).then((res) => { if (!res.ok) UI.toast('PARTY', res.msg); UI.refreshParty(); });
  }
  if (SITE) {
    if (navigator.share) $('r-share').firstElementChild.textContent = 'SHARE';
    if ('serviceWorker' in navigator && window.isSecureContext && window.top === window.self) navigator.serviceWorker.register('../sw.js').catch(() => {});
  }
  window.__misty = { Game, player, world, yeti, UI, Preview, getSave: () => save, getQ: () => Q, renderer, camera, segCache, FX, Input,
    items: ITEMS, itemPrice, shopFor, applyEquip, ITEM, BLAST, Bots, GUNS, battleBoard, Admin, ADMINS, FX, Net, PassSys, PASS, applyMap, MAPS, SETTINGS, redeemCode, getMap: () => MAP, Account,
    Race, trackPos, padAt, curRide, rideStatsOf, myEquip, Leaderboard, isGenName, pipeEnv, pipeH, PIPE, getSeg, featureH, groundH, profileDrop, profileGrade, Replay, judgeTrick, Ragdoll,
    buildRig, poseRig, scene, Cam, setPresetByName: (n) => applyPreset(PRESETS[n]), lakeObj: () => lake,
    setPR: (x) => { dynPR = x; renderer.setPixelRatio(Q.pr * dynPR); },
    setLobby: (s, lat, ang) => { setLobby(s, lat, ang); player.pos.copy(lobbySpot); }, cx, trailDir, terrainH, groundH, zoneTypeOf, runHW, getSeg, forNearColliders,
    sim(sec, inp, auto) {
      const steps = Math.round(sec * 60), dt = 1 / 60;
      for (let i = 0; i < steps; i++) {
        let ov = inp ? Object.assign({ x: 0, y: 0, jump: false, grab: false }, inp) : null;
        if (auto) ov = Object.assign(ov || { x: 0, y: 0, jump: false, grab: false }, auto(player));
        Input.override = ov;
        if (Game.state === 'countdown') Game.updateCountdown(dt);
        else if (Game.state === 'playing') Game.updatePlaying(dt, dt);
        else if (Game.state === 'caught') Game.updateCaught(dt);
        else break;
        world.update(player.s, 40);
        FX.update(dt, Game.time, player.s, 0);
        BLAST.update(dt);
        Game.time += dt;
      }
      Input.override = null;
    } };
}
boot();
