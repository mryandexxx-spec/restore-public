"""Film the delivered, trimmed Phaser atlases at their native event times."""

import argparse, json, math, subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).parent


def read_clip(folder, clip):
    with Image.open(folder / (clip + ".png")) as atlas:
        frames = []
        for entry in json.loads((folder / (clip + ".json")).read_text())[
            "frames"
        ].values():
            r, s = entry["frame"], entry["spriteSourceSize"]
            frames.append(
                (
                    atlas.crop((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"])),
                    (s["x"], s["y"]),
                )
            )
    return frames, json.loads((folder / (clip + "-motion.json")).read_text())


def font(n, bold=False):
    return ImageFont.truetype(
        "/usr/share/fonts/truetype/dejavu/DejaVuSans"
        + ("-Bold" if bold else "")
        + ".ttf",
        n,
    )


def paint(frame, point, offset, patch):
    x = round(point[0] + offset[0])
    y = round(point[1] + offset[1])
    frame.paste(patch, (x, y), patch)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--movie", type=Path, required=True)
    opt = parser.parse_args()
    base = (
        HERE.parent if (HERE.parent / "build_actions.py").exists() else HERE / "factory"
    )
    arrow = (
        Image.open(base / "art" / "arrow-prop.png")
        .convert("RGBA")
        .resize((10, 119), Image.Resampling.LANCZOS)
    )
    roles = {"ivan": "bow", "yaga": "cast"}
    names = {"ivan": "Иван-царевич", "yaga": "Баба-яга"}
    clips = {
        hero: {
            c: read_clip(opt.out / hero, c)
            for c in [role, "walk", "idle", "hit", "death"]
        }
        for hero, role in roles.items()
    }
    plan = [
        ("role", "Выстрел и колдовство", 2.30),
        ("role", "Выстрел и колдовство", 2.30),
        ("walk", "Ходьба", 2.55),
        ("hit", "Получение удара", 1.25),
        ("death", "Падение", 2.23),
    ]
    W, H = 824, 454
    rate = 50
    paper = "#e9e5d9"
    ink = "#283e32"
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
            str(opt.movie),
        ],
        stdin=subprocess.PIPE,
    )
    title, sub = font(24, True), font(20, True)
    for act, label, duration in plan:
        top = Image.new("RGB", (W, H), paper)
        t = ImageDraw.Draw(top)
        t.rectangle((0, 0, W, 48), fill=ink)
        t.text((19, 8), label, font=title, fill="#fff9e8")
        for tick in range(round(duration * rate)):
            elapsed = tick / rate
            board = top.copy()
            for col, (hero, role) in enumerate(roles.items()):
                clip = role if act == "role" else act
                fs, m = clips[hero][clip]
                frame = (
                    (int(elapsed * m["fps"]) % len(fs))
                    if m["repeat"] == -1
                    else min(len(fs) - 1, int(elapsed * m["fps"]))
                )
                pane = Image.new("RGB", (W // 2, 405), paper)
                d = ImageDraw.Draw(pane)
                d.text((20, 12), names[hero], font=sub, fill=ink)
                gy = 362
                ox, oy = 153 - 273, gy - 344
                d.line((10, gy, 403, gy), fill="#b5b6a4")
                if clip == "walk":
                    scroll = round(elapsed * (224 if hero == "ivan" else 217)) % 62
                    for v in range(-1, 9):
                        d.line(
                            (v * 62 - scroll, gy + 2, v * 62 - scroll - 4, gy + 5),
                            fill="#b7b7a4",
                        )
                patch, pos = fs[frame]
                paint(pane, pos, (ox, oy), patch)
                if clip == role:
                    ev = m["events"][0]
                    dt = elapsed - ev["time"]
                    if dt >= 0:
                        pose = m["sockets"][ev["frame"]]
                        a = clip == "bow"
                        origin = pose["projectileOrigin" if a else "castOrigin"]
                        dx, dy = pose["projectileAxis"] if a else (1, -0.12)
                        x = ox + origin[0] + dt * (530 if a else 400) * dx
                        y = oy + origin[1] + dt * (530 if a else 400) * dy
                        if a:
                            spr = arrow.rotate(
                                -90 - math.degrees(math.atan2(dy, dx)),
                                Image.Resampling.BICUBIC,
                                expand=True,
                            )
                            cx = x - dx * 57
                            cy = y - dy * 57
                            paint(
                                pane,
                                (cx - spr.width / 2, cy - spr.height / 2),
                                (0, 0),
                                spr,
                            )
                        else:
                            for q in reversed(range(8)):
                                rr = max(1, 7 - q * 0.75)
                                xx = x - q * 4.5
                                yy = y + 0.5 * q
                                d.ellipse(
                                    (xx - rr, yy - rr, xx + rr, yy + rr),
                                    fill=("#648474" if q else "#ffdfa0"),
                                )
                board.paste(pane, (col * 412, 49))
            ImageDraw.Draw(board).line((411, 62, 411, 437), fill="#cdcabb")
            proc.stdin.write(board.tobytes())
    proc.stdin.close()
    if proc.wait():
        raise RuntimeError("FFmpeg")


if __name__ == "__main__":
    main()
