"""Bundle both factory exports and the Phaser runtime for offline inspection."""

import argparse, base64, json
from pathlib import Path
from PIL import Image
import io

HERE = Path(__file__).parent


def url(m, b):
    return "data:" + m + ";base64," + base64.b64encode(b).decode()


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--phaser", type=Path, required=True)
    p.add_argument("--html", type=Path, required=True)
    a = p.parse_args()
    pack = {}
    manifest = json.loads((a.out / "manifest.json").read_text())
    for hero, profile in manifest["characters"].items():
        pack[hero] = {}
        for name in profile["clips"]:
            folder = a.out / hero
            atlas = json.loads((folder / (name + ".json")).read_text())
            m = json.loads((folder / (name + "-motion.json")).read_text())
            f = io.BytesIO()
            with Image.open(folder / (name + ".png")) as im:
                im.save(f, "WEBP", lossless=True, method=3)
            pack[hero][name] = {
                **m,
                "atlas": atlas,
                "image": url("image/webp", f.getvalue()),
            }
    factory = (
        HERE.parent if (HERE.parent / "build_actions.py").exists() else HERE / "factory"
    )
    pack["arrow"] = url("image/png", (factory / "art" / "arrow-prop.png").read_bytes())
    lib = (
        "/*!\n"
        + (a.phaser.parent / "PHASER-LICENSE.md").read_text()
        + "\n*/\n"
        + a.phaser.read_text()
    )
    a.html.write_text(
        (HERE / "player.html")
        .read_text()
        .replace("/*PHASER*/", lib.replace("</script", "<\\/script"))
        .replace("/*PACK*/", json.dumps(pack, separators=(",", ":")))
        .replace("/*PLAYER*/", (HERE / "player.js").read_text())
    )


if __name__ == "__main__":
    main()
