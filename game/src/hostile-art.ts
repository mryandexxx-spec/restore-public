import type Phaser from 'phaser';
import type {GameState,Telegraph} from './core.js';
import {project,ISO_X,ISO_Y} from './projection.js';
import {patterns} from './bestiary.js';
// Offsets in projected pixels from the foot pivot to each release hand.
const hands={stone:[77,89],curse:[56,61],thread:[63,78],song:[74,91]} as const;

type Ink=Phaser.GameObjects.Graphics;
function eye(g:Ink,x:number,y:number){
  g.fillStyle(0x261330,1).fillEllipse(x,y,30,17);
  g.lineStyle(2,0xe29cff,1).strokeEllipse(x,y,30,17);
  g.fillStyle(0xfddc6a,1).fillEllipse(x,y,6,12);
}
export function lineTell(g:Ink,w:Telegraph,progress:number){
  const origin=w.start!,end=w;
  const a=project(origin.x,origin.y),b=project(end.x,end.y);
  const length=Math.hypot(end.x-origin.x,end.y-origin.y)||1;
  const normal=project((end.y-origin.y)*w.radius/length,(origin.x-end.x)*w.radius/length);
  for(const sign of [-1,1]){
    const x=a.x+normal.x*sign,y=a.y+normal.y*sign,dx=b.x-a.x,dy=b.y-a.y;
    g.lineStyle(5,0x28171c,.86).lineBetween(x,y,x+dx,y+dy);
    g.lineStyle(2,0xfa7666,1).lineBetween(x,y,x+dx,y+dy);
    g.lineStyle(2,0xffeca3,1).lineBetween(x,y,x+dx*progress,y+dy*progress);
  }
  if(w.move==='bind'){
    for(let i=0;i<16;i++){
      const sign=i%2?1:-1;
      const x=a.x+(b.x-a.x)*i/16,y=a.y+(b.y-a.y)*i/16;
      g.lineStyle(2,0xffdb9e,.96).lineBetween(x+normal.x*sign,y+normal.y*sign,
        x+(b.x-a.x)/16-normal.x*sign,y+(b.y-a.y)/16-normal.y*sign);
    }
  }
  if(w.move==='song')for(const r of [12,22,32])g.lineStyle(2,0xb6ffff,.85).strokeCircle(a.x,a.y-107,r);
  if(w.move==='curse')eye(g,a.x,a.y-111);
}
export function hostileArt(g:Ink,s:GameState){
  if(!s.tactics||s.phase!=='arena')return;
  for(const shot of s.tactics.incoming??[]){
    const a=project(shot.x,shot.y);
    // Launch from the registered release hand and converge to chest height.
    const blend=Math.max(0,1-Math.hypot(shot.x-shot.start.x,shot.y-shot.start.y)/170);
    const sign=shot.end.x-shot.start.x<shot.end.y-shot.start.y?-1:1;
    const [dx,dy]=hands[shot.move as keyof typeof hands];
    const x=a.x+sign*dx*blend,y=a.y-66-(dy-66)*blend;
    g.fillStyle(0x271d30,.4).fillEllipse(a.x,a.y,17,6);
    if(shot.move==='curse'){eye(g,x,y);continue;}
    const angle=Math.atan2(shot.end.y+shot.end.x-shot.start.x-shot.start.y,
      2*(shot.end.x-shot.end.y-shot.start.x+shot.start.y));
    if(shot.move==='song'){
      for(let i=0;i<3;i++){
        const sx=x-i*11*Math.cos(angle),sy=y-i*11*Math.sin(angle);
        g.lineStyle(5,0x184053,.92).strokeCircle(sx,sy,15-i*4);
        g.lineStyle(2,0xc0ffff,1).strokeCircle(sx,sy,15-i*4);
      }
      continue;
    }
    if(shot.move==='thread'){
      for(const d of [-1,1])g.lineStyle(3,0xffaf80,1).lineBetween(x,y,x-30*Math.cos(angle),y-30*Math.sin(angle)+d*4);
      g.fillStyle(0x54152c,1).fillCircle(x,y,10).fillStyle(0xf35044,1).fillCircle(x,y,7);
      g.lineStyle(2,0xffe6be,1).strokeEllipse(x,y,7,13);
      continue;
    }
    g.lineStyle(8,0xff9f40,.56).lineBetween(x,y,x-Math.cos(angle)*24,y-Math.sin(angle)*24);
    g.fillStyle(0x542619,1).fillCircle(x,y,12).fillStyle(0xe56c19,1).fillCircle(x,y,9);
    g.fillStyle(0xffed91,1).fillCircle(x-2,y-2,5);
  }
  for(const f of s.tactics.fields??[]){
    const center=project(f.x,f.y),r=patterns[f.move].radius;
    const w=2*Math.SQRT2*ISO_X*r,h=2*Math.SQRT2*ISO_Y*r;
    const u=1-(f.nextTick-s.tick)/30;
    if(f.move==='dance'){
      g.fillStyle(0x06657d,.32).fillEllipse(center.x,center.y,w,h);
      g.lineStyle(4,0x173550,.94).strokeEllipse(center.x,center.y,w,h);
      g.lineStyle(2,0xc6fffa,1).strokeEllipse(center.x,center.y,w,h);
      for(const t of [u,u*.67])g.lineStyle(3,0x9befff,.93).strokeEllipse(center.x,center.y,w*t,h*t);
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6;
        g.fillStyle(0xffedb5,1).fillCircle(center.x+w*.5*Math.cos(a),center.y+h*.5*Math.sin(a),3);
      }
      continue;
    }
    g.fillStyle(0xff8648,.16).fillEllipse(center.x,center.y,w,h);
    g.lineStyle(3,0xff915d,1).strokeEllipse(center.x,center.y,w,h);
    g.lineStyle(2,0xffedb5,.86).strokeEllipse(center.x,center.y,w*u,h*u);
    for(let i=0;i<5;i++){
      const x=center.x+(i-2)*w*.16,y=center.y-19*u+Math.sin(i*3.7)*12;
      g.fillStyle(0xffeddb,.32).fillEllipse(x,y,17+10*u,11+14*u);
    }
  }
  const combat=s.heroCombat[s.activeHeroId]!;
  if((combat.snared?.until??0)>s.tick){
    const p=project(s.player.x,s.player.y);
    for(const dy of [0,7,14]){
      g.lineStyle(5,0x561829,1).strokeEllipse(p.x,p.y-dy,53-dy,18);
      g.lineStyle(2,0xffcd86,1).strokeEllipse(p.x,p.y-dy,53-dy,18);
    }
  }
  if(combat.curse){const p=project(s.player.x,s.player.y);eye(g,p.x,p.y-134);}
}
