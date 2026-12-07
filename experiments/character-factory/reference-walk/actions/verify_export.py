"""Verify every logical canvas, frame count, event and terminal pose in the PNG exports."""

import hashlib, json, sys
from pathlib import Path
from PIL import Image, ImageChops


def inspect(output):
    manifest = {
        "schema": 1,
        "view": "three-quarter-front-right",
        "frameSize": [512, 392],
        "originPixels": [273, 344],
        "outfits": ["teal", "ochre"],
        "clips": {},
    }
    results = {}
    for f in sorted(output.glob("*-motion.json")):
        name = f.name.split("-")[0]
        m = json.loads(f.read_text())
        n = m["frameCount"]
        event = m["events"][0]
        assert (
            round(m["fps"] * event["time"]) == event["frame"] and len(m["sockets"]) == n
        )
        assert n > 1 and 0 <= event["frame"] < n
        result = {}
        for skin in manifest["outfits"]:
            base = output / skin / name
            with Image.open(base.with_suffix(".png")) as im:
                assert max(im.size) <= 2048 and im.mode == "RGBA"
                boxes = json.loads(base.with_suffix(".json").read_text())["frames"]
                hashes = []
                decoded = []
                for i in range(n):
                    d = boxes[f"{name}-{i:02}"]
                    r = d["frame"]
                    s = d["spriteSourceSize"]
                    assert (
                        r["x"] >= 1
                        and r["y"] >= 1
                        and r["x"] + r["w"] < im.width
                        and r["y"] + r["h"] < im.height
                    )
                    assert (
                        s["x"] > 1
                        and s["y"] > 1
                        and s["x"] + s["w"] < 511
                        and s["y"] + s["h"] < 391
                    )
                    frame = Image.new("RGBA", (512, 392))
                    frame.paste(
                        im.crop((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"])),
                        (s["x"], s["y"]),
                    )
                    assert frame.getchannel("A").getextrema() == (0, 255)
                    hashes.append(hashlib.sha256(frame.tobytes()).hexdigest())
                    decoded.append(frame)
                if name == "death":
                    assert len(set(hashes[29:])) == 1 and hashes[0] != hashes[-1]
                elif name == "bow":
                    assert (
                        hashes[0] != hashes[-1]
                    )  # Ready posture with the arrow already released.
                else:
                    assert hashes[0] == hashes[-1], (name, skin)
                if skin == "teal":
                    masks = [frame.getchannel("A") for frame in decoded]
                else:
                    assert all(
                        ImageChops.difference(mask, frame.getchannel("A")).getbbox()
                        is None
                        for mask, frame in zip(masks, decoded)
                    )
                result[skin] = {
                    "frames": n,
                    "distinctFrames": len(set(hashes)),
                    "atlas": list(im.size),
                }
        at = m["sockets"][event["frame"]]
        if name == "sword":
            assert "bladeTip" in at
        if name == "bow":
            assert {"stringNock", "projectileAxis", "projectileOrigin"} <= at.keys()
        if name == "cast":
            assert "castOrigin" in at
        manifest["clips"][name] = {
            "motion": f.name,
            "atlas": "{outfit}/" + name + ".json",
            "texture": "{outfit}/" + name + ".png",
            "fps": m["fps"],
            "repeat": 0,
            "terminal": m["terminal"],
        }
        results[name] = result
    assert set(manifest["clips"]) == {"sword", "bow", "cast", "hit", "death"}
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    inspect(Path(sys.argv[1]))
