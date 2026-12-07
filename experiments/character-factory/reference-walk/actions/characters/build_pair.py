"""Bake registered character profiles with the accepted Character Factory raster compiler."""

import argparse
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
factory_path = (
    HERE.parent if (HERE.parent / "build_actions.py").exists() else HERE / "factory"
)
sys.path.insert(0, str(factory_path))
import build_actions as factory
import walk_layers

PROFILES = json.loads((HERE / "characters.json").read_text())
EDGE = np.array(
    [
        [-12, -28],
        [128, -28],
        [268, -28],
        [-12, 110],
        [268, 110],
        [-12, 232],
        [128, 232],
        [268, 232],
    ],
    float,
)
ROOT_SHIFT = factory.transform("bow")
SUPPORT_FPS = 25
GENERAL = {
    "idle": (25, 30, [0, 15, 30], [0, 15, 0], -1, None),
    "walk": (24, 24, [0, 6, 12, 18, 24], [6, 7, 8, 9, 6], -1, None),
    "hit": (25, 17, [0, 2, 6, 10, 16], [0, 10, 11, 10, 0], 0, ("hurt", 2)),
    "death": (
        25,
        36,
        [0, 4, 10, 17, 25, 29, 35],
        [0, 10, 11, 12, 13, 14, 14],
        0,
        ("down", 29),
    ),
}


def read_keys(hero, profile):
    result = []
    for si, suffix in enumerate(("action", "general")):
        with Image.open(HERE / "art" / f"{hero}-{suffix}.webp") as src:
            for i in range(6 if si == 0 else 9):
                x, y = i % 3 * 384, i // 3 * 324
                tile = src.crop((x, y, x + 384, y + 324)).convert("RGBA")
                p = np.array(profile["poses"][i + 6 * si], float)
                result.append(key(tile, p, p))
    img, _, _, pos = result[0]
    p = (pos - ROOT_SHIFT) / factory.SCALE
    breath = p.copy()
    breath[:7] += [0.35, -1.25]
    breath[7, 1] -= 0.4
    result.append(key(img[0], p, breath))
    return result


def key(tile, source, target):
    src = np.vstack((factory.extended(source), EDGE)) * 1.5
    dst = np.vstack((factory.extended(target), EDGE)) * factory.SCALE + ROOT_SHIFT
    return ([tile], src, dst, target * factory.SCALE + ROOT_SHIFT)


def role_recipe(role):
    c = factory.DATA["clips"][role]
    event = (c["event"]["name"], round(c["event"]["time"] * c["fps"]))
    return c["fps"], c["frames"], c["ticks"], c["order"], 0, event


def bake(hero, role, name, recipe, keys, out):
    fps, n, ticks, order, repeat, event = recipe
    frames = []
    sockets = []
    props = factory.assets_from(factory_path / "art")
    gait = (
        walk_layers.prepare(hero, keys, key, EDGE, factory) if name == "walk" else None
    )
    for frame in range(n):
        k = min(len(ticks) - 2, int(np.searchsorted(ticks, frame, side="right") - 1))
        i, j = order[k : k + 2]
        t = (frame - ticks[k]) / (ticks[k + 1] - ticks[k])
        u = t if name == "walk" else t * t * (3 - 2 * t)
        if i == j:
            u = 0.0
        a, b = keys[i], keys[j]
        xy = (1 - u) * a[2] + u * b[2]
        pts = (1 - u) * a[3] + u * b[3]
        if gait is not None:
            body, pts = walk_layers.render(hero, frame, n, gait, EDGE, factory, key)
        else:
            coords, maps = factory.remap_pair(xy, a[1], b[1])
            body = factory.compose_body(a, b, u, coords, maps, 0)
        if name == role:
            pic, anchors = factory.hardware(
                body, pts, role, i, j, u, frame, props, PROFILES[hero].get("equipment")
            )
        elif name in ("idle", "walk"):
            pic, anchors = factory.hardware(
                body, pts, role, 0, 0, 0, 10000, props, PROFILES[hero].get("equipment")
            )
        else:
            pic, anchors = factory.hardware(body, pts, name, 0, 0, 0, frame, props)
        frames.append(pic)
        sockets.append(anchors)
    factory.pack(frames, out, name)
    meta = {
        "fps": fps,
        "frameCount": n,
        "duration": n / fps,
        "repeat": repeat,
        "terminal": "loop"
        if repeat == -1
        else "hold-last"
        if name == "death"
        else "ready",
        "events": (
            []
            if event is None
            else [{"name": event[0], "frame": event[1], "time": event[1] / fps}]
        ),
        "sockets": sockets,
    }
    (out / (name + "-motion.json")).write_text(
        json.dumps(meta, separators=(",", ":")) + "\n"
    )
    return {
        "fps": fps,
        "frames": n,
        "atlas": name + ".json",
        "texture": name + ".png",
        "motion": name + "-motion.json",
        "terminal": meta["terminal"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    opt = parser.parse_args()
    manifest = {
        "view": "three-quarter-right",
        "frameSize": list(factory.SIZE),
        "originPixels": list(map(int, factory.ROOT)),
        "characters": {},
    }
    for hero, p in PROFILES.items():
        role = p["role"]
        prepared = read_keys(hero, p)
        recipes = {**GENERAL, role: role_recipe(role)}
        out = opt.out / hero
        out.mkdir(parents=True, exist_ok=True)
        clips = {
            name: bake(hero, role, name, r, prepared, out)
            for name, r in recipes.items()
        }
        manifest["characters"][hero] = {"roleClip": role, "clips": clips}
        print(hero, list(clips), flush=True)
    (opt.out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
