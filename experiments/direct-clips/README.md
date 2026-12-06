# Direct generated clips — isolated visual study

Eight authored/generated key drawings each for bow and staff casting, based on the original guardian from game/public/actors/guardian.png. One camera view. No skeleton, limb interpolation, image morphing or game-core changes. Native generated PNGs are retained in assets/bow.png and assets/cast.png. Original guardian and landscape pixels are reused from the game at source commit 9ced72f02f2aea046015acfe04c72b92d88a4524.

Run `python build.py` with Pillow and numpy available. It measures the boot footprint for per-frame placement, verifies lossless WebP decoding, and produces a single offline HTML review. The in-game visual size option uses a 120 px body height. Generated atlas source and animation timing are independent of presentation frame rate. A fixed per-clip scale is used; only canvas placement is normalized per frame. This does not repair anatomy or prove foot locking.

The review has pause, one-frame advance, quarter speed, separate effects, a neutral background, and an original-identity reference. Its forest background reuses existing ground and plant materials; this is not the complete world scene. Projectile drawings are only a visual preview and do not implement hits, damage or collision. Source-dependent art limitations include pose spacing, bow shape/string changes, and endpoint/body drift. Clothing and weapons are baked into these test sheets. This is not a production or multi-direction acceptance.

No external requests or service worker are required by the output. The isolated study does not change game/, persistence, existing publishing workflows, or the live deployment. Generated review HTML and capture files are build outputs and need not be checked into the repository.
