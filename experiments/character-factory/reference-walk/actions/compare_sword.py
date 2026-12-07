"""Film the two sword exports in sync and check the scope of the correction."""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess

from PIL import Image, ImageDraw

from review_film import decode, font

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--before", type=Path, required=True)
parser.add_argument("--after", type=Path, required=True)
parser.add_argument("--movie", type=Path, required=True)
parser.add_argument("--report", type=Path, required=True)
args = parser.parse_args()
before, after = args.before, args.after
clip = "sword"


def logical_frames(folder, skin):
    frames = []
    for patch, pos in decode(folder / skin, clip):
        frame = Image.new("RGBA", (512, 392))
        frame.paste(patch, pos)
        frames.append(frame)
    return frames


old, new = [
    json.loads((path / "sword-motion.json").read_text()) for path in (before, after)
]
contact = old["events"][0]["frame"]
assert old["events"] == new["events"] and old["fps"] == new["fps"] == 25
assert old["duration"] == new["duration"] == 1.2 and contact == 12
assert old["sockets"][: contact + 1] == new["sockets"][: contact + 1]
same = {}
all_frames = {}
for skin in ("teal", "ochre"):
    a, b = [logical_frames(path, skin) for path in (before, after)]
    assert len(a) == len(b) == 30
    same[skin] = [i for i in range(len(b)) if a[i].tobytes() == b[i].tobytes()]
    assert all(i in same[skin] for i in range(contact + 1))
    assert b[0].tobytes() == b[-1].tobytes() == b[-2].tobytes()
    all_frames[skin] = a, b

unchanged = {}
for file in sorted(before.rglob("*")):
    if file.is_file() and not file.name.startswith("sword"):
        relative = file.relative_to(before)
        data = file.read_bytes()
        assert data == (after / relative).read_bytes(), relative
        unchanged[str(relative)] = hashlib.sha256(data).hexdigest()

args.report.write_text(
    json.dumps(
        dict(
            contact=old["events"][0],
            seconds=1.2,
            identicalSwordFrames=same,
            identicalFiles=unchanged,
        ),
        indent=2,
    )
    + "\n"
)

width, height = 800, 498
title, label, small = font(27, True), font(21, True), font(17)
schedule = [
    ("Удар целиком", "Обычная скорость", list(range(30)) + [29] * 10, 1),
    ("Удар целиком", "Обычная скорость", list(range(30)) + [29] * 10, 1),
    ("Возврат в стойку", "Замедление ×0,5", list(range(contact, 30)) + [29] * 5, 2),
    ("Возврат в стойку", "Замедление ×0,5", list(range(contact, 30)) + [29] * 5, 2),
]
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
        f"{width}x{height}",
        "-r",
        "25",
        "-i",
        "-",
        "-c:v",
        "libx264",
        "-crf",
        "17",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(args.movie),
    ],
    stdin=subprocess.PIPE,
)
for heading, speed, indices, repeats in schedule:
    template = Image.new("RGB", (width, height), "#ece8de")
    d = ImageDraw.Draw(template)
    d.rectangle((0, 0, width, 67), fill="#273a34")
    d.text((24, 16), heading, font=title, fill="#fbf8ef")
    d.text((width - 24, 33), speed, font=small, fill="#f7edce", anchor="rm")
    d.line((400, 83, 400, 474), fill="#c9c4b8")
    for col, caption in enumerate(("Было", "Исправлено")):
        d.text((24 + 400 * col, 85), caption, font=label, fill="#20372c")
        d.line((16 + 400 * col, 459, 384 + 400 * col, 459), fill="#b1aa9b")
    for i in indices:
        img = template.copy()
        for col, seq in enumerate(all_frames["teal"]):
            # One registration, scale and floor for both takes.
            patch = seq[i].crop((113, 0, 510, 350))
            img.paste(patch, (400 * col, 115), patch)
        proc.stdin.write(img.tobytes() * repeats)
proc.stdin.close()
if proc.wait():
    raise RuntimeError("FFmpeg could not finish the comparison")
