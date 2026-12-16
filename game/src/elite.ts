import type {Enemy,Telegraph} from './core.js';
import type {Vec2} from './content.js';
import {type Move,type Observation,patterns} from './bestiary.js';

export const ECHO_DELAY=.5;
export const eliteLabels:Partial<Record<Move,string>>={
  breath:'Дыхание',fireball:'Огненный шар',lunge:'Выпад',
  whistle:'Разбойничий свист',cry:'Губительный крик',echo:'Двойной пересвист',
  axe:'Проклятый топор',sweep:'Лихой замах',blight:'Недоброе место'
};

// Only completed opportunities enter the three-sample window. A single
// observation never changes the preferred move. No input or cooldown access.
export function chooseMove(e:Enemy,distance:number):Move|null {
  const {memory,next,recovery}=e.cycle!;
  if(!memory)return next;
  const repeated=(what:Observation)=>memory.filter(v=>v===what).length>=2;
  if(e.definitionId==='solovey'){
    if(repeated('early')&&recovery!=='echo')return 'echo';
    if(repeated('near')&&distance<=patterns.cry.range)return 'cry';
    return 'whistle';
  }
  if(repeated('far')&&recovery!=='blight')return 'blight';
  if(repeated('near')&&recovery!=='sweep'&&distance<=patterns.sweep.range)return 'sweep';
  if(distance<=patterns.axe.range)return 'axe';
  return recovery==='blight'&&!repeated('far')?null:'blight';
}

export function observe(e:Enemy,w:Telegraph,player:Vec2){
  const memory=e.cycle?.memory;
  if(!memory)return;
  const near=Math.hypot(player.x-e.x,player.y-e.y)<=155;
  memory.push(w.early?'early':near?'near':'far');
  if(memory.length>3)memory.shift();
}

export function halfArc(move:Move){
  return move==='sweep'?Math.PI*.48:Math.PI*.19;
}

export function sectorContact(actor:Vec2&{radius:number},w:Telegraph){
  const origin=w.start!,dx=actor.x-origin.x,dy=actor.y-origin.y;
  const d=Math.hypot(dx,dy);
  if(d>w.radius+actor.radius)return false;
  const axis=Math.atan2(w.y-origin.y,w.x-origin.x);
  const relative=Math.atan2(dy,dx)-axis;
  const a=Math.abs(Math.atan2(Math.sin(relative),Math.cos(relative)));
  const delta=a-halfArc(w.move!);
  if(delta<=0)return true;
  // Distance to the nearest point of the finite radial edge, including corners.
  const along=d*Math.cos(delta);
  return Math.hypot(d*Math.sin(delta),along-Math.max(0,Math.min(w.radius,along)))<=actor.radius;
}
