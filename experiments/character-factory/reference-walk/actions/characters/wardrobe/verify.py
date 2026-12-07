"""Check dimensional constraints, product combinations, independent switches and events."""

import argparse, json, math, hashlib
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright


def main():
    p = argparse.ArgumentParser()
    for k in ("out", "html", "report", "chromium"):
        p.add_argument("--" + k, type=Path, required=True)
    a = p.parse_args()
    heroes = json.loads((a.out / "manifest.json").read_text())["heroes"]
    count = 0
    atlases = 0
    results = {}
    for hero, h in heroes.items():
        for clip, m in h["clips"].items():
            armed = clip in ("idle", "walk", h["role"])
            assert set(m["sockets"]) == (set(h["items"]) if armed else set())
            for key in h["outfits"] + (h["items"] if armed else []):
                file = a.out / hero / key / (clip + ".webp")
                with Image.open(file) as im:
                    assert im.mode == "RGBA" and max(im.size) <= 2048
                    entries = json.loads(file.with_suffix(".json").read_text())[
                        "frames"
                    ]
                    assert len(entries) == m["frames"]
                    for e in entries.values():
                        s = e["spriteSourceSize"]
                        r = e["frame"]
                        assert (
                            0 < s["x"]
                            and 0 < s["y"]
                            and s["x"] + s["w"] < 512
                            and s["y"] + s["h"] < 392
                        ), (hero, key, clip, s)
                        assert (
                            0 <= r["x"]
                            and 0 <= r["y"]
                            and r["x"] + r["w"] <= im.width
                            and r["y"] + r["h"] <= im.height
                        )
                atlases += 1
            count += 4
            assert (
                len(
                    set(
                        (a.out / hero / o / (clip + ".webp")).read_bytes()
                        for o in h["outfits"]
                    )
                )
                == 2
            )
            if armed:
                assert (
                    len(
                        set(
                            (a.out / hero / o / (clip + ".webp")).read_bytes()
                            for o in h["items"]
                        )
                    )
                    == 2
                )
                for v in m["sockets"].values():
                    assert len(v) == m["frames"]
            if clip == "bow":
                for k in h["items"]:
                    e = m["event"]["frame"]
                    s = m["sockets"][k]
                    tip = [
                        s[e - 1]["stringNock"][j]
                        + 114.24 * s[e - 1]["projectileAxis"][j]
                        for j in (0, 1)
                    ]
                    assert math.dist(tip, s[e]["projectileOrigin"]) < 24
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=str(a.chromium), args=["--no-sandbox"])
        page = b.new_page(
            viewport={"width": 430, "height": 760}, is_mobile=True, has_touch=True
        )
        errs = []
        net = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.on(
            "request",
            lambda r: (
                net.append(r.url) if r.url.startswith(("http:", "https:")) else None
            ),
        )
        page.goto(a.html.resolve().as_uri())
        page.wait_for_function("window.review?.ready")
        for hero, h in heroes.items():
            page.select_option("#hero", hero)
            page.wait_for_function("h=>review.hero===h&&review.ready", arg=hero)
            if hero == "yaga":
                page.set_viewport_size({"width": 844, "height": 390})
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
            for outfit in h["outfits"]:
                for item in h["items"]:
                    for sel, v in [("outfit", outfit), ("item", item)]:
                        page.select_option("#" + sel, v)
                        page.wait_for_function(
                            "([k,v])=>review.ready&&review[k]===v", arg=[sel, v]
                        )
                    for clip, m in h["clips"].items():
                        page.locator('[data-clip="' + clip + '"]').click()
                        page.wait_for_function(
                            "c=>review.ready&&review.clip===c", arg=clip
                        )
                        # Advance the actual Phaser scene's playback in exact native frame increments.
                        got = page.evaluate(
                            """() => {let m=spec(),seen=new Set(),spawned=false;for(let i=0;i<=m.frames;i++){seen.add(review.frame);if(missile)spawned=true;update(1000/m.fps+.002);}return {n:seen.size,events:review.events,last:review.frame,spawned,body:body.texture.key,gear:gear.visible?gear.texture.key:null};}"""
                        )
                        assert got["n"] >= m["frames"] - 1 and got["events"] == (
                            [m["event"]["name"]] if m["event"] else []
                        ), (hero, outfit, item, clip, got)
                        assert got["spawned"] == (clip == h["role"])
                        assert page.evaluate("loaded.size<=4")
                        assert got["body"] == f"{hero}/{outfit}/{clip}" and got[
                            "gear"
                        ] == (f"{hero}/{item}/{clip}" if m["sockets"] else None)
                        if clip == "death":
                            assert got["last"] == m["frames"] - 1
                    results[hero + "/" + outfit + "/" + item] = list(h["clips"])
            # Pause in the real attack, swap both selectors, then release exactly once.
            page.locator('[data-clip="' + h["role"] + '"]').click()
            page.wait_for_function("c=>review.ready&&review.clip===c", arg=h["role"])
            page.evaluate("update(490);review.paused=true")
            frame = page.evaluate("review.frame")
            for sel, v in [("outfit", h["outfits"][0]), ("item", h["items"][0])]:
                page.select_option("#" + sel, v)
                page.wait_for_function(
                    "([k,v,f])=>review.ready&&review[k]===v&&review.frame===f",
                    arg=[sel, v, frame],
                )
            page.evaluate("review.paused=false")
            page.wait_for_function("review.events.length===1&&!!missile")
            assert page.evaluate("missile.t>=0")
            page.click("#pause")
            event = page.evaluate("review.events.slice()")
            frame = page.evaluate("review.frame")
            page.select_option("#item", h["items"][1])
            page.wait_for_function(
                "v=>review.ready&&review.item===v", arg=h["items"][1]
            )
            assert (
                page.evaluate("review.frame") == frame
                and page.evaluate("review.events") == event
                and page.evaluate("!!missile")
            )
            page.click("#pause")
        assert not errs and not net and not page.evaluate("review.errors"), (errs, net)
        report = dict(
            combinations=results,
            clipConfigurations=count,
            uniqueAtlases=atlases,
            engine=page.evaluate("Phaser.VERSION"),
            browser=b.version,
            switchBeforeAndAfterEvent="pass",
            offline=True,
            errors=errs,
        )
        b.close()
    a.report.write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
