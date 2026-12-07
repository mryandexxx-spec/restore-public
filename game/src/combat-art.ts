import type Phaser from 'phaser';
import type { Effect, GameState, Telegraph } from './core.js';
import { ISO_X, ISO_Y, project } from './assets.js';

const TAU=Math.PI*2;
const ISO_MIN_SCALE=ISO_Y*Math.SQRT2;
const clamp01=(value:number)=>Math.max(0,Math.min(1,value));

/** Project a world-space circle/arc directly. No per-vertex objects are allocated. */
function arc(g:Phaser.GameObjects.Graphics,cx:number,cy:number,radius:number,start:number,end:number,width:number,color:number,alpha:number,lift=0):void {
  if(radius<=0||end<=start||alpha<=0)return;
  const steps=Math.max(2,Math.ceil((end-start)*8));
  g.lineStyle(width,color,alpha).beginPath();
  for(let i=0;i<=steps;i++) {
    const angle=start+(end-start)*i/steps,wx=Math.cos(angle)*radius,wy=Math.sin(angle)*radius;
    const x=cx+(wx-wy)*ISO_X,y=cy+(wx+wy)*ISO_Y-lift;
    if(i===0)g.moveTo(x,y);else g.lineTo(x,y);
  }
  g.strokePath();
}

function liveWarning(state:GameState,effect:Effect):Telegraph|null {
  if(state.phase!=='arena')return null;
  for(const enemy of state.enemies) {
    const warning=enemy.telegraph;
    // The effect is a snapshot; the enemy is authoritative after cancellation/death.
    if(enemy.hp>0&&warning&&warning.remaining>0&&warning.x===effect.x&&warning.y===effect.y&&warning.radius===effect.radius)return warning;
  }
  return null;
}

/** Appends effects to the renderer's existing Graphics object; caller owns clear/depth.
 * Only telegraphs describe a danger boundary. The other core effect kinds lack the
 * complete hit-shape/target data and are intentionally compact cosmetic feedback.
 * No expansion, shake, flashing loop or independent clock is used.
 */
export function drawCombatArt(g:Phaser.GameObjects.Graphics,state:GameState,projectileBaseline=false, feedbackBaseline=true):void {
  for(const effect of state.effects) {
    if(effect.kind==='dodge-dust'||!feedbackBaseline&&(effect.kind==='telegraph'||effect.kind==='slash'||effect.kind==='hit'||effect.melee))continue;
    if(effect.kind==='projectile-expire'||effect.projectile&&!projectileBaseline)continue;
    if(!(effect.ttl>0&&effect.maxTtl>0&&effect.radius>0))continue;
    const alpha=clamp01(effect.ttl/effect.maxTtl),p=project(effect.x,effect.y);
    const angle=effect.angle??0;
    if(effect.kind==='telegraph') {
      const warning=liveWarning(state,effect);
      if(!warning)continue;
      const progress=1-clamp01(warning.remaining/warning.duration),radius=warning.radius;
      const w=radius*2*ISO_X*Math.SQRT2,h=radius*2*ISO_Y*Math.SQRT2;
      // This is the attack circle. Core additionally accounts for the hero's radius.
      // Stroke centres are inset so the thick boundary/progress marks stay inside it.
      g.fillStyle(0xac3c3b,.12+progress*.1).fillEllipse(p.x,p.y,w,h);
      const rim=Math.max(0,radius-3/ISO_MIN_SCALE);
      if(rim>0) {
        g.lineStyle(6,0x382d27,.85).strokeEllipse(p.x,p.y,rim*2*ISO_X*Math.SQRT2,rim*2*ISO_Y*Math.SQRT2);
        g.lineStyle(2.5,0xf2a36f,.95).strokeEllipse(p.x,p.y,rim*2*ISO_X*Math.SQRT2,rim*2*ISO_Y*Math.SQRT2);
        const start=-Math.PI*.75;
        arc(g,p.x,p.y,rim,start,start+TAU*progress,4,0xffe6aa,.95);
      }
      // A restrained centre mark stays fixed while the border shows wind-up progress.
      const mark=Math.min(5,radius*ISO_MIN_SCALE*.5);
      if(mark>1)g.lineStyle(1,0xf3bd8b,.55).lineBetween(p.x-mark,p.y,p.x+mark,p.y).lineBetween(p.x,p.y-mark*.5,p.x,p.y+mark*.5);
      continue;
    }
    if(effect.kind==='slash') {
      // A short follow-through, not a reconstruction of the unencoded melee cone.
      const radius=Math.min(74,effect.radius*.62),start=angle-.78,end=angle+.67;
      arc(g,p.x,p.y,radius,start,end,8,0x29332b,alpha*.28,26);
      arc(g,p.x,p.y,radius,start,end,4,effect.color,alpha*.85,26);
      arc(g,p.x,p.y,radius*.98,start+.1,end-.09,1.3,0xffedc4,alpha*.95,26);
      continue;
    }
    if(effect.kind==='bolt') {
      // Staff damage already resolved in core: this is an instant cast streak,
      // not a travelling projectile or a promise of collision at a visual endpoint.
      const dx=Math.cos(angle),dy=Math.sin(angle),distance=Math.min(84,effect.radius*.45);
      const sx=(dx-dy)*ISO_X,sy=(dx+dy)*ISO_Y;
      const ax=p.x+sx*12,ay=p.y+sy*12-29,bx=p.x+sx*distance,by=p.y+sy*distance-29;
      g.lineStyle(7,effect.color,alpha*.25).lineBetween(ax,ay,bx,by);
      g.lineStyle(2.5,effect.color,alpha*.9).lineBetween(ax,ay,bx,by);
      g.lineStyle(1,0xe5f5e1,alpha*.9).lineBetween(ax,ay,bx,by);
      g.fillStyle(effect.color,alpha*.6).fillCircle(bx,by,3.8).fillStyle(0xf1f6da,alpha*.9).fillCircle(bx,by,1.6);
      continue;
    }
    if(effect.kind==='pulse') {
      // Core shares this kind between cones, radial skills and enemy impacts.
      // A compact broken ripple avoids drawing a false full-range skill circle.
      const radius=Math.min(42,effect.radius*.28);
      g.fillStyle(effect.color,alpha*.12).fillEllipse(p.x,p.y,radius*1.2,radius*.6);
      arc(g,p.x,p.y,radius,.16,Math.PI-.16,2.4,effect.color,alpha*.72);
      arc(g,p.x,p.y,radius,Math.PI+.16,TAU-.16,2.4,effect.color,alpha*.72);
      arc(g,p.x,p.y,radius*.64,.6,2.25,1.1,0xe9e9bd,alpha*.65);
      arc(g,p.x,p.y,radius*.64,3.74,5.39,1.1,0xe9e9bd,alpha*.65);
      continue;
    }
    if(effect.kind==='hit') {
      const radius=Math.min(13,effect.radius*.44),x=p.x,y=p.y-36,inner=radius*.24;
      g.fillStyle(effect.color,alpha*.9).beginPath().moveTo(x,y-radius);
      g.lineTo(x+inner,y-inner).lineTo(x+radius,y).lineTo(x+inner,y+inner);
      g.lineTo(x,y+radius).lineTo(x-inner,y+inner).lineTo(x-radius,y).lineTo(x-inner,y-inner).closePath().fillPath();
      g.lineStyle(1.1,effect.color,alpha*.65).lineBetween(x-radius*.63,y-radius*.6,x+radius*.63,y+radius*.6).lineBetween(x+radius*.63,y-radius*.6,x-radius*.63,y+radius*.6);
      g.fillStyle(0xffefd0,alpha).fillCircle(x,y,2.5);
    }
  }
}
