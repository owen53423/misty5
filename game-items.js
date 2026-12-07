// ============================================================
//  MISTY 5 · ITEM SHOP CATALOGUE
//  Every outfit, pair of skis, trail and hat in the game.
//  To add a skin: copy a line, give it a NEW id and name, change
//  the colours, then "Commit changes". It shows up in the shop
//  rotation automatically (the in-game shop draws its picture).
//
//  Fields
//    id      unique, starts with o_ (outfit) s_ (skis) t_ (trail) h_ (hat)
//    type    'outfit' | 'skis' | 'trail' | 'hat'
//    rarity  'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic'
//    def     true = every new player owns it (the free starter items)
//    holiday true = only in the December "Winter Mist" section
//
//  Outfit look:  jacket, pants, gloves, helmet, lens, gaiter, boots = colours
//    jacketPat / pantsPat / helmetPat (pattern), pat2 / pat3 (pattern colours)
//    patterns: dots stripes diag zigzag crystal camo icing belly flames
//              circuit gradient galaxy fur gold iridescent
//    glow: true  makes patterns glow · metal: true  shiny jacket
//    mirror: true  mirrored goggles · helmetMetal: true  shiny helmet
//    extras: backpack gumdrops beak tail horns marshmallows antenna cape
//    cape: colour of the cape
//  Skis look:   base colour, pat, c1, c2 (pattern colours), glow: true, metal: true
//    patterns: stripe wood checker diag bolt flames ribbon rainbow galaxy gold iridescent
//  Trail look:  kind + colors list
//    kinds: none sparkle hearts snowflakes bubbles confetti fire lightning rainbow stars gold mist
//  Hat look:    kind (+ c1 c2 c3 colours for some)
//    kinds: none beanie party santa cat antlers propeller viking bunny shark crown halo mistcrown
// ============================================================

// Base prices by rarity. Final price = rarity price x type multiplier, rounded to 50.
const RARITY = {
  common:    { name: 'COMMON',    price: 300,  order: 0 },
  uncommon:  { name: 'UNCOMMON',  price: 600,  order: 1 },
  rare:      { name: 'RARE',      price: 1000, order: 2 },
  epic:      { name: 'EPIC',      price: 1500, order: 3 },
  legendary: { name: 'LEGENDARY', price: 2200, order: 4 },
  mythic:    { name: 'MISTY',     price: 3000, order: 5 },
};
const TYPE_LABEL = { outfit: 'OUTFIT', skis: 'SKIS', trail: 'TRAIL', hat: 'HAT' };
const TYPE_MULT = { outfit: 1, skis: 0.6, trail: 0.7, hat: 0.5 };

function itemPrice(it) { return Math.round((RARITY[it.rarity].price * TYPE_MULT[it.type]) / 50) * 50; }

const ITEMS = [
  // ---------- OUTFITS ----------
  { id: 'o_rookie', type: 'outfit', name: 'Rookie', rarity: 'common', def: true, desc: 'Fresh off the bunny hill and ready to send it.',
    look: { jacket: '#2f6fe4', pants: '#272c37', gloves: '#1d2129', helmet: '#f1f3f6', lens: '#ff8a3d', gaiter: '#1d2129', boots: '#e5e7eb' } },
  { id: 'o_snowday', type: 'outfit', name: 'Snow Day', rarity: 'common', desc: 'School is cancelled. The mountain is open.',
    look: { jacket: '#e23b3b', pants: '#1f2430', gloves: '#f8fafc', helmet: '#e23b3b', lens: '#ffd84d', gaiter: '#f8fafc', boots: '#1f2430' } },
  { id: 'o_mintchip', type: 'outfit', name: 'Mint Chip', rarity: 'common', desc: 'Cool, fresh, extra chocolate chips.',
    look: { jacket: '#9ff2d0', jacketPat: 'dots', pat2: '#5a3a24', pants: '#6b4a32', gloves: '#5a3a24', helmet: '#f6efe2', lens: '#7a4cff', gaiter: '#9ff2d0', boots: '#5a3a24' } },
  { id: 'o_retro', type: 'outfit', name: "Retro '86", rarity: 'uncommon', desc: 'Neon one-piece energy straight out of the 80s.',
    look: { jacket: '#ff3fa4', jacketPat: 'zigzag', pat2: '#22e3e3', pants: '#22e3e3', gloves: '#ffe14d', helmet: '#ffe14d', lens: '#ff3fa4', gaiter: '#ffe14d', boots: '#ffffff' } },
  { id: 'o_nightshift', type: 'outfit', name: 'Night Shift', rarity: 'uncommon', desc: 'Reflective stripes for the last chair of the day.',
    look: { jacket: '#14161c', jacketPat: 'stripes', pat2: '#c9d1dc', pants: '#14161c', pantsPat: 'stripes', gloves: '#c9d1dc', helmet: '#14161c', lens: '#55e0ff', gaiter: '#c9d1dc', boots: '#14161c' } },
  { id: 'o_candycane', type: 'outfit', name: 'Candy Cane', rarity: 'uncommon', holiday: true, desc: 'Peppermint swirl. Limited Winter Mist drop.',
    look: { jacket: '#ffffff', jacketPat: 'diag', pat2: '#e11d48', pants: '#e11d48', gloves: '#ffffff', helmet: '#ffffff', lens: '#22c55e', gaiter: '#e11d48', boots: '#ffffff' } },
  { id: 'o_glacier', type: 'outfit', name: 'Glacier', rarity: 'rare', desc: 'Carved from the oldest ice on the mountain.',
    look: { jacket: '#dff4ff', jacketPat: 'crystal', pat2: '#5cc8ff', pants: '#9fdcff', gloves: '#5cc8ff', helmet: '#c7d2e0', helmetMetal: true, lens: '#2f9bff', mirror: true, gaiter: '#dff4ff', boots: '#5cc8ff' } },
  { id: 'o_camo', type: 'outfit', name: 'Snow Patrol', rarity: 'rare', desc: 'Blend into the storm. Pack included.',
    look: { jacket: '#e8edf3', jacketPat: 'camo', pat2: '#8d99aa', pat3: '#4f5b6e', pants: '#e8edf3', pantsPat: 'camo', gloves: '#4f5b6e', helmet: '#4f5b6e', lens: '#ffb347', gaiter: '#8d99aa', boots: '#4f5b6e', extras: ['backpack'] } },
  { id: 'o_gingerbread', type: 'outfit', name: 'Gingerbread', rarity: 'rare', holiday: true, desc: 'Run, run, as fast as you can.',
    look: { jacket: '#b36a35', jacketPat: 'icing', pat2: '#fff7ed', pants: '#a15f2f', pantsPat: 'icing', gloves: '#fff7ed', helmet: '#b36a35', lens: '#ff4d6d', gaiter: '#fff7ed', boots: '#7c4a22', extras: ['gumdrops'] } },
  { id: 'o_cocoa', type: 'outfit', name: 'Hot Cocoa', rarity: 'rare', desc: 'Topped with extra marshmallows.',
    look: { jacket: '#6b3e26', pants: '#4a2a19', gloves: '#f5f0e8', helmet: '#f5f0e8', lens: '#ffb3c7', gaiter: '#f5f0e8', boots: '#4a2a19', extras: ['marshmallows'] } },
  { id: 'o_penguin', type: 'outfit', name: 'Penguin Pal', rarity: 'epic', desc: 'Built for the cold. Waddles at 120 km/h.',
    look: { jacket: '#151820', jacketPat: 'belly', pat2: '#f8fafc', pants: '#151820', gloves: '#151820', helmet: '#151820', lens: '#ffd23f', gaiter: '#151820', boots: '#ffb020', extras: ['beak', 'tail'] } },
  { id: 'o_fire', type: 'outfit', name: 'Firestarter', rarity: 'epic', desc: 'Melts the snow wherever it lands.',
    look: { jacket: '#1a1012', jacketPat: 'flames', pat2: '#ff7a1a', pat3: '#ffd23f', pants: '#1a1012', pantsPat: 'flames', gloves: '#ff4a1a', helmet: '#ff4a1a', lens: '#ffd23f', gaiter: '#1a1012', boots: '#ff4a1a', glow: true } },
  { id: 'o_cyber', type: 'outfit', name: 'Cyber Mist', rarity: 'epic', desc: 'Glowing circuits wired straight into the mist.',
    look: { jacket: '#0d1220', jacketPat: 'circuit', pat2: '#2ff5e1', pants: '#0d1220', pantsPat: 'circuit', gloves: '#2ff5e1', helmet: '#0d1220', lens: '#2ff5e1', gaiter: '#2ff5e1', boots: '#0d1220', glow: true, extras: ['antenna'] } },
  { id: 'o_racer', type: 'outfit', name: 'Neon Racer', rarity: 'epic', desc: 'Aerodynamic speed suit. Tuck and go.',
    look: { jacket: '#c6ff1a', jacketPat: 'gradient', pat2: '#00d5ff', pants: '#00d5ff', pantsPat: 'gradient', pat3: '#c6ff1a', gloves: '#111827', helmet: '#c6ff1a', lens: '#ff2fd0', mirror: true, gaiter: '#111827', boots: '#111827' } },
  { id: 'o_galaxy', type: 'outfit', name: 'Galaxy Drifter', rarity: 'legendary', desc: 'Skied here from three galaxies away.',
    look: { jacket: '#1b0f3a', jacketPat: 'galaxy', pants: '#1b0f3a', pantsPat: 'galaxy', gloves: '#7c3aed', helmet: '#2a1660', helmetPat: 'galaxy', lens: '#ffd700', mirror: true, gaiter: '#120a28', boots: '#7c3aed', glow: true } },
  { id: 'o_yetijr', type: 'outfit', name: 'Yeti Jr.', rarity: 'legendary', desc: "If you can't beat the Yeti, join the Yeti.",
    look: { jacket: '#eef6ff', jacketPat: 'fur', pants: '#eef6ff', pantsPat: 'fur', gloves: '#9ec9ef', helmet: '#eef6ff', helmetPat: 'fur', lens: '#6dd3ff', gaiter: '#9ec9ef', boots: '#9ec9ef', extras: ['horns'] } },
  { id: 'o_gold', type: 'outfit', name: 'Golden Legend', rarity: 'legendary', desc: 'Solid gold from helmet to boots. Cape included.',
    look: { jacket: '#ffcc33', jacketPat: 'gold', pants: '#1a1a1a', gloves: '#ffcc33', helmet: '#ffcc33', helmetMetal: true, lens: '#1a1a1a', mirror: true, gaiter: '#1a1a1a', boots: '#ffcc33', metal: true, extras: ['cape'] } },
  { id: 'o_misty', type: 'outfit', name: 'Misty Legend', rarity: 'mythic', desc: 'The skin of whoever landed the first Misty 5. Shimmers with mist.',
    look: { jacket: '#7ff0e6', jacketPat: 'iridescent', pants: '#3b2a6b', pantsPat: 'iridescent', gloves: '#e0fbff', helmet: '#e0fbff', helmetMetal: true, lens: '#ff6ad5', mirror: true, gaiter: '#3b2a6b', boots: '#e0fbff', glow: true, extras: ['cape'], cape: '#7ff0e6' } },
  // ---------- SKIS ----------
  { id: 's_classic', type: 'skis', name: 'Classic', rarity: 'common', def: true, desc: 'Reliable twin tips.', look: { base: '#e8eaed', pat: 'stripe', c1: '#2f6fe4', c2: '#111827' } },
  { id: 's_cherry', type: 'skis', name: 'Cherry Pop', rarity: 'common', desc: 'Bright red, impossible to lose.', look: { base: '#e11d48', pat: 'stripe', c1: '#ffffff', c2: '#111111' } },
  { id: 's_wood', type: 'skis', name: 'Timberline', rarity: 'uncommon', desc: 'Old-school wood core vibes.', look: { base: '#b07a45', pat: 'wood', c1: '#7a4f28' } },
  { id: 's_pixel', type: 'skis', name: '8-Bit', rarity: 'uncommon', desc: 'Retro arcade checkerboard.', look: { base: '#111827', pat: 'checker', c1: '#22d3ee', c2: '#f472b6' } },
  { id: 's_candy', type: 'skis', name: 'Peppermint', rarity: 'uncommon', holiday: true, desc: 'Sweet stripes for the holidays.', look: { base: '#ffffff', pat: 'diag', c1: '#e11d48' } },
  { id: 's_bolt', type: 'skis', name: 'Thunderbolt', rarity: 'rare', desc: 'Strikes twice.', look: { base: '#1e293b', pat: 'bolt', c1: '#facc15' } },
  { id: 's_flame', type: 'skis', name: 'Hot Rod', rarity: 'rare', desc: 'Flames = faster. Everyone knows that.', look: { base: '#111111', pat: 'flames', c1: '#ff7a1a', c2: '#ffd23f' } },
  { id: 's_present', type: 'skis', name: 'Gift Wrap', rarity: 'rare', holiday: true, desc: 'Do not open until the bottom of the mountain.', look: { base: '#16a34a', pat: 'ribbon', c1: '#facc15', c2: '#dc2626' } },
  { id: 's_rainbow', type: 'skis', name: 'Prism', rarity: 'epic', desc: 'Every colour at once.', look: { base: '#ffffff', pat: 'rainbow' } },
  { id: 's_galaxy', type: 'skis', name: 'Nebula', rarity: 'legendary', desc: 'Swirling deep-space glow.', look: { base: '#1b0f3a', pat: 'galaxy', glow: true } },
  { id: 's_gold', type: 'skis', name: '24 Karat', rarity: 'legendary', desc: 'Pure gold. Probably not great for skiing. Who cares.', look: { base: '#ffcc33', pat: 'gold', metal: true } },
  { id: 's_mist', type: 'skis', name: 'Mistwalkers', rarity: 'mythic', desc: 'Leave the mountain glowing behind you.', look: { base: '#0f172a', pat: 'iridescent', glow: true } },
  // ---------- TRAILS ----------
  { id: 't_none', type: 'trail', name: 'Fresh Powder', rarity: 'common', def: true, desc: 'Just you and the snow spray.', look: { kind: 'none', colors: ['#ffffff'] } },
  { id: 't_sparkle', type: 'trail', name: 'Glitter', rarity: 'uncommon', desc: 'Sparkles everywhere you go.', look: { kind: 'sparkle', colors: ['#ffffff', '#bfe9ff', '#fff3b0'] } },
  { id: 't_hearts', type: 'trail', name: "Crushin' It", rarity: 'uncommon', desc: 'Leave some love on the slopes.', look: { kind: 'hearts', colors: ['#ff4d8d', '#ff8fb8', '#ff2e63'] } },
  { id: 't_snowflake', type: 'trail', name: 'Flurry', rarity: 'uncommon', holiday: true, desc: 'Your own personal snowstorm.', look: { kind: 'snowflakes', colors: ['#e0f2ff', '#93c5fd', '#ffffff'] } },
  { id: 't_bubbles', type: 'trail', name: 'Bubble Pop', rarity: 'rare', desc: 'Pop pop pop pop.', look: { kind: 'bubbles', colors: ['#7dd3fc', '#c4b5fd', '#a7f3d0'] } },
  { id: 't_confetti', type: 'trail', name: 'Party Mode', rarity: 'rare', desc: 'Every run is a celebration.', look: { kind: 'confetti', colors: ['#f43f5e', '#facc15', '#22c55e', '#3b82f6', '#a855f7'] } },
  { id: 't_fire', type: 'trail', name: 'Afterburner', rarity: 'epic', desc: 'Full throttle.', look: { kind: 'fire', colors: ['#ffd23f', '#ff7a1a', '#ff2d1a'] } },
  { id: 't_lightning', type: 'trail', name: 'Voltage', rarity: 'epic', desc: '1.21 gigawatts of shred.', look: { kind: 'lightning', colors: ['#a5f3fc', '#60a5fa', '#ffffff'] } },
  { id: 't_rainbow', type: 'trail', name: 'Double Rainbow', rarity: 'legendary', desc: 'All the way across the mountain.', look: { kind: 'rainbow', colors: ['#ff0000', '#ffa500', '#ffff00', '#00ff66', '#00aaff', '#aa66ff'] } },
  { id: 't_galaxy', type: 'trail', name: 'Stardust', rarity: 'legendary', desc: 'A trail of tiny stars.', look: { kind: 'stars', colors: ['#c4b5fd', '#818cf8', '#f0abfc', '#ffffff'] } },
  { id: 't_gold', type: 'trail', name: 'Gold Rush', rarity: 'legendary', desc: 'Make it rain gold.', look: { kind: 'gold', colors: ['#ffd700', '#ffb300', '#fff2a8'] } },
  { id: 't_mist', type: 'trail', name: 'Misty Wake', rarity: 'mythic', desc: 'The real Misty mist. Rare as it gets.', look: { kind: 'mist', colors: ['#5eead4', '#a855f7', '#f0abfc'] } },
  // ---------- HATS ----------
  { id: 'h_none', type: 'hat', name: 'No Hat', rarity: 'common', def: true, desc: 'Just the helmet.', look: { kind: 'none' } },
  { id: 'h_beanie', type: 'hat', name: 'Pom Beanie', rarity: 'common', desc: 'Classic knit with a big pom.', look: { kind: 'beanie', c1: '#ef4444', c2: '#ffffff' } },
  { id: 'h_party', type: 'hat', name: 'Party Hat', rarity: 'uncommon', desc: "It's always someone's birthday.", look: { kind: 'party', c1: '#a855f7', c2: '#facc15' } },
  { id: 'h_santa', type: 'hat', name: 'Santa Hat', rarity: 'uncommon', holiday: true, desc: 'Ho ho ho-ly air.', look: { kind: 'santa' } },
  { id: 'h_cat', type: 'hat', name: 'Cat Ears', rarity: 'uncommon', desc: 'Purr-fect landings only.', look: { kind: 'cat', c1: '#1f2937', c2: '#f9a8d4' } },
  { id: 'h_antlers', type: 'hat', name: 'Reindeer Antlers', rarity: 'rare', holiday: true, desc: 'Lead the sleigh.', look: { kind: 'antlers' } },
  { id: 'h_propeller', type: 'hat', name: 'Propeller Cap', rarity: 'rare', desc: 'Spins faster the faster you go.', look: { kind: 'propeller', c1: '#3b82f6', c2: '#facc15', c3: '#ef4444' } },
  { id: 'h_viking', type: 'hat', name: 'Viking Horns', rarity: 'rare', desc: 'Raid the terrain park.', look: { kind: 'viking' } },
  { id: 'h_bunny', type: 'hat', name: 'Bunny Ears', rarity: 'rare', desc: 'Hop to it.', look: { kind: 'bunny', c1: '#ffffff', c2: '#fbcfe8' } },
  { id: 'h_shark', type: 'hat', name: 'Shark Fin', rarity: 'epic', desc: 'Cut through powder like water.', look: { kind: 'shark', c1: '#64748b' } },
  { id: 'h_crown', type: 'hat', name: 'Royal Crown', rarity: 'legendary', desc: 'Ruler of the mountain.', look: { kind: 'crown' } },
  { id: 'h_halo', type: 'hat', name: 'Halo', rarity: 'legendary', desc: 'Angelic landings.', look: { kind: 'halo' } },
  { id: 'h_mist', type: 'hat', name: 'Mist Crown', rarity: 'mythic', desc: 'Floating crystal crown of the Misty legends.', look: { kind: 'mistcrown' } },
];
