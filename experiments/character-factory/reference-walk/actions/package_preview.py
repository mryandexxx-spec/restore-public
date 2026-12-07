"""Bundle a local standalone Phaser action viewer with one decoded action atlas at a time."""

from pathlib import Path
import argparse, base64, json, io
from PIL import Image

HERE = Path(__file__).parent


def url(mime, raw):
    return "data:" + mime + ";base64," + base64.b64encode(raw).decode()


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("output", "assets", "phaser", "html"):
        p.add_argument("--" + name, required=True, type=Path)
    a = p.parse_args()
    license = (a.phaser.parent / "PHASER-LICENSE.md").read_text()
    pack = dict(
        clips={},
        atlases={},
        arrow=url("image/png", (a.assets / "arrow-prop.png").read_bytes()),
    )
    for f in sorted(a.output.glob("*-motion.json")):
        k = f.name.split("-")[0]
        pack["clips"][k] = json.loads(f.read_text())
        for skin in ("teal", "ochre"):
            stem = a.output / skin / k
            buf = io.BytesIO()
            with Image.open(stem.with_suffix(".png")) as im:
                im.save(buf, "WEBP", quality=90, method=3)
            pack["atlases"][skin + "-" + k] = {
                "src": url("image/webp", buf.getvalue()),
                "frames": json.loads(stem.with_suffix(".json").read_text()),
            }
    text = (
        (HERE / "preview.html")
        .read_text()
        .replace(
            "/*PHASER*/",
            ("/*!\n" + license + "\n*/\n" + a.phaser.read_text()).replace(
                "</script", "<\\/script"
            ),
        )
        .replace("/*PACK*/", json.dumps(pack, separators=(",", ":")))
        .replace("/*PLAYER*/", (HERE / "preview.js").read_text())
    )
    a.html.write_text(text)


if __name__ == "__main__":
    main()
