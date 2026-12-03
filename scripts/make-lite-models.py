"""Build mobile-friendly human GLBs: textures downscaled 2048 -> 1024 (4x less GPU memory).
Usage: python scripts/make-lite-models.py   (writes public/models/humans/*-lite.glb and .glb.gz)"""
import gzip, io, json, struct
from pathlib import Path
from PIL import Image

SIZE = 1024
root = Path(__file__).resolve().parent.parent / 'public/models/humans'

def pad4(b, fill=b'\0'):
    return b + fill * (-len(b) % 4)

for gender in ('male', 'female'):
    src = (root / f'{gender}.glb').read_bytes()
    jl = struct.unpack_from('<I', src, 12)[0]
    j = json.loads(src[20:20 + jl])
    bin_start = 20 + jl + 8
    chunks = []
    image_views = {im['bufferView']: im for im in j['images']}
    for i, bv in enumerate(j['bufferViews']):
        data = src[bin_start + bv.get('byteOffset', 0): bin_start + bv.get('byteOffset', 0) + bv['byteLength']]
        if i in image_views:
            img = Image.open(io.BytesIO(data))
            if max(img.size) > SIZE:
                img = img.resize((SIZE, SIZE), Image.LANCZOS)
            out = io.BytesIO(); img.save(out, 'WEBP', quality=82, method=4); data = out.getvalue()
        chunks.append(data)
    blob = b'';
    for bv, data in zip(j['bufferViews'], chunks):
        blob = pad4(blob)
        bv['byteOffset'] = len(blob); bv['byteLength'] = len(data); blob += data
    blob = pad4(blob)
    j['buffers'][0]['byteLength'] = len(blob)
    jb = pad4(json.dumps(j, separators=(',', ':')).encode(), b' ')
    glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(blob)) + struct.pack('<II', len(jb), 0x4E4F534A) + jb + struct.pack('<II', len(blob), 0x004E4942) + blob
    (root / f'{gender}-lite.glb').write_bytes(glb)
    (root / f'{gender}-lite.glb.gz').write_bytes(gzip.compress(glb, 9))
    print(gender, len(src) // 1024, 'KB ->', len(glb) // 1024, 'KB')
