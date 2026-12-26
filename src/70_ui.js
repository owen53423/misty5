// ============================================================
//  UI: lobby, locker, item shop, challenges, HUD, input
// ============================================================
const $ = (id) => document.getElementById(id);
const SITE = !!window.MISTY_SITE;
const IN_APP = !!window.MistyApp;   // running inside the Android app (android/)
const INPUT_NONE = { x: 0, y: 0, jump: false, grab: false, fire: false, cork: false, grabKey: null, grabHand: 1, tweak: 0, butter: false };
// Shredsauce-style grab keys: [key, grab, hand] (hand -1 = left, 1 = right)
const SHRED_GRABS = [['KeyA', 'mute', -1], ['KeyZ', 'mute', 1], ['KeyS', 'safety', -1], ['KeyX', 'safety', 1], ['KeyD', 'japan', -1], ['KeyC', 'japan', 1],
  ['KeyF', 'tail', -1], ['KeyV', 'tail', 1], ['KeyB', 'truck', 1]];
const KEYHELP_SHRED = 'SHREDSAUCE keys: ← → steer (spin in the air) · ↑ tuck (front flip in the air) · ↓ brake (back flip in the air) · SPACE crouch, let go to pop (pop right at the lip to go higher). In the air, hold an arrow to rotate and let go to slow it down: you stop your own spin to land it. Grabs: A / Z mute, S / X safety, D / C japan, F / V tail (left / right hand), B truck driver; hold E or R with a grab to tweak it. N butter (↑ nose, ↓ tail, ← → to spin it on the snow), on a rail N presses. Q cork (hold it while you spin) · E or click fire · ESC / P pause · M mute.<br>Gamepad: left stick, A jump, X grab (butter on the snow), LB cork, START pause.<br>Front flip + 540 spin = <b style="color:#ffd93b">MISTY 5</b>.';
const KEYHELP_CLASSIC = 'CLASSIC keys: ← → / A D steer · ↑ W tuck · ↓ S brake · SPACE crouch, let go to pop. In the air, hold ← → to spin and ↑ ↓ to flip, let go to slow it down. SHIFT / F grab (the direction picks the grab) · N butter, or press on a rail · C / Q cork · E, X or click fire · ESC / P pause · M mute.<br>Gamepad: left stick, A jump, X grab (butter on the snow), LB cork, START pause.<br>Front flip + 540 spin = <b style="color:#ffd93b">MISTY 5</b>.';
function siteURL() { return location.origin + location.pathname.replace(/play\/(index\.html)?$/, ''); }
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };

// ---------- 3D item previews & thumbnails (second, small renderer) ----------
const Preview = {
  ok: false, renderer: null, scene: null, cam: null, rig: null, skiShow: null, skiMat: null, thumbs: {}, queue: [], live: null, liveT: 0,
  init() {
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch (e) { return; }
    const R = this.renderer;
    R.setPixelRatio(1); R.setSize(256, 256, false);
    R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.15;
    R.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xe6efff, 0x5a6aa0, 1.7));
    const key = new THREE.DirectionalLight(0xffffff, 2.8); key.position.set(2.5, 3.5, -3.5); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xa8dcff, 2.2); rim.position.set(-3, 2.5, 3); this.scene.add(rim);
    this.cam = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
    this.rig = buildRig();
    this.scene.add(this.rig.root);
    this.skiMat = new THREE.MeshStandardMaterial({ roughness: 0.3 });
    this.skiShow = new THREE.Group();
    for (const sd of [-1, 1]) { const m = new THREE.Mesh(SK_GEO.ski, this.skiMat); m.rotation.set(-Math.PI / 2 + 0.25, 0, sd * 0.32); m.position.x = sd * 0.06; this.skiShow.add(m); }
    this.skiShow.visible = false;
    this.scene.add(this.skiShow);
    this.blasterShow = new THREE.Group();
    this.scene.add(this.blasterShow);
    this.ok = true;
  },
  setup(it, angle) {
    const rig = this.rig;
    const eq = Object.assign({}, DEFAULT_EQUIP);
    if (it.type === 'outfit') eq.outfit = it.id;
    if (it.type === 'hat') { eq.hat = it.id; eq.outfit = save.equip.outfit; }
    if (it.type === 'skis') eq.skis = it.id;
    if (it.type === 'ride') { eq.ride = it.id; eq.outfit = save.equip.outfit; eq.skis = save.equip.skis; }
    rig.root.visible = it.type !== 'skis' && it.type !== 'blaster';
    this.skiShow.visible = it.type === 'skis';
    this.blasterShow.visible = it.type === 'blaster';
    if (it.type === 'blaster') {
      clearGroup(this.blasterShow);
      const m = buildBlasterModel(it.look); m.position.z = 0.12; this.blasterShow.add(m);
      this.blasterShow.rotation.set(0.18, angle + Math.PI / 2 + 0.5, 0);
      this.cam.position.set(0, 0.12, -1.25); this.cam.lookAt(0, 0.0, 0);
      return;
    }
    if (it.type === 'skis') {
      const SL = it.look, pt = patternTexture(SL.pat, SL.base, SL.c1, SL.c2, 128, 512);
      this.skiMat.map = pt.tex; this.skiMat.metalness = SL.metal ? 0.85 : 0.08;
      this.skiMat.emissiveMap = SL.glow ? pt.tex : null; this.skiMat.emissive.set(SL.glow ? 0xffffff : 0x000000); this.skiMat.emissiveIntensity = 0.7;
      this.skiMat.needsUpdate = true;
      this.skiShow.rotation.set(0, angle, 0);
      this.cam.position.set(0, 0.05, -2.6); this.cam.lookAt(0, 0, 0);
    } else {
      applyEquip(rig, eq);
      rig.root.rotation.y = angle;
      rig.wave = 0;
      for (let i = 0; i < 4; i++) poseRig(rig, { idle: true, speed: 0 }, 0.5);
      if (it.type === 'hat') { this.cam.position.set(0.25, 1.62, -1.05); this.cam.lookAt(0, 1.55, 0); }
      else if (it.type === 'ride' && it.look.kind === 'snowmobile') { this.cam.position.set(3.5, 2.3, -5.9); this.cam.lookAt(0, 0.5, 0.05); }
      else if (it.type === 'ride' && it.look.kind === 'snowboard') { this.cam.position.set(1.5, 1.3, -4.1); this.cam.lookAt(0, 0.82, 0); }
      else if (it.type === 'ride' && it.look.kind !== 'skis') { this.cam.position.set(1.7, 1.45, -3.6); this.cam.lookAt(0, 0.5, -0.1); }
      else { this.cam.position.set(1.2, 1.2, -3.6); this.cam.lookAt(0, 0.92, 0); }
    }
  },
  trailThumb(it) {
    const c = makeCanvas(256, 256), g = c.getContext('2d');
    const cols = it.look.colors || ['#ffffff'];
    g.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      g.strokeStyle = cols[k % cols.length]; g.globalAlpha = 0.85; g.lineWidth = 16 - k * 4;
      g.beginPath(); for (let x = 20; x <= 236; x += 4) g.lineTo(x, 150 + Math.sin(x / 34 + k) * 40 - (x - 20) * 0.35 + k * 10); g.stroke();
    }
    g.globalAlpha = 1;
    const rnd = mulberry32(it.id.length * 31);
    const kind = it.look.kind;
    for (let i = 0; i < 22; i++) {
      const x = 30 + rnd() * 200, y = 60 + rnd() * 140, s = 6 + rnd() * 10;
      g.fillStyle = cols[i % cols.length];
      g.beginPath();
      if (kind === 'hearts') { g.moveTo(x, y + s); g.bezierCurveTo(x - s * 2, y - s * 0.2, x - s, y - s * 1.6, x, y - s * 0.6); g.bezierCurveTo(x + s, y - s * 1.6, x + s * 2, y - s * 0.2, x, y + s); }
      else if (kind === 'confetti') g.rect(x, y, s, s * 0.6);
      else if (kind === 'bubbles') { g.arc(x, y, s, 0, TAU); g.globalAlpha = 0.6; }
      else if (kind === 'stars' || kind === 'sparkle' || kind === 'gold' || kind === 'lightning' || kind === 'snowflakes') { for (let j = 0; j < 8; j++) { const a = j * Math.PI / 4, r = j % 2 ? s * 0.3 : s; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } }
      else { g.arc(x, y, s, 0, TAU); g.globalAlpha = 0.5; }
      g.fill(); g.globalAlpha = 1;
    }
    if (kind === 'none') { g.fillStyle = '#fff'; g.font = '900 120px Nunito, Arial'; g.textAlign = 'center'; g.globalAlpha = 0.9; g.fillText('❄', 128, 170); }
    return c.toDataURL('image/png');
  },
  thumb(it) {
    if (this.thumbs[it.id]) return this.thumbs[it.id];
    let url;
    if (it.type === 'trail') url = this.trailThumb(it);
    else if (!this.ok) url = this.trailThumb({ id: it.id, look: { kind: 'sparkle', colors: ['#ffffff'] } });
    else {
      this.renderer.setSize(256, 256, false);
      this.cam.aspect = 1; this.cam.updateProjectionMatrix();
      this.setup(it, 0.5);
      this.renderer.render(this.scene, this.cam);
      url = this.renderer.domElement.toDataURL('image/png');
    }
    this.thumbs[it.id] = url;
    document.querySelectorAll('img[data-thumb="' + it.id + '"]').forEach((im) => { im.src = url; im.classList.remove('hidden'); });
    document.querySelectorAll('[data-ph="' + it.id + '"]').forEach((p) => p.remove());
    return url;
  },
  pump(n) {
    if (this.live) return;
    while (n-- > 0 && this.queue.length) this.thumb(this.queue.shift());
  },
  startLive(it, host) {
    if (!this.ok) return;
    this.live = it; this.liveT = 0;
    const c = this.renderer.domElement;
    host.appendChild(c);
    const w = host.clientWidth || 360, h = host.clientHeight || 360;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    this.setup(it, 0);
    if (it.type === 'outfit') { this.cam.position.set(0, 1.15, -4.1); this.cam.lookAt(0, 0.9, 0); }
  },
  stopLive() {
    if (!this.live) return;
    this.live = null;
    const c = this.renderer.domElement;
    if (c.parentNode) c.parentNode.removeChild(c);
    this.renderer.setPixelRatio(1);
  },
  renderLive(dt) {
    if (!this.live) return;
    this.liveT += dt;
    if (this.live.type === 'skis') this.skiShow.rotation.y = this.liveT * 0.8;
    else if (this.live.type === 'blaster') this.blasterShow.rotation.y = Math.PI / 2 + Math.sin(this.liveT * 0.7) * 0.9;
    else { this.rig.root.rotation.y = Math.sin(this.liveT * 0.6) * 1.1; poseRig(this.rig, { idle: true, speed: 0 }, dt); }
    this.renderer.render(this.scene, this.cam);
  },
};

// ---------- UI ----------
const UI = {
  tab: 'play', lockerCat: 'outfit', modalItem: null, hudT: 0, popCount: 0,
  init() {
    document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => { AudioSys.init(); AudioSys.play('click'); this.setTab(b.dataset.tab); }));
    document.querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => {
      AudioSys.init(); AudioSys.play('click');
      if (Net.inParty() && !Net.isHost) { this.toast('PARTY', 'The party leader picks the mode'); return; }
      document.querySelectorAll('.mode').forEach((x) => x.classList.toggle('active', x === b));
      Game.setMode(b.dataset.mode); this.refreshRecords(); this.refreshMaps(); this.refreshParty(); Net.sendLobby();
      if (Game.mode === 'trick') this.toast('TRICK BATTLE', SETTINGS.trickBattleSeconds + ' seconds. The judges score every trick and your best 3 count. ' + (Net.inParty() ? 'Everyone in the party battles: highest total wins ' + fmt(SETTINGS.trickBattleWinBonus) + ' Mist Money!' : 'Play it with a friend in a party for a 1v1!'));
      if (Game.mode === 'race') this.toast('RACE', Net.inParty() ? 'Online race: everyone in the party races. You need ' + SETTINGS.onlineRaceMinPlayers + ' players, and each race pays ' + fmt(SETTINGS.onlineRaceReward) + ' Mist Money!' : 'You on a snowmobile against ' + SETTINGS.raceBots + ' computer racers. ' + SETTINGS.raceLaps + ' laps!');
    }));
    $('mode-race-sub').textContent = 'Snowmobile race, ' + SETTINGS.raceLaps + ' laps vs ' + SETTINGS.raceBots + ' bots. In a party of ' + SETTINGS.onlineRaceMinPlayers + '+ it\'s an online race that pays ' + fmt(SETTINGS.onlineRaceReward) + ' Mist Money!';
    $('race-map-sub').textContent = SETTINGS.raceLaps + ' LAPS · ? BOXES · BOOST PADS · BIG AIR';
    $('mode-trick-sub').textContent = SETTINGS.trickBattleSeconds + ' seconds, your best 3 judged tricks count. 1v1 your friends in a party!';
    document.querySelectorAll('#weather .chip').forEach((b) => b.addEventListener('click', () => {
      AudioSys.init(); AudioSys.play('click');
      if (Net.inParty() && !Net.isHost) { this.toast('PARTY', 'The party leader picks the conditions'); return; }
      document.querySelectorAll('#weather .chip').forEach((x) => x.classList.toggle('active', x === b));
      Game.weather = b.dataset.w;
      if (Game.weather !== 'random') applyPreset(PRESETS[Game.weather]);
      Net.sendLobby();
    }));
    document.querySelectorAll('#maps .chip').forEach((b) => b.addEventListener('click', () => {
      AudioSys.init(); AudioSys.play('click');
      if (Net.inParty() && !Net.isHost) { this.toast('PARTY', 'The party leader picks the map'); return; }
      if (Game.mode === 'race') return;
      if (applyMap(b.dataset.map)) { this.toast(MAP.name, MAP.sub + (MAP.ramp ? ', up to ' + SETTINGS.dangerBonusMax + 'x Mist Money' : '')); Net.sendLobby(); }
      this.refreshMaps();
    }));
    document.querySelectorAll('.cat').forEach((b) => b.addEventListener('click', () => {
      AudioSys.play('click');
      document.querySelectorAll('.cat').forEach((x) => x.classList.toggle('active', x === b));
      this.lockerCat = b.dataset.cat; this.buildLocker();
    }));
    $('btn-play').addEventListener('click', () => { AudioSys.init(); Game.startRun(); });
    $('btn-settings').addEventListener('click', () => { AudioSys.init(); AudioSys.play('click'); this.openSettings(); });
    $('shop-back').addEventListener('click', () => { AudioSys.play('click'); this.setTab('play'); });
    $('modal-x').addEventListener('click', () => this.closeModal());
    $('modal').addEventListener('click', (e) => { if (e.target.id === 'modal') this.closeModal(); });
    $('modal-buy').addEventListener('click', () => this.buy());
    $('h-pause').addEventListener('click', () => Game.togglePause());
    $('p-resume').addEventListener('click', () => Game.togglePause());
    $('p-restart').addEventListener('click', () => { AudioSys.play('click'); Game.startRun(); });
    $('p-end').addEventListener('click', () => { AudioSys.play('click'); Game.endRun('quit'); });
    $('p-settings').addEventListener('click', () => { AudioSys.play('click'); this.openSettings(); });
    $('r-again').addEventListener('click', () => { AudioSys.play('click'); Game.startRun(); });
    $('r-shop').addEventListener('click', () => { AudioSys.play('click'); Game.toLobby('shop'); });
    $('r-lobby').addEventListener('click', () => { AudioSys.play('click'); Game.toLobby('play'); });
    $('r-share').addEventListener('click', () => this.share());
    Replay.initUI();
    // battle pass
    $('bp-buy').addEventListener('click', () => this.buyPass());
    // creator code
    const cc = () => {
      AudioSys.init();
      const res = redeemCode($('cc-input').value);
      if (res.ok) {
        AudioSys.play('buy'); $('cc-input').value = '';
        this.toast('SUPPORTING ' + res.code, res.item ? 'Unlocked ' + res.item.name + '! Find it in your Locker.' : '+' + fmt(res.reward) + ' Mist Money. Thanks for the support!');
        if (res.item) UI.flash('fx-gold', 0.8, 1.4);
        $('s-mm').textContent = fmt(save.mm); $('l-mm').textContent = fmt(save.mm);
      } else { AudioSys.play('error'); this.toast('CREATOR CODE', res.msg); }
      this.refreshCreator();
    };
    $('cc-btn').addEventListener('click', cc);
    $('cc-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') cc(); });
    // party
    $('btn-party').addEventListener('click', () => { AudioSys.init(); AudioSys.play('click'); this.openParty(); });
    $('pt-close').addEventListener('click', () => { AudioSys.play('click'); this.show('s-party', false); });
    $('pt-shuffle').addEventListener('click', () => { AudioSys.play('click'); Net.shuffleName(); this.refreshParty(); });
    $('pt-create').addEventListener('click', async () => {
      AudioSys.play('click'); $('pt-create').disabled = true;
      const res = await Net.create();
      $('pt-create').disabled = false;
      if (!res.ok) this.toast('PARTY', res.msg);
      this.refreshParty();
    });
    const join = async () => {
      AudioSys.play('click'); $('pt-join').disabled = true;
      const res = await Net.join($('pt-code').value, false);
      $('pt-join').disabled = false;
      if (!res.ok) this.toast('PARTY', res.msg); else $('pt-code').value = '';
      this.refreshParty();
    };
    $('pt-join').addEventListener('click', join);
    $('pt-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
    $('pt-leave').addEventListener('click', async () => { AudioSys.play('click'); await Net.leave(); this.refreshParty(); });
    $('pt-sharelink').addEventListener('click', () => { AudioSys.play('click'); this.shareGame(true); });
    $('btn-share-game').addEventListener('click', () => { AudioSys.init(); AudioSys.play('click'); this.shareGame(false); });
    // account
    $('btn-account').addEventListener('click', () => { AudioSys.init(); AudioSys.play('click'); this.openAccount(); });
    $('ac-close').addEventListener('click', () => { AudioSys.play('click'); this.show('s-account', false); });
    const doLogin = async (create) => {
      const msg = $('ac-msg'); msg.textContent = create ? 'Creating your account…' : 'Logging in…'; msg.style.color = '#cfe0ff';
      for (const id of ['ac-login', 'ac-create']) $(id).disabled = true;
      const res = await Account.login($('ac-user').value, $('ac-pass').value, create);
      for (const id of ['ac-login', 'ac-create']) $(id).disabled = false;
      msg.style.color = res.ok ? '#a7f3d0' : '#fca5a5';
      msg.textContent = res.ok ? (res.created ? 'Account created! Your progress now saves online.' : 'Welcome back! Your progress is loaded.') + (res.pushed ? '' : ' (saving will finish when you\'re online)') : res.msg;
      if (res.ok) { $('ac-pass').value = ''; AudioSys.play('buy'); this.toast('ACCOUNT', 'Logged in as ' + Account.user.toUpperCase()); }
      else AudioSys.play('error');
      this.refreshAccount();
    };
    $('ac-login').addEventListener('click', () => doLogin(false));
    $('ac-create').addEventListener('click', () => doLogin(true));
    $('ac-pass').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(false); });
    $('ac-sync').addEventListener('click', async () => { AudioSys.play('click'); await Account.push(); });
    $('ac-copyid').addEventListener('click', () => {
      AudioSys.play('click');
      const id = Account.pk, msg = $('ac-msg');
      const shown = () => { msg.style.color = '#cfe0ff'; msg.textContent = 'Your Player ID: ' + id; };
      try { navigator.clipboard.writeText(id).then(() => { this.toast('PLAYER ID COPIED', 'Paste it where you need it'); msg.style.color = '#a7f3d0'; msg.textContent = 'Copied! It starts with ' + id.slice(0, 8) + '.'; }, shown); }
      catch (e) { shown(); }
    });
    // admin panel
    const openAdmin = () => { if (!Account.isAdmin()) return; AudioSys.init(); AudioSys.play('click'); this.show('s-account', false); this.openAdmin(); };
    $('btn-admin').addEventListener('click', openAdmin);
    $('ac-admin').addEventListener('click', openAdmin);
    $('ad-close').addEventListener('click', () => { AudioSys.play('click'); this.show('s-admin', false); });
    document.querySelectorAll('[data-admm]').forEach((bt) => bt.addEventListener('click', () => {
      const n = +bt.dataset.admm;
      if (Admin.addMoney(n)) { AudioSys.play('buy'); this.adminMsg('+' + fmt(n) + ' Mist Money. You have ' + fmt(save.mm) + ' now.'); }
    }));
    $('ad-items').addEventListener('click', () => { const n = Admin.unlockAll(); AudioSys.play('buy'); this.adminMsg(n ? 'Unlocked ' + n + ' items. Every skin is in your Locker.' : 'You already own every item.'); });
    $('ad-pass').addEventListener('click', () => { if (Admin.maxPass()) { AudioSys.play('buy'); this.adminMsg('Battle Pass maxed: all ' + PASS.tiers.length + ' tiers unlocked.'); } });
    document.querySelectorAll('[data-adcheat]').forEach((bt) => bt.addEventListener('click', () => {
      const k = bt.dataset.adcheat; Admin[k] = !Admin[k]; AudioSys.play('click'); this.refreshAdmin();
    }));
    $('ac-logout').addEventListener('click', async () => {
      AudioSys.play('click');
      const msg = $('ac-msg'); msg.style.color = '#cfe0ff'; msg.textContent = 'Saving and logging out…';
      const res = await Account.logout();
      if (!res.ok) { msg.style.color = '#fca5a5'; msg.textContent = res.msg; }
    });
    this.bindSettings();
    Input.init();
    if (SITE) this.initSite();
  },
  initSite() {
    const logo = document.querySelector('#s-lobby .logo');
    if (IN_APP) this.initApp();
    else this.show('row-getapp', /Android/i.test(navigator.userAgent));
    // iPhone and iPad in Safari (not already on the Home Screen): how to add it
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    const onHome = navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
    this.show('row-ios', ios && !onHome);
    if (ios && !onHome) {
      let seen = '';
      try { seen = localStorage.getItem('misty5_ios_tip') || ''; } catch (e) { /* ignore */ }
      if (!seen && save.stats.runs > 0) {
        setTimeout(() => this.toast('PLAY IT LIKE AN APP', 'Settings › Put Misty 5 on your Home Screen, or tap Share › Add to Home Screen'), 2500);
        try { localStorage.setItem('misty5_ios_tip', '1'); } catch (e) { /* ignore */ }
      }
    }
    if (logo && !IN_APP) { logo.style.cursor = 'pointer'; logo.title = 'Misty 5 home'; logo.addEventListener('click', () => { location.href = '../'; }); }
    this.show('row-site', true);
    const fs = $('btn-fs');
    if (document.fullscreenEnabled && !IN_APP) {
      this.show('btn-fs', true);
      fs.addEventListener('click', () => {
        AudioSys.play('click');
        try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); } catch (e) { /* ignore */ }
      });
    }
    const showInstall = () => this.show('row-install', !!window.__installEvt);
    window.addEventListener('misty-installable', showInstall);
    showInstall();
    $('btn-install').addEventListener('click', async () => {
      const ev = window.__installEvt; if (!ev) return;
      try { ev.prompt(); const r = await ev.userChoice; if (r && r.outcome === 'accepted') this.toast('INSTALLED', 'Misty 5 is on your device'); } catch (e) { /* ignore */ }
      window.__installEvt = null; showInstall();
    });
  },
  show(id, on) { $(id).classList.toggle('hidden', !on); },
  showLobby(on) {
    this.show('s-lobby', on);
    if (on) { this.refreshAll(); this.setTab(this.tab === 'shop' ? 'play' : this.tab); }
  },
  // the Android app: sharing goes to the phone's share menu, and the back button
  // pauses the game or closes what's open (false lets the app close)
  initApp() {
    if (!navigator.share) {
      navigator.share = (d) => { try { window.MistyApp.share([d && d.text, d && d.url].filter(Boolean).join(' ')); } catch (e) { /* ignore */ } return Promise.resolve(); };
    }
    window.mistyBack = () => {
      if (!$('modal').classList.contains('hidden')) { this.closeModal(); return true; }
      for (const [scr, btn] of [['s-settings', 'set-close'], ['s-admin', 'ad-close'], ['s-account', 'ac-close'], ['s-party', 'pt-close'], ['s-shop', 'shop-back']]) {
        if (!$(scr).classList.contains('hidden')) { $(btn).click(); return true; }
      }
      if (Game.state === 'playing' || Game.state === 'countdown' || Game.state === 'paused') { Game.togglePause(); return true; }
      if (Game.state === 'replay') { Replay.close(); return true; }
      if (Game.state === 'results') { Game.toLobby('play'); return true; }
      if (Game.state === 'lobby' && this.tab && this.tab !== 'play') { this.setTab('play'); return true; }
      return false;
    };
  },
  setTab(t) {
    if (t === 'shop') { this.openShop(); return; }
    this.show('s-shop', false);
    this.tab = t;
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    for (const p of ['play', 'locker', 'challenges', 'pass', 'leaders']) this.show('tab-' + p, p === t);
    if (t === 'locker') this.buildLocker();
    if (t === 'pass') this.buildPass();
    if (t === 'challenges') this.buildChallenges();
    if (t === 'leaders') this.buildLeaders();
    Game.lobbyView = t === 'pass' || t === 'leaders' ? 'challenges' : t;
  },
  refreshAll() {
    $('l-mm').textContent = fmt(save.mm); $('s-mm').textContent = fmt(save.mm);
    this.refreshRecords();
    const o = ITEM[save.equip.outfit];
    $('equipped').innerHTML = '';
    $('equipped').append(el('small', null, 'EQUIPPED'), document.createTextNode(o.name.toUpperCase()));
    $('shop-dot').classList.toggle('hidden', save.seenShopDay === dayIndex());
    const dailyReady = save.daily.ids.some((id) => !save.daily.done[id]);
    $('ch-dot').classList.toggle('hidden', !dailyReady || save.stats.runs > 0 && false);
    this.buildDailyMini();
    this.refreshMaps();
    $('pass-dot').classList.toggle('hidden', PassSys.data().owned || save.mm < SETTINGS.battlePassPrice);
    this.refreshParty();
    $('play-hint').textContent = isTouch ? 'TAP TO DROP IN' : 'PRESS ENTER TO DROP IN';
  },
  refreshMaps() {
    const race = Game.mode === 'race';
    this.show('maps', !race); this.show('race-map', race);
    document.querySelectorAll('#maps .chip').forEach((x) => x.classList.toggle('active', x.dataset.map === MAP.id));
  },
  refreshRecords() {
    const battle = Game.mode === 'battle', race = Game.mode === 'race', trick = Game.mode === 'trick';
    $('rec-dist').previousElementSibling.textContent = race ? 'BEST LAP' : battle ? 'MOST KOs' : trick ? 'BEST 3 TRICKS' : 'BEST RUN';
    $('rec-dist').textContent = race ? (save.best.lap ? clockMs(save.best.lap) : '-') : battle ? fmt(save.best.battle) : trick ? (save.best.trick || 0).toFixed(1) : fmt(Game.mode === 'free' ? save.best.free : save.best.yeti) + ' M';
    $('rec-score').previousElementSibling.textContent = race ? 'RACE WINS' : 'BEST SCORE';
    $('rec-score').textContent = fmt(race ? save.stats.raceWins : save.best.score);
    $('rec-m5').textContent = fmt(save.stats.misty5);
    $('rec-tok').textContent = fmt(save.tokens || 0);
  },
  // ---------- cards ----------
  card(it, opts = {}) {
    const c = el('div', 'card r-' + it.rarity);
    c.appendChild(el('div', 'bg'));
    const img = el('img');
    img.alt = it.name; img.dataset.thumb = it.id; img.draggable = false;
    if (Preview.thumbs[it.id]) img.src = Preview.thumbs[it.id];
    else { img.classList.add('hidden'); const ph = el('div', 'ph'); ph.dataset.ph = it.id; c.appendChild(ph); if (!Preview.queue.includes(it)) Preview.queue.unshift(it); }
    c.appendChild(img);
    const info = el('div', 'info');
    info.appendChild(el('div', 'nm', it.name));
    info.appendChild(el('div', 'tp', RARITY[it.rarity].name + ' ' + TYPE_LABEL[it.type]));
    if (opts.price) {
      const pr = el('div', 'pr');
      pr.appendChild(el('i', 'mm-ico'));
      pr.appendChild(document.createTextNode(save.owned.includes(it.id) ? 'OWNED' : fmt(itemPrice(it))));
      info.appendChild(pr);
    }
    c.appendChild(info);
    if (opts.price && save.owned.includes(it.id)) c.appendChild(el('div', 'own', 'OWNED'));
    if (opts.equipped) c.appendChild(el('div', 'eq', 'EQUIPPED'));
    return c;
  },
  // ---------- locker ----------
  buildLocker() {
    const g = $('locker-grid'); g.innerHTML = '';
    const cat = this.lockerCat;
    const items = ITEMS.filter((i) => i.type === cat && save.owned.includes(i.id)).sort((a, b) => RARITY[b.rarity].order - RARITY[a.rarity].order);
    for (const it of items) {
      const eq = save.equip[cat] === it.id;
      const c = this.card(it, { equipped: eq });
      if (eq) c.classList.add('sel');
      c.addEventListener('click', () => {
        AudioSys.play('click');
        save.equip[cat] = it.id; persist();
        applyEquip(player.rig, save.equip);
        if (cat === 'outfit' || cat === 'hat') player.wave = 1;
        if (cat === 'blaster') player.aimT = 1.8;
        this.buildLocker(); this.refreshAll();
      });
      g.appendChild(c);
    }
    const lockedCount = ITEMS.filter((i) => i.type === cat && !save.owned.includes(i.id) && !i.exclusive && !i.pass).length;
    const cur = ITEM[save.equip[cat]];
    $('locker-name').textContent = cur.name.toUpperCase();
    $('locker-desc').textContent = cur.desc + (lockedCount ? '  ·  ' + lockedCount + ' more in the Item Shop.' : '');
  },
  // ---------- shop ----------
  openShop() {
    this.tab = 'shop';
    this.show('s-shop', true);
    AudioSys.play('whoosh');
    save.seenShopDay = dayIndex(); persist();
    $('shop-dot').classList.add('hidden');
    const sh = shopFor(dayIndex());
    const fill = (id, list, big) => {
      const box = $(id); box.innerHTML = '';
      for (const it of list) { const c = this.card(it, { price: true }); c.addEventListener('click', () => this.openModal(it)); box.appendChild(c); }
    };
    this.tickShopTimer();
    const S = SETTINGS;
    $('shop-earn').textContent = 'Ski far (1 per ' + S.metresPerMistMoney + ' m) · Grab Mist orbs (' + S.mistMoneyPerOrb + ' each) · Land tricks (score ÷ ' + S.trickPointsPerMistMoney + ') · Pass checkpoints (' + S.mistMoneyPerCheckpoint + ' per km) · Finish daily challenges and milestones.';
    fill('shop-vault', sh.vault, true);
    fill('shop-rides', sh.rides, true);
    fill('shop-luxe', sh.luxe, true);
    this.show('shop-vault', sh.vault.length > 0);
    this.refreshCreator();
    fill('shop-feat', sh.featured, true);
    fill('shop-daily', sh.daily);
    fill('shop-winter', sh.winter);
    this.show('shop-winter-wrap', sh.winter.length > 0);
    $('s-mm').textContent = fmt(save.mm);
    $('s-shop').scrollTop = 0;
  },
  tickShopTimer() {
    const left = msToMidnight();
    const hh = String(Math.floor(left / 3600000)).padStart(2, '0'), mm = String(Math.floor(left / 60000) % 60).padStart(2, '0'), ss = String(Math.floor(left / 1000) % 60).padStart(2, '0');
    $('shop-timer').textContent = 'NEW ITEMS IN ' + hh + ':' + mm + ':' + ss;
    if (this.shopDay !== undefined && this.shopDay !== dayIndex() && this.tab === 'shop') { this.shopDay = dayIndex(); this.openShop(); }
    this.shopDay = dayIndex();
  },
  openModal(it) {
    AudioSys.play('click');
    this.modalItem = it;
    const box = $('modal-box');
    box.className = 'modal-box r-' + it.rarity;
    $('modal-prev').className = 'modal-prev r-' + it.rarity;
    $('modal-rar').textContent = RARITY[it.rarity].name + ' ' + TYPE_LABEL[it.type];
    $('modal-rar').style.color = 'var(--c-' + it.rarity + ')';
    $('modal-name').textContent = it.name.toUpperCase();
    $('modal-desc').textContent = it.desc;
    this.show('modal', true);
    this.updateModal();
    if (it.type === 'trail') {
      const im = el('img'); im.src = Preview.thumb(it); im.style.cssText = 'position:absolute;inset:8%;width:84%;height:84%;object-fit:contain';
      im.className = 'trail-prev';
      $('modal-prev').appendChild(im);
    } else Preview.startLive(it, $('modal-prev'));
  },
  updateModal() {
    const it = this.modalItem; if (!it) return;
    const owned = save.owned.includes(it.id), price = itemPrice(it);
    const pr = $('modal-price'); pr.innerHTML = '';
    const notSold = !owned && (it.pass || it.exclusive);
    if (notSold) pr.appendChild(document.createTextNode(it.pass ? 'BATTLE PASS REWARD' : it.codeOnly ? 'CREATOR CODE REWARD' : it.trophy ? 'TROPHY REWARD' : 'MIST TOKEN REWARD'));
    else { pr.appendChild(el('i', 'mm-ico')); pr.appendChild(document.createTextNode(owned ? 'OWNED' : fmt(price))); }
    const b = $('modal-buy');
    const equipped = save.equip[it.type] === it.id;
    b.firstElementChild.textContent = notSold ? 'NOT FOR SALE' : owned ? (equipped ? 'EQUIPPED' : 'EQUIP') : 'PURCHASE';
    b.disabled = (owned && equipped) || notSold;
    if (notSold) { $('modal-note').textContent = it.pass ? 'Unlock it by levelling up the Battle Pass.' : it.codeOnly ? 'Enter the right creator code in the Item Shop to unlock it.' : it.trophy ? 'Earn it in Challenges → Trophies.' : 'Find a Mist Token on the mountain to unlock it. 1 in ' + fmt(SETTINGS.mistTokenChance) + ' orbs is one.'; return; }
    $('modal-note').textContent = !owned && save.mm < price ? 'Need ' + fmt(price - save.mm) + ' more Mist Money. Ski, trick and grab orbs to earn it!' : '';
  },
  closeModal() {
    Preview.stopLive();
    document.querySelectorAll('.trail-prev').forEach((x) => x.remove());
    this.show('modal', false);
    this.modalItem = null;
    if (this.tab === 'shop') this.openShop();
    if (this.tab === 'pass') this.buildPass();
  },
  buy() {
    const it = this.modalItem; if (!it) return;
    if (save.owned.includes(it.id)) {
      save.equip[it.type] = it.id; persist(); applyEquip(player.rig, save.equip);
      AudioSys.play('click'); this.updateModal(); this.toast('EQUIPPED', it.name);
      return;
    }
    if (it.pass || it.exclusive) return;
    const price = itemPrice(it);
    if (save.mm < price) { AudioSys.play('error'); $('modal-note').textContent = 'Need ' + fmt(price - save.mm) + ' more Mist Money. Ski, trick and grab orbs to earn it!'; return; }
    save.mm -= price; save.owned.push(it.id);
    Game.checkMilestones();
    persist();
    AudioSys.play('buy');
    this.toast('UNLOCKED', it.name + ' is in your Locker');
    $('s-mm').textContent = fmt(save.mm); $('l-mm').textContent = fmt(save.mm);
    this.updateModal();
  },
  // ---------- challenges ----------
  chRow(text, prog, target, reward, done) {
    const r = el('div', 'ch-row' + (done ? ' done' : ''));
    const t = el('div', 't');
    t.appendChild(document.createTextNode(text + '  ' + fmt(Math.min(prog, target)) + ' / ' + fmt(target)));
    const bar = el('div', 'bar'); const i = el('i'); i.style.width = clamp(prog / target, 0, 1) * 100 + '%'; bar.appendChild(i); t.appendChild(bar);
    r.appendChild(t);
    const rw = el('div', 'rw'); rw.appendChild(el('i', 'mm-ico')); rw.appendChild(document.createTextNode(fmt(reward))); r.appendChild(rw);
    return r;
  },
  buildChallenges() {
    ensureDaily();
    const d = $('ch-daily'); d.innerHTML = '';
    for (const id of save.daily.ids) { const c = CH[id]; d.appendChild(this.chRow(c.text, save.daily.prog[id] || 0, c.target, c.reward, !!save.daily.done[id])); }
    const m = $('ch-miles'); m.innerHTML = '';
    for (const ms of MILESTONES) m.appendChild(this.chRow(ms.text + (ms.item && ITEM[ms.item] ? ' + ' + ITEM[ms.item].name : ''), milestoneValue(ms), ms.target, ms.reward, !!save.milestones[ms.id]));
    const left = msToMidnight();
    $('ch-timer').textContent = 'NEW IN ' + Math.floor(left / 3600000) + 'H ' + Math.floor(left / 60000) % 60 + 'M';
  },
  buildDailyMini() {
    const d = $('daily-mini'); d.innerHTML = '';
    for (const id of save.daily.ids) { const c = CH[id]; if (c) d.appendChild(this.chRow(c.text, save.daily.prog[id] || 0, c.target, c.reward, !!save.daily.done[id])); }
  },
  // ---------- settings ----------
  bindSettings() {
    document.querySelectorAll('#set-quality button').forEach((b) => b.addEventListener('click', () => { AudioSys.play('click'); save.settings.quality = b.dataset.q; persist(); Game.applyQualitySetting(); this.syncSettings(); }));
    $('set-music').addEventListener('input', (e) => { save.settings.music = +e.target.value; AudioSys.musicVol = save.settings.music; AudioSys.applyVolumes(); });
    $('set-sfx').addEventListener('input', (e) => { save.settings.sfx = +e.target.value; AudioSys.sfxVol = save.settings.sfx; AudioSys.applyVolumes(); });
    $('set-music').addEventListener('change', () => persist());
    $('set-sfx').addEventListener('change', () => { persist(); AudioSys.play('orb', 3); });
    document.querySelectorAll('#set-shake button').forEach((b) => b.addEventListener('click', () => { save.settings.shake = b.dataset.v === '1'; persist(); this.syncSettings(); }));
    document.querySelectorAll('#set-fps button').forEach((b) => b.addEventListener('click', () => { save.settings.fps = b.dataset.v === '1'; persist(); this.syncSettings(); }));
    document.querySelectorAll('#set-lb button').forEach((b) => b.addEventListener('click', () => { save.settings.lb = b.dataset.v === '1'; persist(); this.syncSettings(); Leaderboard.push(true); if (this.tab === 'leaders') this.renderLeaders(); }));
    document.querySelectorAll('#set-keys button').forEach((b) => b.addEventListener('click', () => { save.settings.keys = b.dataset.v; persist(); this.syncSettings(); }));
    $('lb-refresh').addEventListener('click', () => { AudioSys.play('click'); this.buildLeaders(true); });
    $('set-close').addEventListener('click', () => { AudioSys.play('click'); this.show('s-settings', false); });
  },
  syncSettings() {
    const st = save.settings;
    document.querySelectorAll('#set-quality button').forEach((b) => b.classList.toggle('active', b.dataset.q === st.quality));
    document.querySelectorAll('#set-shake button').forEach((b) => b.classList.toggle('active', (b.dataset.v === '1') === st.shake));
    document.querySelectorAll('#set-fps button').forEach((b) => b.classList.toggle('active', (b.dataset.v === '1') === st.fps));
    document.querySelectorAll('#set-lb button').forEach((b) => b.classList.toggle('active', (b.dataset.v === '1') === (st.lb !== false)));
    document.querySelectorAll('#set-keys button').forEach((b) => b.classList.toggle('active', b.dataset.v === (st.keys === 'classic' ? 'classic' : 'shred')));
    $('set-keyhelp').innerHTML = st.keys === 'classic' ? KEYHELP_CLASSIC : KEYHELP_SHRED;
    $('set-music').value = st.music; $('set-sfx').value = st.sfx;
    this.show('h-fps', st.fps);
    this.refreshAccount();
  },
  openSettings() { this.syncSettings(); this.show('s-settings', true); },
  // ---------- HUD ----------
  showHUD(on) {
    this.show('hud', on);
    this.show('touch', on && isTouch);
    if (on) {
      const race = Game.mode === 'race';
      $('h-popups').innerHTML = ''; $('h-center').textContent = ''; $('h-hint').style.opacity = isTouch ? 0 : 1; this.show('h-yeti', false); $('h-combo').textContent = '';
      $('h-feed').innerHTML = ''; this.show('h-battle', Game.mode === 'battle' || Game.mode === 'trick'); this.hearts = -1;
      $('hud').classList.toggle('battle', Game.mode === 'battle');
      $('hud').classList.toggle('trick', Game.mode === 'trick'); $('touch').classList.toggle('trick', Game.mode === 'trick');
      $('hud').classList.toggle('race', race);
      this.show('h-race', race); this.show('h-item', race); this.show('h-rlist', race); if (race) $('h-party').classList.add('hidden');
      $('touch').classList.toggle('race', race); this.show('t-race', race);
      for (const id of ['t-left', 't-right', 't-gas', 't-brake', 't-item', 't-hop']) $(id).classList.remove('on');
      $('h-hint').innerHTML = race ? '↑ GAS &nbsp;·&nbsp; ↓ BRAKE &nbsp;·&nbsp; ← → STEER &nbsp;·&nbsp; E USE ITEM &nbsp;·&nbsp; SPACE HOP (high in the air = trick + turbo) &nbsp;·&nbsp; ESC PAUSE'
        : (save.settings.keys === 'classic'
          ? '← → STEER &nbsp;·&nbsp; ↑ TUCK &nbsp;·&nbsp; ↓ STOP &nbsp;·&nbsp; SPACE CROUCH, LET GO TO POP &nbsp;·&nbsp; IN THE AIR: HOLD ← → SPIN, ↑ ↓ FLIP, LET GO TO STOP &nbsp;·&nbsp; SHIFT GRAB &nbsp;·&nbsp; N BUTTER &nbsp;·&nbsp; C CORK'
          : '← → STEER &nbsp;·&nbsp; ↑ TUCK &nbsp;·&nbsp; ↓ STOP &nbsp;·&nbsp; SPACE CROUCH, LET GO TO POP &nbsp;·&nbsp; IN THE AIR: HOLD ← → SPIN, ↑ ↓ FLIP, LET GO TO STOP &nbsp;·&nbsp; GRABS A S D F Z X C V B (+E/R TWEAK) &nbsp;·&nbsp; N BUTTER &nbsp;·&nbsp; Q CORK')
          + (Game.mode === 'trick' ? '' : ' &nbsp;·&nbsp; E FIRE') + ' &nbsp;·&nbsp; ESC PAUSE';
      this.itemShown = '';
    }
  },
  // race HUD: place, lap, time, your item and the standings
  raceHud() {
    const R = Race, pl = R.done ? R.place : R.board.findIndex((o) => o.kind === 'me') + 1 || 1;
    const suf = ordinal(pl).replace(/^\d+/, '');
    $('h-place').textContent = pl; $('h-placesuf').textContent = suf; $('h-placeof').textContent = '/' + R.board.length;
    $('h-lap').textContent = Math.min(R.lap, R.laps); $('h-laps').textContent = '/' + R.laps;
    $('h-rtime').textContent = R.hurry >= 0 && !R.done ? 'HURRY! ' + Math.ceil(R.hurry) : clockMs(R.done && R.myFin ? R.myFin : R.t);
    const box = $('h-itembox');
    let key = R.rollT > 0 ? 'roll' : R.item ? R.item + R.uses : '';
    if (R.rollT > 0) {
      const ks = Object.keys(RACE_ITEMS), k = ks[Math.floor(Game.time * 14) % ks.length];
      $('h-itemico').textContent = RACE_ITEMS[k].icon; $('h-itemuses').textContent = '';
      $('h-itemname').textContent = '???';
    } else if (key !== this.itemShown) {
      const it = R.item && RACE_ITEMS[R.item];
      $('h-itemico').textContent = it ? it.icon : '';
      $('h-itemuses').textContent = it && R.uses > 1 ? '×' + R.uses : '';
      $('h-itemname').textContent = it ? it.name + (isTouch ? ' · TAP ITEM' : ' · PRESS E') : 'GRAB A ? BOX';
    }
    this.itemShown = key;
    box.classList.toggle('full', !!R.item); box.classList.toggle('roll', R.rollT > 0);
    const list = $('h-rlist');
    this.raceListT = (this.raceListT || 0) - 0.066;
    if (this.raceListT > 0) return;
    this.raceListT = 0.4;
    list.innerHTML = '';
    // short screens: the top few plus you
    const all = R.standings(), max = innerHeight < 520 ? 4 : 8, rows = all.slice(0, max);
    if (!rows.some((r) => r.me)) rows.push(all.find((r) => r.me));
    for (const row of rows) {
      const d = el('div', row.me ? 'me' : '');
      d.appendChild(el('span', null, row.place + '. ' + (row.me ? 'YOU' : row.name)));
      d.appendChild(el('span', null, row.fin !== null ? clockMs(row.fin) : 'LAP ' + clamp(Math.floor(row.s / R.L) + 1, 1, R.laps)));
      list.appendChild(d);
    }
  },
  hud(dt, run, sk) {
    this.hudT -= dt;
    if (this.hudT > 0) return;
    this.hudT = 0.066;
    $('h-speed').textContent = Math.round(sk.speed * 3.6);
    $('h-dist').textContent = fmt(run.dist);
    $('h-score').textContent = fmt(run.score);
    $('h-mm').textContent = fmt(run.mmLive);
    $('h-combo').textContent = run.combo > 1 && run.comboT > 0 ? '×' + run.combo + ' COMBO' : '';
    const zk = Math.floor(sk.s / ZONE_LEN), zt = zoneTypeOf(zk);
    $('h-zonename').textContent = sk.s > 0 ? zoneName(zt, zk) : '';
    if (yeti.active) {
      this.show('h-yeti', true);
      const gap = Math.max(0, yeti.gap), f = clamp(1 - gap / 200, 0, 1);
      $('h-yfill').style.width = (f * 100) + '%';
      $('h-yico').style.left = (f * 100) + '%';
      $('h-ytxt').textContent = gap < 25 ? 'IT\'S RIGHT BEHIND YOU!' : 'YETI ' + Math.round(gap) + ' M BEHIND';
    }
    // live trick name while you're in the air (completed halves of a spin, completed flips)
    let at = '';
    if (sk.state === 'air' && !Race.on) at = trickName(Math.floor(Math.abs(sk.spin) / Math.PI + 0.1) * 180, Math.trunc(sk.flip / TAU + Math.sign(sk.flip) * 0.08), sk.grabType, sk.takeoffSwitch, sk.corkOn, sk.grabTweaked);
    if (at !== this.airTxt) { const ha = $('h-air'); if (at) ha.textContent = at; ha.classList.toggle('on', !!at); this.airTxt = at; }
    const battle = Game.mode === 'battle', trick = Game.mode === 'trick';
    if (Race.on) { this.raceHud(); if (save.settings.fps) $('h-fps').textContent = Math.round(Game.fps) + ' FPS · ' + Q.label; return; }
    if (trick) {
      const tl = $('h-btime');
      tl.textContent = clockText(run.timeLeft);
      tl.classList.toggle('low', run.timeLeft <= 10);
      $('h-best3').textContent = (run.best3 || 0).toFixed(1);
    }
    if (battle) {
      const tl = $('h-btime');
      tl.textContent = clockText(run.timeLeft);
      tl.classList.toggle('low', run.timeLeft <= 10);
      $('h-elims').textContent = run.elims;
      const hp = Math.ceil(sk.hp - 0.001);
      if (hp !== this.hearts) {
        this.hearts = hp;
        const hb = $('h-hearts'); hb.innerHTML = '';
        for (let i = 0; i < SETTINGS.battleHearts; i++) hb.appendChild(el('i', i < hp ? 'on' : ''));
      }
    }
    const G = BLAST.gun();
    $('h-gunname').textContent = G.name;
    $('h-ammo').textContent = G.ammo && !Admin.infAmmo() ? BLAST.ammo : '∞';
    $('h-gun').classList.toggle('boxgun', !!G.ammo);
    if (Net.inParty() || (battle && Bots.list.length)) {
      this.partyT = (this.partyT || 0) - 0.066;
      if (this.partyT <= 0) {
        this.partyT = 0.5;
        const box = $('h-party'); box.classList.remove('hidden'); box.innerHTML = '';
        if (battle) {
          for (const row of battleBoard().slice(0, 6)) { const d = el('div', row.me ? 'me' : ''); d.appendChild(el('span', null, row.me ? 'YOU' : row.name)); d.appendChild(el('span', null, row.elims + ' KO')); box.appendChild(d); }
        } else if (trick) {
          for (const row of trickBoard().slice(0, 6)) { const d = el('div', row.me ? 'me' : ''); d.appendChild(el('span', null, row.me ? 'YOU' : row.name)); d.appendChild(el('span', null, row.best3.toFixed(1))); box.appendChild(d); }
        } else {
          const rows = [{ n: 'YOU', d: run.dist, me: true }];
          for (const p of Net.peers.values()) if (p.mode === 'run') rows.push({ n: p.name, d: p.dist });
          rows.sort((a, b) => b.d - a.d);
          for (const row of rows.slice(0, 6)) { const d = el('div', row.me ? 'me' : ''); d.appendChild(el('span', null, row.n)); d.appendChild(el('span', null, fmt(Math.round(row.d)) + ' m')); box.appendChild(d); }
        }
      }
    } else $('h-party').classList.add('hidden');
    if (save.settings.fps) $('h-fps').textContent = Math.round(Game.fps) + ' FPS · ' + Q.label + ' · ' + Math.round(dynPR * 100) + '%';
  },
  popup(text, sub, cls) {
    const box = $('h-popups');
    while (box.children.length >= 3) box.firstChild.remove();
    const p = el('div', 'pop' + (cls ? ' ' + cls : ''), text);
    if (sub) p.appendChild(el('small', null, sub));
    box.appendChild(p);
    setTimeout(() => p.remove(), cls === 'mega' ? 3000 : 2200);
  },
  // kill feed: "FROSTY → YOU"
  feed(a, b) {
    const box = $('h-feed');
    while (box.children.length >= 4) box.firstChild.remove();
    const row = el('div', 'kf' + (a === 'YOU' ? ' mine' : b === 'YOU' ? ' me' : ''));
    row.appendChild(el('b', null, a)); row.appendChild(el('i', null, '➜')); row.appendChild(el('b', null, b));
    box.appendChild(row);
    setTimeout(() => row.remove(), 4500);
  },
  // the ✕ in the middle of the screen when a shot hits someone
  hitmark(big) {
    const h = $('h-hit');
    h.className = 'hud-hit' + (big ? ' big' : '');
    void h.offsetWidth; h.classList.add('show');
  },
  zone(name, color, sub) {
    const z = $('h-zone');
    z.innerHTML = ''; z.appendChild(el('small', null, sub || 'ENTERING')); z.appendChild(document.createTextNode(name));
    z.style.color = color;
    z.classList.remove('show'); void z.offsetWidth; z.classList.add('show');
  },
  center(text, cls, sub) {
    const c = $('h-center');
    c.className = 'hud-center' + (cls ? ' ' + cls : '');
    c.textContent = text;
    if (sub) c.appendChild(el('small', null, sub));
  },
  flash(id, amt, dur) {
    const e = $(id);
    e.style.transition = 'none'; e.style.opacity = amt; void e.offsetWidth;
    e.style.transition = 'opacity ' + (dur || 0.5) + 's ease-out'; e.style.opacity = 0;
  },
  toast(title, text) {
    const t = el('div', 'toast');
    t.appendChild(el('b', null, title)); t.appendChild(document.createTextNode(text));
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), 3800);
  },
  // ---------- results ----------
  showResults(r) {
    this.show('r-replay', Replay.has());
    this.show('s-results', true);
    $('r-reason').textContent = r.reason;
    $('r-dist').textContent = r.head || fmt(r.dist) + ' M';
    $('r-dist').classList.toggle('txt', !!r.head);
    const badge = $('r-badge'); badge.innerHTML = '';
    if (r.newBest) badge.appendChild(el('span', 'res-badge', r.mode === 'battle' ? 'MOST KNOCKOUTS EVER' : 'NEW PERSONAL BEST'));
    const lines = $('r-lines'); lines.innerHTML = '';
    for (const [label, val, mm] of r.lines) {
      const ln = el('div', 'res-line');
      ln.appendChild(el('span', null, label + (val !== '' ? '  ·  ' + val : '')));
      const right = el('span'); if (mm !== null) { right.appendChild(el('i', 'mm-ico')); right.appendChild(document.createTextNode('+' + fmt(mm))); }
      ln.appendChild(right); lines.appendChild(ln);
    }
    const tot = $('r-total');
    let shown = 0;
    const step = () => { shown = Math.min(r.total, shown + Math.max(1, Math.ceil(r.total / 40))); tot.textContent = fmt(shown); if (shown < r.total) requestAnimationFrame(step); };
    tot.textContent = '0'; requestAnimationFrame(step);
    const ps = $('r-pass'); ps.textContent = '';
    if (r.pass) ps.textContent = 'BATTLE PASS +' + fmt(r.pass.xp) + ' XP · TIER ' + r.pass.after + (r.pass.after > r.pass.before ? '  (LEVEL UP!)' : '') + (PassSys.data().owned ? '' : '  · buy the pass to claim rewards');
    this.lastResult = r;
    this.refreshPartyResults();
  },
  refreshPartyResults() {
    const box = $('r-party');
    const battle = this.lastResult && this.lastResult.mode === 'battle', race = this.lastResult && this.lastResult.mode === 'race' && Race.on;
    const trick = this.lastResult && this.lastResult.mode === 'trick';
    if ((!Net.inParty() && !battle && !race) || $('s-results').classList.contains('hidden')) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden'); box.innerHTML = '';
    if (race) {
      box.appendChild(el('div', 'panel-title', Race.online ? 'RACE RESULTS · PARTY ' + Net.code : 'RACE RESULTS'));
      for (const row of Race.standings()) {
        const d = el('div', 'rp' + (row.me ? ' me' : ''));
        d.appendChild(el('span', null, row.place + '. ' + row.name));
        d.appendChild(el('span', null, row.fin !== null ? clockMs(row.fin) : row.me && Race.dnf ? 'TIME UP' : 'still racing · lap ' + clamp(Math.floor(row.s / Race.L) + 1, 1, Race.laps)));
        box.appendChild(d);
      }
      return;
    }
    if (battle) {
      box.appendChild(el('div', 'panel-title', Net.inParty() ? 'SCOREBOARD · PARTY ' + Net.code : 'SCOREBOARD'));
      battleBoard().forEach((row, i) => {
        const d = el('div', 'rp' + (row.me ? ' me' : ''));
        d.appendChild(el('span', null, (i + 1) + '. ' + row.name));
        d.appendChild(el('span', null, row.elims + ' KO · ' + row.deaths + ' OUT' + (row.done ? '' : ' · still playing')));
        box.appendChild(d);
      });
      return;
    }
    if (trick) {
      box.appendChild(el('div', 'panel-title', 'TRICK BATTLE · PARTY ' + Net.code));
      trickBoard().forEach((row, i) => {
        const d = el('div', 'rp' + (row.me ? ' me' : ''));
        d.appendChild(el('span', null, (i + 1) + '. ' + row.name));
        d.appendChild(el('span', null, row.best3.toFixed(1) + (row.done ? '' : ' · still riding')));
        box.appendChild(d);
      });
      return;
    }
    box.appendChild(el('div', 'panel-title', 'PARTY · ' + Net.code));
    const rows = [{ name: Net.name(), dist: Game.run ? Game.run.dist : 0, done: true, me: true }];
    for (const [id, p] of Net.peers) { const e = Net.ends.get(id); rows.push({ name: p.name, dist: e ? e.dist : p.dist, done: !!e }); }
    rows.sort((a, b) => b.dist - a.dist);
    rows.forEach((row, i) => {
      const d = el('div', 'rp' + (row.me ? ' me' : ''));
      d.appendChild(el('span', null, (i + 1) + '. ' + row.name));
      d.appendChild(el('span', null, fmt(Math.round(row.dist)) + ' m' + (row.done ? '' : ' · still skiing')));
      box.appendChild(d);
    });
  },
  // ---------- leaderboard ----------
  lbCat: 'play',
  buildLeaders(force) {
    const cats = $('lb-cats');
    if (!cats.children.length) {
      for (const c of LB_CATS) {
        const b = el('button', 'chip', c.name); b.dataset.cat = c.id;
        b.addEventListener('click', () => { AudioSys.play('click'); this.lbCat = c.id; this.renderLeaders(); });
        cats.appendChild(b);
      }
    }
    this.renderLeaders();
    if (!Leaderboard.available()) return;
    Leaderboard.push().then(() => {});
    Leaderboard.load(force).then(() => { if (this.tab === 'leaders') this.renderLeaders(); });
    if (Leaderboard.loading) this.renderLeaders();
  },
  renderLeaders() {
    document.querySelectorAll('#lb-cats .chip').forEach((b) => b.classList.toggle('active', b.dataset.cat === this.lbCat));
    const list = $('lb-list'), meBox = $('lb-me'), note = $('lb-note');
    list.innerHTML = ''; meBox.innerHTML = ''; meBox.classList.add('hidden');
    if (!Leaderboard.available()) { list.appendChild(el('div', 'lb-empty', 'The leaderboard works on the Misty 5 website.')); note.textContent = ''; $('lb-count').textContent = ''; return; }
    const B = Leaderboard.board(this.lbCat, 25);
    const row = (r, rank) => {
      const d = el('div', 'lb-row' + (rank <= 3 ? ' top' + rank : '') + (r.me ? ' me' : '') + (r.admin ? ' admin' : ''));
      d.appendChild(el('span', 'rk', rank <= 3 ? ['🥇', '🥈', '🥉'][rank - 1] : String(rank)));
      d.appendChild(el('span', 'nm', (r.admin ? '★ ' + r.admin.toUpperCase() : r.name) + (r.me ? ' (you)' : '')));
      d.appendChild(el('span', 'vl', B.cat.show(r[B.cat.id])));
      return d;
    };
    B.top.forEach((r, i) => list.appendChild(row(r, i + 1)));
    if (!B.top.length) list.appendChild(el('div', 'lb-empty', Leaderboard.status === 'loading' ? 'Loading the leaderboard…' : B.cat.id === 'lap' ? 'Nobody has a lap time yet. Win a spot in RACE mode!' : 'Nobody here yet. Play a run to be first!'));
    if (B.rank > 25) { meBox.classList.remove('hidden'); meBox.appendChild(row(B.me, B.rank)); }
    $('lb-count').textContent = Leaderboard.status === 'loading' ? 'LOADING…' : Leaderboard.status === 'offline' ? 'OFFLINE' : fmt(Leaderboard.players) + ' PLAYERS';
    note.innerHTML = '';
    const say = (t) => note.appendChild(document.createTextNode(t));
    if (Leaderboard.status === 'offline') { say('Couldn\'t reach the leaderboard. Check your internet and press REFRESH.'); note.appendChild(el('br')); }
    if (!Leaderboard.on()) say('You\'re hidden from the leaderboard. Turn it back on in Settings.');
    else {
      say(save.stats.runs < 1 ? 'Finish a run to get on the board as ' : 'You\'re on the board as ');
      note.appendChild(el('b', null, Account.isAdmin() ? '★ ' + Account.adminName().toUpperCase() : Net.name()));
      say(save.stats.runs < 1 ? '.' : '. Get a new name with SHUFFLE in PLAY WITH FRIENDS, or hide yourself in Settings.');
    }
  },
  // ---------- battle pass ----------
  buildPass() {
    const d = PassSys.data(), per = PassSys.perTier(), tier = PassSys.tier(), max = PASS.tiers.length;
    $('bp-season').textContent = PASS.name;
    $('bp-tier').textContent = tier; $('bp-max').textContent = max;
    const maxed = tier >= max, into = maxed ? (d.xp - max * per) % per : d.xp - tier * per;
    $('bp-fill').style.width = (into / per) * 100 + '%';
    $('bp-xp').textContent = maxed
      ? 'MAXED OUT! BONUS TIERS: ' + PassSys.bonusTiers() + ' · ' + fmt(Math.floor(into)) + ' / ' + fmt(per) + ' XP TO THE NEXT (+' + fmt(SETTINGS.bonusTierMistMoney) + ')'
      : fmt(Math.floor(into)) + ' / ' + fmt(per) + ' XP TO TIER ' + (tier + 1);
    const b = $('bp-buy'), bt = $('bp-buy-t');
    bt.innerHTML = '';
    if (d.owned) { bt.textContent = 'OWNED ✓'; b.disabled = true; b.classList.add('ghost'); }
    else { bt.append('BUY · '); bt.appendChild(el('i', 'mm-ico')); bt.append(' ' + fmt(SETTINGS.battlePassPrice)); b.disabled = false; b.classList.remove('ghost'); }
    this.passConfirm = false;
    $('bp-note').textContent = d.owned ? 'You own the pass! Every tier you reach unlocks its reward automatically. After tier ' + max + ', every ' + fmt(per) + ' XP is a bonus tier worth ' + fmt(SETTINGS.bonusTierMistMoney) + ' Mist Money.'
      : 'Earn XP every run: distance, tricks, orbs, popping balloons, freezing the Yeti and finishing challenges. Buy the pass to unlock every tier you reach, even the ones you already passed.';
    const g = $('bp-grid'); g.innerHTML = '';
    PASS.tiers.forEach((rw, i) => {
      const t = i + 1, got = d.owned && d.claimed.includes(t), reached = tier >= t;
      const box = el('div', 'tier' + (got ? ' got' : reached ? '' : ' locked') + (t === tier + 1 ? ' next' : ''));
      box.appendChild(el('div', 'tn', String(t)));
      const it = rw.item && ITEM[rw.item];
      if (it) { box.appendChild(this.card(it)); box.addEventListener('click', () => this.openModal(it)); }
      else { const m = el('div', 'mmr'); m.appendChild(el('i', 'mm-ico')); m.appendChild(document.createTextNode(fmt(rw.mm))); box.appendChild(m); }
      box.appendChild(el('div', 'st', got ? 'UNLOCKED' : reached ? 'BUY PASS TO CLAIM' : 'TIER ' + t));
      g.appendChild(box);
    });
  },
  buyPass() {
    AudioSys.init();
    const d = PassSys.data(); if (d.owned) return;
    const price = SETTINGS.battlePassPrice;
    if (save.mm < price) { AudioSys.play('error'); this.toast('BATTLE PASS', 'You need ' + fmt(price - save.mm) + ' more Mist Money'); return; }
    if (!this.passConfirm) {
      this.passConfirm = true; AudioSys.play('click');
      $('bp-buy-t').textContent = 'TAP AGAIN TO BUY';
      clearTimeout(this.passT); this.passT = setTimeout(() => { if (this.tab === 'pass') this.buildPass(); }, 3500);
      return;
    }
    const res = PassSys.buy();
    if (res.ok) {
      AudioSys.play('buy'); UI.flash('fx-gold', 0.8, 1.2);
      this.toast('BATTLE PASS', 'Unlocked! ' + (res.rewards.length ? res.rewards.length + ' rewards claimed.' : 'Ski to earn tiers.'));
      Game.checkMilestones();
      persist();
    }
    this.refreshAll(); this.buildPass();
  },
  refreshCreator() {
    $('cc-status').textContent = save.creator ? 'SUPPORTING: ' + save.creator : '';
  },
  // ---------- share & account ----------
  shareGame(party) {
    const base = siteURL();
    const inP = party && Net.inParty();
    const url = inP ? base + 'play/?party=' + Net.code : base;
    const text = inP ? 'Join my MISTY 5 party! Code: ' + Net.code : 'Play MISTY 5, a free 3D ski game in your browser! Outski the Yeti and land the Misty 5. 🏔️';
    if (navigator.share) { navigator.share({ title: 'MISTY 5', text, url }).catch(() => {}); return; }
    const full = text + ' ' + url;
    try { navigator.clipboard.writeText(full).then(() => this.toast('LINK COPIED', inP ? 'Send it to your friends so they join your party' : 'Paste it anywhere to share Misty 5'), () => this.toast('SHARE', full)); }
    catch (e) { this.toast('SHARE', full); }
  },
  openAccount() {
    if (!Account.available()) { this.toast('ACCOUNT', 'Logging in works on the Misty 5 website'); return; }
    $('ac-msg').textContent = '';
    this.show('s-account', true);
    this.refreshAccount();
    if (!Account.loggedIn()) setTimeout(() => $('ac-user').focus(), 50);
  },
  refreshAccount() {
    const b = $('btn-account'); if (!b) return;
    this.show('btn-account', Account.available());
    const inn = Account.loggedIn();
    b.classList.toggle('in', inn);
    const adm = Account.isAdmin();
    b.classList.toggle('admin', adm);
    $('acct-label').textContent = inn ? '☁ ' + Account.user.toUpperCase() + (adm ? ' ★' : '') : 'LOG IN';
    this.show('btn-admin', adm);
    this.show('ac-out', !inn); this.show('ac-in', inn);
    if (inn) {
      $('ac-name').textContent = Account.user.toUpperCase() + (adm ? ' ★' : '');
      $('ac-status').textContent = Account.status || 'Progress saves to your account automatically.';
      $('ac-id').textContent = Account.pk.slice(0, 8) + '…' + Account.pk.slice(-6);
      const pending = Account.adminSetupPending();
      this.show('ac-adminhint', !!pending);
      if (pending) {
        $('ac-adminuser').textContent = pending;
        const link = $('ac-editlink'), repo = window.MISTY_REPO;
        link.classList.toggle('hidden', !repo);
        if (repo) link.href = 'https://github.com/' + repo + '/edit/main/game-settings.js';
      }
      this.show('ac-admin', adm);
    }
    if (!adm && !$('s-admin').classList.contains('hidden')) this.show('s-admin', false);
    $('cloud-note').textContent = inn ? 'Logged in as ' + Account.user.toUpperCase() + '. Progress saves to your account.' : Cloud.ref ? 'Progress syncs to your Claude account.' : 'Progress saves in this browser. Log in to keep it on any device.';
  },
  // ---------- admin panel ----------
  openAdmin() {
    $('ad-msg').textContent = '';
    const box = $('ad-guns'); box.innerHTML = '';
    const opts = [['', 'MY BLASTER']].concat(Object.keys(GUNS).map((k) => [k, GUNS[k].name]));
    for (const [k, label] of opts) {
      const bt = el('button', 'chip', label); bt.dataset.gun = k;
      bt.addEventListener('click', () => { Admin.gun = k; AudioSys.play('click'); this.refreshAdmin(); });
      box.appendChild(bt);
    }
    this.show('s-admin', true);
    this.refreshAdmin();
  },
  refreshAdmin() {
    if ($('s-admin').classList.contains('hidden')) return;
    $('ad-who').textContent = 'Logged in as ' + Account.user.toUpperCase() + ' · ' + fmt(save.mm) + ' Mist Money';
    document.querySelectorAll('[data-adcheat]').forEach((bt) => bt.classList.toggle('active', !!Admin[bt.dataset.adcheat]));
    document.querySelectorAll('#ad-guns .chip').forEach((bt) => bt.classList.toggle('active', bt.dataset.gun === Admin.gun));
    $('ad-paused').classList.toggle('hidden', Admin.cheats());
  },
  adminMsg(t) { const m = $('ad-msg'); m.style.color = '#a7f3d0'; m.textContent = t; this.refreshAdmin(); },
  // ---------- party ----------
  openParty() {
    if (!Net.available()) { this.toast('PARTY', 'Multiplayer works on the Misty 5 website'); return; }
    this.show('s-party', true);
    this.refreshParty();
  },
  refreshParty() {
    const inP = Net.inParty();
    const pb = $('btn-party');
    if (!pb) return;
    this.show('btn-party', Net.available());
    this.show('btn-share-game', SITE);
    pb.firstElementChild.textContent = inP ? 'PARTY · ' + Net.code + ' · ' + Net.count() + ' PLAYER' + (Net.count() === 1 ? '' : 'S') : 'PLAY WITH FRIENDS';
    const need = SETTINGS.onlineRaceMinPlayers, n = Net.count();
    $('btn-play').firstElementChild.textContent = inP && !Net.isHost ? 'WAITING…' : inP && Game.mode === 'race' && n < need ? 'RACERS ' + n + '/' + need : 'DROP IN';
    if ($('s-party').classList.contains('hidden')) return;
    $('pt-name').textContent = Net.name();
    this.show('pt-out', !inP); this.show('pt-in', inP);
    if (!inP) return;
    $('pt-codev').textContent = Net.code;
    const list = $('pt-members'); list.innerHTML = '';
    const rows = [{ name: Net.displayName() + ' (you)', lead: Net.isHost, admin: Account.isAdmin() }].concat([...Net.peers.values()].map((p) => ({ name: p.name, lead: p.host, admin: !!p.admin })));
    for (const m of rows) { const row = el('div', 'pt-mem' + (m.admin ? ' admin' : '')); row.appendChild(el('span', null, m.name)); row.appendChild(el('span', m.lead ? 'lead' : '', m.lead ? 'LEADER' : '')); list.appendChild(row); }
    $('pt-status').textContent = Game.mode === 'race' && n < need ? 'ONLINE RACE: ' + n + '/' + need + ' players. You need ' + need + ' in the party to race online (' + fmt(SETTINGS.onlineRaceReward) + ' Mist Money per race).'
      : Net.peers.size === 0 ? 'Waiting for friends… Tell them the code! It can take a few seconds to connect.'
      : Game.mode === 'race' ? 'ONLINE RACE ready with ' + n + ' players! ' + (Net.isHost ? 'Press DROP IN to start the race.' : 'Waiting for the leader to start the race.')
      : Net.isHost ? 'You are the leader: pick the map and mode, then press DROP IN to start everyone at once.' : 'Waiting for the leader to drop in.';
  },
  refreshLobbyChoices() {
    document.querySelectorAll('.mode').forEach((x) => x.classList.toggle('active', x.dataset.mode === Game.mode));
    document.querySelectorAll('#weather .chip').forEach((x) => x.classList.toggle('active', x.dataset.w === Game.weather));
    this.refreshMaps(); this.refreshRecords(); this.refreshParty();
  },
  share() {
    const r = this.lastResult; if (!r) return;
    const msg = r.mode === 'race'
      ? 'I got ' + ordinal(r.place).toLowerCase() + ' place' + (r.raceTime ? ' in ' + clockMs(r.raceTime) : '') + ' in a MISTY 5 snowmobile race' + (r.online ? ' against my friends' : '') + '. Can you beat it? 🏁'
      : r.mode === 'battle'
      ? 'I got ' + r.elims + ' knockout' + (r.elims === 1 ? '' : 's') + (r.won ? ' and WON' : '') + ' in a MISTY 5 ski battle. Can you beat it? 🏔️'
      : r.mode === 'trick'
      ? 'I scored ' + (r.best3 || 0).toFixed(1) + ' with my best 3 tricks' + (r.won ? ' and WON' : '') + ' in a MISTY 5 trick battle' + (r.bestTrick ? ', including a ' + r.bestTrick : '') + '. Can you beat it? 🏔️'
      : 'I skied ' + fmt(r.dist) + ' m in MISTY 5' + (r.bestTrick ? ' and landed a ' + r.bestTrick : '') + (r.mode === 'yeti' ? ' before the Yeti got me' : '') + '. Can you beat it? 🏔️';
    const url = SITE ? siteURL() : '';
    const full = url ? msg + ' ' + url : msg;
    const done = () => { $('r-share').firstElementChild.textContent = 'COPIED!'; setTimeout(() => { $('r-share').firstElementChild.textContent = SITE && navigator.share ? 'SHARE' : 'COPY BRAG'; }, 1600); };
    if (SITE && navigator.share) { navigator.share({ title: 'MISTY 5', text: msg, url }).catch(() => {}); return; }
    try { navigator.clipboard.writeText(full).then(done, () => this.toast('BRAG', full)); } catch (e) { this.toast('BRAG', full); }
  },
};

// ---------- input ----------
const Input = {
  keys: {}, touch: { x: 0, y: 0, jump: false, grab: false, fire: false, cork: false, id: null, ox: 0, oy: 0, left: false, right: false, gas: false, brake: false, item: false, hop: false }, padPrevStart: false, padActive: false, mouseFire: false,
  init() {
    const block = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
    window.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT') return;
      if (block.includes(e.code)) e.preventDefault();
      if (e.repeat) { this.keys[e.code] = true; return; }
      this.keys[e.code] = true;
      AudioSys.init();
      Game.onKey(e.code);
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; });
    const zone = $('t-zone'), stick = $('t-stick'), knob = $('t-knob'), T = this.touch;
    zone.addEventListener('pointerdown', (e) => {
      if (T.id !== null) return;
      T.id = e.pointerId; T.ox = e.clientX; T.oy = e.clientY;
      const r = zone.getBoundingClientRect();
      stick.style.left = (e.clientX - r.left) + 'px'; stick.style.top = (e.clientY - r.top) + 'px';
      stick.classList.add('on'); knob.style.transform = 'translate(0,0)';
      try { zone.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      AudioSys.init();
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== T.id) return;
      let dx = e.clientX - T.ox, dy = e.clientY - T.oy;
      const l = Math.hypot(dx, dy), R = 56;
      if (l > R) { dx *= R / l; dy *= R / l; }
      T.x = dx / R; T.y = dy / R;
      knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    });
    const end = (e) => { if (e.pointerId !== T.id) return; T.id = null; T.x = T.y = 0; stick.classList.remove('on'); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    const gl = $('gl');
    gl.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) this.mouseFire = true; });
    window.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') this.mouseFire = false; });
    for (const [id, key] of [['t-jump', 'jump'], ['t-grab', 'grab'], ['t-fire', 'fire'], ['t-cork', 'cork'], ['t-left', 'left'], ['t-right', 'right'], ['t-gas', 'gas'], ['t-brake', 'brake'], ['t-item', 'item'], ['t-hop', 'hop']]) {
      const b = $(id);
      const on = (e) => { e.preventDefault(); T[key] = true; b.classList.add('on'); AudioSys.init(); };
      const off = () => { T[key] = false; b.classList.remove('on'); };
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
    }
  },
  override: null,
  read(inp) {
    // an override (tests, autopilots) is the whole input: anything it leaves out is let go
    if (this.override) { Object.assign(inp, INPUT_NONE, this.override); return; }
    const k = this.keys, shred = save.settings.keys !== 'classic';
    // SHREDSAUCE keys: arrows move, A S D F Z X C V B grab (left / right hand), E R tweak, N butter, Q cork.
    // CLASSIC keys: arrows or WASD move, SHIFT or F grab (the direction picks the grab), C or Q cork.
    let x = (k.ArrowRight || (!shred && k.KeyD) ? 1 : 0) - (k.ArrowLeft || (!shred && k.KeyA) ? 1 : 0);
    let y = (k.ArrowDown || (!shred && k.KeyS) ? 1 : 0) - (k.ArrowUp || (!shred && k.KeyW) ? 1 : 0);
    let grabKey = null, grabHand = 1;
    if (shred) for (const [code, t, h] of SHRED_GRABS) if (k[code]) { grabKey = t; grabHand = h; break; }
    let jump = !!k.Space, grab = !!(grabKey || k.ShiftLeft || k.ShiftRight || (!shred && (k.KeyF || k.KeyJ || k.KeyK)));
    const tweak = grabKey && (k.KeyE || k.KeyR) ? 1 : 0;
    let cork = !!(k.KeyQ || (!shred && k.KeyC)), butter = !!k.KeyN;
    let fire = !!((k.KeyE && !tweak) || (!shred && k.KeyX) || k.KeyL || this.mouseFire);
    const T = this.touch;
    if (T.id !== null) { if (Math.abs(T.x) > 0.18) x = clamp(T.x * 1.25, -1, 1); if (Math.abs(T.y) > 0.3) y = clamp(T.y * 1.25, -1, 1); }
    jump = jump || T.jump || T.hop; grab = grab || T.grab; fire = fire || T.fire || T.item; cork = cork || T.cork;
    // on a phone the GRAB button butters on the snow and presses on rails (it grabs in the air)
    if (T.grab) butter = true;
    // race buttons: steer, gas and brake
    if (T.left || T.right) x = (T.right ? 1 : 0) - (T.left ? 1 : 0);
    if (T.brake) y = 1; else if (T.gas) y = -1;
    let pad = null;
    if (this.padOk !== false && navigator.getGamepads) {
      try { const pads = navigator.getGamepads(); pad = pads ? Array.from(pads).find((p) => p && p.connected) : null; this.padOk = true; }
      catch (e) { this.padOk = false; }
    }
    if (pad) {
      const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
      if (Math.abs(ax) > 0.22) x = ax;
      if (Math.abs(ay) > 0.35) y = ay;
      const b = (i) => pad.buttons[i] && pad.buttons[i].pressed;
      if (b(14)) x = -1; if (b(15)) x = 1; if (b(12)) y = -1; if (b(13)) y = 1;
      jump = jump || b(0); grab = grab || b(2) || b(1) || b(5); fire = fire || b(3) || b(6) || b(7); cork = cork || b(4);
      if (b(2) || b(1) || b(5) || b(10) || b(11)) butter = true;
      const st = b(9);
      if (st && !this.padPrevStart) Game.onKey('PadStart');
      this.padPrevStart = st;
    }
    inp.x = x; inp.y = y; inp.jump = jump; inp.grab = grab; inp.fire = fire; inp.cork = cork;
    inp.grabKey = grabKey; inp.grabHand = grabHand; inp.tweak = tweak; inp.butter = butter;
  },
};
