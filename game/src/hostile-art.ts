import type Phaser from 'phaser';
import type {GameState,Telegraph} from './core.js';
import {project,ISO_X,ISO_Y} from './projection.js';
import {patterns} from './bestiary.js';
import {getZone} from './core.js';
import {lineEnd} from './hostile.js';

type Ink=Phaser.GameObjects.Graphics;
function eye(g:Ink,x:number,y:number){
  g.fillStyle(0x261330,1).fillEllipse(x,y,30,17);
  g.lineStyle(2,0xe29cff,1).strokeEllipse(x,y,30,17);
  g.fillStyle(0xfddc6a,1).fillEllipse(x,y,6,12);
}
export function lineTell(g:Ink,w:Telegraph,s:GameState,progress:number){
  const origin=w.start!,end=lineEnd(origin,w,w.move!,getZone(s).walls);
  const a=project(origin.x,origin.y),b=project(end.x,end.y);
  const length=Math.hypot(end.x-origin.x,end.y-origin.y)||1;
  const normal=project((end.y-origin.y)*w.radius/length,(origin.x-end.x)*w.radius/length);
  for(const sign of [-1,1]){
    const x=a.x+normal.x*sign,y=a.y+normal.y*sign,dx=b.x-a.x,dy=b.y-a.y;
    g.lineStyle(5,0x28171c,.86).lineBetween(x,y,x+dx,y+dy);
    g.lineStyle(2,0xfa7666,1).lineBetween(x,y,x+dx,y+dy);
    g.lineStyle(2,0xffeca3,1).lineBetween(x,y,x+dx*progress,y+dy*progress);
  }
  if(w.move==='curse')eye(g,a.x,a.y-111);
}
export function hostileArt(g:Ink,s:GameState){
  if(!s.tactics||s.phase!=='arena')return;
  for(const shot of s.tactics.incoming??[]){
    const a=project(shot.x,shot.y),start=project(shot.start.x,shot.start.y);
    // Launch from the registered release hand and converge to chest height.
    const blend=Math.max(0,1-Math.hypot(shot.x-shot.start.x,shot.y-shot.start.y)/170);
    const sign=shot.end.x-shot.start.x<shot.end.y-shot.start.y?-1:1;
    const stone=shot.move==='stone';
    const x=a.x+sign*(stone?77:56)*blend,y=a.y-66-((stone?87:61)-66)*blend;
    g.fillStyle(0x271d30,.4).fillEllipse(a.x,a.y,17,6);
    if(shot.move==='curse'){eye(g,x,y);continue;}
    const angle=Math.atan2(a.y-start.y,a.x-start.x);
    g.lineStyle(8,0xff9f40,.56).lineBetween(x,y,x-Math.cos(angle)*24,y-Math.sin(angle)*24);
    g.fillStyle(0x542619,1).fillCircle(x,y,12).fillStyle(0xe56c19,1).fillCircle(x,y,9);
    g.fillStyle(0xffed91,1).fillCircle(x-2,y-2,5);
  }
  for(const f of s.tactics.fields??[]){
    const center=project(f.x,f.y),r=patterns[f.move].radius;
    const w=2*Math.SQRT2*ISO_X*r,h=2*Math.SQRT2*ISO_Y*r;
    const u=1-(f.nextTick-s.tick)/30;
    g.fillStyle(0xff8648,.16).fillEllipse(center.x,center.y,w,h);
    g.lineStyle(3,0xff915d,1).strokeEllipse(center.x,center.y,w,h);
    g.lineStyle(2,0xffedb5,.86).strokeEllipse(center.x,center.y,w*u,h*u);
    for(let i=0;i<5;i++){
      const x=center.x+(i-2)*w*.16,y=center.y-19*u+Math.sin(i*3.7)*12;
      g.fillStyle(0xffeddb,.32).fillEllipse(x,y,17+10*u,11+14*u);
    }
  }
  const combat=s.heroCombat[s.activeHeroId]!;
  if(combat.curse){const p=project(s.player.x,s.player.y);eye(g,p.x,p.y-134);}
}
