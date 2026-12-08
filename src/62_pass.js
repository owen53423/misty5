// ============================================================
//  Battle Pass: buy it with Mist Money, earn XP every run,
//  unlock 20 tiers of exclusive skins and Mist Money.
//  Price and XP per tier are in game-settings.js.
// ============================================================
const PASS = {
  season: 1,
  name: 'SEASON 1 · WINTER MIST',
  // one reward per tier: an item id from game-items.js (pass: true items), or Mist Money
  tiers: [
    { item: 'o_scout' }, { item: 'h_season' }, { item: 't_blizzard' }, { item: 'b_icicle' }, { mm: 2500 },
    { item: 's_season' }, { item: 'b_frostgun' }, { item: 'o_frostknight' }, { mm: 2000 }, { mm: 5000 },
    { item: 't_northern' }, { item: 'b_glacier' }, { item: 'h_icecrown' }, { mm: 3000 }, { mm: 5000 },
    { item: 'b_aurora' }, { mm: 3000 }, { item: 'b_avalanche' }, { mm: 5000 }, { item: 'o_champion' },
  ],
};
const PassSys = {
  data() {
    if (!save.pass || save.pass.season !== PASS.season) save.pass = { season: PASS.season, owned: false, xp: 0, claimed: [] };
    return save.pass;
  },
  perTier() { return Math.max(1, SETTINGS.battlePassXpPerTier); },
  tier() { return Math.min(PASS.tiers.length, Math.floor(this.data().xp / this.perTier())); },
  // XP from one run: distance, tricks, orbs, balloons, the Yeti, Misty 5s, Mist Tokens
  runXp(r) {
    return Math.round((r.raceXp ? r.dist * 0.25 : r.dist) + r.score / 20 + r.orbs * 3 + (r.balloons || 0) * 10 + (r.stuns || 0) * 60 + (r.elims || 0) * 150 + (r.boxes || 0) * 20 + r.misty5 * 500 + (r.tokens || 0) * 5000 + r.checkpoints * 100 + (r.raceXp || 0));
  },
  // add XP; returns what happened so the results screen can show it
  addXp(xp, challengesDone) {
    const d = this.data();
    const before = this.tier();
    d.xp += xp + (challengesDone || 0) * 300;
    const after = this.tier();
    const rewards = d.owned ? this.claimAll() : [];
    // past the last tier, every extra tier of XP pays bonus Mist Money
    const bt = this.bonusTiers(), fresh = d.owned ? bt - (d.bonus || 0) : 0;
    if (fresh > 0) {
      const mm = fresh * SETTINGS.bonusTierMistMoney;
      save.mm += mm; save.lifetimeMM += mm; d.bonus = bt;
      rewards.push({ tier: 'BONUS', text: fresh + ' bonus tier' + (fresh > 1 ? 's' : '') + ' · ' + fmt(mm) + ' Mist Money' });
    }
    return { xp: xp + (challengesDone || 0) * 300, before, after, rewards };
  },
  bonusTiers() { const d = this.data(), maxXp = PASS.tiers.length * this.perTier(); return Math.max(0, Math.floor((d.xp - maxXp) / this.perTier())); },
  // grant every reached tier that hasn't been given yet (only with the pass)
  claimAll() {
    const d = this.data(), out = [];
    if (!d.owned) return out;
    const reached = this.tier();
    for (let t = 1; t <= reached; t++) {
      if (d.claimed.includes(t)) continue;
      d.claimed.push(t);
      const rw = PASS.tiers[t - 1];
      if (rw.item && ITEM[rw.item]) { if (!save.owned.includes(rw.item)) save.owned.push(rw.item); out.push({ tier: t, text: ITEM[rw.item].name }); }
      else if (rw.mm) { save.mm += rw.mm; save.lifetimeMM += rw.mm; out.push({ tier: t, text: fmt(rw.mm) + ' Mist Money' }); }
    }
    return out;
  },
  buy() {
    const d = this.data();
    if (d.owned) return { ok: false, why: 'owned' };
    const price = SETTINGS.battlePassPrice;
    if (save.mm < price) return { ok: false, why: 'money', need: price - save.mm };
    save.mm -= price;
    d.owned = true;
    const rewards = this.claimAll();
    persist();
    return { ok: true, rewards };
  },
};
