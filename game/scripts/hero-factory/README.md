# Registered heroes

Offline source pack for the isolated `?combat=hero-lab` profile. The profile uses a separate IndexedDB and content family, with reference tactics enabled for its encounters. It is not a campaign unlock. The ordinary save and the two-character factory demo keep their rosters.

The five original transparent sheets in sources were made with OpenAI native image generation for this project. The shared action references are the project's own sword and cast sheets. The two walking sheets use the respective new action masters as identity references. No third-party character or stock art was imported. The underlying measured gait uses the CC0 walking dataset by Van Criekinge et al., DOI 10.6084/m9.figshare.24192480.v1 via the existing tracked stride. No learning or image service is needed to rebuild.

Run from repository root in an isolated Python 3.12 environment with Pillow 13.0.0 (WebP), numpy 2.3.5, scipy 1.17.0 and opencv-python-headless 5.1.0.95. Use a fresh output directory. The pinned project compiler is only imported for its landmarks, gait, rasterizer, timing and prop transform. It does not rebuild earlier characters.

```sh
stage=$(mktemp -d)
git archive 063c2466d1c18b2edf5226e1ba9fc2e158f54670 experiments/character-factory | tar xf - -C "$stage"
python game/scripts/hero-factory/export.py "$stage/experiments/character-factory/reference-walk/actions" "$stage/out"
diff "$stage/out/src/hero-atlases.ts" game/src/hero-atlases.ts
for f in "$stage"/out/public/actors/*; do cmp "$f" "game/public/actors/$(basename "$f")" || exit 1; done
```

Registration coordinates are sheet pixels in face, near shoulder/elbow/grip, far shoulder/elbow/hand, belt, near/far knee and near/far ankle order. The adapters reuse the short split-tunic walk solver. An action tracks the gripping fist and the prop independently. The point on the mirror glass is the visual launch origin. Ground-plane collision remains under simulation authority. Sword contact is frame 12, mirror release frame 33. A parry holds the guard key, with a resolved counter cue only in reach. Both share the corresponding weapon gestures across skills. Existing blade, ward and ice sound recipes and effects are reused.
