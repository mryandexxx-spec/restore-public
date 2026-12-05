#!/usr/bin/env bash
set -euo pipefail
mkdir -p lab/vendor
cp node_modules/babylonjs/babylon.js lab/vendor/babylon.js
cp node_modules/playcanvas/build/playcanvas.js lab/vendor/playcanvas.js
cp node_modules/phaser/dist/phaser.min.js lab/vendor/phaser.js
for pkg in babylonjs playcanvas phaser; do
  file=$(find "node_modules/$pkg" -maxdepth 1 -iname 'license*' -type f | head -n1)
  test -n "$file"
  cp "$file" "lab/vendor/$pkg-LICENSE.txt"
done
