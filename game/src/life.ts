import type Phaser from 'phaser';
import type {GameState} from './core.js';
import {project} from './projection.js';
import {observations,scenes} from './story.js';

// Low, irregular plant clusters and small moving silhouettes on existing inks.
// Never own textures, collision or an independent clock.
export function life(g:Phaser.GameObjects.Graphics,s:GameState,t:number,change?:{id:string;start:number}|null){
 if(s.phase!=='world')return;
 const done=s.progress.restoredIds;
 for(const [id,o] of Object.entries(observations)){
  if(s.regionId!==o.region||Math.hypot(s.player.x-o.x,s.player.y-o.y)>570)continue;
  const p=project(o.x,o.y),x=p.x+55,y=p.y;
  if(id==='ford'){
   for(let i=0;i<24;i++)g.fillStyle(0x513627,.47).fillEllipse(x-120+i*9,y+i*4+(i%2?25:0),10,4);
   if(!done.includes('q11-r2'))for(let i=0;i<6;i++)g.fillStyle(0xcb94eb,.21).fillEllipse(x-182+13*i,y-93+10*Math.sin(t+i),52,36);
  }else if(id==='hill'){
   for(let i=0;i<12;i++){
    const f=(t*.22+i/12)%1;
    g.fillStyle(done.includes('q11-r6')?0xfef5a8:0x493539,.33*(1-f)).fillEllipse(x+115+f*62,y+66-165*f,23+f*44,34);
   }
  }else{
   g.lineStyle(7,0x523319).lineBetween(x,y,x,y-70);
   for(const k of [-1,1]){
    const v=y-46+k*11;
    g.fillStyle(0x57391f).fillRoundedRect(x-37,v-9,74,19,3).fillTriangle(x+k*36,v-9,x+k*36,v+10,x+k*48,v);
    g.lineStyle(2,0xd19356).lineBetween(x-31,v-6,x+31,v-6);
    g.fillStyle(0xffce73).fillCircle(x+k*22,v,4);
   }
  }
 }
 for(const e of s.content.encounters){
  if(e.activity||s.regionId!==e.regionId||!scenes[e.id]||Math.hypot(s.player.x-e.x,s.player.y-e.y)>820)continue;
  const {duration}=scenes[e.id];
  const age=change?.id===e.restorationId?(s.time-change.start)/duration:1;
  const live=done.includes(e.restorationId)&&age>.17;
  const p=project(e.x,e.y);
  const x=p.x,y=p.y,craft=scenes[e.id].sound==='anvil';
  for(let i=0;i<36;i++){
   const a=i*2.4+Math.sin(i*31)*.39,r=85+i*4.3+Math.sin(7*i)*27,b=x+Math.cos(a)*r,c=y+Math.sin(a)*r*.54;
   if(e.id==='crossing'&&b>x+40)continue;
   const green=live&&age>.17+.46*i/36;
   const light=green?(i%2?0xb7d778:0x96bd5e):0xb39672;
   g.fillStyle(green?0x36592a:0x523541,.32).fillEllipse(b,c,28,10);
   for(let j=-2;j<=2;j++){
    const u=b+j*5+Math.sin(t*1.6+i)*2,v=c-6-(i+j+3)%5*(green?3:1);
    g.lineStyle(3,green?0x526f37:0x72583d,.9).lineBetween(b,c,u,v);
    g.lineStyle(1.6,light,.95).lineBetween(b,c-2,u,v-2);
    if(green&&Math.abs(j)===1&&i%3!==1)g.fillStyle(i%3?0xffdc92:0xfff0eb,.98).fillCircle(u,v-3,2+i%3);
   }
  }
  if(live&&age>.6&&!craft){
   for(let i=0;i<2+Number(done.includes("q11-r3"))+Number(done.includes("q11-r4"))+2*Number(done.includes("q11-r6"));i++){
    const u=x-200+(t*34+i*66)%440,v=y-136+Math.sin(t+i)*13-i*20,k=Math.cos(t*7+i)*6;
    g.lineStyle(2,0xf6eac0,.9).lineBetween(u-9,v+k,u,v).lineBetween(u,v,u+9,v+k);
   }
  }
  if(e.id==='q11-s3'){
   const u=x-74+(live?Math.sin(t*.6)*72:0),v=y+28+(live?Math.sin(t*.6)*32:0);
   g.fillStyle(0x432916,.4).fillEllipse(u,v,100,21);
   for(let i=0;i<4;i++)g.lineStyle(5,i%2?0xa66333:0xd19c58).lineBetween(u-40,v-32+i*5,u+35,v-22+i*5);
   for(const j of [-1,1]){
    const a=u+24*j,b=v+j*4+(live?0:j*8);
    g.lineStyle(4,0x5b351d).strokeCircle(a,b,13);
    for(let i=0;i<6;i++){
     const angle=i*Math.PI/3+(live?Math.sin(t*.6)*5:0);
     g.lineStyle(2,0xcb8d53).lineBetween(a,b,a+12*Math.cos(angle),b+12*Math.sin(angle));
    }
   }
  }
  if(e.id==='q11-s4'||e.id==='q11-s6'){
   const u=x+92,v=y+6;
   for(let i=0;i<18;i++){
    const a=i*Math.PI/9;
    if(live)g.fillStyle(0xffe399,.6+.35*Math.sin(t+i)).fillCircle(u+Math.cos(a)*62,v+Math.sin(a)*31,3);
    else if(e.id==='q11-s6'){
     const f=(i/18+t*.26)%1;
     g.fillStyle(0x3f3334,.31*(1-f)).fillEllipse(u+Math.cos(a)*120,v+44-f*133,46,54);
    }else g.lineStyle(2,0xda89f6,.54).lineBetween(u,v,u+Math.cos(a)*52,v+Math.sin(a)*24);
   }
   if(live&&age<1)for(let i=0;i<28;i++){
    const f=(age*2+i/28)%1;
    g.fillStyle(0xffcf5a,Math.sin(f*Math.PI)).fillCircle(u+Math.cos(i)*154,v+32-220*f,4);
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
