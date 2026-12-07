from pathlib import Path
import base64, json, argparse

HERE = Path(__file__).parent


def url(m, data):
    return "data:" + m + ";base64," + base64.b64encode(data).decode()


def build(out, phaser, arrow, target):
    pack = {
        "manifest": json.loads((out / "manifest.json").read_text()),
        "assets": {},
        "arrow": url("image/png", arrow.read_bytes()),
    }
    for p in sorted(out.rglob("*.webp")):
        key = p.relative_to(out).with_suffix("").as_posix()
        pack["assets"][key] = {
            "src": url("image/webp", p.read_bytes()),
            "json": json.loads(p.with_suffix(".json").read_text()),
        }
    lib = (
        "/*!\n"
        + (phaser.parent / "PHASER-LICENSE.md").read_text()
        + "\n*/\n"
        + phaser.read_text()
    )
    target.write_text(
        (HERE / "view.html")
        .read_text()
        .replace("/*ENGINE*/", lib.replace("</script", "<\\/script"))
        .replace("/*DATA*/", json.dumps(pack, separators=(",", ":")))
        .replace("/*PLAYER*/", (HERE / "view.js").read_text())
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for k in ("out", "phaser", "arrow", "html"):
        p.add_argument("--" + k, type=Path, required=True)
    a = p.parse_args()
    build(a.out, a.phaser, a.arrow, a.html)
