"""Film the delivered atlases at their native timing, including independent effects."""

import argparse, json, math, subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

RATE = 50
W, H = 780, 490
NAMES = {
    "sword": "Удар мечом",
    "bow": "Стрельба из лука",
    "cast": "Колдовство",
    "hit": "Получение удара",
    "death": "Смерть",
}
PAPER = "#e9e5db"
INK = "#263a33"


def font(size, bold=False):
    return ImageFont.truetype(
        "/usr/share/fonts/truetype/dejavu/DejaVuSans"
        + ("-Bold" if bold else "")
        + ".ttf",
        size,
    )


def decode(folder, clip):
    a = Image.open(folder / (clip + ".png")).convert("RGBA")
    items = json.loads((folder / (clip + ".json")).read_text())["frames"]
    result = []
    for v in items.values():
        box = v["frame"]
        x, y = box["x"], box["y"]
        crop = a.crop((x, y, x + box["w"], y + box["h"]))
        s = v["spriteSourceSize"]
        result.append((crop, (s["x"], s["y"])))
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("output", "assets", "out"):
        p.add_argument("--" + name, required=True, type=Path)
    args = p.parse_args()
    arrow = (
        Image.open(args.assets / "arrow-prop.png")
        .convert("RGBA")
        .resize((12, 117), Image.Resampling.LANCZOS)
    )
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
            str(RATE),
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
            str(args.out),
        ],
        stdin=subprocess.PIPE,
    )
    elapsed = 0
    for n, (name, title) in enumerate(NAMES.items()):
        m = json.loads((args.output / (name + "-motion.json")).read_text())
        fps = m["fps"]
        event = m["events"][0]
        skins = ["teal"] if name == "death" else ["teal", "ochre"]
        start = elapsed
        for skin in skins:
            sprites = decode(args.output / skin, name)
            hold = 1.30 if name == "death" else (0.52 if name == "hit" else 0.34)
            duration = m["duration"] + hold
            for tick in range(round(duration * RATE)):
                t = tick / RATE
                index = min(m["frameCount"] - 1, int(t * fps + 1e-7))
                patch, (px, py) = sprites[index]
                f = Image.new("RGB", (W, H), PAPER)
                d = ImageDraw.Draw(f)
                d.rectangle((0, 0, W, 68), fill=INK)
                d.text((25, 12), title, font=font(31, True), fill="#f5f2e7")
                d.text(
                    (25, 83),
                    "Бирюзовый костюм" if skin == "teal" else "Охристый костюм",
                    font=font(18),
                    fill="#536859",
                )
                dx, dy = 60, 56
                floor = 344 + dy - 2
                d.line((27, floor, W - 24, floor), fill="#bfc3ad")
                for xx in range(29, W - 25, 35):
                    d.line((xx, floor + 1, xx - 4, floor + 4), fill="#a4ac99", width=2)
                f.paste(patch, (dx + px, dy + py), patch)
                if t >= event["time"] and name in ("bow", "cast"):
                    sec = t - event["time"]
                    p0 = m["sockets"][event["frame"]]
                    if name == "bow":
                        x, y = p0["projectileOrigin"]
                        vx, vy = p0["projectileAxis"]
                        x += dx + sec * 550 * vx
                        y += dy + sec * 550 * vy
                        angle = math.atan2(vy, vx)
                        af = arrow.rotate(
                            -90 - math.degrees(angle),
                            expand=True,
                            resample=Image.Resampling.BICUBIC,
                        )
                        # Position by shaft midpoint relative to the tip socket.
                        f.paste(
                            af,
                            (
                                round(x - 57 * vx - af.width * 0.5),
                                round(y - 57 * vy - af.height * 0.5),
                            ),
                            af,
                        )
                    else:
                        x, y = p0["castOrigin"]
                        x += dx + sec * 420
                        y += dy - sec * 38
                        for j in range(7, -1, -1):
                            r = max(1, 6 - j * 0.66)
                            xx = x - j * 4.4
                            yy = y + j * 0.4
                            d.ellipse(
                                (xx - r, yy - r, xx + r, yy + r),
                                fill=("#7bbba1" if j else "#f7d67a"),
                            )
                labels = list(NAMES)
                width = (W - 50) / 5
                for j in range(5):
                    d.rounded_rectangle(
                        (25 + width * j, 459, 20 + width * (j + 1), 464),
                        radius=2,
                        fill=("#436553" if j == n else "#bdc5b5"),
                    )
                proc.stdin.write(f.tobytes())
            elapsed += round(duration * RATE) / RATE
        print(name, round(start, 2), round(elapsed, 2))
    proc.stdin.close()
    if proc.wait():
        raise RuntimeError("FFmpeg")


if __name__ == "__main__":
    main()
