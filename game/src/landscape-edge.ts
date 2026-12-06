import type Phaser from 'phaser';
import type { Rect, Vec2 } from './content.js';
import { project } from './assets.js';
import { GRASS_TEXTURE, grassFrame, registerGrassFrames, type GrassFrame } from './grass-assets.js';

/** Far forest soil continues into the camera background; it has no island outline. */
export const FOREST_FLOOR_COLOR = 0x294337;

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
}
function polygon(g: Phaser.GameObjects.Graphics, points: readonly Vec2[], color: number, alpha: number): void {
  if (!points.length) return;
  const first = project(points[0]!.x, points[0]!.y);
  g.fillStyle(color, alpha).beginPath().moveTo(first.x, first.y);
  for (const point of points.slice(1)) { const p = project(point.x, point.y); g.lineTo(p.x, p.y); }
  g.closePath().fillPath();
}
function patch(g: Phaser.GameObjects.Graphics, at: Vec2, rx: number, ry: number, color: number, alpha: number, random: () => number): void {
  const phase = random() * Math.PI * 2;
  const points = Array.from({ length: 28 }, (_, i) => {
    const angle = i * Math.PI / 14;
    const radius = 1 + .11 * Math.sin(angle * 3 + phase) + .06 * Math.cos(angle * 5 - phase);
    return { x: at.x + Math.cos(angle) * rx * radius, y: at.y + Math.sin(angle) * ry * radius };
  });
  polygon(g, points, color, alpha);
}

/** Low-frequency ground, drawn once. The outside is land, not a second play area. */
export function paintLandscapeBackdrop(g: Phaser.GameObjects.Graphics, bounds: Rect, seed: number): void {
  const random = seeded(seed);
  // The same opaque color as the camera makes even the finite far field seamless.
  const extent = 2200;
  const x = bounds.x - extent, y = bounds.y - extent, width = bounds.width + extent * 2, height = bounds.height + extent * 2;
  polygon(g, [{x,y}, {x:x+width,y}, {x:x+width,y:y+height}, {x,y:y+height}], FOREST_FLOOR_COLOR, 1);
  for (let i = 0; i < 76; i++) {
    const at = { x: bounds.x - 1100 + random() * (bounds.width + 2200), y: bounds.y - 1100 + random() * (bounds.height + 2200) };
    patch(g, at, 120 + random() * 260, 100 + random() * 220, i % 3 ? 0x162f29 : 0x71805a, .035 + random() * .045, random);
  }
}

export interface LandscapeMarginOptions {
  waterRight?: boolean;
  /** Existing authored stone, placed outside the movement limit by the scene owner. */
  rock(at: Vec2, scale: number): void;
}

/** Conservative world-space extent of the complete upright image rectangle. */
function plantOutset(frame: GrassFrame, scale: number, side: number): number {
  const width = frame.width * scale, height = width * frame.rect.height / frame.rect.width;
  const corners = [[0,0],[width,0],[width,height],[0,height]].map(([x,y]) => {
    const px=x!-width*frame.anchorX, py=y!-height*frame.anchorY;
    return {x:px/1.44+py/.72,y:py/.72-px/1.44};
  });
  return Math.max(0,...corners.map(p=>side===0?p.y:side===1?-p.x:side===2?-p.y:p.x));
}

/**
 * A low root/undergrowth bank marks the actual stop. Its irregular volume extends
 * outward; no decorative trunk, trail or new collider occupies a valid route.
 * The rectangular collision guard remains authoritative and is not disguised as
 * a new irregular traversal contract. World and arena share this material system.
 */
export function buildLandscapeMargin(scene: Phaser.Scene, bounds: Rect, seed: number, options: LandscapeMarginOptions): Phaser.GameObjects.GameObject[] {
  registerGrassFrames(scene);
  const random = seeded(seed), objects: Phaser.GameObjects.GameObject[] = [];
  const bank = scene.add.graphics().setDepth(-6100).setName('landscape-root-bank'); objects.push(bank);
  const sidePoint = (side: number, along: number, outward: number): Vec2 => side === 0
    ? { x: bounds.x + along, y: bounds.y - outward }
    : side === 1 ? { x: bounds.x + bounds.width + outward, y: bounds.y + along }
    : side === 2 ? { x: bounds.x + bounds.width - along, y: bounds.y + bounds.height + outward }
    : { x: bounds.x - outward, y: bounds.y + bounds.height - along };
  for (let side = 0; side < 4; side++) {
    const length = side % 2 ? bounds.height : bounds.width;
    const count = Math.ceil(length / 78);
    for (let i = 0; i < count; i++) {
      const along = (i + .5) * length / count;
      const span = length / count * (.66 + random() * .22);
      const reach = 58 + random() * 65;
      const watery = side === 1 && options.waterRight;
      const outer = watery ? 24 + random() * 14 : reach;
      // Interlocking asymmetric mounds have a toe at the real limit and no
      // continuous straight bright stroke around the scene.
      const outline = [
        sidePoint(side, along - span, 5), sidePoint(side, along - span * .48, -3),
        sidePoint(side, along + span * .22, 4), sidePoint(side, along + span, 13),
        sidePoint(side, along + span * .92, outer * .68), sidePoint(side, along + span * .23, outer),
        sidePoint(side, along - span * .55, outer * .88), sidePoint(side, along - span * .95, outer * .43)
      ];
      polygon(bank, outline, watery ? 0x425445 : 0x314b34, .86);
      const at = sidePoint(side, along, outer * .42);
      patch(bank, at, side % 2 ? outer * .42 : span, side % 2 ? span : outer * .42, i % 3 ? 0x4c603e : 0x596849, .28, random);
      for (let root = 0; root < 3; root++) {
        const a = sidePoint(side, along + (random() - .5) * span, 2 + random() * 11);
        const b = sidePoint(side, along + (random() - .5) * span * 1.25, 22 + random() * outer * .4);
        const p = project(a.x, a.y), q = project(b.x, b.y);
        bank.lineStyle(2 + random() * 2, root % 2 ? 0x263e2d : 0x75805a, .38).lineBetween(p.x, p.y, q.x, q.y);
      }
      const foreground = side===1 || side===2;
      const plants = watery ? 1 : 2;
      for (let j = 0; j < plants; j++) {
        const frame = grassFrame(foreground ? (j?'tuft-wide':'tuft-low') : ['tuft-wide', 'bank-grass', 'tuft-wild'][(i + j + side) % 3]!);
        const scale = foreground ? .8+random()*.35 : 1.15+random()*.55;
        const outward = Math.max(15+j*24+random()*(watery?7:22),plantOutset(frame,scale,side)+6);
        const root = sidePoint(side, along + (j - .5) * span * .9, outward);
        const p = project(root.x, root.y);
        const image = scene.add.image(p.x, p.y, GRASS_TEXTURE, frame.id)
          .setOrigin(frame.anchorX, frame.anchorY).setDepth(-5900).setTint([0x6f915e, 0x829e68, 0x577c52][(i+j)%3]!)
          .setAlpha(.82).setName('landscape-underbrush-' + side + '-' + i + '-' + j);
        image.setScale(frame.width * scale / image.width);
        objects.push(image);
      }
      if ((i + side) % 3 === 0) options.rock(sidePoint(side, along + (random()-.5)*span, foreground ? 67+random()*15 : 30+random()*15), .28 + random()*.16);
    }
  }
  // Low tonal fields overlap the corner; upright plants stay outside it. This
  // is ground material, not a raised obstacle or a new collision claim.
  for (const corner of [
    {x:bounds.x-46,y:bounds.y-48}, {x:bounds.x+bounds.width+48,y:bounds.y-42},
    {x:bounds.x+bounds.width+45,y:bounds.y+bounds.height+48}, {x:bounds.x-46,y:bounds.y+bounds.height+48}
  ]) patch(bank, corner, 94, 78, 0x314b34, .5, random);
  return objects;
}
