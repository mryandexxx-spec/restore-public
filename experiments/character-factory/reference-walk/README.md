# RESTORE Character Factory · reference walk study

This isolated art study takes eight measured exposures of a walk and applies them to the original guardian painting. The previous Rigby2D example at bf2e5ded83f9c8348769cd333660282049247ccd supplies the baseline for comparison. The new walk is an offline painted-surface study and has no new editable Rigby project. The source rig and all combat clips belong to that earlier sample.

## Reference and provenance

- Eadweard Muybridge, *Animal Locomotion*, Plate 5, 1887, National Gallery of Art, 2014.79.58. The museum marks this scan public domain. The film shows the actual side exposures. The frontal exposures constrain shoulder tilt and limb spacing. Museum page and exact scan URL are in landmarks.json. SHA-256 of the 2800 × 996 study scan is aaed8820460e0ef7954d619d58aff1760f50f805a437112d2193d7995708f89f.
- landmarks.json records the 16 drawn landmarks per side exposure and seven frontal landmarks per exposure, panel offsets, coordinate basis and uncertainty. Hidden joints are estimates. One second per cycle is the chosen preview tempo. Eight selected photographs and sixteen interpolated poses make 24 output frames.
- The figure is the existing original guardian-body-study.png at SHA-256 64a653e1f731427339614dbbb0c65267887da6df6931e32023ecaa9f9b0de392. Both tunic shapes are present in that master. Shared source pixels continue from the pelvis into the upper thighs. The small fabric area hidden by the stationary hand in the original is reconstructed from adjacent trouser pixels. The far sleeve reuses the visible sleeve with mirrored width and darker lighting. The continuous standing hand/sleeve is transformed using the reference elbow and wrist marks.
- The LPC generator's documented frame cycles are a production reference for sharing one ordered exposure list between clothing layers. This study uses its own drawing, coordinates, frame count and projection. No LPC, 2DPIXX or CraftPix art enters the recipe. https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator#animation-frame-guide

## Rebuild

Verified with Python 3.12.16, NumPy 2.3.5 and Pillow 13.0.0. Run inside this folder. In the review archive, the master is in ../assets, the old walk atlases are in ../baseline, and the museum scan is in ../reference. In the repository, the master lives under the parent factory assets folder.

    python walk_study.py --assets ../assets --out ../teal --outfit teal
    python walk_study.py --assets ../assets --out ../ochre --outfit ochre
    python review.py --baseline ../baseline --teal ../teal --ochre ../ochre --photo ../reference/plate5.jpg --out ../review.mp4

review.py additionally uses FFmpeg and DejaVu Sans. Each skin produces a 1584 × 1300 transparent PNG and a JSON hash atlas, with 24 named 264 × 325 frames in order walk-00 through walk-23, at 24 fps. The per-frame pivot is (132, 295) in the source rectangle. The atlas and original masters can be audited without the museum scan. The scan is required to reproduce the source panel in the film.

## Reading the result

Compare the walking motion at normal speed, then inspect the waistband, upper thighs, folds and shoulder as the legs spread. The photographic profile and frontal poses have been projected onto an illustrative three-quarter character by hand. The projection is approximate. At wide stance the inner fabric folds still stretch, and the painted shoulder and chest have limited changes of perspective. Upright walking in one view is tested here. Native runtime playback, physical device acceptance, final art quality and reusing this approach for sword, bow or staff need separate evidence.
