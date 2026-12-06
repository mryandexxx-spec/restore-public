"""Make an owner-only, self-contained review; no vendor source enters PUBLIC."""
from pathlib import Path
import base64, io, json, re, hashlib
from PIL import Image

root = Path(__file__).parent
manifest = json.loads((root / 'manifest.json').read_text())
assets = {}
receipt = []
def add(key, path):
    original = Image.open(path).convert('RGBA')
    buffer = io.BytesIO()
    original.save(buffer, 'WEBP', lossless=True, exact=True, method=5)
    data = buffer.getvalue()
    decoded = Image.open(io.BytesIO(data)).convert('RGBA')
    assert decoded.tobytes() == original.tobytes(), ('Lossless conversion mismatch', key)
    assets[key] = 'data:image/webp;base64,' + base64.b64encode(data).decode()
    receipt.append({'key':key,'width':original.width,'height':original.height,'bytes':len(data),'losslessPixelsVerified':True,'sha256':hashlib.sha256(data).hexdigest()})
for path in sorted((root / '../../game/public/world').glob('*.png')):
    add('world/' + path.name, path)
for sheet in manifest['sheets'].values():
    add('stock/' + sheet['file'], root / 'assets' / sheet['file'])
html = (root / 'dist/index.html').read_text()
match = re.search(r'<script[^>]+src="([^"]+)"[^>]*></script>', html)
assert match
script = (root / 'dist' / match[1].lstrip('/')).read_text().replace('</script', '<\\/script')
html = html[:match.start()] + '<script>window.PROBE_ASSETS=' + json.dumps(assets, separators=(',',':')) + ';</script><script type="module">' + script + '</script>' + html[match.end():]
license_text = (root / '../../game/node_modules/phaser/LICENSE.md').read_text()
html += '\n<!-- Phaser 4.2.1 license notice\n' + license_text + '\n-->\n'
out = root / 'review';out.mkdir(exist_ok=True)
destination = out / 'RESTORE-07-ready-2D-probe.html'
destination.write_text(html)
(root / 'review-assets.json').write_text(json.dumps({'files':receipt,'htmlBytes':destination.stat().st_size,'htmlSha256':hashlib.sha256(destination.read_bytes()).hexdigest()},indent=2))
print(json.dumps({'htmlBytes':destination.stat().st_size,'imageBytes':sum(a['bytes'] for a in receipt),'images':len(receipt),'path':str(destination.resolve())}))
