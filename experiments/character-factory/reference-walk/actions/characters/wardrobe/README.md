# RESTORE Character Factory · Independent outfits and equipment

Ivan has the princely outfit and a long forest-green travel kaftan, plus the original hunting bow and a larger birch recurve. Baba Yaga has the forest outfit and a winter mantle with sheepskin and an embroidered apron, plus her original staff and a twig broom. The broom carries the existing casting motion. Flight and sweeping are outside this spell study.

## Runtime

Load output/manifest.json. Each hero has two outfits, two items, a role and five clips. For each clip, load the selected outfit's Phaser atlas from output/HERO/OUTFIT/CLIP.webp and its JSON file. When the clip has equipment sockets, load the selected item's matching atlas above it. Use the same frame and origin on both sprites. The untrimmed frame size is 512 × 392, with origin (273, 344). The idle and walk loops and restored five action timelines are inherited from the accepted character profiles. Hit and death show empty hands and retain the selection for the next action.

The standalone Phaser player keeps the timeline and already emitted projectile when a selector changes. Equipment layers reserve a transparent area where the actual fingers cover the grip. A spell starts at the selected item's castOrigin. The arrow's projectileOrigin and projectileAxis are recorded for each bow. Trigger events once per play. After release the effects move independently. Switching clips starts the new action. Changing equipment during loading pauses the animation clock until the required textures are decoded.

## Art inputs and reproduction

The two new garments and two new implements are original painted assets. The four registered cutouts in art/ are the source for a deterministic bake. Their built-in generation prompt is in art-prompt.txt. Garments are fitted to shoulders, waist and legs, with local sleeve, face and hand occlusion. Ivan's longer coat tails sway with his stride. Yaga's apron follows the long skirt. The arm and neckline openings were corrected after inspecting the first bake. New upper layers retain each original hero's sleeves, boots, headdress and face. The body/costume layer depends on the outfit. The item layer depends on the hero, item and clip, independently of outfit. Two new painted garment masters were required; zero character key drawings or action events were reauthored. These two examples do not test arbitrary body types or free-flowing capes.

The source branch places this directory under actions/characters/. The portable package supplies the same dependencies in base/. These include the earlier character registrations, original props, source paintings and the CC0 walking trial credited in base/walk/tracked-stride.json (Van Criekinge et al., DOI 10.6084/m9.figshare.24192480.v1). The player includes the Phaser MIT notice.

The experiment ran with Python 3.12.16, NumPy 2.3.5, Pillow 13.0.0, SciPy 1.17.0 and headless OpenCV 5.1.0. The movie needs FFmpeg and DejaVu Sans. Browser verification needs Playwright and a Chromium executable. From the portable ZIP root:

    python build.py --out output
    python package_view.py --out output --phaser player/phaser.min.js --arrow base/factory/art/arrow-prop.png --html review.html
    python review.py --out output --arrow base/factory/art/arrow-prop.png --movie review.mp4
    python verify.py --out output --html review.html --chromium /path/to/chromium --report checks.json

checks.json covers the 40 clip/loadout combinations in Phaser, both projectile events, frame continuity during switches, offline operation and the bounded current texture cache. Two builds from the same registered inputs were compared using the file hashes in output-SHA256.json. Physical device and artistic acceptance are separate.
