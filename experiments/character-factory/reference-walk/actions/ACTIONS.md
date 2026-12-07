# Guardian action pack

The owner accepted the three-pose trouser walk as the visual baseline. This isolated pack adds a one-shot sword attack, bow shot, staff cast, hit reaction and defeat at the same front three-quarter angle. The teal and ochre fabric variants share the same poses, sockets, silhouettes and event timing. The game-play branch and the earlier rig are separate.

## Authoring inputs

Six original equipment-free corrective body drawings for each of the five actions were made against the accepted guardian. Thirty source poses are kept in five transparent, registered WebP sheets. Their creation prompts are in art-prompts.json. The actor is painted, has twelve labelled anatomical points per pose, and uses the existing garment paintings in the upright poses. The fallen body has dedicated drawings for floor contact. OpenCV raster sampling and SciPy triangulation register the in-between frames. The original factory sword, unstrung bow, staff and arrow are separate art layers. The bowstring, projectile release and costume dye are assembled by the compiler. No external animation service, capture session or model is required to reproduce the sprites.

The [LPC animation frame guide](https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator#animation-frame-guide) and earlier factory contracts were consulted for the division of actions, equipable layers and timed events. All visible drawings are original to this study. These action poses were authored for the game. The motion-capture recording credited in the previous walk belongs to that walk. The standalone preview carries the Phaser 4.2.1 MIT notice.

### Sword recovery revision

Three additional registered drawings in art/sword-recovery.webp follow the contact pose. The last exposure reuses the starting stance. The compiler registers the stable torso and legs during the return, tracks the painted grip locally, and lets the free hand pass behind the torso as the figure turns. The event, the first thirteen frames and the four other action exports were compared with the previous release. Run the following command at the ZIP root with the previous export to reproduce the comparison and its checks.

    python recipe/compare_sword.py --before /path/to/previous/output --after output --movie sword-comparison.mp4 --report sword-checks.json

## Playback

The export contains a manifest, five motion records, and two sets of five transparent PNG/JSON atlases. Frames are trimmed with their original offsets and a common logical 512 × 392 canvas. Set the sprite origin to (273/512, 344/392). Register the numerical frame names in order with the per-clip fps and repeat 0. Event frame numbers are zero-based. Sockets are in the untrimmed sprite coordinate system. Process each event once per play. Use projectileOrigin with projectileAxis for the free arrow and castOrigin for the spell. Both move as independent objects in the preview. Switch to ready after recoverable actions; on death retain the last frame. Hit and death contain no weapon. Equipment persistence through a reaction and other camera views remain outside this pack.

| Clip | Frames | Frames/s | Event time | End |
| --- | ---: | ---: | ---: | --- |
| sword | 30 | 25 | contact 0.48 s | ready |
| bow | 40 | 25 | release 1.00 s | lowered bow, arrow gone |
| cast | 54 | 30 | cast 1.10 s | ready |
| hit | 17 | 25 | hurt 0.08 s | regained stance |
| death | 36 | 25 | down 1.16 s | hold, no auto-restart |

## Rebuild

Use Python with NumPy, Pillow (WebP support), SciPy and opencv-python-headless. This test used OpenCV 5.1.0. In the repository this actions directory sits beneath reference-walk/. In the supplied ZIP, the accepted trouser and gait helpers are in walk/, beside recipe/ and art/. Each command below runs at the ZIP root.

    python recipe/build_actions.py --assets art --out output
    python recipe/verify_export.py output
    python recipe/review_film.py --output output --assets art --out review.mp4
    python recipe/package_preview.py --output output --assets art --phaser player/phaser.min.js --html review.html

The film also needs FFmpeg and DejaVu Sans. In a repository checkout run the same scripts from this directory without the recipe/ prefix and supply the existing Phaser bundle with its adjacent PHASER-LICENSE.md. The standalone review has no external requests. It keeps only the current decoded atlas and can replay clips, switch color and slow playback. The movie and player use the same exported timings and event sockets. Color variants exercise reuse of one cut. A different garment silhouette needs separate art and fitting.
