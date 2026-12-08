// ============================================================
//  Admin: extra powers for the accounts listed in ADMINS
//  (game-settings.js). They only change your own game; in party
//  battles the cheats switch off so fights stay fair.
// ============================================================
const Admin = {
  speed: false, moon: false, inf: false, gun: '',
  on() { return Account.isAdmin(); },
  cheats() { return this.on() && !(Net.inParty() && (Game.mode === 'battle' || Game.mode === 'race')); },
  speedMul() { return this.speed && this.cheats() ? 1.6 : 1; },
  gravMul() { return this.moon && this.cheats() ? 0.4 : 1; },
  infAmmo() { return this.inf && this.cheats(); },
  startGun() { return this.gun && GUNS[this.gun] && this.cheats() ? this.gun : ''; },
  addMoney(n) {
    if (!this.on()) return false;
    save.mm += n; persist(); UI.refreshAll();
    return true;
  },
  unlockAll() {
    if (!this.on()) return 0;
    let n = 0;
    for (const it of ITEMS) if (!save.owned.includes(it.id)) { save.owned.push(it.id); n++; }
    persist(); UI.refreshAll();
    return n;
  },
  maxPass() {
    if (!this.on()) return false;
    const d = PassSys.data();
    d.owned = true;
    d.xp = Math.max(d.xp, PASS.tiers.length * PassSys.perTier());
    PassSys.claimAll();
    persist(); UI.refreshAll();
    return true;
  },
};
