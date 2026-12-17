import {bestiaryData} from './bestiary-data.js';
import {bestiaryFrame,BEAST_SCALE} from './bestiary.js';
import type {Enemy} from './core.js';
import {creatureData} from './creature-data.js';
import {headPose,origin,roles,roleOf} from './gorynych.js';
import {frameAt,headLocal,alphaContact} from './creature-reference-model.js';
import {project} from './projection.js';
import {projectileVisual} from './projectile-visual.js';
import {segmentCircle,segmentRect,type Projectile} from './projectiles.js';
import type {Rect,Vec2} from './content.js';
export const WOLF_SCALE=1.08,WOLF_ORIGIN_X=128,WOLF_ORIGIN_Y=220;
const attack=creatureData.clips['wolf-attack']!;
export const WOLF_BITE_SECONDS=attack.event!/attack.fps;
export const WOLF_RECOVERY_SECONDS=(attack.indices.length-attack.event!)/attack.fps;
/** Actual game actor and collision share one registered frame and mirror. */
export function wolfFrame(enemy:Enemy):number{
 if(enemy.hp<=0)return frameAt('wolf-death',enemy.poseTime);
 if(enemy.telegraph)return frameAt('wolf-attack',Math.max(0,enemy.telegraph.duration-enemy.telegraph.remaining));
 if(enemy.pose==='attack')return frameAt('wolf-attack',WOLF_BITE_SECONDS+enemy.poseTime);
 if(enemy.pose==='hit')return frameAt('wolf-hit',enemy.poseTime);
 return frameAt(enemy.pose==='walk'?'wolf-walk':'wolf-idle',enemy.poseTime);
}
export const wolfMirror=(e:Enemy)=>e.facing.x-e.facing.y<0?-1:1;
const masks=new Map<number,{bounds:Rect;bands:Rect[]}>();
function occupied(mask:number[],scale:number){
 const bands:Rect[]=[];
 for(let y=0;y<32;y++){
  let run=-1;
  for(let x=0;x<=32;x++){
   const filled=x<32&&!!((mask[y]!>>>x)&1);
   if(filled&&run<0)run=x;
   if(!filled&&run>=0){bands.push({x:(run*8-WOLF_ORIGIN_X)*scale,y:(y*8-WOLF_ORIGIN_Y)*scale,width:(x-run)*8*scale,height:8*scale});run=-1;}
  }
 }
 if(!bands.length)throw Error('Empty creature frame');
 const x=Math.min(...bands.map(b=>b.x)),y=Math.min(...bands.map(b=>b.y));
 return {bounds:{x,y,width:Math.max(...bands.map(b=>b.x+b.width))-x,height:Math.max(...bands.map(b=>b.y+b.height))-y},bands};
}
for(const f of creatureData.frames.filter(f=>creatureData.wolfAssets.includes(f.key)))masks.set(f.id,occupied(f.mask,WOLF_SCALE));
const silhouettes=new Map<number[],ReturnType<typeof occupied>>();
function beastMask(enemy:Enemy){
 const bits=bestiaryData[enemy.definitionId]!.masks[bestiaryFrame(enemy)]!;
 if(!silhouettes.has(bits))silhouettes.set(bits,occupied(bits,BEAST_SCALE));
 return silhouettes.get(bits)!;
}
export const SOURCE_BODY:Rect={x:-30,y:-110,width:60,height:102};
/** Keep the health bar above every painted pose as the shared body scale changes. */
export const WOLF_HEALTH_Y=Math.min(...[...masks.values()].map(shape=>shape.bounds.y))-16;
export function encounterArtContact(shot:Projectile,travel:number,enemy:Enemy):number|null{
 const foot=project(enemy.x,enemy.y),mirror=enemy.art==='source'?1:wolfMirror(enemy);
 const shape=enemy.art==='bestiary'?beastMask(enemy):enemy.art==='wolf'?masks.get(wolfFrame(enemy))!:{bounds:SOURCE_BODY,bands:[SOURCE_BODY]};
 const box=(r:Rect)=>({x:foot.x+(mirror<0?-r.x-r.width:r.x),y:foot.y+r.y,width:r.width,height:r.height});
 const radius=shot.spec.visual==='arrow'?3:shot.spec.visual==='fire'?10:8;
 const cuts=[0,travel],bend=(shot.visualSpan??shot.maximum)-shot.travelled;
 if(bend>0&&bend<travel)cuts.splice(1,0,bend);
 for(let i=0;i<cuts.length-1;i++){
  const from=cuts[i]!,to=cuts[i+1]!;
  const at=(d:number)=>projectileVisual({...shot,x:shot.x+shot.direction.x*d,y:shot.y+shot.direction.y*d,travelled:shot.travelled+d});
  const a=at(from),b=at(to);
  if(enemy.art==='dragon'){
    const hit=segmentCircle(a,b,headPose(enemy).point,32+radius);
    if(hit!==null)return travel>0?(from+(to-from)*hit)/travel:0;
    continue;
  }
  if(segmentRect(a,b,box(shape.bounds),radius)===null)continue;
  let first:number|null=null;
  for(const band of shape.bands){const t=segmentRect(a,b,box(band),radius);if(t!==null&&(first===null||t<first))first=t;}
  if(first!==null)return travel>0?(from+(to-from)*first)/travel:0;
 }
 return null;
}

/**
 * Cover the player's projected silhouette from boots to head. Sample the
 * mirrored bestiary pose or the rotated neck mask, never the damage volume.
 * A hero standing in front stays fully opaque by normal foot-depth sorting.
 */
export function obscuresHero(enemy:Enemy, hero:Vec2):boolean {
 const a=project(enemy.x,enemy.y),b=project(hero.x,hero.y);
 if(a.y<b.y)return false;
 if(enemy.art==='dragon'){
   const i=2-roles.indexOf(roleOf(enemy)),{frame}=headPose(enemy);
   for(let y=8;y<=136;y+=12)for(let x=-18;x<=18;x+=9){
     if(alphaContact(frame,headLocal(i,{x:b.x+x-origin.x,y:b.y-y-origin.y})))return true;
   }
   return false;
 }
 if(enemy.art!=='wolf'&&enemy.art!=='bestiary')return false;
 const x=(b.x-a.x)*wolfMirror(enemy),y=b.y-a.y;
 const shape=enemy.art==='wolf'?masks.get(wolfFrame(enemy))!:beastMask(enemy);
 return shape.bands.some(r=>
   r.x<=x+19 && r.x+r.width>=x-19 && r.y<=y-6 && r.y+r.height>=y-136);
}

/** The three fixed contacts project back-to-front in reverse role order.
 * Insert the hero just behind the nearest foreground neck. Downed heads
 * sit at depth 2 with the trunk and never hide the player. */
export function dragonHeroDepth(enemies:readonly Enemy[],hero:Vec2){
 const foot=project(hero.x,hero.y);
 let depth=6.5;
 for(const e of enemies)if(e.hp>0&&project(e.x,e.y).y>=foot.y)
  depth=Math.min(depth,3.5+2-roles.indexOf(roleOf(e)));
 return depth;
}
