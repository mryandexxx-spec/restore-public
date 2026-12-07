import argparse, json
from pathlib import Path
from playwright.sync_api import sync_playwright

args = argparse.ArgumentParser(
    description="Play every packed action in Phaser and verify its event and terminal frame."
)
args.add_argument("--html", type=Path, required=True)
args.add_argument("--output", type=Path, required=True)
args.add_argument("--report", type=Path, required=True)
args.add_argument("--chromium", type=str)
options = args.parse_args()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=options.chromium, args=["--no-sandbox"])
    page = b.new_page(
        viewport={"width": 430, "height": 760},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
    )
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(options.html.resolve().as_uri())
    try:
        page.wait_for_function("window.review?.ready", timeout=12000)
    except Exception:
        print(errs, page.locator("#status").inner_text())
        raise
    result = {}
    for skin in ("teal", "ochre"):
        page.locator("#skin").select_option(skin)
        for clip in ("sword", "bow", "cast", "hit", "death"):
            meta = json.loads((options.output / (clip + "-motion.json")).read_text())
            before = page.evaluate("review.finished")
            page.locator(f'button[data-clip="{clip}"]').click()
            page.wait_for_function(
                "([c,s,b])=>review.skin===s && review.clip===c && review.finished>b",
                arg=[clip, skin, before],
            )
            r = page.evaluate(
                "({visited:review.visited,events:review.events,last:review.lastFrame})"
            )
            assert sorted(set(r["visited"])) == list(range(meta["frameCount"])), (
                clip,
                r,
            )
            assert (
                r["events"] == [meta["events"][0]["name"]]
                and r["last"] == f"{clip}-{meta['frameCount'] - 1:02}"
            ), (clip, r)
            if clip == "death":
                page.wait_for_timeout(275)
                assert page.evaluate("actor.frame.name") == r["last"]
            result[skin + "-" + clip] = {
                "frames": len(set(r["visited"])),
                "events": r["events"],
                "final": r["last"],
            }
    page.set_viewport_size({"width": 840, "height": 390})
    page.locator("#speed").select_option(".5")
    before = page.evaluate("review.finished")
    page.locator("button[data-clip=bow]").click()
    page.wait_for_function("b=>review.finished>b", arg=before)
    assert page.evaluate("review.events") == ["release"]
    # Interrupt a spell before release: the next action must keep its own events.
    page.locator("button[data-clip=cast]").click()
    page.locator("button[data-clip=hit]").click()
    page.wait_for_function('review.clip==="hit" && review.events[0]==="hurt"')
    assert page.evaluate("review.errors") == [] and not errs, (
        errs,
        page.evaluate("review.errors"),
    )
    options.report.write_text(
        json.dumps(
            dict(
                engine=page.evaluate("Phaser.VERSION"),
                browser=b.version,
                route="standalone HTML file, Phaser Canvas",
                viewports=[[430, 760], [840, 390]],
                clips=result,
                interruption="pass",
                halfSpeed="pass",
                errors=errs,
            ),
            indent=2,
        )
        + "\n"
    )
    print("Phaser", page.evaluate("Phaser.VERSION"), "verified", len(result), "clips")
    b.close()
