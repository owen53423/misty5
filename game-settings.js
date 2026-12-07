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
  yetiWakesAt: 900,             // metres down the mountain before it shows up
  yetiStartsBehind: 160,        // how far behind you it starts, in metres
  yetiSpeed: 21.5,              // starting speed in metres per second (21.5 = 77 km/h)
  yetiSpeedUp: 0.062,           // extra speed it gains every second of the chase

  // ---- Skiing ----
  topSpeed: 46,                 // fastest you can go, metres per second (46 = 166 km/h)
  gravity: 9.81,                // lower = floatier jumps but slower skiing (Earth is 9.81)
  jumpPower: 1,                 // 1 = normal, 1.5 = 50% bigger jumps
  spinSpeed: 7.6,               // how fast you spin in the air
  flipSpeed: 6.6,               // how fast you flip in the air
};
