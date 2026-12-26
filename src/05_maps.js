// ============================================================
//  Maps: each map is a different mountain. The terrain code reads
//  the current map (MAP) for its seed, trail shape, steepness,
//  trees, rocks, zone names, signs and scenery.
//
//  Mt. Rose is a fan-made map inspired by the real mountain above
//  Lake Tahoe. It isn't affiliated with Mt. Rose Ski Tahoe.
// ============================================================
const MAPS = {
  misty: {
    id: 'misty', name: 'MISTY PEAK', sub: 'The endless mountain',
    seed: 55,
    zoneNames: { powder: 'POWDER FIELDS', park: 'TERRAIN PARK', forest: 'PINE FOREST', moguls: 'MOGUL ALLEY', canyon: 'MISTY CANYON' },
    // first zones in order, then picked at random from zonePool
    seq0: ['powder', 'park', 'forest', 'moguls', 'park', 'canyon', 'powder', 'park'],
    zonePool: ['park', 'park', 'park', 'powder', 'powder', 'forest', 'forest', 'moguls', 'moguls', 'canyon', 'canyon'],
    curve: [150, 70, 26],      // how much the trail winds left and right (metres)
    grade: 0.30,               // steepness: metres down per metre forward
    chuteGrade: 0,             // extra steepness inside canyon zones
    trees: { powder: 1, park: 1, forest: 1, moguls: 1, canyon: 1, sides: 1 },
    rocks: 1,
    lake: null,
    start: ['MISTY 5 · DROP IN', ''],
    archSmall: 'MISTY 5', archNames: null,
    backdrop: [{ seed: 3, base: 300, amp: 600 }, { seed: 9, base: 430, amp: 780 }],
  },
  rose: {
    id: 'rose', name: 'MT. ROSE', sub: 'Lake Tahoe · harder the farther you go',
    seed: 9700,
    zoneNames: { powder: 'UPPER LAKEVIEW', park: 'PONDO PARK', forest: 'PONDEROSA', moguls: 'NORTHWEST', canyon: 'THE CHUTES' },
    seq0: ['powder', 'park', 'forest', 'canyon', 'moguls', 'powder', 'park', 'canyon'],
    zonePool: ['park', 'park', 'powder', 'powder', 'forest', 'forest', 'moguls', 'moguls', 'canyon', 'canyon', 'canyon'],
    curve: [95, 50, 20],
    grade: 0.31,
    chuteGrade: 0.17,          // The Chutes are the steepest part of the mountain
    trees: { powder: 0.35, park: 0.7, forest: 1.25, moguls: 0.8, canyon: 0.55, sides: 0.8 },
    rocks: 1.7,                // granite everywhere up high
    lake: { depth: 330 },      // Lake Tahoe, far below the runs
    // more trees and rocks the farther you go: normal at 500 m, full at 6 km (see dangerBonus in game-settings.js)
    // trees = more trees where there already are some, treeAdd = extra trees anywhere on the run (1.06 = +6% of spots)
    ramp: { start: 500, full: 6000, trees: 2.2, rocks: 3, treeAdd: 1.06 },
    start: ['MT. ROSE · DROP IN', '9,700 FT'],
    archSmall: 'MT. ROSE',
    archNames: ['UPPER LAKEVIEW', 'PONDEROSA', 'MINETRAIN', 'CHAOS', 'NIGHTMARE', 'AROUND THE WORLD', 'NORTHWEST'],
    backdrop: [{ seed: 17, base: 190, amp: 520 }, { seed: 23, base: 340, amp: 720 }],
  },
  park: {
    id: 'park', name: 'SHRED PARK', sub: 'Rails, boxes and big jumps',
    seed: 4242,
    // a list = the name changes from zone to zone
    zoneNames: { park: ['RAIL YARD', 'JIB GARDEN', 'BIG AIR LINE', 'BOX CITY', 'SLOPESTYLE'], powder: 'WARM-UP', forest: 'TREE JIBS', moguls: 'BUMP LINE', canyon: 'BIG AIR ALLEY' },
    seq0: ['park', 'park', 'park', 'park'],
    zonePool: ['park'],
    allowRepeat: true,         // every zone can be a park zone
    curve: [55, 28, 10],
    grade: 0.26,
    chuteGrade: 0,
    trees: { powder: 0.2, park: 0, forest: 0.4, moguls: 0.2, canyon: 0, sides: 0.5 },
    rocks: 0.25,
    // terrain park layout: gaps between jumps and rails (metres), jump heights, rail lines across the run
    park: { kickGap: [70, 95], kickH: [2.4, 3.4], railGap: [26, 42], railLines: 3, bigAirEvery: 3 },
    lake: null,
    start: ['SHRED PARK · DROP IN', 'SEND IT'],
    archSmall: 'SHRED PARK', archNames: null,
    backdrop: [{ seed: 31, base: 260, amp: 560 }, { seed: 37, base: 400, amp: 740 }],
  },
  // ---------- PARKS (original Misty 5 parks, made in the style of freeski park games) ----------
  // HALFPIPE: a 540 m superpipe, a short break, then the next one (see PIPE in src/12_parks.js)
  halfpipe: {
    id: 'halfpipe', name: 'HALFPIPE', sub: 'Superpipe: wall to wall, air out at the top',
    seed: 6100,
    zoneNames: { halfpipe: ['SUPERPIPE', 'THE TUBE', 'WALL TO WALL', 'VERT CITY'] },
    seq0: ['halfpipe'], zonePool: ['halfpipe'], allowRepeat: true,
    curve: [0, 0, 0],          // dead straight
    grade: 0.3,                // about 17 degrees, like a real superpipe
    wave: 0.08,                // almost no rolls in the slope
    calm: 0,                   // groomed: no bumps on the run
    runW: [75, 0],
    halfpipe: { start: 40, every: 600, len: 540, ramp: 30 },   // where the pipes are (metres)
    trees: { halfpipe: 0, sides: 0.6 },
    rocks: 0.3,
    lake: null,
    archSpan: 66, archH: 15,   // km arches wide and tall enough to clear the pipe
    start: ['HALFPIPE · DROP IN', 'WALL TO WALL'],
    yetiWake: 2000, archSmall: 'HALFPIPE', archNames: null,
    backdrop: [{ seed: 53, base: 250, amp: 560 }, { seed: 59, base: 390, amp: 760 }],
  },
  // BIG AIR: one giant jump every 600 m. Drop in, the groomed in-run sets your speed, then a
  // 6 m kicker, a table, a knuckle and a long steep landing (the slope shape is in `profile`).
  bigair: {
    id: 'bigair', name: 'BIG AIR', sub: 'One giant jump, again and again',
    seed: 7300,
    zoneNames: { bigair: ['THE BIG ONE', 'SKY HIGH', 'MEGA KICKER', 'SEND ZONE'] },
    seq0: ['bigair'], zonePool: ['bigair'], allowRepeat: true,
    curve: [0, 0, 0],
    grade: 0.2,
    calm: 0, flat: true,       // groomed and flat from side to side
    runW: [24, 0], wallW: 0.8,  // a 48 m wide lane between snowy banks
    // [metres into each 600 m lap, steepness]: start, in-run, kicker (rises: negative steepness),
    // lip, table, knuckle, landing, then a long run-out with rails before the next drop-in
    profile: { len: 600, pts: [[0, 0.12], [30, 0.12], [55, 0.42], [105, 0.42], [135, 0.06], [145, 0.06], [165, -0.62], [165.3, 3.0], [165.9, 3.0],
      [166.4, 0.06], [184, 0.06], [198, 0.76], [280, 0.76], [330, 0.12], [600, 0.12]] },
    // lip: where the kicker ends. The in-run between ctrl[0] and ctrl[1] keeps you between speed[0] and speed[1] m/s.
    bigair: { lip: 165, ctrl: [60, 142], speed: [22, 23], start: 25, mesh: [132, 215] },
    trees: { bigair: 0, sides: 0.7 },
    rocks: 0.3,
    lake: null,
    archSpan: 52, archH: 13, noKm: true,   // no distance arches over the jump
    start: ['BIG AIR · DROP IN', 'SEND IT'],
    yetiWake: 2400, archSmall: 'BIG AIR', archNames: null,
    backdrop: [{ seed: 61, base: 280, amp: 600 }, { seed: 67, base: 420, amp: 800 }],
  },
  // RAIL JAM: five lanes of rails, boxes, kinks, rainbows, down rails and tubes (JIBS in src/12_parks.js)
  railjam: {
    id: 'railjam', name: 'RAIL JAM', sub: 'Kinks, rainbows, boxes and tubes everywhere',
    seed: 8800,
    zoneNames: { railjam: ['JIB TOWN', 'RAIL GARDEN', 'BOX ALLEY', 'KINK CITY', 'RAINBOW ROAD'] },
    seq0: ['railjam'], zonePool: ['railjam'], allowRepeat: true,
    curve: [40, 18, 6],
    grade: 0.24,
    wave: 0.35,
    calm: 0.12,
    runW: [46, 4],
    trees: { railjam: 0, sides: 0.55 },
    rocks: 0.2,
    lake: null,
    start: ['RAIL JAM · DROP IN', 'JIB IT'],
    yetiWake: 1800, archSmall: 'RAIL JAM', archNames: null,
    backdrop: [{ seed: 71, base: 240, amp: 540 }, { seed: 73, base: 380, amp: 720 }],
  },
  // BACKCOUNTRY: wide open bowls of deep powder with cliffs to drop, pillow lines, wind lips and glades
  backcountry: {
    id: 'backcountry', name: 'BACKCOUNTRY', sub: 'Deep powder, cliffs, pillows and wind lips',
    seed: 9100,
    zoneNames: { backcountry: ['THE BOWL', 'PILLOW LINE', 'CLIFF BAND', 'THE GLADES', 'WIND LIP RIDGE', 'COULOIR'] },
    seq0: ['backcountry'], zonePool: ['backcountry'], allowRepeat: true,
    curve: [140, 70, 30],
    grade: 0.36,
    wave: 1.15,
    runW: [125, 35],
    powder: 1,                 // deep snow: a bit slower, deeper tracks, big spray (0 = groomed)
    trees: { backcountry: 1, sides: 1.1 },
    rocks: 1.6,
    lake: null,
    noKm: true,                // no man-made arches out here
    start: ['BACKCOUNTRY · DROP IN', 'NO TRACKS YET'],
    archSmall: 'BACKCOUNTRY', archNames: null,
    backdrop: [{ seed: 79, base: 320, amp: 680 }, { seed: 83, base: 460, amp: 860 }],
  },
  // RACE mode only: a snowmobile race track. Every lap is the same 1800 m of track,
  // with ? item boxes, boost pads and one big jump (laps: raceLaps in game-settings.js).
  race: {
    id: 'race', name: 'FROSTY RACEWAY', sub: 'Snowmobile race track',
    raceOnly: true,            // not in the map list: RACE mode picks it
    seed: 777,
    lap: 1800,                 // metres in one lap (keep it a multiple of 600)
    zoneNames: { race: ['THE STRAIGHT', 'BIG AIR BEND', 'BOOST ALLEY'] },
    seq0: ['race'],
    zonePool: ['race'],
    allowRepeat: true,
    curve: [60, 30, 10],       // how much the track winds (the bends repeat every lap)
    grade: 0.07,               // almost flat: the engines do the work
    chuteGrade: 0,
    runW: [30, 5],             // track half-width in metres, and how much it changes
    wallW: 0.45,               // banked walls on both sides, closer than on the mountains
    trees: { race: 0, sides: 1.2, edge: 0 },
    rocks: 0,
    lake: null,
    start: ['FROSTY RACEWAY', 'START'],
    archSmall: 'FROSTY RACEWAY', archNames: null,
    backdrop: [{ seed: 41, base: 240, amp: 540 }, { seed: 47, base: 380, amp: 700 }],
  },
};
let MAP = MAPS.misty;
function zoneName(type, k) {
  const n = MAP.zoneNames && MAP.zoneNames[type];
  if (Array.isArray(n)) return n[(((k || 0) % n.length) + n.length) % n.length];
  return n || ZONE_INFO[type].name;
}
