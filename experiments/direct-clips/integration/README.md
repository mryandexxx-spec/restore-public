# Direct combat integration sources I1

Runtime PR22 integrates the previous direct-clips experiments with the existing game.
Four additional source atlases are preserved here: scarlet basic poses, scarlet casting,
forest composite bow (with clean alpha), and two independently carried bow images.
They were generated/edited with in-chat image_gen.imagegen, without fal or paid APIs.
The original wood-bow, forest cast and scarlet bow/composite sources remain in the
parent direct-clips assets/repeatability folders. Run `python pack.py` with Pillow13.0.0
and numpy installed. Runtime output is written to `runtime/`; compare its hashes with
PUBLIC main `game/public/actors/direct-provenance.json` and calibration data.

The full costume/bow matrix is visually supplied, but action images contain baked
weapons and their body pixels differ between generations. This does not establish a
modular production pipeline. Two mirrored views and two whole stepping frames remain
review limitations. Source assets and tests for the separate Character Factory are not
part of this integration. The game review URL is `/restore-public/game/?art=pilot&combat=direct`.
