"""Bake the guardian's original registered action drawings, clothing and props."""

import argparse
import json
from functools import lru_cache
from pathlib import Path
import sys
import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import Delaunay

HERE = Path(__file__).resolve().parent
if (HERE.parent / "painted_trousers.py").exists():
    sys.path.insert(0, str(HERE.parent))
elif (HERE.parent / "walk").exists():
    sys.path.insert(0, str(HERE.parent / "walk"))
from painted_trousers import texels

DATA = json.loads((HERE / "poses.json").read_text())
NAMES = DATA["landmarks"]
SIZE = (512, 392)
ROOT = np.array([273.0, 344.0])
SCALE = 1.38
cv2.setNumThreads(1)


def unit(x):
    return x / max(np.linalg.norm(x), 0.001)


def normal(x):
    return np.array([-x[1], x[0]])


def transform(name):
    # The fall sheets were registered on the forward boot to keep the figure
    # inside the cell even when horizontal. Reconcile this with the walk origin.
    center = 201 if name == "death" else 122
    return ROOT - SCALE * np.array([center, 204])


def extended(points):
    p = dict(zip(NAMES, points))
    trunk = unit(p["belt"] - p["face"])
    cross = normal(trunk)
    ext = [*points]
    # The head rotates as a volume instead of shearing with the arm gesture.
    for depth, side in [(-11, -6), (-12, 4), (-4, -9), (6, -6), (8, 5), (0, 7)]:
        ext.append(p["face"] + depth * trunk + side * cross)
    for side in (-1, 1):
        ext.extend(
            [p["belt"] + side * 15 * cross, p["belt"] + trunk * 22 + side * 17 * cross]
        )
    for s in ("n", "f"):
        for a, b, width in [("s", "e", 6), ("e", "h", 3.3)]:
            v = p[b + s] - p[a + s]
            mid = (p[a + s] + p[b + s]) * 0.5
            edge = normal(unit(v)) * width
            ext.extend([mid + edge, mid - edge])
        ankle = p["a" + s]
        knee = p["k" + s]
        edge = normal(unit(ankle - knee))
        ext.extend(
            [knee + edge * 6, knee - edge * 6, ankle + edge * 3, ankle - edge * 3]
        )
    return np.asarray(ext)


def cloth_material(img, points, phase, name, idx):
    # Composite the accepted three wool paintings in garment space. Leg outlines
    # and underlying cast shadows come from the action drawings.
    if name == "death" and idx >= 3:
        return img
    p = dict(zip(NAMES, points))
    pix = np.array(img)
    base = pix[:, :, :3].astype(float)
    yy, xx = np.mgrid[: pix.shape[0], : pix.shape[1]] / 1.5
    lum = base.mean(axis=2)
    for s, off in [("f", 8.0), ("n", -8.0)]:
        hip = p["belt"] + [off, 13.0]
        knee = p["k" + s]
        ankle = p["a" + s]
        cuff = knee + 0.43 * (ankle - knee)
        axis1 = knee - hip
        axis2 = cuff - knee

        def plane(origin, direction):
            dx = xx - origin[0]
            dy = yy - origin[1]
            return (
                (dx * direction[0] + dy * direction[1])
                / (direction @ direction + 0.01),
                (dx * direction[1] - dy * direction[0])
                / (np.linalg.norm(direction) + 0.01),
            )

        t, h = plane(hip, axis1)
        v, k = plane(knee, axis2)
        depth = np.where(t <= 1, t * 0.74, 0.74 + v * 0.26)
        width = np.interp(depth, [0, 0.36, 0.78, 1], [9, 9, 7.8, 6])
        lateral = np.where(t <= 1, h, k) / width
        cloth = texels(phase, "near" if s == "n" else "far")
        ix = np.clip(
            (lateral * 0.5 + 0.5) * (cloth.shape[1] - 1), 0, cloth.shape[1] - 1
        ).astype(int)
        iy = np.clip(depth * (cloth.shape[0] - 1), 0, cloth.shape[0] - 1).astype(int)
        r, g, b = base.transpose(2, 0, 1)
        dye = np.clip((r - g - 3) / 10, 0, 1) * np.clip((r - b - 5) / 10, 0, 1)
        mask = (
            0.58
            * dye
            * np.clip((depth - 0.18) / 0.12, 0, 1)
            * np.clip((1 - depth) / 0.10, 0, 1)
            * np.clip((1 - abs(lateral)) / 0.26, 0, 1)
        )
        for hand in ("hn", "hf"):
            mask *= np.clip((np.hypot(xx - p[hand][0], yy - p[hand][1]) - 6) / 3, 0, 1)
        swatch = cloth[iy, ix]
        # Retain low-frequency modelling from the pose-specific drawing.
        light = np.clip(lum / 63.0, 0.58, 1.26)
        target = swatch * light[:, :, None]
        pix[:, :, :3] = np.rint(
            pix[:, :, :3] * (1 - mask[:, :, None]) + target * mask[:, :, None]
        ).clip(0, 255)
    return Image.fromarray(pix)


def color_outfit(img, points, name, index):
    # Both outfits share the same timelines. Dye only the cool woven tunic.
    a = np.array(img)
    rgb = a[:, :, :3].astype(float)
    r, g, b = rgb.transpose(2, 0, 1)
    yy, xx = np.mgrid[: a.shape[0], : a.shape[1]] / 1.5
    p = dict(zip(NAMES, points))
    direction = unit(p["belt"] - p["face"])
    forward = (xx - p["belt"][0]) * direction[0] + (yy - p["belt"][1]) * direction[1]
    mask = (
        np.clip((g - r + 14) / 12, 0, 1)
        * np.clip((b - r + 18) / 11, 0, 1)
        * np.clip((30 - forward) / 6, 0, 1)
    )
    for node, radius in [("face", 12), ("hn", 5), ("hf", 5)]:
        mask *= np.clip((np.hypot(xx - p[node][0], yy - p[node][1]) - radius) / 2, 0, 1)
    lum = 0.24 * r + 0.57 * g + 0.19 * b
    ochre = lum[:, :, None] * [1.46, 1.05, 0.64]
    a[:, :, :3] = np.clip(
        rgb * (1 - mask[:, :, None]) + ochre * mask[:, :, None], 0, 255
    )
    return Image.fromarray(a)


@lru_cache(maxsize=1)
def assets_from(path):
    return {
        k: Image.open(path / (k + "-prop.png")).convert("RGBA")
        for k in ("sword", "bow", "staff", "arrow")
    }


def keys(name, assets):
    clip = DATA["clips"][name]
    sheet = Image.open(assets / (name + "-keys.webp")).convert("RGBA")
    raw = np.array(clip["poses"], float)
    go = transform(name)
    result = []
    material = [7, 7, 0, 15, 15, 7, 7] if name == "sword" else [7, 7, 7, 0, 7, 7]
    first = clip.get("recoveryFirst", len(raw))
    for i, points in enumerate(raw):
        if i == first:
            sheet = Image.open(assets / clip["recoverySheet"]).convert("RGBA")
        tile = i if i < first else i - first
        x = tile % 3 * 384
        y = tile // 3 * 324
        cell = sheet.crop((x, y, x + 384, y + 324))
        base = cloth_material(cell, points, {0: 0, 7: 1, 15: 2}[material[i]], name, i)
        skins = [base, color_outfit(base, points, name, i)]
        # Anchor stationary boots across upper-body gestures and keep the stance
        # of the three sword/fall drawings that genuinely change support.
        target = points.copy()
        if name in ("bow", "cast", "hit"):
            for tag in ("an", "af"):
                j = NAMES.index(tag)
                target[j] = raw[0, j]
        from_nodes = extended(points) * 1.5
        target_nodes = extended(target) * SCALE + go
        # Stationary boundary points keep transparent regions outside the mesh.
        edge = np.array(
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
        from_nodes = np.vstack([from_nodes, edge * 1.5])
        target_nodes = np.vstack([target_nodes, edge * SCALE + go])
        result.append((skins, from_nodes, target_nodes, target * SCALE + go))
    return result


def remap_pair(xy, uv0, uv1):
    # Piecewise affine registration between two original illustrations, using the
    # standard SciPy triangulation and OpenCV texture sampler. No joint solving.
    xmin, ymin = np.maximum(np.floor(xy.min(axis=0)), [0, 0]).astype(int)
    xmax, ymax = np.minimum(np.ceil(xy.max(axis=0)), SIZE).astype(int)
    tri = Delaunay(xy)
    gx, gy = np.meshgrid(np.arange(xmin, xmax), np.arange(ymin, ymax))
    q = np.stack((gx, gy), axis=-1).reshape(-1, 2)
    simplex = tri.find_simplex(q)
    inside = simplex >= 0
    ss = simplex[inside]
    w = np.einsum("ijk,ik->ij", tri.transform[ss, :2], q[inside] - tri.transform[ss, 2])
    w = np.c_[w, 1 - w.sum(axis=1)]
    maps = []
    for uv in (uv0, uv1):
        mapper = np.full((len(q), 2), -10.0, np.float32)
        mapper[inside] = np.einsum("ij,ijk->ik", w, uv[tri.simplices[ss]])
        maps.append(mapper.reshape(ymax - ymin, xmax - xmin, 2))
    return (xmin, ymin), maps


def recovery_maps(a, b, u):
    # During overlap, the free wrist passes behind the torso. It has no
    # correspondence on the visible tunic. Register the stable body first.
    core = [
        0,
        7,
        8,
        9,
        10,
        11,
        *range(12, 22),
        *range(26, 30),
        *range(34, 38),
        *range(38, len(a[1])),
    ]
    xy = (1 - u) * a[2] + u * b[2]
    coords, maps = remap_pair(xy[core], a[1][core], b[1][core])
    h, w = maps[0].shape[:2]
    yy, xx = np.mgrid[:h, :w].astype(np.float32)
    origin = np.asarray(coords)
    control = [3]
    if np.linalg.norm(a[2][6] - b[2][6]) < 45:
        control.append(6)
    for source, field in zip((a, b), maps):
        # Keep the grip attached without folding a triangle of torso texture
        # through an occluded arm. Sample a smooth local offset at the wrist.
        offsets = np.zeros_like(field)
        weight = np.zeros((h, w), np.float32)
        for node in control:
            wx, wy = xy[node] - origin
            at_wrist = [
                cv2.getRectSubPix(channel, (1, 1), (wx, wy))[0, 0]
                for channel in cv2.split(field)
            ]
            delta = source[1][node] - at_wrist
            radius = 30 + 0.6 * np.linalg.norm(delta)
            influence = np.exp(-((xx - wx) ** 2 + (yy - wy) ** 2) / (radius**2))
            offsets += influence[:, :, None] * delta
            weight += influence
        field += offsets / np.maximum(1, weight[:, :, None])
        if len(control) == 1:
            # The free arm changes visible sides as the torso turns. Tuck it
            # behind the torso on one drawing and reveal it on the next.
            face, belt, wrist = source[1][[0, 7, 6]]
            side = np.sign(wrist[0] - belt[0])
            sample_x, sample_y = field[:, :, 0], field[:, :, 1]
            depth = np.clip((sample_y - face[1]) / (belt[1] - face[1]), 0, 1)
            center_x = face[0] * (1 - depth) + belt[0] * depth
            outside = np.maximum(0, (sample_x - center_x) * side - 23)
            vertical = np.clip((sample_y - face[1] - 25) / 32, 0, 1) * np.clip(
                (wrist[1] + 38 - sample_y) / 25, 0, 1
            )
            hidden = min(0.87, 2.8 * (u if source is a else 1 - u)) * vertical
            wipe = np.clip(outside / 8, 0, 1)
            field[:, :, 0] += side * abs(wrist[0] - belt[0]) * hidden * wipe
    return coords, maps


def compose_body(a, b, u, coords, maps, skin):
    rgba = []
    for key, mp in zip((a, b), maps):
        raw = np.asarray(key[0][skin])
        rgba.append(
            cv2.remap(
                raw, mp, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT
            ).astype(float)
        )
    left, right = rgba
    if u == 0 or u == 1:
        pic = Image.new("RGBA", SIZE)
        pic.paste(Image.fromarray((left if u == 0 else right).astype("uint8")), coords)
        return pic
    # Use one opaque silhouette through a disocclusion. Average only shared
    # painted pixels, avoiding transparent shadows of hands at the other key.
    blend = np.clip((u - 0.20) / 0.6, 0, 1)
    nearest = left if u < 0.5 else right
    shared = (np.minimum(left[:, :, 3], right[:, :, 3]) / 255.0)[:, :, None]
    avg = left * (1 - blend) + right * blend
    output = nearest * (1 - shared) + avg * shared
    output[:, :, 3] = nearest[:, :, 3]
    pic = Image.new("RGBA", SIZE)
    pic.paste(Image.fromarray(output.clip(0, 255).astype("uint8")), coords)
    return pic


def draw_prop(pic, art, point, anchor, height, deg):
    # The art's vertical axis points toward its tip. Angles are in screen space.
    th = np.deg2rad(deg + 90)
    s = height / art.height
    mat = s * np.array([[np.cos(th), -np.sin(th)], [np.sin(th), np.cos(th)]])
    orig = np.asarray(anchor) * np.array(art.size)
    at = point - mat @ orig
    warp = cv2.warpAffine(
        np.asarray(art), np.column_stack([mat, at]), SIZE, flags=cv2.INTER_LINEAR
    )
    pic.alpha_composite(Image.fromarray(warp))
    return lambda x, y: mat @ (np.array([x, y]) * art.size) + at


def interp(values, idx, j, u):
    return (1 - u) * values[idx] + u * values[j]


def hardware(body, pts, name, idx, j, u, frame, props, equipment=None):
    p = dict(zip(NAMES, pts))
    layer = Image.new("RGBA", SIZE)
    position = p["hn"]
    anchors = {"handNear": p["hn"], "handFar": p["hf"]}
    if name == "sword":
        a = interp(DATA["clips"][name]["bladeAngles"], idx, j, u)
        tr = draw_prop(layer, props["sword"], position, (0.50, 0.87), 108, a)
        anchors["bladeTip"] = tr(0.5, 0)
    elif name == "cast":
        staff = equipment or {}
        a = interp(staff.get("angles", [-83, -113, -109, -37, -43, -83]), idx, j, u)
        tr = draw_prop(
            layer,
            props["staff"],
            position,
            staff.get("grip", (0.5, 0.39)),
            staff.get("height", 219),
            a,
        )
        anchors["castOrigin"] = tr(0.50, 0.055)
    elif name == "bow":
        position = p["hf"]
        a = interp([-70, -82, -89, -89, -88, -72], idx, j, u)
        tr = draw_prop(layer, props["bow"], position, (0.84, 0.5), 116, a)
        top = tr(0.11, 0.034)
        bottom = tr(0.10, 0.974)
        drawing = p["hn"]
        neutral = (top + bottom) / 2
        release = DATA["clips"]["bow"]["event"]["time"] * 25
        if frame < release:
            engagement = np.clip((frame - 5) / 6, 0, 1) * np.clip(
                (35 - frame) / 6, 0, 1
            )
            nock = neutral * (1 - engagement) + drawing * engagement
        else:
            nock = neutral + (position - neutral) * (
                0.14 * np.exp(-(frame - release) / 2) * np.cos((frame - release) * 2)
            )
        d = ImageDraw.Draw(layer)
        d.line(
            [tuple(top), tuple(nock), tuple(bottom)], fill=(224, 213, 181, 245), width=2
        )
        aim = unit(position - nock)
        aim = unit(np.array([max(0.5, aim[0]), np.clip(aim[1], -0.32, 0.32)]))
        if frame < release:
            angle = np.rad2deg(np.arctan2(aim[1], aim[0]))
            draw_prop(layer, props["arrow"], nock, (0.50, 0.96), 119, angle)
        anchors.update(
            bowGrip=position,
            stringNock=nock,
            projectileOrigin=position + aim * 17,
            projectileAxis=aim,
        )
    raw = body.copy()
    raw.alpha_composite(layer)
    if name in ("sword", "cast", "bow"):
        # Keep the actual fingers visible in front of the separately drawn grip.
        y, x = np.mgrid[: SIZE[1], : SIZE[0]]
        dx = (x - position[0]) / 6
        dy = (y - position[1]) / 6.5
        edge = np.clip((1.22 - np.sqrt(dx * dx + dy * dy)) / 0.35, 0, 1)
        alpha = np.array(body.getchannel("A")) * edge
        hand = body.copy()
        hand.putalpha(Image.fromarray(alpha.astype("uint8")))
        raw.alpha_composite(hand)
    return raw, {k: np.round(v, 3).tolist() for k, v in anchors.items()}


def pack(frames, out, name):
    limit = 2048
    entries = {}
    placements = []
    x = y = row_h = 0
    used = 0
    for i, pic in enumerate(frames):
        b = pic.getchannel("A").getbbox()
        if not b:
            raise ValueError(name + " has an empty frame")
        rect = pic.crop(b)
        w, h = rect.size
        if x + w + 2 > limit:
            x = 0
            y += row_h + 2
            row_h = 0
        placements.append((rect, x + 1, y + 1))
        used = max(used, x + w + 2)
        entries[f"{name}-{i:02}"] = dict(
            frame=dict(x=x + 1, y=y + 1, w=w, h=h),
            trimmed=True,
            rotated=False,
            spriteSourceSize=dict(x=b[0], y=b[1], w=w, h=h),
            sourceSize=dict(w=SIZE[0], h=SIZE[1]),
            pivot=dict(x=ROOT[0] / SIZE[0], y=ROOT[1] / SIZE[1]),
        )
        x += w + 2
        row_h = max(row_h, h)
    atlas = Image.new("RGBA", (used, y + row_h + 2))
    if max(atlas.size) > 2048:
        raise ValueError((name, atlas.size))
    for patch, x, y in placements:
        atlas.paste(patch, (x, y))
    out.mkdir(exist_ok=True, parents=True)
    atlas.save(out / (name + ".png"))
    (out / (name + ".json")).write_text(
        json.dumps(
            dict(
                frames=entries,
                meta=dict(
                    image=name + ".png",
                    size=dict(w=atlas.width, h=atlas.height),
                    scale="1",
                ),
            ),
            separators=(",", ":"),
        )
        + "\n"
    )


def build(name, assets, out):
    clip = DATA["clips"][name]
    prepared = keys(name, assets)
    props = assets_from(assets)
    skins = ["teal", "ochre"]
    frames = {k: [] for k in skins}
    sockets = []
    for f in range(clip["frames"]):
        ti = clip["ticks"]
        n = max(0, min(len(ti) - 2, np.searchsorted(ti, f, side="right") - 1))
        idx, j = clip["order"][n : n + 2]
        u = (f - ti[n]) / (ti[n + 1] - ti[n])
        u = u * u * (3 - 2 * u)
        if idx == j:
            u = 0.0  # Reuse the exact registered pose throughout intentional holds.
        a, b = prepared[idx], prepared[j]
        v = (1 - u) * a[2] + u * b[2]
        points = (1 - u) * a[3] + u * b[3]
        if name == "sword" and f > clip["ticks"][3] and 0 < u < 1:
            coords, maps = recovery_maps(a, b, u)
            # Locate the visible free hand on the same exposure as its silhouette.
            view = 0 if u < 0.5 else 1
            sampled = maps[view] - (a, b)[view][1][6]
            error = (sampled * sampled).sum(axis=2)
            y, x = np.unravel_index(error.argmin(), error.shape)
            if error[y, x] < 4:
                points[6] = np.asarray(coords) + [x, y]
        else:
            coords, maps = remap_pair(v, a[1], b[1])
        for si, skin in enumerate(skins):
            body = compose_body(a, b, u, coords, maps, si)
            pic, anchors = hardware(body, points, name, idx, j, u, f, props)
            frames[skin].append(pic)
        sockets.append(anchors)
    for skin in skins:
        pack(frames[skin], out / skin, name)
    meta = dict(
        fps=clip["fps"],
        frameCount=len(sockets),
        duration=len(sockets) / clip["fps"],
        repeat=0,
        terminal="hold-last" if name == "death" else "ready",
        events=[dict(clip["event"], frame=round(clip["event"]["time"] * clip["fps"]))],
        sockets=sockets,
    )
    (out / (name + "-motion.json")).write_text(
        json.dumps(meta, separators=(",", ":")) + "\n"
    )
    print(name, len(sockets), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--assets", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--clip", choices=list(DATA["clips"]))
    args = parser.parse_args()
    for name in [args.clip] if args.clip else DATA["clips"]:
        build(name, args.assets, args.out)
