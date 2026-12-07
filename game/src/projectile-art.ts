import type Phaser from 'phaser';
import { project } from './assets.js';
import type { GameState } from './core.js';

/** Ground collisions are authoritative. Height and the authored muzzle offset are presentation only. */
export function drawProjectiles(g: Phaser.GameObjects.Graphics, s: GameState): void {
  for (const shot of s.projectiles) {
    const p = project(shot.x, shot.y), axis = project(shot.direction.x, shot.direction.y), length = Math.hypot(axis.x, axis.y) || 1;
    const dx = axis.x / length, dy = axis.y / length;
    const depart = Math.max(0, 1 - shot.travelled / 90), x = p.x + shot.emitter.x * depart, y = p.y - 36 + (shot.emitter.y + 36) * depart;
    // A small ground mark gives the flight height a legible reference.
    g.fillStyle(0x10251c, .2).fillEllipse(p.x, p.y, 13, 5);
    if (shot.spec.visual === 'arrow') {
      const tipX = x + dx * 12, tipY = y + dy * 12, tailX = x - dx * 15, tailY = y - dy * 15;
      g.lineStyle(4, 0x253025, .7).lineBetween(tailX, tailY, tipX, tipY).lineStyle(2, 0xc3a77a, 1).lineBetween(tailX, tailY, tipX, tipY);
      g.fillStyle(0xe9e5c9).fillTriangle(tipX + dx * 4, tipY + dy * 4, tipX - dy * 3 - dx * 3, tipY + dx * 3 - dy * 3, tipX + dy * 3 - dx * 3, tipY - dx * 3 - dy * 3);
      g.lineStyle(2, 0xd4ded2).lineBetween(tailX + dy * 4, tailY - dx * 4, tailX + dx * 6, tailY + dy * 6).lineBetween(tailX - dy * 4, tailY + dx * 4, tailX + dx * 6, tailY + dy * 6);
    } else {
      const fire = shot.spec.visual === 'fire', r = fire ? 7 : 6;
      g.lineStyle(r * 2.8, shot.color, .14).lineBetween(x - dx * 25, y - dy * 25, x, y).lineStyle(r, shot.color, .55).lineBetween(x - dx * 14, y - dy * 14, x, y);
      g.fillStyle(shot.color, .22).fillCircle(x, y, r * 1.8).fillStyle(shot.color, .95).fillCircle(x, y, r).fillStyle(fire ? 0xfff0a8 : 0xe9fcff, 1).fillCircle(x + dx, y + dy, r * .46);
      if (!fire) g.lineStyle(1.3, 0xebffff, .9).lineBetween(x - dy * 9, y + dx * 9, x + dy * 9, y - dx * 9);
    }
  }
}
