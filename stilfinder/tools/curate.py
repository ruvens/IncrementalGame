#!/usr/bin/env python3
"""Kandidaten für den Stilfinder von Pexels holen und als Kontaktbögen ablegen.

Aufruf:  python3 curate.py <arbeitsordner> [stil ...]
Der API-Schlüssel wird vom Netzwerk-Proxy der Umgebung eingesetzt (kein Schlüssel im Code).
Ergebnis je Stil×Kategorie: <ordner>/<stil>_<kat>.json (Kandidaten) und <stil>_<kat>.jpg (Kontaktbogen
mit Nummern). Die Auswahl landet danach in images.js.
"""
import json, os, subprocess, sys, time, urllib.parse, urllib.request
from io import BytesIO
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
UA = {'User-Agent': 'Stilfinder-Curation/1.0'}


def queries():
    js = ("const fs=require('fs');eval(fs.readFileSync(process.argv[1],'utf8').replace(/^const /gm,'var '));"
          "console.log(JSON.stringify(STYLES.map(s=>({id:s.id,q:s.q}))))")
    out = subprocess.run(['node', '-e', js, os.path.join(HERE, '..', 'data.js')], capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def get(url, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
                return r.read()
        except Exception as e:  # Rate-Limit oder Netz: kurz warten
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))


def search(q, n=40):
    u = 'https://api.pexels.com/v1/search?' + urllib.parse.urlencode({'query': q, 'per_page': n, 'size': 'large'})
    return json.loads(get(u))['photos']


def sheet(photos, path, cols=8, tw=240, th=180):
    rows = (len(photos) + cols - 1) // cols
    im = Image.new('RGB', (cols * tw, rows * th), 'white')
    d = ImageDraw.Draw(im)
    for i, p in enumerate(photos):
        try:
            t = Image.open(BytesIO(get(p['src']['tiny']))).convert('RGB')
            t.thumbnail((tw - 6, th - 6))
            im.paste(t, ((i % cols) * tw + 3, (i // cols) * th + 3))
        except Exception:
            pass
        x, y = (i % cols) * tw + 6, (i // cols) * th + 6
        d.rectangle([x, y, x + 30, y + 20], fill='black')
        d.text((x + 5, y + 4), str(i), fill='white')
    im.save(path, quality=82)


def main():
    out = sys.argv[1]
    only = set(sys.argv[2:])
    os.makedirs(out, exist_ok=True)
    for s in queries():
        if only and s['id'] not in only:
            continue
        for cat, q in s['q'].items():
            base = os.path.join(out, f"{s['id']}_{cat}")
            if os.path.exists(base + '.json'):
                continue
            photos = search(q)
            keep = [{'id': p['id'], 'w': p['width'], 'h': p['height'], 'alt': p.get('alt') or '',
                     'by': p['photographer'], 'byUrl': p['photographer_url'], 'url': p['url'], 'tiny': p['src']['tiny']}
                    for p in photos]
            json.dump({'q': q, 'photos': keep}, open(base + '.json', 'w'), ensure_ascii=False)
            sheet(photos, base + '.jpg')
            print(s['id'], cat, len(keep), flush=True)
            time.sleep(1)


if __name__ == '__main__':
    main()
