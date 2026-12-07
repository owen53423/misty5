# Misty 5

A free 3D ski game you play in your browser. Outski the Yeti, land the Misty 5, and spend your Mist Money in the Item Shop.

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
| `game-settings.js` | The easy knobs: starting Mist Money, Yeti speed, when the Yeti wakes up, top speed, jump power, spin and flip speed |
| `game-items.js` | Every skin in the Item Shop: outfits, skis, trails and hats, with their colours and rarity |
| `homepage/index.html` | The website's front page |
| `src/game.html` | The game's menus, buttons and colours (HTML and CSS) |
| `src/50_player.js` | How the skier moves, jumps, grinds and does tricks |
| `src/55_yeti.js` | The Yeti |
| `src/10_terrain.js` | The mountain: slopes, jumps, rails, trees and zones |
| `src/90_main.js` | Scoring, Mist Money payouts, the camera |
| `src/70_ui.js` | The menus, Item Shop screen and Locker |
| `src/60_save.js` | Saving, the daily shop rotation, daily challenges |
| `static/` | Pictures for the website |

### Add a new skin

Open `game-items.js`, copy one of the item lines, give the copy a new `id` and `name`, and change its colours. Colours are codes like `#ff3b30`; search "color picker" to find the code for any colour. Then commit. The new skin joins the shop rotation by itself, and its price comes from its rarity. The comment at the top of the file lists every pattern, hat and trail you can use.

### If something breaks

If a change has a typo, the Actions tab shows a red ✗ and the website keeps the last version that worked. Click the red ✗ and open the failed step to see which file and line has the problem, then fix it the same way (pencil, then commit). GitHub keeps every older version of every file: open a file and click **History** to see them.

To change several files at once, press the `.` key on this page to open the full code editor.

### Players keep their progress

Mist Money, skins and best scores are saved in each player's own browser, so updating the game doesn't erase them. A new `startingMistMoney` only applies to brand-new players.

## For developers

You need Node.js 20 or newer and Python 3.

```
npm ci                       # three.js and fonts
python3 build.py             # builds the website into site/
npm start                    # builds, then serves it at http://localhost:8000
python3 build.py --artifact  # single-page version in dist/
```

Every push to `main` runs the same build in GitHub Actions (`.github/workflows/deploy.yml`) and publishes `site/` to GitHub Pages. The game uses three.js r170 and plain JavaScript, with no framework. `build.py` joins `game-settings.js`, `game-items.js` and `src/*.js` (in number order) into one module script inside `src/game.html`.
