"""Compile reusable garment and equipment layers against the Ivan/Yaga factory profiles."""

import argparse, json, sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
BASE = next(
    p
    for p in (HERE.parent, HERE / "base", HERE.parent / "cf-cast-pair")
    if (p / "build_pair.py").is_file()
)
sys.path.insert(0, str(BASE))
import build_pair as pair
from build_pair import factory as f

Y, X = np.mgrid[: f.SIZE[1], : f.SIZE[0]]
ITEMS = {
    k: Image.open(HERE / "art" / (k + ".webp")).convert("RGBA")
    for k in ("coat", "apron", "birch", "broom")
}


# Transparent openings show the wearer's actual sleeve and throat behind the garment.
def cut_opening(name, polygon):
    im = ITEMS[name]
    w, h = im.size
    a = im.getchannel("A")
    ImageDraw.Draw(a).polygon(
        [(round(w * x), round(h * y)) for x, y in polygon], fill=0
    )
    im.putalpha(a)


cut_opening(
    "coat",
    [
        (0.205, 0.108),
        (0.222, 0.087),
        (0.252, 0.078),
        (0.285, 0.083),
        (0.319, 0.103),
        (0.35, 0.133),
        (0.353, 0.159),
        (0.34, 0.181),
        (0.313, 0.197),
        (0.278, 0.200),
        (0.244, 0.182),
        (0.218, 0.15),
    ],
)
cut_opening(
    "apron",
    [
        (0.592, 0.058),
        (0.63, 0.043),
        (0.705, 0.051),
        (0.756, 0.071),
        (0.788, 0.106),
        (0.779, 0.148),
        (0.742, 0.182),
        (0.710, 0.167),
        (0.684, 0.129),
        (0.643, 0.096),
    ],
)
WARD = {
    "ivan": ("prince", "travel", "hunter", "birch"),
    "yaga": ("forest", "winter", "staff", "broom"),
}


def capsule(a, b, r):
    v = b - a
    u = np.clip(((X - a[0]) * v[0] + (Y - a[1]) * v[1]) / (v @ v + 0.001), 0, 1)
    return np.clip((r - np.hypot(X - a[0] - u * v[0], Y - a[1] - u * v[1])) / 2, 0, 1)


def garment(hero, body, p, walk, phase, fall):
    img = ITEMS["coat" if hero == "ivan" else "apron"]
    near, far, belt = p[1], p[4], p[7]
    sh = (near + far) / 2
    trunk = f.unit(belt - sh)
    cross = np.array([trunk[1], -trunk[0]])
    # Waist stays pinned while the lower line follows the legs under the cloth.
    knee = np.mean(walk if walk is not None else p[8:10], axis=0)
    ankle = np.mean(p[10:12], axis=0)
    collar = 0.55 * sh + 0.45 * p[0]
    if hero == "ivan":
        hem = 0.13 * belt + 0.87 * knee
        centers = [
            collar,
            sh + 0.10 * (belt - sh),
            belt,
            belt + 0.43 * (hem - belt),
            hem,
        ]
        widths = [86, 91, 99, 93, 87]
        ys = [0, 0.14, 0.36, 0.66, 1]
    else:
        hem = 0.48 * knee + 0.52 * ankle
        centers = [
            collar,
            sh + 0.16 * (belt - sh),
            belt,
            belt + 0.5 * (hem - belt),
            hem,
        ]
        widths = [72, 75, 66, 61, 64]
        ys = [0, 0.18, 0.38, 0.69, 1]
    cloth = np.asarray(img)
    h, w = cloth.shape[:2]
    dst = []
    src = []
    for j, (center, width, v) in enumerate(zip(centers, widths, ys)):
        down = trunk if j < 2 else f.unit((centers[min(j + 1, 4)] - centers[j - 1]))
        normal = np.array([down[1], -down[0]])
        if np.dot(normal, cross) < 0:
            normal = -normal
        for sign, t in [(-1, 0), (0, 0.5), (1, 1)]:
            flutter = (
                np.sin(phase * 2 * np.pi) * sign * 4
                if walk is not None and j == 4
                else 0
            )
            dst.append(center + normal * (sign * width / 2) + trunk * flutter)
            src.append([t * (w - 1), v * (h - 1)])
    origin, maps = f.remap_pair(np.array(dst), np.array(src), np.array(src))
    paint = Image.new("RGBA", f.SIZE)
    paint.paste(
        Image.fromarray(cv2.remap(cloth, maps[0], None, cv2.INTER_LINEAR)), origin
    )
    base = np.array(body)
    a = base[:, :, 3] / 255
    # Preserve foreground hands, bent elbows and face at overlapping poses.
    fore = np.zeros_like(a)
    for s, e, hand in [(1, 2, 3), (4, 5, 6)]:
        fore = np.maximum(fore, capsule(p[e], p[hand], 8.3))
        fore = np.maximum(fore, capsule(p[hand], p[hand], 8.4))
    fore = np.maximum(fore, capsule(p[0] - trunk * 8, p[0] + trunk * 7, 12))
    fore = np.maximum(fore, capsule(p[0], collar + trunk * 3, 7.8))
    painted = np.array(paint)
    alpha = painted[:, :, 3].astype(float) * (1 - fore * a)
    floor = body.getchannel("A").getbbox()[3]
    alpha[floor:] = 0
    if fall:
        support = cv2.dilate(base[:, :, 3], np.ones((7, 7), np.uint8)) / 255
        alpha *= support
    painted[:, :, 3] = np.rint(alpha).astype(np.uint8)
    baseim = body.copy()
    baseim.alpha_composite(Image.fromarray(painted))
    return baseim


def new_bow(points, i, j, u, frame, props):
    hand, grip = points[3], points[6]
    layer = Image.new("RGBA", f.SIZE)
    angle = f.interp([-70, -82, -89, -89, -88, -72], i, j, u)
    tr = f.draw_prop(layer, ITEMS["birch"], grip, (0.86, 0.50), 146, angle)
    top, bottom = tr(0.15, 0.012), tr(0.042, 0.989)
    middle = (top + bottom) / 2
    if frame < 25:
        t = np.clip((frame - 5) / 6, 0, 1) * np.clip((35 - frame) / 6, 0, 1)
        nock = middle * (1 - t) + hand * t
    else:
        nock = middle + (grip - middle) * (
            0.14 * np.exp(-(frame - 25) / 2) * np.cos((frame - 25) * 2)
        )
    ImageDraw.Draw(layer).line(
        [tuple(top), tuple(nock), tuple(bottom)], fill=(160, 142, 107, 255), width=2
    )
    aim = f.unit(grip - nock)
    aim = f.unit(np.array([max(0.5, aim[0]), np.clip(aim[1], -0.32, 0.32)]))
    if frame < 25:
        f.draw_prop(
            layer,
            props["arrow"],
            nock,
            (0.5, 0.96),
            119,
            np.degrees(np.arctan2(aim[1], aim[0])),
        )
    return layer, {
        k: np.round(v, 3).tolist()
        for k, v in dict(
            handNear=hand,
            handFar=grip,
            bowGrip=grip,
            stringNock=nock,
            projectileOrigin=grip + 17 * aim,
            projectileAxis=aim,
        ).items()
    }


def gear(hero, item, body, points, i, j, u, frame, props):
    role = pair.PROFILES[hero]["role"]
    empty = Image.new("RGBA", f.SIZE)
    if item == "birch":
        layer, anchors = new_bow(points, i, j, u, frame, props)
    else:
        cfg = pair.PROFILES[hero].get("equipment")
        if item == "broom":
            props = {**props, "staff": ITEMS["broom"]}
            cfg = {
                "height": 191,
                "grip": [0.48, 0.57],
                "angles": [-125, -137, -117, -30, -38, -125],
            }
        layer, anchors = f.hardware(empty, points, role, i, j, u, frame, props, cfg)
    pos = points[6 if hero == "ivan" else 3]
    cover = np.clip(
        (1.22 - np.hypot((X - pos[0]) / 6, (Y - pos[1]) / 6.5)) / 0.35, 0, 1
    )
    alpha = np.asarray(layer.getchannel("A")) * (
        1 - cover * np.asarray(body.getchannel("A")) / 255
    )
    layer.putalpha(Image.fromarray(np.rint(alpha).astype("uint8")))
    return layer, anchors


def atlas(frames, folder, key, clip, lossless):
    tmp = folder / key
    tmp.mkdir(parents=True, exist_ok=True)
    f.pack(frames, tmp, clip)
    path = tmp / (clip + ".png")
    img = Image.open(path)
    img.save(path.with_suffix(".webp"), "WEBP", lossless=lossless, quality=94, method=3)
    img.close()
    path.unlink()
    path = tmp / (clip + ".json")
    data = json.loads(path.read_text())
    data["meta"]["image"] = clip + ".webp"
    path.write_text(json.dumps(data, separators=(",", ":")))


def build(hero, out):
    profile = pair.PROFILES[hero]
    role = profile["role"]
    keys = pair.read_keys(hero, profile)
    props = f.assets_from(pair.factory_path / "art")
    ward = WARD[hero]
    manifest = {}
    folder = out / hero
    folder.mkdir(parents=True, exist_ok=True)
    gait = pair.walk_layers.prepare(hero, keys, pair.key, pair.EDGE, f)
    for clip, r in {**pair.GENERAL, role: pair.role_recipe(role)}.items():
        fps, n, ticks, order, repeat, ev = r
        armed = clip in ("idle", "walk", role)
        seq = {k: [] for k in (ward if armed else ward[:2])}
        sockets = {k: [] for k in ward[2:]} if armed else {}
        for frame in range(n):
            k = min(
                len(ticks) - 2, int(np.searchsorted(ticks, frame, side="right") - 1)
            )
            i, j = order[k : k + 2]
            t = (frame - ticks[k]) / (ticks[k + 1] - ticks[k])
            u = t if clip == "walk" else t * t * (3 - 2 * t)
            if i == j:
                u = 0.0
            a, b = keys[i], keys[j]
            knees = None
            if clip == "walk":
                body, pts = pair.walk_layers.render(
                    hero, frame, n, gait, pair.EDGE, f, pair.key
                )
                knees = (1 - u) * a[3][8:10] + u * b[3][8:10]
            else:
                pts = (1 - u) * a[3] + u * b[3]
                origin, maps = f.remap_pair((1 - u) * a[2] + u * b[2], a[1], b[1])
                body = f.compose_body(a, b, u, origin, maps, 0)
            seq[ward[0]].append(body)
            seq[ward[1]].append(
                garment(
                    hero, body, pts, knees, frame / n, clip == "death" and frame >= 18
                )
            )
            if armed:
                for item in ward[2:]:
                    args = (i, j, u, frame) if clip == role else (0, 0, 0, 10000)
                    lay, anchors = gear(hero, item, body, pts, *args, props)
                    seq[item].append(lay)
                    sockets[item].append(anchors)
        for key, pictures in seq.items():
            atlas(pictures, folder, key, clip, key in ward[2:])
        manifest[clip] = {
            "fps": fps,
            "frames": n,
            "repeat": repeat,
            "event": {"name": ev[0], "frame": ev[1]} if ev else None,
            "sockets": sockets,
        }
        print(hero, clip, flush=True)
    return {"outfits": ward[:2], "items": ward[2:], "role": role, "clips": manifest}


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, required=True)
    o = p.parse_args().out
    manifest = {
        "size": f.SIZE,
        "origin": [273, 344],
        "heroes": {h: build(h, o) for h in WARD},
    }
    (o / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")))
