/** Isolated production reference. No ordinary attempt, rewards, storage or Q2 AI. */
import { creatureData as data } from './creature-data.js';
export type ReferenceKind = 'wolf' | 'dragon';
export type Role = 'melee' | 'bow' | 'magic';
export interface Point { x: number; y: number }
export const heads = [
  {name:'I · Снаряды', x:693, y:308, rotation:.75},
  {name:'II · Дыхание', x:726, y:321, rotation:-.25},
  {name:'III · Выпад', x:663, y:320, rotation:-.85},
];
export const HEAD_SCALE = .85;
export function frameAt(clip: string, time: number): number {
  const c=data.clips[clip]; const i=Math.max(0,Math.floor(time*c.fps));
  return c.indices[c.loop ? i%c.indices.length : Math.min(i,c.indices.length-1)];
}
export function headWorld(id:number, local:Point):Point {
  const h=heads[id], x=(local.x-168)*HEAD_SCALE, y=(local.y-238)*HEAD_SCALE;
  return {x:h.x+x*Math.cos(h.rotation)-y*Math.sin(h.rotation),y:h.y+x*Math.sin(h.rotation)+y*Math.cos(h.rotation)};
}
export function headLocal(id:number, world:Point):Point {
  const h=heads[id], x=world.x-h.x, y=world.y-h.y;
  return {x:168+(x*Math.cos(h.rotation)+y*Math.sin(h.rotation))/HEAD_SCALE,
    y:238+(-x*Math.sin(h.rotation)+y*Math.cos(h.rotation))/HEAD_SCALE};
}
export function alphaContact(frame:number, point:Point):boolean {
  if(point.x<0||point.y<0||point.x>=256||point.y>=256)return false;
  return !!((data.frames[frame].mask[Math.floor(point.y/8)]>>>Math.floor(point.x/8))&1);
}
/** Skull point measured per drawn key / same interpolation as the displayed pose. */
export function skull(frame:number):Point { return data.frames[frame].skull ?? {x:100,y:111}; }
export interface BossReference { hp:number[]; target:number; cursor:number; phase:number; strikes:number; history:number[] }
export const newBoss=():BossReference=>({hp:[108,108,108],target:0,cursor:0,phase:3,strikes:0,history:[3]});
export function damageHead(b:BossReference, id:number, amount:number):boolean {
  if(!Number.isInteger(id)||id<0||id>2||!Number.isFinite(amount)||amount<=0||b.hp[id]<=0)return false;
  b.hp[id]=Math.max(0,b.hp[id]-amount);const phase=b.hp.filter(hp=>hp>0).length;
  if(b.phase!==phase){b.phase=phase;b.history.push(phase);}
  if(b.hp[b.target]<=0)b.target=Math.max(0,b.hp.findIndex(hp=>hp>0));
  return true;
}
/** One serial scheduler, never three independent brains. */
export function nextHead(b:BossReference):number|null {
  if(!b.phase)return null;
  for(let n=0;n<3;n++){const id=(b.cursor+n)%3;if(b.hp[id]>0){b.cursor=(id+1)%3;b.strikes++;return id;}}
  return null;
}
export const attackReach:Record<Role,number>={melee:58,bow:290,magic:265};
