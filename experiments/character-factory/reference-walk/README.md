# RESTORE Character Factory · reference walk study

This isolated art study takes eight measured exposures of a walk and applies them to the original guardian painting. The earlier Rigby2D example at bf2e5ded83f9c8348769cd333660282049247ccd remains available for the photographic comparison. The balance review uses the subsequent first photo walk. The new walk is an offline painted-surface study and has no new editable Rigby project. The source rig and all combat clips belong to that earlier sample.

## Reference and provenance

- Eadweard Muybridge, *Animal Locomotion*, Plate 5, 1887, National Gallery of Art, 2014.79.58. The museum marks this scan public domain. The original photographic review shows the actual side exposures. The frontal exposures constrain shoulder tilt and limb spacing. Museum page and exact scan URL are in landmarks.json. SHA-256 of the 2800 × 996 study scan is aaed8820460e0ef7954d619d58aff1760f50f805a437112d2193d7995708f89f.
- landmarks.json records the 16 drawn landmarks per side exposure and seven frontal landmarks per exposure, panel offsets, coordinate basis and uncertainty. Hidden joints are estimates. One second per cycle is the chosen preview tempo. Eight selected photographs supplied the previous interpolation baseline.
- The figure is the existing original guardian-body-study.png at SHA-256 64a653e1f731427339614dbbb0c65267887da6df6931e32023ecaa9f9b0de392. Both tunic shapes are present in that master. Shared source pixels continue from the pelvis into the upper thighs. The small fabric area hidden by the stationary hand in the original is reconstructed from adjacent trouser pixels. The far sleeve reuses the visible sleeve with mirrored width and darker lighting. The continuous standing hand/sleeve is transformed using the reference elbow and wrist marks.
- The LPC generator's documented frame cycles are a production reference for sharing one ordered exposure list between clothing layers. This study uses its own drawing, coordinates, frame count and projection. No LPC, 2DPIXX or CraftPix art enters the recipe. https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator#animation-frame-guide

## Balanced walk

The preceding photo walk is preserved at ee21d7a2a8ac98e21851bd08050f8fcf8b153320. Its screen-space toe excursions measured 93.3 and 60.4 pixels. Pooling two complete limb traces after registering the near heel strike to photo 4 and the far heel strike to photo 8 creates a common stride. Each foot reaches the next contact half a cycle after its counterpart. The artist regularises floor contact, pitch and swing height. No new capture, IK solver or new character painting was used.

cycle.py records phase registration, stride and retargeting. The support interval lasts 15/24 seconds. The forward heel is the contact pivot on landing, and the toe is the pivot during push-off. The support line follows the actual painted sole in each frame. The two foot lanes are four screen pixels apart in depth. The standing figure, measured on the original 1254-pixel study grid, supplies the crown, jaw, collar and shoulder height. The upper block rotates from the shoulders and retains those internal dimensions. The 24 current output frames are retargeted samples; only the eight source photographs are observations.

## Rebuild

Verified with Python 3.12.16, NumPy 2.3.5 and Pillow 13.0.0. In the review archive, run from recipe/. In this repository the master can be read from ../assets. The previous teal atlas used in the comparison can be restored by running the same entry point at the preceding commit.

    python walk_study.py --assets ../assets --out ../teal --outfit teal
    python walk_study.py --assets ../assets --out ../ochre --outfit ochre
    python check_balance.py --assets ../assets --teal ../teal --ochre ../ochre --report ../checks.json
    python review_balance.py --previous ../previous --teal ../teal --ochre ../ochre --master ../assets/guardian-body-study.png --out ../review.mp4

review_balance.py compares the exact previous photo walk and the new walk at the same scale and tempo. A fixed portrait crop compares the source and the new walk at the registered master scale. review.py still supports the earlier Rigby baseline plus the museum scan, with the photo sequence offset to the new starting phase. Both film writers require FFmpeg and DejaVu Sans. Each skin produces a 1584 × 1300 transparent PNG and a JSON hash atlas, with 24 named 264 × 325 frames in order walk-00 through walk-23, at 24 fps. The per-frame pivot is (132, 295).

An isolated viewer played both complete atlases in Phaser 4.2.1 / Chromium. The decoded sole bounds, alternation and neck geometry are checked by check_balance.py. The source is still a projected painting, with stretching of inner trouser folds and limited shoulder turn. This sample covers walking in one view. Physical-device and owner acceptance remain open.
