# Misty 5: notes for Claude

- Owner is a high school student who edits through the GitHub web editor. Keep `game-settings.js` and `game-items.js` plain, commented and safe to edit by hand.
- Build: `npm ci`, then `python3 build.py` writes `site/` (GitHub Pages). `python3 build.py --artifact` writes `dist/` for the claude.ai artifact. The build runs `node --check` and stops on syntax errors or duplicate item ids, naming the file and line.
- Bundle: `game-settings.js`, `game-items.js`, then `src/*.js` in sorted order, injected into `src/game.html` at `/*__GAME__*/` as one `<script type="module">`. Every file shares one module scope: no imports or exports, and top-level names must be unique across files.
- Deploy: a push to `main` runs `.github/workflows/deploy.yml` and publishes to `https://<owner>.github.io/<repo>/`. `SITE_URL` comes from `GITHUB_REPOSITORY`.
- Homepage placeholders: `{{settings.<key>}}`, `{{itemCount}}` and `{{SITE_URL}}`. `site/assets/items.json` is generated from `game-items.js`. Item pictures live in `static/items/<id>.webp`, and items without one fall back to an emoji.
- Site mode: `window.MISTY_SITE` is set in the head of `site/play/`. It turns on fullscreen, install, Web Share and the service worker (`homepage/sw.js`, versioned by content hash).
- Testing: headless Chrome with `--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`. `window.__misty` exposes `Game`, `player`, `yeti`, `world` and `sim(seconds, input, autopilot)` for deterministic stepping. Set `Game.debugHold = true` to pause the real-time loop while stepping.
- Maps: `src/05_maps.js` holds `MAPS` and the mutable `MAP`; terrain reads `MAP.*`. Switch with `applyMap(id)` (calls `terrainMapChanged()`, `world.rebuildAll()`, `rebuildBackdrop()`). Mt. Rose adds a lake mesh (`makeLake`, `lakeLevel`) and steeper canyon zones (`chuteDrop`).
- Blasters: `src/57_blaster.js` (`BLAST`), auto-aim at the Yeti, party players and balloons (`seg.balloons`). Item type `blaster`; rig shows the gun in hand while `P.aim` is set.
- Mist Token: any orb can be one (`rollToken`, re-rolled each run); rewards `o_token` and `b_token` (`exclusive: true`).
- Battle Pass: `src/62_pass.js` (`PASS`, `PassSys`), XP added in `Game.endRun`. Items with `pass: true` are never sold.
- Creator codes: `CREATOR_CODES` in `game-settings.js`, redeemed once per save by `redeemCode`.
- Multiplayer: `src/65_net.js` (`Net`), Trystero (Nostr signalling + WebRTC) bundled at `static/play/trystero.min.mjs` (MIT, rebuild with esbuild from npm `trystero`). Private 4-letter party codes, generated names, no chat. Host sends `start`/`lobby`; everyone sends 12 Hz state snapshots. Test with two Playwright pages joining the same code.
- Search: `site/sitemap.xml` is generated for Google Search Console. Bing (the search engine in Microsoft Edge) gets pinged through IndexNow with the key file `static/f0c9a8878b8deb67c0781d6273fee0fe.txt`: open `https://www.bing.com/indexnow?url=<page URL>&key=f0c9a8878b8deb67c0781d6273fee0fe&keyLocation=<SITE_URL>f0c9a8878b8deb67c0781d6273fee0fe.txt`.
