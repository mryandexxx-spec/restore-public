import type Phaser from 'phaser';
import type {GameState} from './core.js';
import {project} from './projection.js';
import {obscuresHero} from './encounter-art-model.js';
import {heads,HEAD_SCALE} from './creature-reference-model.js';
import {origin,roles,roleOf,headPose} from './gorynych.js';

export function dragonArt(scene:Phaser.Scene){
 const shadow=scene.add.graphics().setDepth(-5500);
 shadow.fillStyle(0x1e1321,.32).fillEllipse(origin.x+778,origin.y+370,340,104);
 const body=scene.add.image(origin.x+735,origin.y+380,'creature-body').setOrigin(.35,.8).setScale(.75).setDepth(1);
 const necks=heads.map(h=>scene.add.image(origin.x+h.x,origin.y+h.y,'creature-heads-a','40')
   .setOrigin(168/256,238/256).setRotation(h.rotation).setScale(HEAD_SCALE));
 const marks=scene.add.graphics().setDepth(1500);
 return (s:GameState,occluders:string[])=>{
   marks.clear();
   const hero=project(s.player.x,s.player.y);
   // The trunk sits behind all necks. Their individual ground contacts
   // control player ordering, independently of animated skull movement.
   body.setDepth(Math.min(...s.enemies.map(e=>project(e.x,e.y).y))-1);
   const covered=hero.y<=body.depth&&hero.y>body.y-126&&hero.x>body.x-138&&hero.x<body.x+254;
   body.setAlpha(covered?.36:1);
   if(covered)occluders.push('dragon-body');
   for(const e of s.enemies){
     const i=2-roles.indexOf(roleOf(e)),n=necks[i]!,{frame,point:p}=headPose(e);
     const selected=s.targetId===e.id,alive=e.hp>0;
     const overlap=obscuresHero(e,s.player);
     if(overlap)occluders.push(e.id);
     n.setFrame(String(frame)).setDepth(project(e.x,e.y).y+.5).setAlpha(overlap?.36:1).setTint(!alive?0x677669:e.pose==='hit'?0xff9285:0xffffff);
     if(!alive)continue;
     const color=e.telegraph?0xff8551:0xadd679;
     marks.fillStyle(0x18251e,.96).fillRoundedRect(p.x-37,p.y-55,74,11,4);
     marks.fillStyle(color,1).fillRect(p.x-34,p.y-52,68*e.hp/e.maxHp,5);
     if(selected||e.telegraph){
       marks.lineStyle(3,selected?0xffdf8d:color,.96).strokeEllipse(p.x,p.y,79,64);
     }
     if(e.telegraph){
       const r=6+10*(1-e.telegraph.remaining/e.telegraph.duration);
       marks.fillStyle(0xff6929,.6).fillCircle(p.x-19,p.y+9,r).fillStyle(0xffed95,1).fillCircle(p.x-19,p.y+9,r*.5);
     }
   }
 };
}
