"""Occlusion-aware gait. Registered painted legs cross underneath an intact garment."""

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from tracked_walk import frame_pose


def segment_distance(x, y, a, b):
    v = b - a
    t = np.clip(((x - a[0]) * v[0] + (y - a[1]) * v[1]) / (v @ v + 1.0e-6), 0, 1)
    return (x - a[0] - t * v[0]) ** 2 + (y - a[1] - t * v[1]) ** 2


def chain(points, side):
    knee, ankle = points[8 + side], points[10 + side]
    hip = points[7] + [(-7 if side == 0 else 7), 14]
    return np.array([hip, knee, ankle, ankle + [12, 8]])


def inverse_limb(grid, current, source):
    def register(start, end):
        a, b = current[end] - current[start], source[end] - source[start]
        dot = (b @ a) / (a @ a)
        turn = (a[0] * b[1] - a[1] * b[0]) / (a @ a)
        delta = grid - current[start]
        return (
            source[start]
            + delta * dot
            + np.stack((-delta[:, :, 1], delta[:, :, 0]), axis=-1) * turn
        )

    thigh = register(0, 1)
    shin = register(1, 2)
    axis = current[2] - current[1]
    axis /= np.linalg.norm(axis)
    along = (grid - current[1]) @ axis
    w = np.clip((along + 7) / 14, 0, 1)[:, :, None]
    return np.asarray(1.5 * ((1 - w) * thigh + w * shin), np.float32)


# Clockwise garment landmarks. Matching hem points preserve the skirt opening
# over the rising knee. Boots are drawn underneath it, as in the master.
SKIRTS = [
    [
        (102, 104),
        (133, 104),
        (147, 139),
        (159, 164),
        (136, 175),
        (108, 182),
        (80, 177),
        (87, 142),
    ],
    [
        (109, 102),
        (140, 103),
        (174, 141),
        (163, 153),
        (146, 160),
        (128, 174),
        (101, 174),
        (103, 140),
    ],
    [
        (101, 103),
        (133, 103),
        (146, 140),
        (159, 166),
        (135, 177),
        (111, 181),
        (76, 177),
        (87, 141),
    ],
    [
        (114, 101),
        (145, 101),
        (181, 137),
        (166, 150),
        (150, 157),
        (132, 175),
        (101, 176),
        (105, 141),
    ],
]


def layer_tile(tile, weight):
    a = np.asarray(tile).copy()
    a[:, :, 3] = np.rint(a[:, :, 3] * weight).astype("uint8")
    return Image.fromarray(a)


def prepare(hero, keys, from_key, edge, engine):
    scale = engine.SCALE
    offset = engine.transform("bow")
    y, x = np.mgrid[:324, :384] / 1.5
    feet = []
    skirts = []
    for k, source in enumerate(keys[6:10]):
        pts = (source[3] - offset) / scale
        legs = [chain(pts, s) for s in (0, 1)]
        distances = [
            np.minimum.reduce(
                [segment_distance(x, y, a, b) for a, b in zip(leg, leg[1:])]
            )
            for leg in legs
        ]
        geom = []
        for side, leg in enumerate(legs):
            chosen = distances[side] <= distances[1 - side]
            # Extend edges hidden under the robe by two texels.
            cover = ndimage.maximum_filter(chosen, 5) * (
                y >= (114 if hero == "ivan" else 148)
            )
            # Exclude sleeves and hands extending alongside the legs.
            cover &= distances[side] < (14.5 if hero == "ivan" else 16.5) ** 2
            if hero == "ivan":
                red, green, blue = np.asarray(source[0][0], dtype=float)[
                    :, :, :3
                ].transpose(2, 0, 1)
                cover &= ~((y < 128) & (red > 1.22 * blue) & (red > 1.27 * green))
            labels, n = ndimage.label(cover & (np.asarray(source[0][0])[:, :, 3] > 105))
            if n:
                main = np.argmax(np.bincount(labels.ravel())[1:]) + 1
                cover &= ndimage.maximum_filter(labels == main, 5)
            geom.append(([layer_tile(source[0][0], cover)], None, None, leg))
        if hero == "yaga":
            poly = np.asarray(SKIRTS[k], float)
            mask = Image.new("L", source[0][0].size)
            ImageDraw.Draw(mask).polygon([tuple(pt * 1.5) for pt in poly], fill=255)
            src = np.vstack((poly, edge))
            target = poly.copy()
            target[:2] += np.array([117.0, 105.0]) - poly[:2].mean(axis=0)
            target[2:] += np.array([-3.0, 0.0])
            dst = np.vstack((target, edge))
            skirts.append(
                (
                    [layer_tile(source[0][0], np.asarray(mask) / 255.0)],
                    src * 1.5,
                    dst * scale + offset,
                    None,
                )
            )
        feet.append(geom)
    p = (keys[0][3] - offset) / scale
    hem = (
        [
            (0, 123),
            (94, 123),
            (97, 125.5),
            (126, 128.8),
            (128, 126),
            (132, 129),
            (145, 125),
            (153, 123),
            (256, 123),
        ]
        if hero == "ivan"
        else [
            (0, 168),
            (89, 168),
            (91, 172),
            (98, 174),
            (109, 176),
            (118, 178),
            (124, 175),
            (132, 178),
            (140, 176),
            (149, 170),
            (155, 169),
            (256, 169),
        ]
    )
    contour = np.interp(x, [k[0] for k in hem], [k[1] for k in hem])
    upper = np.clip(1 + (contour - y) * 1.5, 0, 1)
    if hero == "yaga":
        upper = np.minimum(upper, np.clip((130 - y) / 9, 0, 1))
    top = layer_tile(keys[0][0][0], upper)
    yy, xx = np.mgrid[0 : engine.SIZE[1], 0 : engine.SIZE[0]]
    grid = (np.dstack((xx, yy)) - offset) / scale
    return feet, top, p, [frame_pose(f) for f in range(24)], grid, skirts


def render(hero, frame, frames, prepared, edge, engine, from_key):
    feet, coat, neutral, track, grid, skirts = prepared
    phase = frame / frames
    theta = 2 * np.pi * phase
    i = int(phase * 4)
    j = (i + 1) % 4
    u = phase * 4 - i
    body = Image.new("RGBA", engine.SIZE)
    for side in (1, 0):
        a, b = feet[i][side], feet[j][side]
        # Fixed topology within each leg prevents a crossing shin from sampling
        # material on the other boot or across the skirt.
        # Preserve the non-linear swing, knee lift and boot roll between the
        # four drawings using residuals from the accepted measured stride.
        limb = "near" if side == 0 else "far"
        shape = (1 - u) * a[3] + u * b[3]
        for k, joint in enumerate(("Hip", "Knee", "Ankle", "Toe")):
            node = limb + joint
            residual = track[frame][node] - (
                (1 - u) * track[i * 6][node] + u * track[j * 6][node]
            )
            shape[k] += 0.49 * residual
        maps = [inverse_limb(grid, shape, exposure[3]) for exposure in (a, b)]
        part = engine.compose_body(a, b, u, (0, 0), maps, 0)
        body.alpha_composite(part)
    if skirts:
        a, b = skirts[i], skirts[j]
        origin, maps = engine.remap_pair((1 - u) * a[2] + u * b[2], a[1], b[1])
        body.alpha_composite(engine.compose_body(a, b, u, origin, maps, 0))
    p = neutral.copy()
    lift = 0.59 * (track[frame]["hip"][1] - track[0]["hip"][1])
    p[:8, 1] += lift
    p[0] += [1.4 * np.sin(theta), 0.4 * np.cos(theta)]
    for s, sign in [(0, 1), (1, -1)]:
        for index, amount in zip([1 + 3 * s, 2 + 3 * s, 3 + 3 * s], [1.6, 4.2, 7.3]):
            p[index, 0] += sign * amount * np.cos(theta)
            p[index, 1] += 0.8 * np.sin(theta) * sign
    p[7, 0] += 0.85 * np.sin(theta)
    p[8:10, 0] += 2.8 * np.cos(theta)
    fixed = from_key(coat, neutral, p)
    origin, maps = engine.remap_pair(fixed[2], fixed[1], fixed[1])
    top = engine.compose_body(fixed, fixed, 0, origin, maps, 0)
    body.alpha_composite(top)
    return body, p * engine.SCALE + engine.transform("bow")
