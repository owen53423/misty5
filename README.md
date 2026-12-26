# Misty 5

A free 3D ski game you play in your browser. Outski the Yeti, land the Misty 5, ski Mt. Rose above Lake Tahoe or the Shred Park, fight your friends in Battle mode, race snowmobiles on Frosty Raceway, level the Battle Pass and spend your Mist Money in the Item Shop.

**Play it:** https://owen53423.github.io/misty5/

## Change the game

You can change the game right here on GitHub. Nothing to download.

1. Click a file in the list above. `game-settings.js` is the easiest place to start.
2. Click the pencil icon ✏️ at the top right of the file.
3. Make your change.
4. Click the green **Commit changes...** button, then **Commit changes** again.
5. Wait about a minute, then refresh the game.

To watch it update, open the **Actions** tab: a yellow dot means it's building, a green check means your change is live.

### Which file does what

| File | What's in it |
| --- | --- |
| `game-settings.js` | The easy knobs: starting Mist Money, Yeti speed and when it wakes up, top speed, jumps, spins, edge grip, landing help, blaster fire rate, mystery boxes, Battle mode (length, hearts, bots, rewards), Race mode (laps, bots, prizes, online race players and reward), Mist Token chance, Battle Pass price, and the Support-a-Creator codes |
| `game-items.js` | Every skin: outfits, skis, trails, hats, blasters and rides (snowmobile, sled, tube, snowboard), with their colours, rarity and optional exact `price`. Also the Vault skin, Mist Token and creator-code rewards, Battle Pass rewards, `GUNS` (how each gun shoots) and `RIDES` (how each ride handles) |
| `src/05_maps.js` | The maps: Misty Peak, Mt. Rose, Shred Park, Halfpipe, Big Air, Rail Jam, Backcountry and the Frosty Raceway race track (zone names, steepness, trees, jumps and rails, Lake Tahoe, sign names, lap length) |
| `src/12_parks.js` | The freeski parks: halfpipe shape (`PIPE`), the Big Air jump, Rail Jam rails (`JIBS`: kinks, rainbows, boxes, tubes) and Backcountry cliffs, pillows and wind lips |
| `src/62_pass.js` | The Battle Pass tiers and what each one gives |
| `homepage/index.html` | The website's front page |
| `src/game.html` | The game's menus, buttons and colours (HTML and CSS) |
| `src/50_player.js` | How the skier moves (carving, skids, hockey stops, butters), jumps, grinds and presses, and air control (hold to spin or flip, let go to stop, a little help lining up landings) |
| `src/52_ragdoll.js` | Ragdoll crashes: the skier's body tumbles like a real one when you bail |
| `src/55_yeti.js` | The Yeti |
| `src/57_blaster.js` | Blasters, shots, balloons, mystery box guns |
| `src/36_rides.js` | Snowmobile, sled, tube and snowboard models and rider poses |
| `src/58_bots.js` | The computer skiers in Battle mode |
| `src/63_replay.js` | Replays: records every run, plays your best tricks back with slow motion, and saves clips as videos |
| `src/59_race.js` | Race mode: laps, places, items, computer racers, online races |
| `src/68_leaderboard.js` | The worldwide leaderboard tab (categories, who shows up) |
| `android/` | The Android app: a full-screen window that plays the game from the website |
| `src/65_net.js` | Multiplayer parties |
| `src/66_account.js` | Logging in to keep progress on other devices |
| `src/67_admin.js` | Admin powers and cheats |
| `src/10_terrain.js` | The mountain: slopes, jumps, rails, trees and zones |
| `src/90_main.js` | Scoring, Mist Money payouts, the camera |
| `src/70_ui.js` | The menus, Item Shop screen and Locker |
| `src/60_save.js` | Saving, the daily shop rotation, daily challenges |
| `static/` | Pictures for the website |

### Add a new skin

Open `game-items.js`, copy one of the item lines, give the copy a new `id` and `name`, and change its colours. Colours are codes like `#ff3b30`; search "color picker" to find the code for any colour. Then commit. The new skin joins the shop rotation by itself, and its price comes from its rarity. The comment at the top of the file lists every pattern, hat and trail you can use.

### Fun things to change

- **Creator codes:** in `game-settings.js`, add a line inside `CREATOR_CODES` like `MYCODE: 1000,` for Mist Money, or `MYCODE: 'o_rainbow',` to give an item (use its `id` from `game-items.js`). Each player can use each code once.
- **Rides:** add an item with `type: 'ride'`, a `look.kind` (`snowmobile`, `sled`, `tube`, `snowboard`) and your colours. `always: true` keeps it in the shop's RIDES section and `price: 40000` sets an exact price. `RIDES` in `game-items.js` sets speed, engine, steering, grip, jump and spin for each kind.
- **Guns:** `GUNS` in `game-items.js` sets fire rate, damage, ammo and how often mystery boxes give each one. A blaster with `gun: 'sniper'` in its look starts you with that gun.
- **Battle mode:** `battleSeconds`, `battleHearts`, `battleBots` and the rewards in `game-settings.js`.
- **Trick Battle:** `trickBattleSeconds` (how long it lasts) and `trickBattleWinBonus` (Mist Money for beating your friends) in `game-settings.js`. Your best 3 judged tricks count.
- **Cork key and judges:** hold Q (or C with CLASSIC keys, or the CORK button on a phone) while you spin. The judges' formula is `judgeTrick` in `src/90_main.js`.
- **Shredsauce-style controls:** in the air you hold an arrow to spin or flip and let go to stop. `spinSpeed` and `flipSpeed` in `game-settings.js` are how fast you can rotate, and `landingHelp` is how much the game helps line up landings (0 = none, like Shredsauce). Grab keys A S D F Z X C V B, N butters. Players can switch to CLASSIC keys (WASD, SHIFT grab) in Settings.
- **Race mode:** `raceLaps`, `raceBots`, `raceRewards` (Mist Money for 1st, 2nd, 3rd...), `onlineRaceMinPlayers` and `onlineRaceReward` in `game-settings.js`. The item odds are `RACE_ODDS` in `src/59_race.js`, and where the boost pads, ? boxes and jump go on the track is `RACE_LAYOUT` in `src/10_terrain.js`.
- **Android app:** GitHub builds `android/` into `download/Misty5.apk` on the website whenever something in `android/` changes, or when you press **Run workflow** on **Build the Android app** in the Actions tab. The app plays the game from the website, so game updates show up in it without a new download. Each build gets a new signing key unless you add the secrets `ANDROID_KEYSTORE` and `ANDROID_KEYSTORE_PASSWORD`, so after a rebuild people uninstall the old app before installing the new one. iPhones can't install app files from websites, so the iPhone download (`download/Misty5.mobileconfig`, made by `build.py`) adds the Misty 5 icon to the Home Screen instead, and it opens the game full screen.
- **Leaderboard:** the categories are `LB_CATS` in `src/68_leaderboard.js`. Players show up with their random party name (never a typed name), and anyone can hide themselves in Settings.
- **Faster rides:** give a ride `stats: { engine: 2, speed: 1.4 }` in `game-items.js` to multiply its kind's `RIDES` numbers (2 = twice as much). That's how the Turbo Snowmobile, Frost Racer and Golden Snowmobile are faster than the normal one.
- **Mt. Rose danger bonus:** `dangerBonusPerKm` and `dangerBonusMax` in `game-settings.js`. How fast the trees and rocks pile up is `ramp` on Mt. Rose in `src/05_maps.js`.
- **LUXE items and trophies:** add `luxe: true, always: true, price: 75000` to an item to put it on the LUXE shelf. Trophies are `MILESTONES` in `src/60_save.js` (`item:` gives a trophy-only item marked `trophy: true, exclusive: true`). `bonusTierMistMoney` pays pass owners for every tier of XP past the last one.
- **Admins:** `ADMINS` in `game-settings.js`. Log in to the game, open the account screen, press COPY PLAYER ID and paste it between the quotes next to the username. That account gets the ★ ADMIN PANEL (Mist Money, every item, max Battle Pass, cheats) and a gold ★ name in parties. It has to be the Player ID: anyone can make an account with the same username and a different password, and they won't be admin.
- **Battle Pass price:** `battlePassPrice` in `game-settings.js`. Rewards are in `src/62_pass.js`.
- **Mist Token odds:** `mistTokenChance` in `game-settings.js` (100000 means 1 in 100,000 orbs). Set it to 5 to test it, then put it back.
- **The Vault skin:** the item with `always: true` in `game-items.js`. Its price comes from the `ultra` rarity.

### If something breaks

If a change has a typo, the Actions tab shows a red ✗ and the website keeps the last version that worked. Click the red ✗ and open the failed step to see which file and line has the problem, then fix it the same way (pencil, then commit). GitHub keeps every older version of every file: open a file and click **History** to see them.

To change several files at once, press the `.` key on this page to open the full code editor.

### Players keep their progress

Mist Money, skins and best scores are saved in each player's own browser, so updating the game doesn't erase them. Players who log in also get an encrypted copy saved online, so they can pick up on another device. A new `startingMistMoney` only applies to brand-new players.

## For developers

You need Node.js 20 or newer and Python 3.

```
npm ci                       # three.js and fonts
python3 build.py             # builds the website into site/
npm start                    # builds, then serves it at http://localhost:8000
python3 build.py --artifact  # single-page version in dist/
```

Every push to `main` runs the same build in GitHub Actions (`.github/workflows/deploy.yml`) and publishes `site/` to GitHub Pages. The game uses three.js r170 and plain JavaScript, with no framework. `build.py` joins `game-settings.js`, `game-items.js` and `src/*.js` (in number order) into one module script inside `src/game.html`.
