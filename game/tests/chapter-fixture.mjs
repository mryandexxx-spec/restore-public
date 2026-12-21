import assert from 'node:assert/strict';
import {DEFAULT_CONTENT} from '../test-build/content.js';
import {chapter} from '../test-build/chapter.js';
import {equipmentContent} from '../test-build/equipment.js';
import {unifiedContent} from '../test-build/factory-content.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {ADVENTURE_MAP,pathPoints} from '../test-build/graybox-layout.js';
import {applyAction,CHAPTER_LEDGER,toProgressView,initialSave} from '../test-build/progression.js';
import {captureBattle,restoreBattle} from '../test-build/battle-resume.js';
import {step,command} from '../test-build/core.js';
export const c=equipmentContent(chapter(grayboxContent(unifiedContent(DEFAULT_CONTENT))));
export const fresh=(config=CHAPTER_LEDGER)=>initialSave(c,config,1000);
export const act=(s,a,config=CHAPTER_LEDGER)=>applyAction(s,a,c,config,false,1000).save;
export const change=(s,d)=>act(s,{type:'develop',change:d});
let serial=0;
export function begin(save,id,target,config){
 const e=c.encounters.find(e=>e.id===id);
 return act(save,{type:'begin-encounter',checkpoint:{...save.checkpoint,regionId:e.regionId,point:{x:e.x,y:e.y}},
  encounterId:id,sessionId:'run-'+ ++serial,runId:'owner',...(target?{target}:{})},config);
}
export function approachSource(s,cache=false){
 function walk(p){
  for(let i=0;i<800;i++){
   const x=p.x-s.player.x,y=p.y-s.player.y;
   if(Math.hypot(x,y)<12)return;
   step(s,{x,y});
  }
  assert.fail('Route obstructed at '+JSON.stringify(p));
 }
 for(const id of ['entry-fork',...cache?['middle-a','secret-path','secret-path-back','middle-b']:['upper-a','upper-b','upper-c'],'last-a']){
  const points=pathPoints(ADVENTURE_MAP,ADVENTURE_MAP.paths.find(p=>p.id===id.replace('-back','')));
  if(id.endsWith('-back'))points.reverse();
  points.slice(1).forEach(walk);
 }
 walk({x:4090,y:1520});
}
export function play(start,{outcome='victory',cache=false,config}={}){
 const {id:sessionId,encounterId,attempt}=start.session;
 const action={type:'finish-encounter',sessionId,outcome};
 if(attempt){
  const s=restoreBattle(c,toProgressView(start),attempt.resume);
  if(outcome==='retreat')command(s,{type:'retreat'});
  if(encounterId==='q11-s4'&&outcome==='victory')approachSource(s,cache);
  const stage=c.encounters.find(e=>e.id===encounterId);
  for(let i=0;i<9000&&s.phase==='arena';i++){
   const target=s.enemies.find(e=>e.hp>0&&stage.objectiveSpawnIds?.includes(e.id.split(':').at(-1)))??s.enemies.find(e=>e.hp>0);
   if(target&&target.id!==s.targetId)command(s,{type:'target',id:target.id});
   const x=target?target.x-s.player.x:0,y=target?target.y-s.player.y:0,far=encounterId!=='q11-s4'&&Math.hypot(x,y)>68;
   step(s,outcome==='defeat'?{x:0,y:0}:{x:far?x:0,y:far?y:0,ability1:true,ability2:true,ultimate:true});
  }
  assert.equal(s.result?.kind,outcome,JSON.stringify([encounterId,s.tick,s.heroHp,s.enemies.map(e=>e.hp)]));
  Object.assign(action,{runId:attempt.runId,proof:captureBattle(s)});
 }
 return act(start,action,config);
}
export const clear=(save,n,opts)=>play(begin(save,typeof n==='number'?'q11-s'+n:n,opts?.target,opts?.config),opts);
export const direct=(reverse=false)=>[1,...reverse?[4,3]:[3,4]].reduce((s,n)=>clear(s,n),fresh());
