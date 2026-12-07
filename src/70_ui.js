// ============================================================
//  UI: lobby, locker, item shop, challenges, HUD, input
// ============================================================
const $ = (id) => document.getElementById(id);
const SITE = !!window.MISTY_SITE;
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
    this.ok = true;
  },
  setup(it, angle) {
    const rig = this.rig;
    const eq = Object.assign({}, DEFAULT_EQUIP);
    if (it.type === 'outfit') eq.outfit = it.id;
    if (it.type === 'hat') { eq.hat = it.id; eq.outfit = save.equip.outfit; }
    if (it.type === 'skis') eq.skis = it.id;
    rig.root.visible = it.type !== 'skis';
    this.skiShow.visible = it.type === 'skis';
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
      document.querySelectorAll('.mode').forEach((x) => x.classList.toggle('active', x === b));
      Game.mode = b.dataset.mode; this.refreshRecords();
    }));
    document.querySelectorAll('#weather .chip').forEach((b) => b.addEventListener('click', () => {
      AudioSys.init(); AudioSys.play('click');
      document.querySelectorAll('#weather .chip').forEach((x) => x.classList.toggle('active', x === b));
      Game.weather = b.dataset.w;
      if (Game.weather !== 'random') applyPreset(PRESETS[Game.weather]);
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
    this.bindSettings();
    Input.init();
    if (SITE) this.initSite();
  },
  initSite() {
    const logo = document.querySelector('#s-lobby .logo');
    if (logo) { logo.style.cursor = 'pointer'; logo.title = 'Misty 5 home'; logo.addEventListener('click', () => { location.href = '../'; }); }
    this.show('row-site', true);
    const fs = $('btn-fs');
    if (document.fullscreenEnabled) {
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
  setTab(t) {
    if (t === 'shop') { this.openShop(); return; }
    this.show('s-shop', false);
    this.tab = t;
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    for (const p of ['play', 'locker', 'challenges']) this.show('tab-' + p, p === t);
    if (t === 'locker') this.buildLocker();
    if (t === 'challenges') this.buildChallenges();
    Game.lobbyView = t;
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
    $('play-hint').textContent = isTouch ? 'TAP TO DROP IN' : 'PRESS ENTER TO DROP IN';
  },
  refreshRecords() {
    const best = Game.mode === 'free' ? save.best.free : save.best.yeti;
    $('rec-dist').textContent = fmt(best) + ' M';
    $('rec-score').textContent = fmt(save.best.score);
    $('rec-m5').textContent = fmt(save.stats.misty5);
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
        this.buildLocker(); this.refreshAll();
      });
      g.appendChild(c);
    }
    const lockedCount = ITEMS.filter((i) => i.type === cat && !save.owned.includes(i.id)).length;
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
    pr.appendChild(el('i', 'mm-ico')); pr.appendChild(document.createTextNode(owned ? 'OWNED' : fmt(price)));
    const b = $('modal-buy');
    const equipped = save.equip[it.type] === it.id;
    b.firstElementChild.textContent = owned ? (equipped ? 'EQUIPPED' : 'EQUIP') : 'PURCHASE';
    b.disabled = owned && equipped;
    $('modal-note').textContent = !owned && save.mm < price ? 'Need ' + fmt(price - save.mm) + ' more Mist Money. Ski, trick and grab orbs to earn it!' : '';
  },
  closeModal() {
    Preview.stopLive();
    document.querySelectorAll('.trail-prev').forEach((x) => x.remove());
    this.show('modal', false);
    this.modalItem = null;
    if (this.tab === 'shop') this.openShop();
  },
  buy() {
    const it = this.modalItem; if (!it) return;
    if (save.owned.includes(it.id)) {
      save.equip[it.type] = it.id; persist(); applyEquip(player.rig, save.equip);
      AudioSys.play('click'); this.updateModal(); this.toast('EQUIPPED', it.name);
      return;
    }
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
    for (const ms of MILESTONES) m.appendChild(this.chRow(ms.text, milestoneValue(ms), ms.target, ms.reward, !!save.milestones[ms.id]));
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
    $('set-close').addEventListener('click', () => { AudioSys.play('click'); this.show('s-settings', false); });
  },
  syncSettings() {
    const st = save.settings;
    document.querySelectorAll('#set-quality button').forEach((b) => b.classList.toggle('active', b.dataset.q === st.quality));
    document.querySelectorAll('#set-shake button').forEach((b) => b.classList.toggle('active', (b.dataset.v === '1') === st.shake));
    document.querySelectorAll('#set-fps button').forEach((b) => b.classList.toggle('active', (b.dataset.v === '1') === st.fps));
    $('set-music').value = st.music; $('set-sfx').value = st.sfx;
    this.show('h-fps', st.fps);
    $('cloud-note').textContent = Cloud.ref ? 'Progress syncs to your Claude account.' : 'Progress saves in this browser.';
  },
  openSettings() { this.syncSettings(); this.show('s-settings', true); },
  // ---------- HUD ----------
  showHUD(on) {
    this.show('hud', on);
    this.show('touch', on && isTouch);
    if (on) { $('h-popups').innerHTML = ''; $('h-center').textContent = ''; $('h-hint').style.opacity = isTouch ? 0 : 1; this.show('h-yeti', false); $('h-combo').textContent = ''; }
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
    const zt = zoneTypeOf(Math.floor(sk.s / ZONE_LEN));
    $('h-zonename').textContent = sk.s > 0 ? ZONE_INFO[zt].name : '';
    if (yeti.active) {
      this.show('h-yeti', true);
      const gap = Math.max(0, yeti.gap), f = clamp(1 - gap / 200, 0, 1);
      $('h-yfill').style.width = (f * 100) + '%';
      $('h-yico').style.left = (f * 100) + '%';
      $('h-ytxt').textContent = gap < 25 ? 'IT\'S RIGHT BEHIND YOU!' : 'YETI ' + Math.round(gap) + ' M BEHIND';
    }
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
    this.show('s-results', true);
    $('r-reason').textContent = r.reason;
    $('r-dist').textContent = fmt(r.dist) + ' M';
    const badge = $('r-badge'); badge.innerHTML = '';
    if (r.newBest) badge.appendChild(el('span', 'res-badge', 'NEW PERSONAL BEST'));
    const lines = $('r-lines'); lines.innerHTML = '';
    for (const [label, val, mm] of r.lines) {
      const ln = el('div', 'res-line');
      ln.appendChild(el('span', null, label + (val !== '' ? '  ·  ' + val : '')));
      const right = el('span'); right.appendChild(el('i', 'mm-ico')); right.appendChild(document.createTextNode('+' + fmt(mm)));
      ln.appendChild(right); lines.appendChild(ln);
    }
    const tot = $('r-total');
    let shown = 0;
    const step = () => { shown = Math.min(r.total, shown + Math.max(1, Math.ceil(r.total / 40))); tot.textContent = fmt(shown); if (shown < r.total) requestAnimationFrame(step); };
    tot.textContent = '0'; requestAnimationFrame(step);
    this.lastResult = r;
  },
  share() {
    const r = this.lastResult; if (!r) return;
    const msg = 'I skied ' + fmt(r.dist) + ' m in MISTY 5' + (r.bestTrick ? ' and landed a ' + r.bestTrick : '') + (r.mode === 'yeti' ? ' before the Yeti got me' : '') + '. Can you beat it? 🏔️';
    const url = SITE ? siteURL() : '';
    const full = url ? msg + ' ' + url : msg;
    const done = () => { $('r-share').firstElementChild.textContent = 'COPIED!'; setTimeout(() => { $('r-share').firstElementChild.textContent = SITE && navigator.share ? 'SHARE' : 'COPY BRAG'; }, 1600); };
    if (SITE && navigator.share) { navigator.share({ title: 'MISTY 5', text: msg, url }).catch(() => {}); return; }
    try { navigator.clipboard.writeText(full).then(done, () => this.toast('BRAG', full)); } catch (e) { this.toast('BRAG', full); }
  },
};

// ---------- input ----------
const Input = {
  keys: {}, touch: { x: 0, y: 0, jump: false, grab: false, id: null, ox: 0, oy: 0 }, padPrevStart: false, padActive: false,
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
    for (const [id, key] of [['t-jump', 'jump'], ['t-grab', 'grab']]) {
      const b = $(id);
      const on = (e) => { e.preventDefault(); T[key] = true; b.classList.add('on'); AudioSys.init(); };
      const off = () => { T[key] = false; b.classList.remove('on'); };
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
    }
  },
  override: null,
  read(inp) {
    if (this.override) { Object.assign(inp, this.override); return; }
    const k = this.keys;
    let x = (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA ? 1 : 0);
    let y = (k.ArrowDown || k.KeyS ? 1 : 0) - (k.ArrowUp || k.KeyW ? 1 : 0);
    let jump = !!k.Space, grab = !!(k.ShiftLeft || k.ShiftRight || k.KeyF || k.KeyJ || k.KeyK);
    const T = this.touch;
    if (T.id !== null) { if (Math.abs(T.x) > 0.18) x = clamp(T.x * 1.25, -1, 1); if (Math.abs(T.y) > 0.3) y = clamp(T.y * 1.25, -1, 1); }
    jump = jump || T.jump; grab = grab || T.grab;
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
      jump = jump || b(0); grab = grab || b(2) || b(1) || b(5) || b(7);
      const st = b(9);
      if (st && !this.padPrevStart) Game.onKey('PadStart');
      this.padPrevStart = st;
    }
    inp.x = x; inp.y = y; inp.jump = jump; inp.grab = grab;
  },
};
