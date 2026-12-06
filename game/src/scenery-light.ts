import type Phaser from 'phaser';

export type SceneryShadowKind = 'pine' | 'rock' | 'forge' | 'bridge';
type Point = { x: number; y: number };

// The painted modules are lit from the upper left. This direction is in projected
// screen space, so neither actor facing nor world orientation changes the light.
const LIGHT_ANGLE = 0.54;
const SHADOW_COLOR = 0x142b22;

/** Four nested low-opacity shapes approximate a soft edge without a blur target. */
function softEllipse(g: Phaser.GameObjects.Graphics, at: Point, width: number, height: number, opacity: number, angle = 0): void {
  const c = Math.cos(angle), s = Math.sin(angle);
  for (let layer = 0; layer < 4; layer++) {
    const scale = 1 - layer * .13;
    g.fillStyle(SHADOW_COLOR, opacity / 4).beginPath();
    for (let step = 0; step < 24; step++) {
      const theta = step * Math.PI * 2 / 24;
      const x = Math.cos(theta) * width * scale / 2;
      const y = Math.sin(theta) * height * scale / 2;
      const px = at.x + x * c - y * s, py = at.y + x * s + y * c;
      if (step === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath().fillPath();
  }
}

/**
 * Static ground shading, painted once into the scene owner's shared Graphics.
 * Dimensions are the actual untrimmed sprite display dimensions. No texture,
 * mask, collision, light simulation or per-frame redraw is created here.
 */
export function paintSceneryShadow(g: Phaser.GameObjects.Graphics, at: Point, width: number, height: number, kind: SceneryShadowKind): void {
  let length: number, spread: number, contactWidth: number, contactHeight: number;
  let castOpacity: number, contactOpacity: number;
  switch (kind) {
    case 'pine':
      length = Math.min(height * .30, 140); spread = width * .23;
      contactWidth = width * .17; contactHeight = width * .055;
      castOpacity = .19; contactOpacity = .29;
      break;
    case 'forge':
      length = height * .20; spread = width * .35;
      contactWidth = width * .63; contactHeight = width * .14;
      castOpacity = .13; contactOpacity = .21;
      break;
    case 'bridge':
      // The deck is low and broad: shade the support, not a tall building shape.
      length = width * .07; spread = width * .30;
      contactWidth = width * .66; contactHeight = width * .13;
      castOpacity = .09; contactOpacity = .17;
      break;
    case 'rock':
      length = height * .16; spread = width * .31;
      contactWidth = width * .54; contactHeight = width * .16;
      castOpacity = .16; contactOpacity = .27;
      break;
  }
  const direction = { x: Math.cos(LIGHT_ANGLE), y: Math.sin(LIGHT_ANGLE) };
  const castCentre = { x: at.x + direction.x * length * .47, y: at.y + direction.y * length * .47 };
  softEllipse(g, castCentre, length * 1.16, spread, castOpacity, LIGHT_ANGLE);
  // The compact contact is darker than the distant cast and stays at the root.
  softEllipse(g, { x: at.x, y: at.y + 2 }, contactWidth, contactHeight, contactOpacity);
}

/** Painted once per actor, outside its mirrored body/weapon puppet. */
export function paintActorGroundShadow(g: Phaser.GameObjects.Graphics): void {
  softEllipse(g, { x: 14, y: 8 }, 46, 17, .18, LIGHT_ANGLE);
  softEllipse(g, { x: 0, y: 2 }, 48, 17, .25);
  softEllipse(g, { x: 0, y: 2 }, 25, 8, .22);
}
