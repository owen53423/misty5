// ============================================================
//  MISTY 5 · GAME SETTINGS
//  The easy knobs. Change a number, then click "Commit changes".
//  GitHub rebuilds the website in about a minute.
//  Keep the comma at the end of every line!
// ============================================================
const SETTINGS = {
  // ---- Mist Money ----
  startingMistMoney: 800,       // what a brand-new player starts with
  metresPerMistMoney: 10,       // ski this many metres to earn 1 Mist Money
  mistMoneyPerOrb: 2,           // each glowing orb you grab
  trickPointsPerMistMoney: 50,  // trick score divided by this = Mist Money
  mistMoneyPerCheckpoint: 50,   // each kilometre arch you pass

  // ---- The Yeti (Yeti Run mode) ----
  yetiWakesAt: 1200,            // metres down the mountain before it shows up
  yetiStartsBehind: 220,        // how far behind you it starts, in metres
  yetiSpeed: 19,                // starting speed in metres per second (19 = 68 km/h)
  yetiSpeedUp: 0.04,            // extra speed it gains every second of the chase

  // ---- Skiing ----
  topSpeed: 46,                 // fastest you can go, metres per second (46 = 166 km/h)
  gravity: 9.81,                // lower = floatier jumps but slower skiing (Earth is 9.81)
  jumpPower: 1,                 // 1 = normal, 1.5 = 50% bigger jumps
  spinSpeed: 7.6,               // how fast you can spin in the air (you hold ← → to spin, let go to stop)
  flipSpeed: 6.6,               // how fast you can flip in the air (hold ↑ ↓)
  edgeGrip: 1,                  // how hard skis hold in a turn: 1 = like real skis, 1.5 = carve tighter before you skid
  landingHelp: 1,               // help lining up landings: 0 = none (like Shredsauce), 1 = a little, 2 = lots (0 to 2)

  // ---- Blasters ----
  blasterFireRate: 4,           // pistol shots per second while you hold fire (other guns: GUNS in game-items.js)
  yetiStunSeconds: 1.3,         // how long a hit freezes the Yeti
  balloonPoints: 50,            // trick points for popping a balloon
  mysteryBoxesPerZone: 5,       // mystery boxes (random guns) in every 600 m of mountain

  // ---- Mt. Rose danger bonus ----
  // Mt. Rose gets more trees and rocks the farther you go, so it pays more too:
  // every km adds this much to your Mist Money multiplier (0.25 = +25%), up to the max.
  dangerBonusPerKm: 0.25,
  dangerBonusMax: 3,

  // ---- Battle mode ----
  battleSeconds: 150,           // how long a battle lasts (150 = 2 and a half minutes)
  battleHearts: 3,              // hearts each skier has; a pistol hit takes 1
  battleBots: 3,                // computer skiers to fight when you play on your own
  mistMoneyPerElim: 50,         // Mist Money for each skier you knock out
  battleWinBonus: 500,          // extra Mist Money for finishing with the most knockouts

  // ---- Trick Battle (best 3 judged tricks win; 1v1 your friends in a party) ----
  trickBattleSeconds: 90,       // how long a trick battle lasts (90 = a minute and a half)
  trickBattleWinBonus: 300,     // extra Mist Money for winning a trick battle in a party

  // ---- Race mode (snowmobile races on Frosty Raceway) ----
  raceLaps: 3,                  // laps in every race
  raceBots: 7,                  // computer racers when you race on your own
  raceRewards: [1000, 750, 600, 450, 350, 250, 150, 100],   // Mist Money for 1st, 2nd, 3rd... in a bot race
  onlineRaceMinPlayers: 4,      // real players a party needs to start an online race
  onlineRaceReward: 5000,       // Mist Money for every online race against real players

  // ---- Mist Token ----
  mistTokenChance: 100000,      // 1 in this many Mist orbs is secretly a Mist Token
  mistTokenReward: 5000,        // Mist Money for finding one (you also get 2 exclusive skins)

  // ---- Battle Pass ----
  battlePassPrice: 50000,       // Mist Money to buy the Battle Pass
  battlePassXpPerTier: 1500,    // XP needed for each of the 20 tiers
  bonusTierMistMoney: 1000,     // after the last tier, every extra tier of XP pays this much (pass owners)
};

// ---- Support-a-Creator codes ----
// Type a code in the Item Shop to get its reward: a number = that much Mist Money,
// text = the id of an item from game-items.js.
// Each player can use each code once. Spaces and capitals don't matter.
const CREATOR_CODES = {
  DOG53: 400000,
  OWENISTHEBEST: 'o_rainbow',
  PJS: 'o_pj',                  // typing pj's works too: spaces and punctuation are ignored
  PJ: 'o_pj',                   // same outfit, shorter code
};

// ---- Admins ----
// Admins get the ★ ADMIN PANEL (free Mist Money, every item, cheats) and a gold
// ★ name in parties that nobody can fake.
// It goes by PLAYER ID, not just the username, because anyone can make an account
// with the same username and a different password. To turn it on: log in, open
// the account screen, press COPY PLAYER ID and paste it between the quotes.
const ADMINS = {
  owenisthebest: 'bcdd6bf13170c30cda8d18d796e53508aef9bc3c526d14e04b879ded653b31d6',
};
