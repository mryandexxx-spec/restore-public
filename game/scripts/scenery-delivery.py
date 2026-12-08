"""Rebuild display-sized scenery from lossless masters. Offline authoring only."""
from hashlib import sha256
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
# Square single images only. Keep the two native-coordinate atlases untouched.
SIZES = {"bridge-ready": 704, "bridge-ruined": 704, "forge-ready": 768,
         "forge-ruined": 768, "pine": 896, "rock": 384}
manifest = ROOT / "public/world/provenance.json"
records = json.loads(manifest.read_text())
for asset in records["assets"]:
    width = SIZES.get(asset["id"])
    if width is None:
        continue
    master = ROOT / "art-masters" / asset["file"]
    target = ROOT / "public" / asset["file"]
    with Image.open(master) as image:
        assert image.size == (1254, 1254)
        delivery = image.convert("RGBA").resize((width, width), Image.Resampling.LANCZOS)
    delivery.save(target, "WEBP", lossless=True, quality=100, method=6, exact=True)
    with Image.open(target) as encoded:
        assert encoded.convert("RGBA").tobytes() == delivery.tobytes()
    data = target.read_bytes()
    asset.update(width=width, height=width, bytes=len(data), sha256=sha256(data).hexdigest())
    asset["encoding"].update(exactRgba=False, rgbaSha256=sha256(delivery.tobytes()).hexdigest(),
                             masterSha256=sha256(master.read_bytes()).hexdigest(),
                             resample="premultiplied-alpha Lanczos; lossless WebP at delivery size")
manifest.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n")
