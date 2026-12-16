import {chooseMove,sectorContact} from './elite.js';
import type {Enemy,GameState,Telegraph} from './core.js';
import type {Vec2,Rect} from './content.js';
import {segmentCircle,segmentRect} from './projectiles.js';
import {patterns,type Move} from './bestiary.js';

export interface HostileShot extends Vec2 {
  owner:string;move:Move;start:Vec2;end:Vec2;issuedTick:number;
}
export interface Field extends Vec2 {
  owner:string;move:Move;nextTick:number;remaining:number;
}
const xy=({x,y}:Vec2)=>({x,y});
const distance=(a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.y-b.y);
export function ray(start:Vec2,aim:Vec2,length:number):Vec2 {
  const scale=length/Math.max(.001,distance(start,aim));
  return {x:start.x+(aim.x-start.x)*scale,y:start.y+(aim.y-start.y)*scale};
}
export function lineEnd(start:Vec2,aim:Vec2,move:Move,walls:readonly Rect[]):Vec2 {
  const {range,radius}=patterns[move],end=ray(start,aim,range);
  let t=1;
  for(const wall of walls)t=Math.min(t,segmentRect(start,end,wall,radius)??1);
  return ray(start,end,t*range);
}
export function threatened(actor:Vec2 & {radius:number},w:Telegraph){
  if(w.move==='breath'||w.move==='axe'||w.move==='sweep')return sectorContact(actor,w);
  if(w.start)return segmentCircle(w.start,w,actor,w.radius+actor.radius)!==null;
  return distance(actor,w)<=w.radius+actor.radius;
}
export function warning(s:GameState,e:Enemy,walls:readonly Rect[]):Telegraph|null{
  if(dangerBusy(s,e))return null;
  const d=distance(e,s.player),move=chooseMove(e,d);
  if(!move||d>patterns[move].range)return null;
  const p=patterns[move],line=p.kind==='shot'||p.kind==='band'||p.kind==='wave';
  const point=line?lineEnd(e,s.player,move,walls):p.kind==='burst'?xy(e):xy(s.player);
  if(line&&distance(e,point)<distance(e,s.player)-s.player.radius)return null;
  e.cycle!.next=move;
  return {...point,move,issuedTick:s.tick,remaining:p.seconds,duration:p.seconds,radius:p.radius,...(line||move==='axe'||move==='sweep'?{start:xy(e)}:{})};
}
export function dangerBusy(s:GameState,e:Enemy){
  // Serialize major danger. Do not shift committed geometry or cancel it on dodge.
  return s.enemies.some(other=>other!==e&&other.hp>0&&other.telegraph)
    ||!!s.tactics?.incoming?.length||!!s.tactics?.fields?.length;
}
export function release(s:GameState,e:Enemy,w:Telegraph,walls:readonly Rect[]){
  const move=w.move!,p=patterns[move],t=s.tactics!;
  if(p.kind==='shot'){
    // A displacement during the tell may interrupt a throw, never retarget it.
    if(distance(w.start!,e)>1)return;
    (t.incoming??=[]).push({...xy(e),start:xy(e),end:xy(w),owner:e.id,move,issuedTick:w.issuedTick!});
  }
  if(p.kind==='field'&&!walls.some(r=>segmentRect(e,w,r,0)!==null)){
    t.fields=(t.fields??[]).filter(f=>f.owner!==e.id);
    t.fields.push({...xy(w),owner:e.id,move,remaining:4,nextTick:s.tick+30});
  }
}
export function clearSource(s:GameState,id:string){
  if(s.tactics?.fields)s.tactics.fields=s.tactics.fields.filter(f=>f.owner!==id);
  for(const h of Object.values(s.heroCombat))if(h.curse?.owner===id)delete h.curse;
}
type Contact=(enemy:Enemy,move:Move,shot?:HostileShot)=>void;
export function advanceHazards(s:GameState,walls:readonly Rect[],contact:Contact){
  const t=s.tactics;
  if(!t)return;
  for(const shot of [...(t.incoming??[])]){
    if(s.phase!=='arena')return;
    const p=patterns[shot.move],left=distance(shot,shot.end);
    const end=ray(shot,shot.end,Math.min(left,p.speed/60));
    const hit=segmentCircle(shot,end,s.player,p.radius+s.player.radius);
    let at=Infinity;
    for(const wall of walls)at=Math.min(at,segmentRect(shot,end,wall,p.radius)??Infinity);
    if(hit!==null||at<=1||left<=p.speed/60){
      t.incoming!.splice(t.incoming!.indexOf(shot),1);
      const source=s.enemies.find(e=>e.id===shot.owner);
      if(source&&hit!==null&&hit<at&&!walls.some(r=>segmentRect(shot,s.player,r,0)!==null))contact(source,shot.move,shot);
    }else Object.assign(shot,end);
  }
  for(const field of [...(t.fields??[])]){
    if(s.phase!=='arena')return;
    const source=s.enemies.find(e=>e.id===field.owner);
    if(!source||source.hp<=0){clearSource(s,field.owner);continue;}
    if(field.nextTick>s.tick)continue;
    field.nextTick+=30;
    if(--field.remaining===0)t.fields=t.fields!.filter(f=>f!==field);
    if(distance(field,s.player)<=patterns[field.move].radius+s.player.radius&&
      !walls.some(r=>segmentRect(field,s.player,r,0)!==null))contact(source,field.move);
  }
}
