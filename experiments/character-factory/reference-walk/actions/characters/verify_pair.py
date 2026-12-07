"""Check the real offline player, clip events and texture boundaries."""

import argparse, json, hashlib, math
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
from review_pair import read_clip


def verify_static(out):
    manifest = json.loads((out / "manifest.json").read_text())
    result = {}
    for hero, p in manifest["characters"].items():
        result[hero] = {}
        for c in p["clips"]:
            folder = out / hero
            seq, m = read_clip(folder, c)
            assert m["frameCount"] == len(seq) == len(m["sockets"])
            atlas = Image.open(folder / (c + ".png"))
            assert max(atlas.size) <= 2048
            for patch, (x, y) in seq:
                assert (
                    x > 0 and y > 0 and x + patch.width < 512 and y + patch.height < 392
                ), (hero, c, x, y, patch.size)

            def digest(item):
                patch, pos = item
                return hashlib.sha256(patch.tobytes() + str(pos).encode()).hexdigest()

            if c == "death":
                assert len({digest(s) for s in seq[-7:]}) == 1
            if c in ("hit", "cast"):
                assert digest(seq[0]) == digest(seq[-1])
            e = m["events"]
            assert all(round(k["time"] * m["fps"]) == k["frame"] for k in e)
            if c == "bow":
                ev = e[0]["frame"]
                s = m["sockets"][ev]
                assert math.isclose(math.hypot(*s["projectileAxis"]), 1, abs_tol=0.002)
                prev = m["sockets"][ev - 1]
                tip = [
                    prev["stringNock"][k] + prev["projectileAxis"][k] * 114.24
                    for k in (0, 1)
                ]
                gap = math.dist(tip, s["projectileOrigin"])
                assert gap < 24, (hero, c, gap)
            result[hero][c] = {
                "frames": len(seq),
                "atlasSize": atlas.size,
                "event": e,
                "distinctFrames": len({digest(s) for s in seq}),
            }
    return result


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--html", type=Path, required=True)
    p.add_argument("--chromium", required=True)
    p.add_argument("--report", type=Path, required=True)
    opt = p.parse_args()
    data = verify_static(opt.out)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=opt.chromium, args=["--no-sandbox"]
        )
        page = browser.new_page(
            viewport={"width": 430, "height": 760}, is_mobile=True, has_touch=True
        )
        errors = []
        network = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on(
            "request",
            lambda r: (
                network.append(r.url) if r.url.startswith(("http:", "https:")) else None
            ),
        )
        page.goto(opt.html.resolve().as_uri())
        page.wait_for_function("window.review?.ready")
        for hero, clips in data.items():
            page.locator('[data-hero="' + hero + '"]').click()
            page.wait_for_function("h=>review.ready&&review.hero===h", arg=hero)
            for clip, m in clips.items():
                before = page.evaluate("review.finished")
                page.locator('[data-clip="' + clip + '"]').click()
                page.wait_for_function(
                    "([c,b])=>review.ready&&review.clip===c&&review.finished>b",
                    arg=[clip, before],
                )
                got = page.evaluate(
                    "({visited:[...new Set(review.visited)],events:review.events,last:actor.frame.name})"
                )
                # A loop drops old history and may advance one additional frame.
                assert set(got["visited"]) == set(range(m["frames"])), (hero, clip, got)
                assert got["events"] == [e["name"] for e in m["event"]], (
                    hero,
                    clip,
                    got,
                )
                if clip == "death":
                    page.wait_for_timeout(220)
                    assert page.evaluate("actor.frame.name") == "death-35"
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.set_viewport_size({"width": 844, "height": 390})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.locator("#speed").select_option("0.5")
        for hero, signal in [("ivan", "release"), ("yaga", "cast")]:
            page.locator(f"[data-hero={hero}]").click()
            page.wait_for_function(
                "([h,e])=>review.ready&&review.hero===h&&review.events.includes(e)&&effect!==null",
                arg=[hero, signal],
            )
            start = page.evaluate(
                "({x:effect.x,y:effect.y,t:effect.t,body:actor.x,arrow:!!effect.image})"
            )
            page.wait_for_function("t=>effect&&effect.t>t+.09", arg=start["t"])
            assert page.evaluate("actor.x") == start["body"]
            if signal == "release":
                assert start["arrow"] and page.evaluate("effect.image.x-effect.x") > 20
            else:
                assert (
                    not start["arrow"] and page.evaluate("ink.commandBuffer.length") > 0
                )
                assert page.evaluate("effect.t*400*effect.dir[0]") > 20
            assert page.evaluate("review.events") == [signal]
        page.locator("[data-clip=cast]").click()
        page.wait_for_function(
            "review.ready&&review.clip==='cast'&&!review.events.length"
        )
        page.locator("[data-clip=hit]").click()
        page.wait_for_function("review.clip==='hit'&&review.events.includes('hurt')")
        assert page.evaluate("effect===null")
        assert not errors and not network and not page.evaluate("review.errors"), (
            errors,
            network,
        )
        result = {
            "engine": page.evaluate("Phaser.VERSION"),
            "browser": browser.version,
            "clips": data,
            "halfSpeed": True,
            "independentProjectiles": ["arrow", "spell"],
            "viewports": [[430, 760], [844, 390]],
            "interruption": True,
            "offline": True,
            "errors": errors,
        }
        browser.close()
        opt.report.write_text(json.dumps(result, indent=2) + "\n")


if __name__ == "__main__":
    main()
