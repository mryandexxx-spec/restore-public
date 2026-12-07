# Sprite resolution comparison

Same original bow/cast source, eight frames and timing at 128/192/256 source body pixels. Pillow Lanczos per cell and WebP quality85/method6. Each action uses its own source body height (438/448). No generated imagery, sharpen filter or authored motion changes.

Run python build.py with Pillow installed. Inputs are ../assets/bow.png, ../assets/cast.png and ../manifest.json from the original study; the ground texture comes from the original local assets or game/public/world/landscape-kit.png. Outputs are self-contained HTML, comparison PNG and exact metrics. The PNG builder uses DejaVuSans from the usual Linux font location.

The interactive view draws all source resolutions at identical CSS body height. Default game display is 120 CSS px where space permits; enlarged mode is common-size too. Canvas respects devicePixelRatio up to3. A Retina phone may need more than one source pixel per CSS pixel; the labels denote source resolution, not physical size on screen. Both bow and casting are selectable and share one clock. Source byte size labels sum both actions; decoded RGBA is a theoretical pixel calculation without GPU overhead.

The PNG plate compares the decoded WebP candidates at equal250-pixel body height. No video transcoding is involved. Node VM validation covers script logic and canvas call arguments only; it is not browser/physical-device qualification. The prior browser binaries were unavailable during this package and the browser CDN returned403. Final image-quality choice belongs to the owner viewing on the target device.

Original art, previous accepted samples, game runtime, service worker and publishing workflows are unchanged.
