import {hostileArt,lineTell,sectorTell} from './hostile-art.js';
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
  hostileArt(g,s);
  for (const enemy of s.enemies) {
    const w = enemy.telegraph;
    if (enemy.hp <= 0 || !w || w.remaining <= 0) continue;
    const p = project(w.x, w.y), progress = Math.max(0, Math.min(1, 1 - w.remaining / w.duration));
    if(w.move==='breath'||w.move==='axe'||w.move==='sweep'){sectorTell(g,w,progress);continue;}
    if(w.start){lineTell(g,w,progress);continue;}
    const radius = Math.max(0, w.radius - 3 / (ISO_Y * Math.SQRT2));
    const width = radius * 2 * ISO_X * Math.SQRT2, height = radius * 2 * ISO_Y * Math.SQRT2;
    g.fillStyle(0xc82f30, .22 + progress * .12).fillEllipse(p.x, p.y, width, height);
    g.lineStyle(9, 0x291e1a, 1).strokeEllipse(p.x, p.y, width, height);
    g.lineStyle(4, 0xff7261, 1).strokeEllipse(p.x, p.y, width, height);
    if(w.move==='blight'||w.move==='cry'){
      const ring=w.move==='cry'?progress:1-progress;
      g.lineStyle(3,w.move==='cry'?0xffe480:0xff9aff,1).strokeEllipse(p.x,p.y,width*ring,height*ring);
    }
    if(w.move==='dance'){
      for(const t of [.44,.68])g.lineStyle(2,0xc6fffa,.96).strokeEllipse(p.x,p.y,width*t,height*t);
    }
    if(w.move==='drain'){
      // Opposed fangs and an inner arc distinguish the long commitment without colour.
      g.lineStyle(2,0xf6e6b8,1).strokeEllipse(p.x,p.y,width-14,height-9);
      for(const sign of [-1,1]){
        const x=p.x+sign*10;
        g.fillStyle(0xffedb5,1).fillTriangle(x-5,p.y-7,x+5,p.y-7,x,p.y+9);
      }
    }
    // Segmented warm rim fills continuously, with no blinking or flashing.
    for (let i = 0; i < 32; i++) {
      const a = -Math.PI * .75 + i / 32 * TAU, b = a + TAU / 32 * .75;
      if ((i + 1) / 32 > progress) continue;
      const at = project(Math.cos(a) * radius, Math.sin(a) * radius), end = project(Math.cos(b) * radius, Math.sin(b) * radius);
      const inner = Math.max(0, radius - 11), ai = project(Math.cos(a) * inner, Math.sin(a) * inner), bi = project(Math.cos(b) * inner, Math.sin(b) * inner);
      g.fillStyle(0xffedb5, 1)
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

/** Critical centres/rings never consume the decorative fragment budget. */
export function drawFeedback(g: Phaser.GameObjects.Graphics, timeline: FeedbackTimeline, reduced: boolean, fps: 30 | 60): void {
  let budget = reduced ? 24 : fps === 30 ? 48 : 96;
  for (const { effect: e, age, life } of timeline.samples) {
    const t = age / life, fade = Math.min(1, (1 - t) * 1.65), p = project(e.x, e.y);
    const tier = e.feedback?.tier ?? e.tier, strength = tierStrength(tier);
    if (e.kind === 'slash' || e.melee) {
      const radius = Math.min(84, e.radius * .62), angle = e.angle ?? 0;
      const start = angle - .9 + (reduced ? 0 : t * .4), end = angle + .65 + (reduced ? 0 : t * .3);
      const enemy = !!e.sourceId, light = enemy ? 0xffb594 : tier === 'ultimate' ? 0xffcf6c : tier === 'skill' ? 0xf0f6d4 : 0xd5dcc3;
      ribbon(g, p.x, p.y - 78, radius, start, end, 16 * strength, 0x25332d, fade * .8);
      ribbon(g, p.x, p.y - 78, radius, start + .08, end, 11 * strength, light, fade * .95);
      ribbon(g, p.x, p.y - 78, radius, start + .16, end - .05, 4 * strength, 0xfff0ce, fade);
      continue;
    }
    if (e.kind === 'dodge-dust') {
      const axis = project(Math.cos(e.angle ?? 0), Math.sin(e.angle ?? 0)), len = Math.hypot(axis.x, axis.y) || 1;
      const count = Math.min(budget, reduced ? 3 : fps === 30 ? 5 : 7); budget -= count;
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? -1 : 1, travel = reduced ? i * 7 : t * (28 + i * 8);
        const x = p.x - axis.x / len * travel - axis.y / len * side * (4 + i * 2.8);
        const y = p.y - axis.y / len * travel + axis.x / len * side * 4 - (reduced ? 0 : t * 9);
        g.fillStyle(0x374232, fade * .5).fillEllipse(x, y + 2, 20 + t * 10, 10 + t * 6);
        g.fillStyle(i % 2 ? 0xc6b58c : 0xeee1ba, fade * .8).fillEllipse(x, y, 16 + t * 10, 8 + t * 5);
      }
      continue;
    }
    const hit = e.feedback;
    if (!hit) continue;
    const player = hit.targetId === 'player', visual = e.projectile?.shot.spec.visual;
    const contact = e.projectile ? projectileVisual(e.projectile.shot) : {x:p.x,y:p.y - 70};
    const color = player ? 0xff625d : visual === 'fire' ? 0xffa245 : visual === 'ice' ? 0x79e4ff : 0xffd77e;
    const radius = (12 + (reduced ? 0 : t * 24)) * strength;
    // High-contrast core plus an expanding rim: visible at the normal camera zoom.
    g.fillStyle(0x28362e, fade * .65).fillCircle(contact.x, contact.y, 13 * strength);
    g.fillStyle(color, fade * .95).fillCircle(contact.x, contact.y, 9 * strength);
    g.fillStyle(0xfff5dc, fade).fillCircle(contact.x, contact.y, 4.5 * strength);
    g.lineStyle(3.5, color, fade * .85).strokeEllipse(contact.x, contact.y, radius * 2, radius * 1.5);
    if (tier !== 'auto') {
      const outer = radius * (tier === 'ultimate' ? 1.4 : 1.16);
      g.lineStyle(tier === 'ultimate' ? 5 : 2, tier === 'ultimate' ? 0xffd77e : 0xfff1cc, fade)
        .strokeEllipse(contact.x, contact.y, outer * 2, outer * 1.5);
    }
    const count = Math.min(budget, reduced ? 3 : fps === 30 ? 5 : 8); budget -= count;
    for (let i = 0; i < count; i++) {
      const a = i / count * TAU + .35, dx = Math.cos(a), dy = Math.sin(a) * .75;
      const x = contact.x + dx * radius, y = contact.y + dy * radius + (!reduced && visual === 'fire' ? -t * 26 : !reduced && visual === 'ice' ? t * t * 30 : 0);
      const r = (visual === 'ice' ? 5 : 4) * strength;
      g.fillStyle(color, fade).fillTriangle(x - dy * r, y + dx * r, x + dy * r, y - dx * r, x + dx * r * 2.2, y + dy * r * 2.2);
    }
    if (hit.fatal) {
      // A grounded collapse ring is separate from the torso contact and persists through result reveal.
      const radius = reduced ? 42 : 18 + t * 62;
      g.lineStyle(7, 0x29392c, fade * .7).strokeEllipse(p.x, p.y, radius * 2, radius * .85);
      g.lineStyle(3.5, 0xf1d49a, fade).strokeEllipse(p.x, p.y, radius * 2, radius * .85);
      const count = Math.min(budget, reduced ? 3 : fps === 30 ? 5 : 8); budget -= count;
      for (let i = 0; i < count; i++) {
        const a = i / count * TAU;
        g.fillStyle(0xdfcca3, fade * .85).fillEllipse(p.x + Math.cos(a) * radius, p.y + Math.sin(a) * radius * .4 - (reduced ? 0 : t * 12), 15, 8);
      }
    }
  }
}
