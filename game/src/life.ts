import type Phaser from 'phaser';
import type {GameState} from './core.js';
import {project} from './projection.js';
import {scenes} from './story.js';

// Low, irregular plant clusters and small moving silhouettes on existing inks.
// Never own textures, collision or an independent clock.
export function life(g:Phaser.GameObjects.Graphics,s:GameState,t:number,change?:{id:string;start:number}|null){
 if(s.phase!=='world')return;
 const done=s.progress.restoredIds;
 for(const e of s.content.encounters){
  if(e.activity||s.regionId!==e.regionId||!scenes[e.id]||Math.hypot(s.player.x-e.x,s.player.y-e.y)>820)continue;
  const {duration}=scenes[e.id];
  const age=change?.id===e.restorationId?(s.time-change.start)/duration:1;
  const live=done.includes(e.restorationId)&&age>.17;
  const p=project(e.x,e.y);
  const x=p.x,y=p.y,craft=scenes[e.id].sound==='anvil';
  for(let i=0;i<36;i++){
   const a=i*2.4,r=86+i*4.3,b=x+Math.cos(a)*r,c=y+Math.sin(a)*r*.54;
   if(e.id==='crossing'&&b>x+40)continue;
   const green=live&&age>.17+.46*i/36;
   const light=green?(i%2?0xb7d778:0x96bd5e):0xb39672;
   g.fillStyle(green?0x36592a:0x523541,.32).fillEllipse(b,c,28,10);
   for(let j=-2;j<=2;j++){
    const u=b+j*5+Math.sin(t*1.6+i)*2,v=c-6-(i+j+3)%5*(green?3:1);
    g.lineStyle(3,green?0x526f37:0x72583d,.9).lineBetween(b,c,u,v);
    g.lineStyle(1.6,light,.95).lineBetween(b,c-2,u,v-2);
    if(green&&Math.abs(j)===1)g.fillStyle(i%3?0xffdc92:0xfff0eb,.98).fillCircle(u,v-3,2+i%3);
   }
  }
  if(live&&age>.6&&!craft){
   for(let i=0;i<3;i++){
    const u=x-200+(t*34+i*66)%440,v=y-136+Math.sin(t+i)*13-i*20,k=Math.cos(t*7+i)*6;
    g.lineStyle(2,0xf6eac0,.9).lineBetween(u-9,v+k,u,v).lineBetween(u,v,u+9,v+k);
   }
  }
  if(craft&&live)for(let i=0;i<10;i++){
   const f=(t*1.2+i*.18)%1;
   g.fillStyle(0xffcc5d,1-f).fillCircle(x+72+Math.sin(i*8)*f*38,y-28-58*f,2.7);
  }
  if(e.id==='q11-s2'){
   for(let i=0;i<8;i++){
    const f=(i/8+t*.27)%1;
    g.fillStyle(live?0xfff5df:0x9264be,(live?.16:.36)*Math.sin(f*Math.PI)).fillEllipse(x+68+Math.sin(i+f*3)*28,y-45-f*152,64+55*f,47+32*f);
   }
  }
  if(!live&&e.id==='q11-s1'){
   for(let i=0;i<7;i++){
    const u=x-68+i*13,v=y+10+i*4;
    g.fillStyle(0x443425,.7).fillEllipse(u,v,10,7);
    for(let j=-1;j<=1;j++)g.fillCircle(u+j*4,v-6,1.9);
   }
  }
 }
}
