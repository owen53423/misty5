// ============================================================
//  MISTY 5 · ITEM SHOP CATALOGUE
//  Every outfit, pair of skis, trail and hat in the game.
//  To add a skin: copy a line, give it a NEW id and name, change
//  the colours, then "Commit changes". It shows up in the shop
//  rotation automatically (the in-game shop draws its picture).
//
//  Fields
//    id      unique, starts with o_ (outfit) s_ (skis) t_ (trail) h_ (hat) b_ (blaster) r_ (ride)
//    type    'outfit' | 'skis' | 'trail' | 'hat' | 'blaster' | 'ride'
//    rarity  'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic' | 'exotic' | 'ultra'
//    def     true = every new player owns it (the free starter items)
//    holiday true = only in the December "Winter Mist" section
//    always  true = always in the Item Shop (rides go in the RIDES section, the rest in THE VAULT)
//    price   an exact price in Mist Money (leave it out and the rarity decides)
//    luxe    true = always in the shop's LUXE section (big-ticket items to save up for)
//    trophy  true = never sold; a trophy in Challenges unlocks it (see MILESTONES in src/60_save.js)
//    exclusive true = never sold; you only get it from a Mist Token
//    pass    true = never sold; it's a Battle Pass reward (see src/62_pass.js)
//    codeOnly true = never sold; a creator code unlocks it (see CREATOR_CODES in game-settings.js)
//
//  Outfit look:  jacket, pants, gloves, helmet, lens, gaiter, boots = colours
//    jacketPat / pantsPat / helmetPat (pattern), pat2 / pat3 (pattern colours)
//    patterns: dots stripes gingham diag zigzag crystal camo icing belly flames
//              circuit gradient galaxy fur gold iridescent diamond rainbow prism
//    glow: true  makes patterns glow · metal: true  shiny jacket
//    mirror: true  mirrored goggles · helmetMetal: true  shiny helmet
//    extras: backpack gumdrops beak tail horns marshmallows antenna cape
//    face: true  no helmet, goggles or neck gaiter: a cartoon face instead (skin, hair = colours)
//    cape: colour of the cape
//  Skis look:   base colour, pat, c1, c2 (pattern colours), glow: true, metal: true
//    patterns: stripe wood checker diag bolt flames ribbon rainbow galaxy gold iridescent
//  Trail look:  kind + colors list
//    kinds: none sparkle hearts snowflakes bubbles confetti fire lightning rainbow stars gold mist
//  Hat look:    kind (+ c1 c2 c3 colours for some)
//    kinds: none beanie party santa cat antlers propeller viking bunny shark crown halo mistcrown
//  Blaster look: style ('pistol' | 'blaster' | 'cannon'), body, accent, glow colours,
//    bolt (colour of the shots), shot ('bolt' | 'snowball' | 'confetti'),
//    optional pat (gold galaxy iridescent ...) and metal: true
//    gun: which gun you START with (see GUNS below). Leave it out for a pistol.
//  Ride look:   kind ('skis' | 'snowmobile' | 'sled' | 'tube' | 'snowboard') + colours:
//    body, accent, seat, stripe (snowmobile) · body, rail, rope (sled) · body, handle (tube)
//    base, pat, c1, c2 (snowboard, same patterns as skis). How each kind handles: RIDES below.
//    turbo: true = racing spoiler and glowing twin exhausts (snowmobile)
//  Ride stats (optional): stats: { engine: 2, speed: 1.4 } multiplies that ride's RIDES numbers,
//    so this one ride is better than the normal kind (2 = twice as much)
// ============================================================

// Base prices by rarity. Final price = rarity price x type multiplier, rounded to 50.
const RARITY = {
  common:    { name: 'COMMON',    price: 300,  order: 0 },
  uncommon:  { name: 'UNCOMMON',  price: 600,  order: 1 },
  rare:      { name: 'RARE',      price: 1000, order: 2 },
  epic:      { name: 'EPIC',      price: 1500, order: 3 },
  legendary: { name: 'LEGENDARY', price: 2200, order: 4 },
  mythic:    { name: 'MISTY',     price: 3000, order: 5 },
  exotic:    { name: 'EXOTIC',    price: 50000, order: 6 },
  ultra:     { name: 'ULTRA RARE', price: 1000000, order: 7 },
};
const TYPE_LABEL = { outfit: 'OUTFIT', skis: 'SKIS', trail: 'TRAIL', hat: 'HAT', blaster: 'BLASTER', ride: 'RIDE' };
const TYPE_MULT = { outfit: 1, skis: 0.6, trail: 0.7, hat: 0.5, blaster: 0.8, ride: 4 };

function itemPrice(it) {
  if (typeof it.price === 'number') return it.price;
  return Math.round((RARITY[it.rarity].price * TYPE_MULT[it.type]) / 50) * 50;
}

// Rides: how each kind handles. 1 = the same as skis.
//   speed = top speed · engine = push forward, so it keeps going on flat snow
//   turn = steering · grip = carving (low = slides around) · jump = jump height
//   spin = how fast tricks spin and flip · rails = can it grind rails and boxes
const RIDES = {
  skis:       { name: 'SKIS',       speed: 1,    engine: 0,  turn: 1,    grip: 1,    jump: 1,    spin: 1,    rails: true },
  snowboard:  { name: 'SNOWBOARD',  speed: 1.03, engine: 0,  turn: 1.05, grip: 0.95, jump: 1.05, spin: 1.12, rails: true },
  sled:       { name: 'SLED',       speed: 1.08, engine: 0,  turn: 0.62, grip: 0.65, jump: 0.85, spin: 0.85, rails: true },
  tube:       { name: 'SNOW TUBE',  speed: 0.97, engine: 0,  turn: 0.45, grip: 0.45, jump: 0.9,  spin: 0.9,  rails: false },
  snowmobile: { name: 'SNOWMOBILE', speed: 1.3,  engine: 9,  turn: 0.9,  grip: 1.1,  jump: 0.9,  spin: 0.7,  rails: false },
};

// Guns: how each kind of blaster shoots. You start with the gun of your equipped blaster
// (a pistol unless it's a Battle Pass blaster). Mystery boxes on the mountain hand out
// the others with limited ammo.
//   rate = shots per second · damage = hearts per hit in Battle mode (players have 3)
//   pellets = shots per trigger pull · spread = how wobbly (0 = perfect)
//   speed = metres per second · life = seconds before a shot fades · ammo from a box
//   chance = how often a mystery box gives it (bigger = more often)
const GUNS = {
  pistol:  { name: 'PISTOL',        rate: 4,   damage: 1,   pellets: 1, spread: 0.012, speed: 150, life: 1.0, ammo: 0,  chance: 0 },
  rapid:   { name: 'RAPID BLASTER', rate: 10,  damage: 0.5, pellets: 1, spread: 0.035, speed: 160, life: 0.9, ammo: 60, chance: 30 },
  shotgun: { name: 'SHOTGUN',       rate: 1.4, damage: 0.6, pellets: 6, spread: 0.08,  speed: 130, life: 0.5, ammo: 14, chance: 25 },
  burst:   { name: 'BURST RIFLE',   rate: 2.4, damage: 0.8, pellets: 3, spread: 0.02,  speed: 170, life: 1.0, ammo: 30, chance: 20, burst: true },
  sniper:  { name: 'SNIPER',        rate: 0.9, damage: 3,   pellets: 1, spread: 0,     speed: 320, life: 1.2, ammo: 8,  chance: 15 },
  cannon:  { name: 'SNOW CANNON',   rate: 1.1, damage: 2,   pellets: 1, spread: 0,     speed: 95,  life: 1.4, ammo: 10, chance: 10, splash: 5 },
};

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
  // ---------- NEW OUTFITS ----------
  { id: 'o_sage', type: 'outfit', name: 'Sagebrush', rarity: 'common', desc: 'Desert views from the Slide side.',
    look: { jacket: '#9caf88', pants: '#c8b48a', gloves: '#6b7a5a', helmet: '#e9e4d4', lens: '#f59e0b', gaiter: '#6b7a5a', boots: '#6b5a3a' } },
  { id: 'o_whiteout', type: 'outfit', name: 'Whiteout', rarity: 'uncommon', desc: 'Disappear into the storm.',
    look: { jacket: '#f8fafc', jacketPat: 'camo', pat2: '#cbd5e1', pat3: '#94a3b8', pants: '#f8fafc', pantsPat: 'camo', gloves: '#94a3b8', helmet: '#f8fafc', lens: '#0ea5e9', gaiter: '#cbd5e1', boots: '#94a3b8' } },
  { id: 'o_tahoe', type: 'outfit', name: 'Tahoe Blue', rarity: 'rare', desc: 'The colour of the lake from the top of Mt. Rose.',
    look: { jacket: '#1565c0', jacketPat: 'gradient', pat2: '#38bdf8', pat3: '#0d47a1', pants: '#e8f1fb', gloves: '#0d47a1', helmet: '#e8f1fb', lens: '#38bdf8', mirror: true, gaiter: '#0d47a1', boots: '#e8f1fb' } },
  { id: 'o_rave', type: 'outfit', name: 'Neon Rave', rarity: 'rare', desc: 'Lights, music, fresh tracks.',
    look: { jacket: '#1a0b2e', jacketPat: 'circuit', pat2: '#ff2fd0', pants: '#1a0b2e', pantsPat: 'circuit', gloves: '#c6ff1a', helmet: '#c6ff1a', lens: '#ff2fd0', gaiter: '#ff2fd0', boots: '#c6ff1a', glow: true } },
  { id: 'o_lava', type: 'outfit', name: 'Lava Lamp', rarity: 'epic', desc: 'Groovy blobs of molten colour.',
    look: { jacket: '#ff6b00', jacketPat: 'gradient', pat2: '#ff6b00', pat3: '#9d00ff', pants: '#2b0a3d', gloves: '#ffd23f', helmet: '#9d00ff', lens: '#ffd23f', mirror: true, gaiter: '#2b0a3d', boots: '#ffd23f' } },
  { id: 'o_storm', type: 'outfit', name: 'Storm Chaser', rarity: 'epic', desc: 'Rides in on the lightning.',
    look: { jacket: '#1f2937', jacketPat: 'circuit', pat2: '#facc15', pants: '#111827', gloves: '#facc15', helmet: '#374151', helmetMetal: true, lens: '#facc15', mirror: true, gaiter: '#facc15', boots: '#111827', glow: true, extras: ['backpack'] } },
  { id: 'o_chutes', type: 'outfit', name: 'Chute Sender', rarity: 'legendary', desc: 'Dropped into The Chutes and never looked back.',
    look: { jacket: '#0b0b0f', jacketPat: 'flames', pat2: '#ef4444', pat3: '#f97316', pants: '#0b0b0f', gloves: '#ef4444', helmet: '#111111', helmetMetal: true, lens: '#ef4444', mirror: true, gaiter: '#ef4444', boots: '#ef4444', glow: true, extras: ['cape'], cape: '#b91c1c' } },
  { id: 'o_rosegold', type: 'outfit', name: 'Rose Gold', rarity: 'legendary', desc: 'Shiny, pink and very expensive.',
    look: { jacket: '#e8a0a0', pants: '#3a2a2e', gloves: '#f4c2c2', helmet: '#e8a0a0', helmetMetal: true, lens: '#ffffff', mirror: true, gaiter: '#3a2a2e', boots: '#e8a0a0', metal: true, extras: ['cape'], cape: '#f9a8d4' } },
  { id: 'o_aurora', type: 'outfit', name: 'Aurora', rarity: 'mythic', desc: 'Northern lights you can ski in.',
    look: { jacket: '#062a2e', jacketPat: 'gradient', pat2: '#22d3ee', pat3: '#a855f7', pants: '#0b1026', pantsPat: 'galaxy', gloves: '#22d3ee', helmet: '#0b1026', helmetPat: 'galaxy', lens: '#a855f7', mirror: true, gaiter: '#0b1026', boots: '#22d3ee', glow: true, extras: ['cape'], cape: '#22d3ee' } },
  // THE VAULT: always in the shop, costs 1,000,000 Mist Money
  { id: 'o_diamond', type: 'outfit', name: 'Diamond Emperor', rarity: 'ultra', always: true, desc: 'One million Mist Money. Only the richest skier on the mountain wears this.',
    look: { jacket: '#e0f2fe', jacketPat: 'diamond', pants: '#0f172a', pantsPat: 'diamond', gloves: '#ffffff', helmet: '#f0f9ff', helmetPat: 'diamond', helmetMetal: true, lens: '#7dd3fc', mirror: true, gaiter: '#0f172a', boots: '#ffffff', glow: true, extras: ['cape'], cape: '#f0f9ff' } },
  // Creator code reward (code OWENISTHEBEST in game-settings.js)
  { id: 'o_rainbow', type: 'outfit', name: 'Rainbow Rider', rarity: 'mythic', exclusive: true, codeOnly: true, desc: 'Creator code exclusive. Every colour, all at once.',
    look: { jacket: '#ffffff', jacketPat: 'prism', pants: '#ffffff', pantsPat: 'prism', gloves: '#ffffff', helmet: '#ffffff', helmetPat: 'rainbow', helmetMetal: true, lens: '#ff3fa4', mirror: true, gaiter: '#111827', boots: '#ffffff', glow: true, extras: ['cape'], cape: '#a35cff' } },
  // Creator code reward (code PJS in game-settings.js)
  { id: 'o_pj', type: 'outfit', name: "PJ's Fit", rarity: 'mythic', exclusive: true, codeOnly: true, desc: 'Creator code exclusive. Crisp lavender checks, silver hair, no helmet needed.',
    look: { jacket: '#eceaff', jacketPat: 'gingham', pat2: '#7c84ea', pants: '#2b3242', gloves: '#2b3242', helmet: '#cfd4dc', lens: '#5b8cff', gaiter: '#eceaff', boots: '#1f2430', face: true, skin: '#f0c3a2', hair: '#d3d6dc' } },
  // Mist Token reward (never sold)
  { id: 'o_token', type: 'outfit', name: 'Token Royale', rarity: 'mythic', exclusive: true, desc: 'Proof you found a Mist Token. 1 in 100,000.',
    look: { jacket: '#ffcc33', jacketPat: 'gold', pants: '#3b2a6b', pantsPat: 'iridescent', gloves: '#a855f7', helmet: '#ffcc33', helmetMetal: true, lens: '#a855f7', mirror: true, gaiter: '#3b2a6b', boots: '#a855f7', glow: true, extras: ['cape'], cape: '#a855f7' } },
  // ---------- NEW SKIS ----------
  { id: 's_check', type: 'skis', name: 'Checkmate', rarity: 'common', desc: 'Black and white, every move counts.', look: { base: '#ffffff', pat: 'checker', c1: '#111111', c2: '#ffffff' } },
  { id: 's_neon', type: 'skis', name: 'Rave Sticks', rarity: 'uncommon', desc: 'They glow. Obviously.', look: { base: '#111827', pat: 'stripe', c1: '#ff2fd0', c2: '#c6ff1a', glow: true } },
  { id: 's_tahoe', type: 'skis', name: 'Lake Tahoe', rarity: 'rare', desc: 'Deep blue, wrapped in white.', look: { base: '#0d47a1', pat: 'ribbon', c1: '#38bdf8', c2: '#ffffff' } },
  { id: 's_rose', type: 'skis', name: 'Rose Gold Planks', rarity: 'epic', desc: 'Polished to a mirror shine.', look: { base: '#e8a0a0', pat: 'diag', c1: '#fff1f2', metal: true } },
  { id: 's_storm', type: 'skis', name: 'Storm Rider', rarity: 'epic', desc: 'Thunder under your boots.', look: { base: '#1f2937', pat: 'bolt', c1: '#facc15', glow: true } },
  // ---------- NEW TRAILS ----------
  { id: 't_lake', type: 'trail', name: 'Lake Effect', rarity: 'uncommon', desc: 'Bubbles straight out of Lake Tahoe.', look: { kind: 'bubbles', colors: ['#38bdf8', '#0ea5e9', '#e0f2fe'] } },
  { id: 't_petals', type: 'trail', name: 'Rose Petals', rarity: 'rare', desc: 'Every run is a bouquet.', look: { kind: 'hearts', colors: ['#fb7185', '#f43f5e', '#fda4af'] } },
  { id: 't_neon', type: 'trail', name: 'Glow Stick', rarity: 'epic', desc: 'Crack it and send it.', look: { kind: 'lightning', colors: ['#c6ff1a', '#ff2fd0', '#22d3ee'] } },
  { id: 't_aurora', type: 'trail', name: 'Aurora Wake', rarity: 'legendary', desc: 'Paint the sky behind you.', look: { kind: 'mist', colors: ['#22d3ee', '#a855f7', '#4ade80'] } },
  // ---------- NEW HATS ----------
  { id: 'h_tahoe', type: 'hat', name: 'Tahoe Beanie', rarity: 'common', desc: 'Lake blue with a big white pom.', look: { kind: 'beanie', c1: '#1565c0', c2: '#ffffff' } },
  { id: 'h_fox', type: 'hat', name: 'Arctic Fox', rarity: 'uncommon', desc: 'Snow-white ears for snow-white runs.', look: { kind: 'cat', c1: '#f8fafc', c2: '#cbd5e1' } },
  { id: 'h_neonprop', type: 'hat', name: 'Neon Propeller', rarity: 'rare', desc: 'Lifts you exactly zero centimetres.', look: { kind: 'propeller', c1: '#111827', c2: '#ff2fd0', c3: '#c6ff1a' } },
  { id: 'h_rosecrown', type: 'hat', name: 'Rose Crown', rarity: 'legendary', desc: 'Royalty, but make it pink.', look: { kind: 'crown', c1: '#f4a6b0' } },
  // ---------- BLASTERS ----------
  { id: 'b_mist', type: 'blaster', name: 'Mist Blaster', rarity: 'common', def: true, desc: 'Zap the Yeti, pop balloons, wipe out your friends.', look: { style: 'pistol', body: '#eef2f7', accent: '#2f6fe4', glow: '#6ff2e2', bolt: '#6ff2e2', shot: 'bolt' } },
  { id: 'b_snow', type: 'blaster', name: 'Snowballer', rarity: 'common', desc: 'Fires perfectly packed snowballs.', look: { style: 'cannon', body: '#dbeafe', accent: '#60a5fa', glow: '#ffffff', bolt: '#ffffff', shot: 'snowball' } },
  { id: 'b_frost', type: 'blaster', name: 'Frostbite', rarity: 'uncommon', desc: 'Ice-cold bolts.', look: { style: 'blaster', body: '#0f172a', accent: '#38bdf8', glow: '#7dd3fc', bolt: '#bae6fd', shot: 'bolt' } },
  { id: 'b_neon', type: 'blaster', name: 'Neon Zapper', rarity: 'rare', desc: 'Pew pew, but brighter.', look: { style: 'blaster', body: '#111827', accent: '#ff2fd0', glow: '#c6ff1a', bolt: '#c6ff1a', shot: 'bolt' } },
  { id: 'b_party', type: 'blaster', name: 'Party Popper', rarity: 'epic', desc: 'Every hit is a celebration.', look: { style: 'cannon', body: '#a855f7', accent: '#facc15', glow: '#f472b6', bolt: '#facc15', shot: 'confetti' } },
  { id: 'b_gold', type: 'blaster', name: 'Golden Blaster', rarity: 'legendary', desc: 'Solid gold. Shoots gold.', look: { style: 'blaster', body: '#ffcc33', pat: 'gold', metal: true, accent: '#1a1a1a', glow: '#fff2a8', bolt: '#ffd700', shot: 'bolt' } },
  { id: 'b_star', type: 'blaster', name: 'Star Cannon', rarity: 'legendary', desc: 'Fires tiny galaxies.', look: { style: 'cannon', body: '#1b0f3a', pat: 'galaxy', accent: '#7c3aed', glow: '#f0abfc', bolt: '#c4b5fd', shot: 'bolt' } },
  { id: 'b_token', type: 'blaster', name: 'Token Blaster', rarity: 'mythic', exclusive: true, desc: 'Only Mist Token finders carry this. Starts you with a rapid blaster.', look: { style: 'blaster', body: '#7ff0e6', pat: 'iridescent', accent: '#ffcc33', glow: '#ffd700', bolt: '#ffd700', shot: 'bolt', gun: 'rapid' } },
  // ---------- BATTLE PASS REWARDS (never sold) ----------
  { id: 'o_scout', type: 'outfit', name: 'Season Scout', rarity: 'rare', pass: true, desc: 'Battle Pass tier 1. Every legend starts somewhere.',
    look: { jacket: '#0ea5e9', jacketPat: 'stripes', pat2: '#ffffff', pants: '#0b2540', gloves: '#ffffff', helmet: '#0ea5e9', lens: '#facc15', gaiter: '#0b2540', boots: '#ffffff', extras: ['backpack'] } },
  { id: 'h_season', type: 'hat', name: 'Season Beanie', rarity: 'uncommon', pass: true, desc: 'Battle Pass tier 2.', look: { kind: 'beanie', c1: '#0ea5e9', c2: '#facc15' } },
  { id: 't_blizzard', type: 'trail', name: 'Blizzard', rarity: 'rare', pass: true, desc: 'Battle Pass tier 3. Bring the storm.', look: { kind: 'snowflakes', colors: ['#ffffff', '#bae6fd', '#7dd3fc'] } },
  { id: 'b_icicle', type: 'blaster', name: 'Icicle', rarity: 'epic', pass: true, desc: 'Battle Pass tier 4. Starts you with a burst rifle.', look: { style: 'blaster', body: '#e0f2fe', accent: '#0ea5e9', glow: '#bae6fd', bolt: '#e0f2fe', shot: 'bolt', gun: 'burst' } },
  { id: 'b_frostgun', type: 'blaster', name: 'Frost Shotgun', rarity: 'epic', pass: true, desc: 'Battle Pass tier 7. Starts you with a shotgun.', look: { style: 'cannon', body: '#1e3a5f', accent: '#bae6fd', glow: '#7dd3fc', bolt: '#e0f2fe', shot: 'bolt', gun: 'shotgun' } },
  { id: 'b_glacier', type: 'blaster', name: 'Glacier Sniper', rarity: 'legendary', pass: true, desc: 'Battle Pass tier 12. Starts you with a sniper.', look: { style: 'blaster', body: '#cbd5e1', accent: '#0f172a', glow: '#38bdf8', bolt: '#38bdf8', shot: 'bolt', metal: true, gun: 'sniper' } },
  { id: 'b_avalanche', type: 'blaster', name: 'Avalanche', rarity: 'legendary', pass: true, desc: 'Battle Pass tier 18. Starts you with a snow cannon.', look: { style: 'cannon', body: '#f8fafc', accent: '#64748b', glow: '#ffffff', bolt: '#ffffff', shot: 'snowball', gun: 'cannon' } },
  { id: 's_season', type: 'skis', name: 'Season Sticks', rarity: 'epic', pass: true, desc: 'Battle Pass tier 6.', look: { base: '#0b2540', pat: 'stripe', c1: '#0ea5e9', c2: '#facc15', glow: true } },
  { id: 'o_frostknight', type: 'outfit', name: 'Frost Knight', rarity: 'epic', pass: true, desc: 'Battle Pass tier 8. Armour made of glacier ice.',
    look: { jacket: '#dff4ff', jacketPat: 'crystal', pat2: '#38bdf8', pants: '#1e3a5f', gloves: '#bae6fd', helmet: '#cbd5e1', helmetMetal: true, lens: '#38bdf8', mirror: true, gaiter: '#1e3a5f', boots: '#bae6fd', metal: true, extras: ['cape'], cape: '#38bdf8' } },
  { id: 't_northern', type: 'trail', name: 'Northern Glow', rarity: 'legendary', pass: true, desc: 'Battle Pass tier 11.', look: { kind: 'stars', colors: ['#4ade80', '#22d3ee', '#a855f7', '#ffffff'] } },
  { id: 'h_icecrown', type: 'hat', name: 'Ice Crown', rarity: 'legendary', pass: true, desc: 'Battle Pass tier 13.', look: { kind: 'crown', c1: '#bfe9ff' } },
  { id: 'b_aurora', type: 'blaster', name: 'Aurora Blaster', rarity: 'legendary', pass: true, desc: 'Battle Pass tier 16. Starts you with a rapid blaster.', look: { style: 'cannon', body: '#062a2e', pat: 'galaxy', accent: '#22d3ee', glow: '#4ade80', bolt: '#4ade80', shot: 'bolt', gun: 'rapid' } },
  { id: 'o_champion', type: 'outfit', name: 'Season Champion', rarity: 'mythic', pass: true, desc: 'Battle Pass tier 20. You maxed the pass.',
    look: { jacket: '#0b2540', jacketPat: 'galaxy', pants: '#ffcc33', pantsPat: 'gold', gloves: '#ffcc33', helmet: '#ffcc33', helmetMetal: true, lens: '#22d3ee', mirror: true, gaiter: '#0b2540', boots: '#ffcc33', glow: true, extras: ['cape'], cape: '#0ea5e9' } },
  // ---- Rides: swap your skis for something else (always in the shop) ----
  { id: 'r_skis', type: 'ride', name: 'Skis', rarity: 'common', def: true, desc: 'The classic way down, on whichever skis you have on.', look: { kind: 'skis' } },
  { id: 'r_tube', type: 'ride', name: 'Snow Tube', rarity: 'uncommon', always: true, price: 2500, desc: 'Spins as it goes. Steering is more of a suggestion.', look: { kind: 'tube', body: '#f97316', handle: '#1f2937' } },
  { id: 'r_sled', type: 'ride', name: 'Racing Sled', rarity: 'rare', always: true, price: 5000, desc: 'Sit down and send it. Super fast in a straight line.', look: { kind: 'sled', body: '#dc2626', rail: '#cbd5e1', rope: '#facc15' } },
  { id: 'r_snowboard', type: 'ride', name: 'Snowboard', rarity: 'epic', always: true, price: 10000, desc: 'Ride sideways like a pro. Spins a little faster than skis.', look: { kind: 'snowboard', base: '#0ea5e9', pat: 'bolt', c1: '#ffffff', c2: '#facc15' } },
  { id: 'r_snowmobile', type: 'ride', name: 'Snowmobile', rarity: 'legendary', always: true, price: 40000, desc: 'Engine power: keeps going on flat snow and tops out way faster than skis.', look: { kind: 'snowmobile', body: '#e11d48', accent: '#111827', seat: '#1f2937', stripe: '#fbbf24' } },
  // faster snowmobiles: stats multiply the normal Snowmobile (engine 2 = twice the push)
  { id: 'r_turbomobile', type: 'ride', name: 'Turbo Snowmobile', rarity: 'exotic', always: true, price: 100000, desc: '2x the engine of a Snowmobile, a faster top speed and sharper steering.', look: { kind: 'snowmobile', body: '#111827', accent: '#ef4444', seat: '#0b0f19', stripe: '#f97316', turbo: true }, stats: { engine: 2, speed: 1.4, turn: 1.2, grip: 1.2 } },
  { id: 'r_frostmobile', type: 'ride', name: 'Frost Racer', rarity: 'exotic', always: true, price: 125000, desc: 'Ice-blue race machine with 2x the engine of a Snowmobile.', look: { kind: 'snowmobile', body: '#7dd3fc', metal: true, accent: '#0c4a6e', seat: '#082f49', stripe: '#ffffff', turbo: true }, stats: { engine: 2, speed: 1.4, turn: 1.2, grip: 1.2 } },
  // ---- LUXE: big-ticket items that are always in the shop. Save up! ----
  { id: 's_diamond', type: 'skis', name: 'Diamond Skis', rarity: 'exotic', always: true, luxe: true, price: 25000, desc: 'Cut from one giant diamond. Probably.', look: { base: '#dbeafe', pat: 'diamond', c1: '#ffffff', c2: '#93c5fd', glow: true, metal: true } },
  { id: 't_cosmos', type: 'trail', name: 'Cosmos Trail', rarity: 'exotic', always: true, luxe: true, price: 35000, desc: 'Leave a little universe behind you.', look: { kind: 'stars', colors: ['#a855f7', '#22d3ee', '#f0abfc', '#ffffff'] } },
  { id: 'h_galaxycrown', type: 'hat', name: 'Galaxy Crown', rarity: 'exotic', always: true, luxe: true, price: 50000, desc: 'For rulers of the whole night sky.', look: { kind: 'crown', c1: '#a78bfa' } },
  { id: 'r_galaxyboard', type: 'ride', name: 'Galaxy Snowboard', rarity: 'exotic', always: true, luxe: true, price: 60000, desc: 'A glowing board with the stars inside. Rides like a Snowboard.', look: { kind: 'snowboard', base: '#1e1b4b', pat: 'galaxy', c1: '#a855f7', c2: '#22d3ee', glow: true } },
  { id: 'o_frostphoenix', type: 'outfit', name: 'Frost Phoenix', rarity: 'exotic', always: true, luxe: true, price: 75000, desc: 'Rises from every wipeout, colder than before.',
    look: { jacket: '#e0f2fe', jacketPat: 'crystal', pat2: '#38bdf8', pat3: '#ffffff', pants: '#0c4a6e', gloves: '#bae6fd', helmet: '#bae6fd', helmetMetal: true, lens: '#22d3ee', mirror: true, gaiter: '#082f49', boots: '#e0f2fe', glow: true, extras: ['cape'], cape: '#38bdf8' } },
  { id: 'b_plasma', type: 'blaster', name: 'Plasma Cannon', rarity: 'exotic', always: true, luxe: true, price: 100000, desc: 'Starts you with a snow cannon every run.', look: { style: 'cannon', body: '#1e1b4b', pat: 'galaxy', accent: '#22d3ee', glow: '#a855f7', bolt: '#f0abfc', shot: 'bolt', gun: 'cannon' } },
  { id: 'o_galaxyking', type: 'outfit', name: 'Galaxy King', rarity: 'exotic', always: true, luxe: true, price: 150000, desc: 'The whole galaxy, tailored to fit.',
    look: { jacket: '#1b0f3a', jacketPat: 'galaxy', pants: '#ffcc33', pantsPat: 'gold', gloves: '#ffcc33', helmet: '#1b0f3a', helmetPat: 'galaxy', lens: '#f0abfc', mirror: true, gaiter: '#120a28', boots: '#ffcc33', glow: true, extras: ['cape'], cape: '#7c3aed' } },
  { id: 'r_goldmobile', type: 'ride', name: 'Golden Snowmobile', rarity: 'exotic', always: true, luxe: true, price: 200000, desc: 'Solid gold with 2x the engine of a Snowmobile.', look: { kind: 'snowmobile', body: '#ffd34d', metal: true, accent: '#3b2600', seat: '#1c1917', stripe: '#ffffff', turbo: true }, stats: { engine: 2, speed: 1.4, turn: 1.2, grip: 1.2 } },
  { id: 'o_icedragon', type: 'outfit', name: 'Ice Dragon', rarity: 'exotic', always: true, luxe: true, price: 300000, desc: 'Horns, a cape and a very cold attitude.',
    look: { jacket: '#a5f3fc', jacketPat: 'crystal', pat2: '#0e7490', pat3: '#ecfeff', pants: '#155e75', gloves: '#ecfeff', helmet: '#cffafe', helmetMetal: true, lens: '#0ea5e9', mirror: true, gaiter: '#083344', boots: '#ecfeff', glow: true, extras: ['horns', 'cape'], cape: '#0891b2' } },
  { id: 'o_goldrush', type: 'outfit', name: 'Gold Rush', rarity: 'exotic', always: true, luxe: true, price: 500000, desc: 'Head-to-toe gold. Everyone will know.',
    look: { jacket: '#ffcc33', jacketPat: 'gold', pants: '#ffcc33', pantsPat: 'gold', gloves: '#ffdd66', helmet: '#ffcc33', helmetPat: 'gold', helmetMetal: true, lens: '#7c2d12', mirror: true, gaiter: '#3b2600', boots: '#ffcc33', glow: true, metal: true, extras: ['cape'], cape: '#f59e0b' } },
  // ---- Trophy rewards (Challenges → Trophies, never sold) ----
  { id: 'o_legend', type: 'outfit', name: 'Misty Legend', rarity: 'mythic', exclusive: true, trophy: true, desc: 'Trophy: land 100 MISTY 5s.',
    look: { jacket: '#0f766e', jacketPat: 'iridescent', pants: '#134e4a', gloves: '#ffcc33', helmet: '#ffcc33', helmetMetal: true, lens: '#22d3ee', mirror: true, gaiter: '#042f2e', boots: '#ffcc33', glow: true, extras: ['cape'], cape: '#14b8a6' } },
  { id: 'h_trophy', type: 'hat', name: 'Trophy Crown', rarity: 'mythic', exclusive: true, trophy: true, desc: 'Trophy: own 75 items.', look: { kind: 'crown', c1: '#fbbf24' } },
  { id: 'b_champion', type: 'blaster', name: 'Champion Blaster', rarity: 'mythic', exclusive: true, trophy: true, desc: 'Trophy: win 25 battles. Starts you with a rapid blaster.', look: { style: 'blaster', body: '#fbbf24', pat: 'gold', accent: '#7c2d12', glow: '#fde68a', bolt: '#fde68a', shot: 'bolt', gun: 'rapid' } },
];
