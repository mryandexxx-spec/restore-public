# RESTORE Character Factory · Ivan Tsarevich and Baba Yaga

This isolated two-character study uses the registered 2D factory from the guardian experiment. Each character has five Phaser animations, one right-facing camera view and one outfit. Ivan uses the bow and Baba Yaga uses the staff. Idle and walking retain the equipped item. Reaction and defeat show the character with empty hands, as in the guardian pack.

| Clip | Ivan | Baba Yaga | Animation event |
| --- | ---: | ---: | --- |
| Idle | 30 at 25 fps | 30 at 25 fps | loop |
| Walk | 24 at 24 fps | 24 at 24 fps | loop |
| Role action | 40 at 25 fps | 54 at 30 fps | release at 1.00 s / cast at 1.10 s |
| Hit | 17 at 25 fps | 17 at 25 fps | hurt at 0.08 s |
| Death | 36 at 25 fps | 36 at 25 fps | down at 1.16 s, hold last |

## Author and reproduce

Four original, transparent master sheets were commissioned with the built-in image generator and normalized to 384 × 324 RGBA cells. The six equipment-free role drawings per hero follow the accepted guardian pose sheets. Nine further original drawings per hero supply walking, recoil and fall. Both role timelines, the twelve-point anatomical convention, the texture sampler, the separate equipment compositor and the atlas packer come from the same factory. The costume outlines, head, scale and anatomical registrations are specific to each hero. Baba Yaga has a different staff height and grip. The four registered sheets in art/ are the source of truth for rebuilding. The text prompts in art-prompts.json document their origin. Re-generating a painted master from a text prompt is a fresh artistic production step.

The shared walk evaluator registers the two legs separately, while keeping the bow or staff in a carry posture. It uses the within-phase residuals of the same CC0 healthy walking trial already registered for the guardian. The full-length skirt has its own moving hem. The short kaftan overlaps the moving thighs. The sampler uses image registration and painted silhouettes. Sources and documentation of the gait trial are in walk/tracked-stride.json, or in the parent reference-walk directory in the project checkout. Reference: Van Criekinge et al., DOI 10.6084/m9.figshare.24192480.v1. New character artwork and the separate props are original experiment assets. The Phaser distribution carries its MIT notice beside the player.

Use Python, NumPy, Pillow with WebP, SciPy and opencv-python-headless. Verified versions were Python 3.12.16, NumPy 2.3.5, Pillow 13.0.0, SciPy 1.17.0 and OpenCV 5.1.0. The validated export contains conventional PNG/JSON atlases and separate event and socket data. A standalone player and the comparison film are separate downloads. To reproduce them from the package root:

    python build_pair.py --out output
    python make_viewer.py --out output --phaser player/phaser.min.js --html review.html
    python review_pair.py --out output --movie review.mp4
    python verify_pair.py --out output --html review.html --chromium /path/to/chromium --report checks.json

In the repository, run these scripts in actions/characters/ and supply the existing Phaser bundle. The renderer imports the shared module one level up. The portable ZIP mirrors the same module in factory/. FFmpeg and DejaVu Sans are used for the film. The verification script also needs Playwright.

Read output/manifest.json first. Each hero has separate texture keys. The original sprite canvas is 512 × 392, origin (273, 344), and frame indices are zero-based. Each clip has its own fps, duration, repeat, terminal behavior and event list. The event's socket is in untrimmed sprite coordinates. The player spawns the free arrow or spell at that event. A one-shot keeps its final image until the next action is selected. Idle and walking loop.

The evidence package includes output-SHA256.json for the two byte-identical bakes, the offline Phaser playback checks and the guardian staff compatibility check. Final art direction, further camera directions and a second outfit for these characters require separate evaluation.
