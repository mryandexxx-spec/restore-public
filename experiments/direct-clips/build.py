"""Package native generated sprite sheets without repainting source pixels."""
import base64, hashlib, json, shutil
from pathlib import Path
from PIL import Image
import numpy as np

ROOT = Path(__file__).parent
GEN = ROOT.parent / 'generated_images'
SOURCES = {
    'bow': 'exec-f12c29fb-72ca-4a99-9d0c-0cc4b1528a4f.png',
    'cast': 'exec-b4400a74-e986-4ed0-9de0-5ef82dcb91b3.png',
}
ASSETS = ROOT / 'assets'
ASSETS.mkdir(exist_ok=True)
manifest = {'version': 1, 'sourceCommit': '9ced72f02f2aea046015acfe04c72b92d88a4524', 'clips': {}}
for name, filename in SOURCES.items():
    target = ASSETS / (name + '.png')
    source = target if target.exists() else GEN / filename
    if source != target:
        shutil.copyfile(source, target)
    im = Image.open(source).convert('RGBA')
    assert im.size == (1536, 1024)
    pixels = np.array(im)
    assert np.median(pixels[:, :, 3]) <= 1, 'Unexpected background matte'
    frames = []
    for i in range(8):
        x, y = (i % 4) * 384, (i // 4) * 512
        a = pixels[y:y+512, x:x+384]
        yy, xx = np.indices(a.shape[:2])
        # A reproducible estimate of the two boot footprint, excluding staff/upper body.
        boot = (a[:, :, 3] > 100) & (yy > 420) & (xx < 300)
        by, bx = np.where(boot)
        fx, fy = (int(bx.min()) + int(bx.max())) / 2, int(by.max())
        frames.append({'rect': [x, y, 384, 512], 'foot': [fx, fy]})
    durations = [0.42, 0.16, 0.16, 0.22, 0.12, 0.18, 0.18, 0.48]
    manifest['clips'][name] = {
        'file': 'assets/' + name + '.png', 'frames': frames,
        'durations': durations, 'releaseFrame': 4,
        'emitter': [335, 170] if name == 'bow' else [320, 136],
        'bodyHeight': 438 if name == 'bow' else 448,
        'sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
    }
for filename, repo_path in [('guardian.png', 'actors/guardian.png'), ('landscape-kit.png', 'world/landscape-kit.png')]:
    target = ASSETS / filename
    if not target.exists():
        source = ROOT / filename
        if not source.exists():
            source = ROOT.parents[1] / 'game' / 'public' / repo_path
        shutil.copyfile(source, target)
(ROOT / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
data = {}
for key, path in [('bow', ASSETS/'bow.png'), ('cast', ASSETS/'cast.png'), ('original', ASSETS/'guardian.png'), ('landscape', ASSETS/'landscape-kit.png')]:
    # Lossless webp reduces the self-contained review size; decoded RGBA is verified.
    original = Image.open(path).convert('RGBA')
    encoded = ASSETS / (key + '-review.webp')
    original.save(encoded, 'WEBP', lossless=True, exact=True, method=6)
    assert np.array_equal(np.array(original), np.array(Image.open(encoded).convert('RGBA')))
    data[key] = 'data:image/webp;base64,' + base64.b64encode(encoded.read_bytes()).decode()
template = (ROOT / 'preview-template.html').read_text()
html = template.replace('__MANIFEST__', json.dumps(manifest)).replace('__ASSETS__', json.dumps(data)).replace('__PLAYER__', (ROOT/'player.js').read_text())
output = ROOT / 'RESTORE-07-direct-clips.html'
output.write_text(html)
print(json.dumps({'html': str(output), 'bytes': output.stat().st_size, 'clips': list(manifest['clips']), 'sourcesRetained': True}))
