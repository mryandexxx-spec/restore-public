# Measured walk study

This isolated study tests the lower body on one original guardian in a three-quarter view. The approved game and combat clips have their own entry points. The previous photo walk used as the control is at 07e6dfb877281954712507fc24f67a82a5007075. The gameplay and physical-device decision remains open.

## Motion source

Tamaya Van Criekinge, Wim Saeys, Steven Truijen, Luc Vereeck, Lizeth Sloot, and Ann Hallemans (2023), *c3d files of 3D full-body gait kinematics, kinetics and EMG of 138 able-bodied adults*. Figshare version 1. Dataset DOI https://doi.org/10.6084/m9.figshare.24192480.v1. Dataset dedication CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/. Methods https://doi.org/10.1038/s41597-023-02767-y. The recording is barefoot. Boot thickness, toe flexion, viewing angle and costume folds are editorial decisions.

The CC0 archive member is recorded in tracked-stride.json together with its original SHA-256, frame rate, unit and strike times. extract_markers.py samples original markers and published femur/tibia segment origins at 25 instants including the terminal strike. Only selected numbers with anatomical labels are included here. The bake uses 24 unique frames. In-place translation removes mean forward travel and closes small differences between successive strikes. The resulting capture is projected into the existing two-dimensional guardian painting. The registered hip is estimated from four measured pelvic surface markers. No inverse kinematics or character mesh is used. The existing original guardian-body-study.png supplies both costume paintings. This study introduces no third-party sprite artwork.

## Rebuild

With Python, NumPy and Pillow, run from this directory. The clip period is 0.968 seconds. In Phaser, use the JSON hash atlas, frame keys walk-00 through walk-23, repeat -1, frameRate 24/0.968. The atlas frame pivot is (132,295) on the 264 × 325 canvas. In the review archive, the input master and old control atlas are provided.

    python tracked_walk.py --assets ../assets --out ../teal --outfit teal
    python tracked_walk.py --assets ../assets --out ../ochre --outfit ochre
    python check_tracked.py --teal ../teal --ochre ../ochre --out ../checks.json
    python review_tracked.py --previous ../previous --current ../teal --out ../walk-weight.mp4

Film rendering also requires FFmpeg and DejaVu Sans. To regenerate the compact gait data from the exact published C3D member, install c3d==0.6.0 and run extract_markers.py TRIAL.c3d tracked-stride.json. Neither c3d nor the original capture archive is needed to bake the sprites.

## Visual limits

At normal speed there is a readable swing and the supporting leg carries the pelvis through the passing pose. The cream review ground moves with the measured progression in the first comparison and stays fixed in the traversal. The teal and ochre tunics share the stride. At the thigh crossing the crease from the standing master remains baked into the fabric. The tunic hem stays too stiff and the far knee is hard to distinguish for part of the stride. The next controlled art test is a continuous pelvis-to-knee cloth drawing for contact, passing and push-off, registered to these same tracked poses. Judge the full-speed silhouette and folds before adding views or combat clips.
