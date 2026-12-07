import type Phaser from 'phaser';
import type { GameState } from './core.js';
import { ISO_X, ISO_Y, project } from './projection.js';
import { FeedbackTimeline, tierStrength } from './feedback.js';
import { projectileVisual } from './projectile-visual.js';

const TAU = Math.PI * 2;
function ribbon(g: Phaser.GameObjects.Graphics, x: number, y: number, radius: number, start: number, end: number, width: number, color: number, alpha: number): void {
  g.fillStyle(color, alpha);
  // Small triangles retain the taper at the phone's zoom. General path
  // simplification can erase these thin, curved polygons in Phaser 4.
  const point = (t: number, sign: number) => {
    const a = start + (end - start) * t, r = radius + sign * Math.sin(Math.PI * t) * width;
    return { x: x + (Math.cos(a) - Math.sin(a)) * r * ISO_X, y: y + (Math.cos(a) + Math.sin(a)) * r * ISO_Y };
  };
  for (let k = 0; k < 12; k++) {
    const a = point(k / 12, 1), b = point((k + 1) / 12, 1), c = point((k + 1) / 12, -1), d = point(k / 12, -1);
    g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y).fillTriangle(a.x, a.y, c.x, c.y, d.x, d.y);
  }
}

/** Fixed boundary and inward progress: all marks describe the SAME core warning.
 * Authoritative owner lookup prevents another enemy reviving a cancelled cue. */
export function drawWarnings(g: Phaser.GameObjects.Graphics, s: GameState): void {
  if (s.phase !== 'arena') return;
  for (const enemy of s.enemies) {
    const w = enemy.telegraph;
    if (enemy.hp <= 0 || !w || w.remaining <= 0) continue;
    const p = project(w.x, w.y), progress = Math.max(0, Math.min(1, 1 - w.remaining / w.duration));
    const radius = Math.max(0, w.radius - 3 / (ISO_Y * Math.SQRT2));
    const width = radius * 2 * ISO_X * Math.SQRT2, height = radius * 2 * ISO_Y * Math.SQRT2;
    g.fillStyle(0x9c382f, .14 + progress * .1).fillEllipse(p.x, p.y, width, height);
    g.lineStyle(6, 0x352820, .9).strokeEllipse(p.x, p.y, width, height);
    g.lineStyle(2.5, 0xf3a175, .95).strokeEllipse(p.x, p.y, width, height);
    // Segmented warm rim fills continuously, with no blinking or flashing.
    for (let i = 0; i < 32; i++) {
      const a = -Math.PI * .75 + i / 32 * TAU, b = a + TAU / 32 * .75;
      if ((i + 1) / 32 > progress) continue;
      const at = project(Math.cos(a) * radius, Math.sin(a) * radius), end = project(Math.cos(b) * radius, Math.sin(b) * radius);
      const inner = Math.max(0, radius - 5), ai = project(Math.cos(a) * inner, Math.sin(a) * inner), bi = project(Math.cos(b) * inner, Math.sin(b) * inner);
      g.fillStyle(0xffe6aa, .98)
        .fillTriangle(p.x + at.x, p.y + at.y, p.x + end.x, p.y + end.y, p.x + bi.x, p.y + bi.y)
        .fillTriangle(p.x + at.x, p.y + at.y, p.x + bi.x, p.y + bi.y, p.x + ai.x, p.y + ai.y);
    }
    g.lineStyle(2, 0xffd9a1, .6).lineBetween(p.x - 4, p.y, p.x + 4, p.y).lineBetween(p.x, p.y - 2, p.x, p.y + 2);
    // Three tiny inward teeth retain the circle's boundary, including near impact.
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3, at = project(Math.cos(a) * radius * .9, Math.sin(a) * radius * .9);
      const end = project(Math.cos(a) * radius * .78, Math.sin(a) * radius * .78);
      g.lineStyle(2, 0xffc28e, .6).lineBetween(p.x + at.x, p.y + at.y, p.x + end.x, p.y + end.y);
    }
  }
}

export function drawFeedback(g: Phaser.GameObjects.Graphics, timeline: FeedbackTimeline, reduced: boolean, fps: 30 | 60): void {
  let budget = reduced ? 24 : fps === 30 ? 48 : 96;
  for (const { effect: e, age, life } of timeline.samples) {
    const t = age / life, fade = (1 - t) ** 2, p = project(e.x, e.y), strength = tierStrength(e.feedback?.tier ?? e.tier);
    if (e.kind === 'slash' || e.melee) {
      const radius = Math.min(76, e.radius * .62), angle = e.angle ?? 0;
      const start = angle - .9 + (reduced ? 0 : t * .45), end = angle + .65 + (reduced ? 0 : t * .35);
      ribbon(g, p.x, p.y - 78, radius, start, end, 14 * strength, 0x384437, fade * .55);
      ribbon(g, p.x, p.y - 78, radius, start + .08, end, 9 * strength, 0xd5dcc3, fade * .85);
      ribbon(g, p.x, p.y - 78, radius, start + .16, end - .05, 3 * strength, 0xffe3ac, fade * .98);
      continue;
    }
    if (e.kind === 'dodge-dust') {
      const axis = project(Math.cos(e.angle ?? 0), Math.sin(e.angle ?? 0)), len = Math.hypot(axis.x, axis.y) || 1;
      const count = Math.min(budget, reduced ? 2 : fps === 30 ? 3 : 5); budget -= count;
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? -1 : 1, travel = reduced ? 0 : t * (8 + i * 3);
        const x = p.x - axis.x / len * travel - axis.y / len * side * (3 + i * 1.8);
        const y = p.y - axis.y / len * travel + axis.x / len * side * 2 - (reduced ? 0 : t * 3);
        g.fillStyle(i % 2 ? 0xa2ae8a : 0xc7c5a0, fade * .34).fillEllipse(x, y, 7 + t * 4, 3 + t * 2);
      }
      continue;
    }
    const hit = e.feedback;
    if (!hit) continue;
    const player = hit.targetId === 'player', visual = e.projectile?.shot.spec.visual;
    // CF1 already owns the exact projectile-contact burst. Add material response
    // and fatal settling here, never a second generic hit star on top of it.
    if (!e.projectile) {
      const y = p.y - 70, count = Math.min(budget, reduced ? 3 : fps === 30 ? 4 : 6), radius = (6 + t * 14) * strength;
      budget -= count;
      for (let i = 0; i < count; i++) {
        const a = i / count * TAU + .35, dx = Math.cos(a), dy = Math.sin(a) * .75;
        const x1 = p.x + dx * radius * .25, y1 = y + dy * radius * .25;
        g.fillStyle(player ? 0xe9a190 : 0xffdc9a, fade * .9)
          .fillTriangle(x1 - dy * 1.4, y1 + dx * 1.4, x1 + dy * 1.4, y1 - dx * 1.4, p.x + dx * radius, y + dy * radius);
      }
      g.fillStyle(player ? 0xeaa991 : 0xffeaca, fade * .8).fillEllipse(p.x, y, 4 * strength, 3 * strength);
    } else if (visual !== 'arrow' && !reduced) {
      // Fire rises in small flecks; ice falls in angular chips. Neither implies a status.
      const at = projectileVisual(e.projectile.shot);
      const count = Math.min(budget, fps === 30 ? 2 : 4); budget -= count;
      for (let i = 0; i < count; i++) {
        const x = at.x + (i - (count - 1) / 2) * (3 + t * 17), y = at.y + (visual === 'fire' ? -t * 15 : t * t * 19);
        g.fillStyle(visual === 'fire' ? 0xe6a45f : 0xa8d8dc, fade * .65);
        if (visual === 'fire') g.fillEllipse(x, y, 2.4, 4 * (1 - t) + 1);
        else g.fillTriangle(x, y - 3, x + 2, y + 2, x - 2, y + 1);
      }
    }
    if (hit.fatal) {
      const count = Math.min(budget, reduced ? 2 : fps === 30 ? 3 : 6); budget -= count;
      for (let i = 0; i < count; i++) {
        const a = i / count * TAU, travel = reduced ? 8 : 5 + t * 24;
        g.fillStyle(0xb9b794, fade * .4).fillEllipse(p.x + Math.cos(a) * travel, p.y + Math.sin(a) * travel * .35, 7, 3);
      }
    }
  }
}
