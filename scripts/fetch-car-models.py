"""Fetch pinned CC0 models; keep all runtime assets on the game's own origin."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import urllib.request

DEST = Path(__file__).resolve().parents[1] / 'public' / 'models' / 'vehicles'
MODELS = {'premium': 'electric-gt', 'sedan': 'family-sedan', 'hatch': 'hatchback', 'suv': 'suv'}

def fetch(job):
    design, slug, level = job
    url = f'https://tevy.dev/models/{slug}/v1/lod{level}.glb'
    name = f'{design}-{"ride" if level == 1 else "traffic"}.glb'
    with urllib.request.urlopen(url, timeout=90) as response:
        data = response.read()
    if data[:4] != b'glTF':
        raise ValueError(f'Invalid GLB: {url}')
    (DEST / name).write_bytes(data)
    return {'design': design, 'file': name, 'source': url, 'license': 'CC0-1.0',
            'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}

if __name__ == '__main__':
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        assets = list(pool.map(fetch, [(design, slug, level) for design, slug in MODELS.items() for level in [1, 2]]))
    (DEST / 'cars-manifest.json').write_text(json.dumps(assets, indent=2) + '\n', encoding='utf-8')
    for asset in assets:
        print(f'{asset["file"]}: {asset["bytes"]:,} bytes, sha256 {asset["sha256"][:12]}')
