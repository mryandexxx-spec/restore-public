# Costume and bow repeatability study

This continues the original direct-clips visual study with two generated sheets: a different full costume, and that costume with a second bow model. It reuses the accepted base sheet at ../assets/bow.png. All three variants have the same eight action phases, 1.92-second timing and fixed per-clip scale. No skeleton, limb animation authoring or generated in-between poses are used.

The comparisons are linked controls: base→costume changes the outfit; costume→combined changes the archery equipment at a fixed outfit. The original-outfit/alternate-bow cell was not produced after two image-tool input rejections. This is a three-variant comparison, not a complete 2×2 factorial experiment.

Run `python build.py` with Pillow and numpy available. It uses existing source RGBA files, derives placement from each boot footprint, verifies lossless WebP decoding, and produces one offline HTML file. The world material is reused from the original study or game/public/world/landscape-kit.png. No network request or service worker is required by the output.

The review compares all three variants, outfit only, equipment only, or the combined result. Pause, frame advance, quarter speed, a neutral background and 120-pixel body size are available. All variants sample one shared clock, so differences cannot be hidden by choosing independent playback phases.

The second bow is baked into a newly generated sheet. The body-region pixel comparison confirms that the image edit also changes body pixels. This is economical visual reissue of complete variants; it does not demonstrate a separate equipment layer or unchanged body data. Other directions, casting in the second costume, full motion sets, combat rules and production performance are outside this small study.

The original preview and gameplay sources are retained. Output HTML, videos and screenshots are review artifacts rather than a live game release.
