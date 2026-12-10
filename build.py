#!/usr/bin/env python3
"""Builds the Misty 5 website into the site/ folder.

    python3 build.py              # the website  -> site/
    python3 build.py --artifact   # one-page version for claude.ai -> dist/

You don't normally run this yourself: GitHub runs it every time you commit
(see .github/workflows/deploy.yml) and publishes site/ to GitHub Pages.
To run it on your own computer you need Python 3 and Node.js, then:
    npm ci
    python3 build.py
"""
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
os.chdir(ROOT)


def read(path):
    with open(path, encoding='utf-8') as f:
        return f.read()


def write(path, text):
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)


def fail(msg):
    print('\nBUILD FAILED\n' + msg, file=sys.stderr)
    sys.exit(1)


# ---------------------------------------------------------------- the game code
# Settings and items go first, then src/ in number order.
JS_FILES = ['game-settings.js', 'game-items.js'] + sorted(glob.glob('src/*.js'))
game_js = '\n'.join(read(f) for f in JS_FILES)
template = read('src/game.html')
for marker in ('/*__GAME__*/', '<!--__FONTS__-->', '<!--__SITEHEAD__-->'):
    if marker not in template:
        fail(f'src/game.html is missing the marker {marker} (it has to stay in the file).')

# Catch typos before anything is published: if this fails, the live site stays as it was.
with tempfile.TemporaryDirectory() as tmp:
    check = os.path.join(tmp, 'game.mjs')
    write(check, game_js)
    res = subprocess.run(['node', '--check', check], capture_output=True, text=True)
    if res.returncode != 0:
        # Point at the real file and line instead of the combined bundle.
        err = res.stderr
        m = re.search(r'game\.mjs:(\d+)', err)
        where = ''
        if m:
            line = int(m.group(1))
            for f in JS_FILES:
                n = read(f).count('\n') + 1
                if line <= n:
                    where = f'\nLook in {f} at line {line}, or the line just above it.'
                    break
                line -= n
        fail('The game code has a typo (often a missing comma, quote or bracket).' + where + '\n\n' + err)

# Read the settings and item list with Node, so the homepage always matches the game.
EXPORT = r"""
const fs = require('fs');
const stop = (msg) => { process.stderr.write(msg + '\n'); process.exit(1); };
const src = fs.readFileSync('game-settings.js', 'utf8') + '\n' + fs.readFileSync('game-items.js', 'utf8');
let out;
try { out = new Function(src + '\nreturn { SETTINGS, ITEMS, itemPrice, RARITY, TYPE_MULT, CREATOR_CODES, GUNS, RIDES, ADMINS: typeof ADMINS === "undefined" ? {} : ADMINS };')(); }
catch (e) { stop('game-settings.js or game-items.js has a mistake: ' + e.message + '\n(A word that should be in quotes, like a colour or rarity, is a common cause.)'); }
const ids = new Set();
for (const i of out.ITEMS) {
  const who = 'Item "' + (i.name || i.id) + '" in game-items.js';
  if (!i.id) stop(who + ' has no id.');
  if (ids.has(i.id)) stop('Two items share the id "' + i.id + '" in game-items.js. Every id must be different.');
  if (!out.RARITY[i.rarity]) stop(who + ' has rarity "' + i.rarity + '". Use one of: ' + Object.keys(out.RARITY).join(', ') + '.');
  if (!out.TYPE_MULT[i.type]) stop(who + ' has type "' + i.type + '". Use one of: ' + Object.keys(out.TYPE_MULT).join(', ') + '.');
  if (!i.look || typeof i.look !== 'object') stop(who + ' is missing its look: { ... } part.');
  ids.add(i.id);
}
for (const i of out.ITEMS) {
  if (i.price !== undefined && !(typeof i.price === 'number' && i.price >= 0)) stop('Item "' + i.name + '" has price "' + i.price + '". Use a plain number like 40000.');
  if (i.type === 'ride' && (!i.look || !out.RIDES[i.look.kind])) stop('Ride "' + i.name + '" has kind "' + (i.look && i.look.kind) + '". Use one of: ' + Object.keys(out.RIDES).join(', ') + '.');
  if (i.stats !== undefined) {
    const keys = ['speed', 'engine', 'turn', 'grip', 'jump', 'spin'];
    if (i.type !== 'ride' || typeof i.stats !== 'object' || !i.stats) stop('Item "' + i.name + '" has stats, but only rides can have stats: { engine: 2, speed: 1.4 }.');
    for (const [k, v] of Object.entries(i.stats)) {
      if (!keys.includes(k)) stop('Ride "' + i.name + '" has stats.' + k + '. Use any of: ' + keys.join(', ') + '.');
      if (!(typeof v === 'number' && v > 0 && v <= 10)) stop('Ride "' + i.name + '" has stats.' + k + ' = ' + JSON.stringify(v) + '. Use a number like 2 (twice as much) or 1.4.');
    }
  }
}
for (const [k, v] of Object.entries(out.ADMINS || {})) {
  if (typeof v !== 'string' || !/^([0-9a-fA-F]{64})?$/.test(v.trim())) stop('Admin ' + k + ' in game-settings.js has "' + v + '". Paste the whole PLAYER ID from the account screen (press COPY PLAYER ID), or leave the quotes empty.');
}
for (const [k, v] of Object.entries(out.CREATOR_CODES || {})) {
  if (typeof v === 'string' ? !ids.has(v) : !(typeof v === 'number' && v >= 0)) stop('Creator code ' + k + ' in game-settings.js gives "' + v + '". Use a number of Mist Money or an item id from game-items.js.');
}
for (const i of out.ITEMS) if (i.type === 'blaster' && i.look && i.look.gun && !out.GUNS[i.look.gun]) stop('Blaster "' + i.name + '" has gun "' + i.look.gun + '". Use one of: ' + Object.keys(out.GUNS).join(', ') + '.');
for (const [k, v] of Object.entries(out.SETTINGS)) {
  const num = (x) => typeof x === 'number' && isFinite(x);
  if (Array.isArray(v)) { if (!v.length || !v.every(num)) stop('In game-settings.js, ' + k + ' has to be a list of numbers like [1000, 750, 500] (it is ' + JSON.stringify(v) + ').'); }
  else if (!num(v)) stop('In game-settings.js, ' + k + ' has to be a number (it is ' + JSON.stringify(v) + ').');
}
if (out.SETTINGS.raceLaps < 1 || out.SETTINGS.raceLaps > 9) stop('In game-settings.js, raceLaps has to be between 1 and 9.');
if (!(out.SETTINGS.edgeGrip >= 0.3 && out.SETTINGS.edgeGrip <= 3)) stop('In game-settings.js, edgeGrip has to be between 0.3 and 3 (1 is normal).');
if (!(out.SETTINGS.landingHelp >= 0 && out.SETTINGS.landingHelp <= 2)) stop('In game-settings.js, landingHelp has to be between 0 and 2 (1 is normal).');
const items = out.ITEMS.map((i) => ({ id: i.id, name: i.name, rarity: i.rarity, type: i.type, price: out.itemPrice(i), holiday: !!i.holiday, def: !!i.def, always: !!i.always, luxe: !!i.luxe, exclusive: !!i.exclusive, pass: !!i.pass }));
process.stdout.write(JSON.stringify({ settings: out.SETTINGS, items }));
"""
res = subprocess.run(['node', '-e', EXPORT], capture_output=True, text=True)
if res.returncode != 0:
    fail('There is a problem in game-settings.js or game-items.js:\n\n' + res.stderr)
DATA = json.loads(res.stdout)

GOOGLE_FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com">\n'
                '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
                '<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Nunito:wght@700;800;900&display=swap" rel="stylesheet">')
THREE_JS = 'node_modules/three/build/three.module.min.js'
if not os.path.exists(THREE_JS):
    fail('three.js is missing. Run "npm ci" first.')

# ---------------------------------------------------------------- claude.ai version
if '--artifact' in sys.argv:
    page = template.replace('<!--__FONTS__-->', GOOGLE_FONTS).replace('<!--__SITEHEAD__-->', '').replace('/*__GAME__*/', game_js)
    write('dist/index.html', page)
    shutil.copy(THREE_JS, 'dist/three.module.min.js')
    print('Built dist/ (claude.ai version)')
    sys.exit(0)

# ---------------------------------------------------------------- the website
def site_url():
    url = os.environ.get('SITE_URL', '').strip()
    if not url and os.environ.get('GITHUB_REPOSITORY'):
        owner, repo = os.environ['GITHUB_REPOSITORY'].split('/', 1)
        owner = owner.lower()
        url = f'https://{owner}.github.io/' if repo.lower() == f'{owner}.github.io' else f'https://{owner}.github.io/{repo}/'
    if url and not url.endswith('/'):
        url += '/'
    return url


SITE_URL = site_url()
BASE_PATH = (urlparse(SITE_URL).path or '/') if SITE_URL else '/'
OUT = 'site'
shutil.rmtree(OUT, ignore_errors=True)
shutil.copytree('static', OUT)                      # screenshots, item pictures, icons
write(f'{OUT}/assets/items.json', json.dumps(DATA['items'], separators=(',', ':')))

FONTS = {
    'bebas-neue-400.woff2': '@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2',
    'nunito-700.woff2': '@fontsource/nunito/files/nunito-latin-700-normal.woff2',
    'nunito-800.woff2': '@fontsource/nunito/files/nunito-latin-800-normal.woff2',
    'nunito-900.woff2': '@fontsource/nunito/files/nunito-latin-900-normal.woff2',
}
os.makedirs(f'{OUT}/fonts', exist_ok=True)
for dst, src in FONTS.items():
    path = os.path.join('node_modules', src)
    if not os.path.exists(path):
        fail(f'Missing font {path}. Run "npm ci" first.')
    shutil.copy(path, f'{OUT}/fonts/{dst}')

# Game page: site/play/
LOCAL_FONTS = ('<link rel="preload" href="../fonts/bebas-neue-400.woff2" as="font" type="font/woff2" crossorigin>\n<style>'
               "@font-face{font-family:'Bebas Neue';src:url(../fonts/bebas-neue-400.woff2) format('woff2');font-weight:400;font-display:swap}"
               "@font-face{font-family:'Nunito';src:url(../fonts/nunito-700.woff2) format('woff2');font-weight:700;font-display:swap}"
               "@font-face{font-family:'Nunito';src:url(../fonts/nunito-800.woff2) format('woff2');font-weight:800;font-display:swap}"
               "@font-face{font-family:'Nunito';src:url(../fonts/nunito-900.woff2) format('woff2');font-weight:900;font-display:swap}</style>")
SITE_HEAD = ('<meta name="description" content="Play Misty 5: a free 3D ski game in your browser. Outski the Yeti and land the Misty 5.">\n'
             '<meta name="theme-color" content="#13306e">\n<link rel="manifest" href="../manifest.webmanifest">\n'
             '<link rel="icon" type="image/png" sizes="64x64" href="../icons/favicon-64.png">\n'
             '<link rel="apple-touch-icon" href="../icons/apple-touch-icon.png">\n'
             '<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-status-bar-style" content="black">\n<meta name="apple-mobile-web-app-title" content="Misty 5">\n'
             '<script>window.MISTY_SITE=true;window.MISTY_REPO=' + json.dumps(os.environ.get('GITHUB_REPOSITORY', '')) + ';window.__installEvt=null;window.addEventListener("beforeinstallprompt",function(e){'
             'e.preventDefault();window.__installEvt=e;window.dispatchEvent(new Event("misty-installable"));});</script>')
page = template.replace('<!--__FONTS__-->', LOCAL_FONTS).replace('<!--__SITEHEAD__-->', SITE_HEAD).replace('/*__GAME__*/', game_js)
page = page.replace('<title>Misty 5</title>', '<title>Play Misty 5 · Free 3D Ski Game</title>')
write(f'{OUT}/play/index.html', page)
shutil.copy(THREE_JS, f'{OUT}/play/three.module.min.js')

# Homepage: fill in {{settings.x}}, {{itemCount}} and the site address
home = read('homepage/index.html')
def setting_text(m):
    v = DATA['settings'].get(m.group(1), '')
    if isinstance(v, list) and m.group(2) is not None:
        v = v[int(m.group(2))] if int(m.group(2)) < len(v) else ''
    return f'{v:,}' if isinstance(v, (int, float)) else str(v)
# size of the Android app download (empty until GitHub has built it once)
apk_path = os.path.join('static', 'download', 'Misty5.apk')
apk_size = f'{max(1, round(os.path.getsize(apk_path) / 1024))} KB' if os.path.exists(apk_path) else ''
home = home.replace('{{apkSize}}', apk_size)
# iPhone: a small settings profile that puts the Misty 5 icon on the Home Screen
# (it opens the game full screen). Needs the website address, so local builds skip it.
ios_clip = ''
if SITE_URL:
    import plistlib
    import uuid
    u = urlparse(SITE_URL)
    ident = re.sub(r'[^A-Za-z0-9.-]', '', '.'.join(reversed(u.hostname.split('.'))) + ('.' + u.path.strip('/').replace('/', '.') if u.path.strip('/') else ''))
    with open(os.path.join('static', 'icons', 'apple-touch-icon.png'), 'rb') as f:
        clip_icon = f.read()
    profile = {
        'PayloadType': 'Configuration', 'PayloadVersion': 1, 'PayloadIdentifier': ident,
        'PayloadUUID': str(uuid.uuid5(uuid.NAMESPACE_URL, SITE_URL + '#profile')).upper(),
        'PayloadDisplayName': 'Misty 5', 'PayloadOrganization': 'Misty 5', 'PayloadRemovalDisallowed': False,
        'PayloadDescription': 'Adds the Misty 5 icon to your Home Screen. Tap it to play Misty 5 full screen. '
                              'Remove it any time in Settings > General > VPN & Device Management.',
        'PayloadContent': [{
            'PayloadType': 'com.apple.webClip.managed', 'PayloadVersion': 1, 'PayloadIdentifier': ident + '.webclip',
            'PayloadUUID': str(uuid.uuid5(uuid.NAMESPACE_URL, SITE_URL + '#webclip')).upper(),
            'PayloadDisplayName': 'Misty 5', 'PayloadDescription': 'The Misty 5 Home Screen icon',
            'Label': 'Misty 5', 'URL': SITE_URL + 'play/', 'Icon': clip_icon,
            'IsRemovable': True, 'FullScreen': True, 'Precomposed': True,
        }],
    }
    os.makedirs(f'{OUT}/download', exist_ok=True)
    with open(f'{OUT}/download/Misty5.mobileconfig', 'wb') as f:
        plistlib.dump(profile, f, fmt=plistlib.FMT_XML)
    ios_clip = 'download/Misty5.mobileconfig'
home = home.replace('{{iosClip}}', ios_clip)
# {{settings.x}} = a setting, {{settings.x.0}} = the first number in a list setting
home = re.sub(r'\{\{settings\.(\w+)(?:\.(\d+))?\}\}', setting_text, home)
home = home.replace('{{itemCount}}', str(len(DATA['items'])))
home = home.replace('{{SITE_URL}}', SITE_URL)
canonical = f'<link rel="canonical" href="{SITE_URL}">\n<meta property="og:url" content="{SITE_URL}">' if SITE_URL else ''
home = home.replace('<!--CANONICAL-->', canonical)
write(f'{OUT}/index.html', home)
write(f'{OUT}/404.html', read('homepage/404.html').replace('{{BASE_PATH}}', BASE_PATH))
for f in ('manifest.webmanifest', 'robots.txt'):
    shutil.copy(f'homepage/{f}', f'{OUT}/{f}')
shutil.copy('homepage/mist-money.svg', f'{OUT}/icons/mist-money.svg')

# Search engines: a sitemap for Google Search Console and Bing Webmaster Tools
if SITE_URL:
    import datetime
    today = datetime.date.today().isoformat()
    write(f'{OUT}/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n'
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          f'  <url><loc>{SITE_URL}</loc><lastmod>{today}</lastmod></url>\n'
          f'  <url><loc>{SITE_URL}play/</loc><lastmod>{today}</lastmod></url>\n'
          '</urlset>\n')

# Offline support: the service worker gets a new version whenever anything changes.
core = ['./', './index.html', './play/', './play/index.html', './play/three.module.min.js', './manifest.webmanifest']
core += sorted('./' + os.path.relpath(p, OUT).replace(os.sep, '/') for p in
               glob.glob(f'{OUT}/fonts/*') + glob.glob(f'{OUT}/icons/*') + glob.glob(f'{OUT}/assets/*') + glob.glob(f'{OUT}/items/*'))
h = hashlib.sha1()
for p in sorted(glob.glob(f'{OUT}/**/*', recursive=True)):
    if os.path.isfile(p):
        h.update(p.encode())
        with open(p, 'rb') as fh:
            h.update(fh.read())
version = h.hexdigest()[:10]
write(f'{OUT}/sw.js', read('homepage/sw.js').replace('__VERSION__', version).replace('__CORE__', json.dumps(core)))

print(f'Built {OUT}/  ·  {len(DATA["items"])} items  ·  version {version}  ·  {SITE_URL or "(local build)"}')
