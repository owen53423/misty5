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
