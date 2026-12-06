import type Phaser from 'phaser';

/** One unchanged native PNG, six measured independent foliage frames. */
export const GRASS_TEXTURE = 'world-meadow-grass';
export type GrassFrameId = 'tuft-low' | 'tuft-wide' | 'tuft-tall' | 'tuft-wild' | 'tuft-dry' | 'bank-grass';
export interface GrassFrame {
  readonly id: GrassFrameId;
  readonly rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly anchorX: number; readonly anchorY: number;
  /** Full cropped-frame width in projected world pixels, before modest placement scale. */
  readonly width: number;
}

// Frames use independent measured partitions, not a nominal equal grid. The wide
// upper tuft crosses x418. Roots use the lower foliage band's centre and ground
// contact; padding remains in the crop. Cropping does not rewrite native pixels.
export const GRASS_FRAMES: readonly GrassFrame[] = [
  {
    "id": "tuft-low",
    "rect": {
      "x": 38,
      "y": 260,
      "width": 311,
      "height": 239
    },
    "anchorX": 0.530547,
    "anchorY": 0.974895,
    "width": 30
  },
  {
    "id": "tuft-wide",
    "rect": {
      "x": 392,
      "y": 308,
      "width": 412,
      "height": 187
    },
    "anchorX": 0.429612,
    "anchorY": 0.967914,
    "width": 50
  },
  {
    "id": "tuft-tall",
    "rect": {
      "x": 804,
      "y": 181,
      "width": 414,
      "height": 326
    },
    "anchorX": 0.483092,
    "anchorY": 0.981595,
    "width": 42
  },
  {
    "id": "tuft-wild",
    "rect": {
      "x": 28,
      "y": 685,
      "width": 368,
      "height": 353
    },
    "anchorX": 0.467391,
    "anchorY": 0.983003,
    "width": 44
  },
  {
    "id": "tuft-dry",
    "rect": {
      "x": 434,
      "y": 791,
      "width": 355,
      "height": 234
    },
    "anchorX": 0.473239,
    "anchorY": 0.974359,
    "width": 32
  },
  {
    "id": "bank-grass",
    "rect": {
      "x": 820,
      "y": 722,
      "width": 401,
      "height": 307
    },
    "anchorX": 0.448878,
    "anchorY": 0.980456,
    "width": 40
  }
];

export function grassFrame(id: string): GrassFrame {
  const frame = GRASS_FRAMES.find(value => value.id === id);
  if (!frame) throw new Error('Unknown grass frame: ' + id);
  return frame;
}

export function registerGrassFrames(scene: Phaser.Scene): void {
  if (!scene.textures.exists(GRASS_TEXTURE)) throw new Error('Grass texture is not loaded');
  const texture = scene.textures.get(GRASS_TEXTURE);
  for (const frame of GRASS_FRAMES) if (!texture.has(frame.id)) {
    const r = frame.rect;
    if (!texture.add(frame.id, 0, r.x, r.y, r.width, r.height)) throw new Error('Cannot register grass frame: ' + frame.id);
  }
}
