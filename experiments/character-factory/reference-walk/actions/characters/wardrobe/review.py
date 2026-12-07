"""Film the eight loadouts from the shipped WebP atlases."""

import argparse, json, math, subprocess
from pathlib import Path
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont

NAMES = {
    "prince": "Княжеский кафтан",
    "travel": "Дорожный кафтан",
    "forest": "Лесное платье",
    "winter": "Зимняя душегрея",
    "hunter": "Охотничий лук",
    "birch": "Берёзовый лук",
    "staff": "Посох",
    "broom": "Метла",
}


@lru_cache(maxsize=24)
def pictures(folder, key, clip):
    with Image.open(folder / key / (clip + ".webp")) as atlas:
        ranges = json.loads((folder / key / (clip + ".json")).read_text())["frames"]
        patches = []
        for e in ranges.values():
            s = e["spriteSourceSize"]
            r = e["frame"]
            x, y = r["x"], r["y"]
            patches.append(
                (atlas.crop((x, y, x + r["w"], y + r["h"])), (s["x"], s["y"]))
            )
    return patches


def main():
    p = argparse.ArgumentParser()
    for a in ("out", "arrow", "movie"):
        p.add_argument("--" + a, type=Path, required=True)
    a = p.parse_args()
    heroes = json.loads((a.out / "manifest.json").read_text())["heroes"]
    arrow = (
        Image.open(a.arrow).convert("RGBA").resize((10, 119), Image.Resampling.LANCZOS)
    )
    colors = ("#e8e4d8", "#293d33", "#fbf7eb")
    fonts = [
        ImageFont.truetype(
            "/usr/share/fonts/truetype/dejavu/DejaVuSans"
            + ("-Bold" if bold else "")
            + ".ttf",
            sz,
        )
        for sz, bold in [(22, True), (22, True), (16, False)]
    ]
    plan = [
        ("Исходные образы", 0, 0, "role", 2.24),
        ("Смена костюма", 1, 0, "role", 2.24),
        ("Смена оружия", 1, 1, "role", 2.24),
        ("Новое оружие с первым костюмом", 0, 1, "role", 2.24),
        ("Новые костюмы в движении", 1, 1, "walk", 2.05),
        ("Получение удара", 1, 1, "hit", 0.98),
        ("Падение", 1, 1, "death", 2.08),
    ]
    W, H, rate = 848, 460, 50
    proc = subprocess.Popen(
        [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            f"{W}x{H}",
            "-r",
            str(rate),
            "-i",
            "-",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "17",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            str(a.movie),
        ],
        stdin=subprocess.PIPE,
    )
    for label, cl, wp, action, seconds in plan:
        base = Image.new("RGB", (W, H), colors[0])
        d = ImageDraw.Draw(base)
        d.rectangle((0, 0, W, 44), fill=colors[1])
        d.text((20, 7), label, font=fonts[0], fill=colors[2])
        panes = []
        for col, (hero, h) in enumerate(heroes.items()):
            outfit = h["outfits"][cl]
            item = h["items"][wp]
            clip = h["role"] if action == "role" else action
            m = h["clips"][clip]
            pane = Image.new("RGB", (424, 412), colors[0])
            dr = ImageDraw.Draw(pane)
            dr.text(
                (16, 8),
                "Иван-царевич" if col == 0 else "Баба-яга",
                font=fonts[1],
                fill=colors[1],
            )
            dr.text(
                (16, 40),
                NAMES[outfit] + " · " + NAMES[item],
                font=fonts[2],
                fill="#4c5c50",
            )
            dr.line((12, 380, 412, 380), fill="#b0b4a1")
            layers = [pictures(a.out / hero, outfit, clip)]
            if m["sockets"]:
                layers.append(pictures(a.out / hero, item, clip))
            panes.append((pane, layers, m, item, clip))
        for tick in range(round(rate * seconds)):
            img = base.copy()
            time = tick / rate
            for col, (bg, layers, m, item, clip) in enumerate(panes):
                pane = bg.copy()
                dr = ImageDraw.Draw(pane)
                ox, oy = -110, 36
                idx = int(time * m["fps"])
                idx = (
                    idx % m["frames"]
                    if m["repeat"] == -1
                    else min(m["frames"] - 1, idx)
                )
                if clip == "walk":
                    for j in range(10):
                        xx = j * 60 - round(time * 215) % 60
                        dr.line((xx, 382, xx - 3, 385), fill="#b3b1a3")
                for frames in layers:
                    patch, (x, y) = frames[idx]
                    pane.paste(patch, (x + ox, y + oy), patch)
                if action == "role":
                    ev = m["event"]
                    t = time - ev["frame"] / m["fps"]
                    if t >= 0:
                        pose = m["sockets"][item][ev["frame"]]
                        is_arrow = clip == "bow"
                        pt = pose["projectileOrigin" if is_arrow else "castOrigin"]
                        dx, dy = pose["projectileAxis"] if is_arrow else (1, -0.12)
                        speed = 530 if is_arrow else 400
                        x = pt[0] + ox + dx * t * speed
                        y = pt[1] + oy + dy * t * speed
                        if is_arrow:
                            art = arrow.rotate(
                                -90 - math.degrees(math.atan2(dy, dx)),
                                Image.Resampling.BICUBIC,
                                expand=True,
                            )
                            pane.paste(
                                art,
                                (
                                    round(x - dx * 57 - art.width / 2),
                                    round(y - dy * 57 - art.height / 2),
                                ),
                                art,
                            )
                        else:
                            for j in reversed(range(8)):
                                r = 7 - 0.75 * j
                                xx = x - j * 4.5
                                yy = y + 0.5 * j
                                dr.ellipse(
                                    (xx - r, yy - r, xx + r, yy + r),
                                    fill="#628776" if j else "#ffe5a7",
                                )
                img.paste(pane, (col * 424, 45))
            ImageDraw.Draw(img).line((423, 58, 423, 440), fill="#c9c4b8")
            proc.stdin.write(img.tobytes())
    proc.stdin.close()
    if proc.wait():
        raise RuntimeError("FFmpeg")


if __name__ == "__main__":
    main()
