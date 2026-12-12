import type Phaser from 'phaser';
import type { GameState } from './core.js';
import { projectileVisual } from './projectile-visual.js';
import { drawProjectiles } from './projectile-art.js';

const KEY = 'projectile-feel';
export function preloadProjectileFeel(scene: Phaser.Scene, base: string): void {
  scene.load.spritesheet(KEY, base + 'actors/projectile-feel.svg', { frameWidth: 96, frameHeight: 48 });
}

/** Reused images; trails and brief contacts share the existing Graphics.
 * No timer, physics engine, random emitter, sound, or gameplay mutation. */
export class ProjectileFeel {
  private readonly views = new Map<number, Phaser.GameObjects.Image>();
  private readonly spare: Phaser.GameObjects.Image[] = [];
  constructor(private readonly scene: Phaser.Scene, readonly baseline: boolean) {}
  update(g: Phaser.GameObjects.Graphics, s: GameState): void {
    const active = s.phase === 'arena' ? s.projectiles : [];
    const ids = new Set(active.map(shot => shot.id));
    for (const [id, image] of this.views) if (!ids.has(id)) {
      this.views.delete(id); image.setVisible(false);
      if (this.spare.length < 32) this.spare.push(image); else image.destroy();
    }
    if (this.baseline) { drawProjectiles(g, s); return; }
    for (const shot of active) {
      const p = projectileVisual(shot), arrow = shot.spec.visual === 'arrow', fire = shot.spec.visual === 'fire';
      const age = Math.min(1, shot.travelled / 35), trail = (arrow ? 30 : fire ? 44 : 48) * age;
      g.fillStyle(0x10251c, .16).fillEllipse(p.ground.x, p.ground.y, arrow ? 11 : 15, 4);
      if (trail > 0) {
        g.lineStyle(arrow ? 2 : 10, shot.color, arrow ? .5 : .35).lineBetween(p.x-p.dx*trail,p.y-p.dy*trail,p.x,p.y);
        if (!arrow) g.lineStyle(1.3,fire?0xffd798:0xd9f9ff,.5).lineBetween(p.x-p.dx*trail*.7,p.y-p.dy*trail*.7,p.x,p.y);
      }
      if(shot.heroId==='vasilisa'){
        // Reflected light follows the registered core along the same collision ray.
        g.lineStyle(1.6,0xffdf8d,.95).strokeCircle(p.x,p.y,11);
        for(const sign of [-1,1]){
          const x=p.x-p.dx*trail*.55-sign*p.dy*6, y=p.y-p.dy*trail*.55+sign*p.dx*6;
          g.fillStyle(0xffeda9,.9).fillCircle(x,y,2);
        }
      }
      let image = this.views.get(shot.id);
      if (!image) {
        image = this.spare.pop() ?? this.scene.add.image(0, 0, KEY).setDepth(10001);
        this.views.set(shot.id, image);
      }
      // Arrow is registered by its leading tip, magic by its bright core.
      image.setVisible(true).setFrame(arrow ? 0 : fire ? 1 : 2).setOrigin(arrow ? 90/96 : .75, .5)
        .setScale(arrow ? .82 : 1.05).setPosition(p.x,p.y).setRotation(Math.atan2(p.dy,p.dx));
    }
    if (s.phase !== 'arena') return;
    for (const effect of s.effects) {
      const cue = effect.projectile;
      if (!cue || effect.ttl <= 0 || cue.outcome === 'enemy') continue; // One shared impact renderer owns enemy contacts, including fatal result frames.
      const p = projectileVisual(cue.shot), t = 1 - effect.ttl / effect.maxTtl, fade = 1-t;
      const fire = cue.shot.spec.visual === 'fire', arrow = cue.shot.spec.visual === 'arrow';
      if (cue.outcome === 'expire') {
        // A quiet split/fade, never the successful impact mark.
        for (const sign of [-1,1]) g.fillStyle(cue.shot.color,fade*.4).fillCircle(p.x-p.dx*t*9-p.dy*sign*t*5,p.y-p.dy*t*9+p.dx*sign*t*5,1.8*fade);
        continue;
      }
      const rays = arrow ? 4 : 6, radius = (arrow ? 8 : 13) * (.35+t);
      for (let i=0;i<rays;i++) {
        const angle=Math.atan2(p.dy,p.dx)+(i/rays)*Math.PI*2, dx=Math.cos(angle),dy=Math.sin(angle);
        const inner=radius*.35, outer=radius*(i%2?.72:1);
        g.lineStyle(arrow?1.4:2,fire?0xf9aa5d:arrow?0xe4cc96:0xb6ebf0,fade*.85)
          .lineBetween(p.x+dx*inner,p.y+dy*inner,p.x+dx*outer,p.y+dy*outer);
      }
      g.fillStyle(fire?0xffdda1:0xe9fcf2,fade*.9).fillCircle(p.x,p.y,(arrow?2:4)*fade);
      if (cue.outcome === 'wall') {
        for (let i=0;i<3;i++) g.fillStyle(0x746e60,fade*.7).fillRect(p.x+(i-1)*t*12,p.y+t*t*15,2,2);
      }
    }
  }
  diagnostics(s: GameState) {
    return { mode: this.baseline ? 'before' : 'after', active: this.views.size, pooled: this.spare.length,
      shots: s.projectiles.map(shot => ({ id:shot.id,attackId:shot.attackId,heroId:shot.heroId,visual:shot.spec.visual,travelled:shot.travelled,span:shot.visualSpan,...projectileVisual(shot,this.baseline) })),
      contacts: s.phase === 'arena' ? s.effects.filter(e=>e.projectile).map(e=>({id:e.id,ttl:e.ttl,...e.projectile,...projectileVisual(e.projectile!.shot,this.baseline)})) : [] };
  }
}
