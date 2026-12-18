#!/usr/bin/env python3
"""Pins öffentlicher Pinterest-Boards für den Stilfinder einlesen.

1) fetch:  python3 pinterest.py fetch boards.txt <arbeitsordner>
   boards.txt: je Zeile "<stil> <board-url>", z. B. "japandi https://www.pinterest.com/name/japandi-interior/"
   Liest den RSS-Feed jedes Boards (die ca. 25 neuesten Pins), speichert Kandidaten (candidates.json)
   und je Board einen nummerierten Kontaktbogen (<stil>__<board>.jpg) zur Sichtung.

2) build:  python3 pinterest.py build <arbeitsordner> selection.txt ../images.js
   selection.txt: je Zeile "<pin-id> <kategorie> [<stil>]" – nur ausgewählte Pins kommen in die App.
   Fehlt der Stil, gilt der Stil des Boards.
"""
import hashlib, html, json, os, re, sys, time, urllib.request
import xml.etree.ElementTree as ET
from io import BytesIO
from PIL import Image, ImageDraw

UA = {'User-Agent': 'Stilfinder/1.0 RSS reader (personal moodboard)'}
CATS = {'dach', 'fassade', 'fenster', 'eingang', 'garten', 'wohnen', 'essen', 'kueche', 'schlafen', 'kinder', 'bad'}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return r.read()


def feed_url(board):
    board = board.split('?')[0].rstrip('/')
    return board + '.rss'


def fetch(boards_file, out):
    os.makedirs(out, exist_ok=True)
    cand_path = os.path.join(out, 'candidates.json')
    cands = json.load(open(cand_path)) if os.path.exists(cand_path) else {}
    for line in open(boards_file):
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        style, board = line.split(None, 1)
        root = ET.fromstring(get(feed_url(board)))
        pins = []
        for it in root.iter('item'):
            link = it.findtext('link') or ''
            m = re.search(r'/pin/([^/?#]+)', link)
            img = re.search(r'src="([^"]+)"', html.unescape(it.findtext('description') or ''))
            if not (m and img):
                continue
            small = img.group(1)
            pid = m.group(1) if len(m.group(1)) <= 24 else hashlib.sha1(m.group(1).encode()).hexdigest()[:12]
            pins.append({'id': pid, 'style': style, 'board': board, 'link': link,
                         'title': (it.findtext('title') or '').strip()[:140],
                         'small': small, 'src': re.sub(r'/\d+x/', '/736x/', small)})
        for p in pins:
            cands.setdefault(p['id'], p)
        name = re.sub(r'\W+', '-', board.rstrip('/').split('/')[-1])[:40]
        sheet(pins, os.path.join(out, f'{style}__{name}.jpg'))
        print(f'{style:11} {len(pins):3} Pins  {board}', flush=True)
        time.sleep(1.5)
    json.dump(cands, open(cand_path, 'w'), ensure_ascii=False, indent=0)


def sheet(pins, path, cols=6, tw=236, th=300):
    rows = max(1, (len(pins) + cols - 1) // cols)
    im = Image.new('RGB', (cols * tw, rows * th), 'white')
    d = ImageDraw.Draw(im)
    for i, p in enumerate(pins):
        x, y = (i % cols) * tw, (i // cols) * th
        try:
            t = Image.open(BytesIO(get(p['small']))).convert('RGB')
            t.thumbnail((tw - 6, th - 6))
            im.paste(t, (x + 3, y + 3))
        except Exception:
            pass
        d.rectangle([x + 4, y + 4, x + 150, y + 22], fill='black')
        d.text((x + 8, y + 8), p['id'], fill='white')
    im.save(path, quality=85)


def build(out, selection, target):
    cands = json.load(open(os.path.join(out, 'candidates.json')))
    items, seen = [], set()
    for line in open(selection):
        parts = line.split('#')[0].split()
        if not parts:
            continue
        pid, cat = parts[0], parts[1]
        assert cat in CATS, f'unbekannte Kategorie {cat}'
        p = cands[pid]
        if pid in seen:
            continue
        seen.add(pid)
        items.append({'id': 'pin:' + pid, 'style': parts[2] if len(parts) > 2 else p['style'], 'cat': cat,
                      'src': p['src'], 'link': p['link'], 'title': p['title']})
    with open(target, 'w') as f:
        f.write('// Kuratierte Pins für den Stilfinder (erzeugt mit tools/pinterest.py build).\n')
        f.write('const IMAGES = [\n')
        for it in items:
            f.write('  ' + json.dumps(it, ensure_ascii=False) + ',\n')
        f.write('];\n')
    print(len(items), 'Bilder geschrieben nach', target)


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'fetch':
        fetch(sys.argv[2], sys.argv[3])
    elif cmd == 'build':
        build(sys.argv[2], sys.argv[3], sys.argv[4])
