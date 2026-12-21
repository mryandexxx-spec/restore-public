import type {GameState} from './core.js';
type Result='mark'|'consume'|'slow'|'break'|'dodge'|'parry'|'counter'|'absorb'|'armor'|'heal'|'hit'|'charge'|'boost'|'hurt'|'pierce'|'splash'|'cleanse'|'wide';
export interface Resolution {tick:number;source:string;target:string;kind:Result;amount:number}
interface Log {events:Resolution[];since:number;counts:Partial<Record<Result,number>>}
const recent=new WeakMap<GameState,Log>();
export function resolutions(s:GameState){
 let log=recent.get(s);
 if(!log){log={events:[],since:s.tick,counts:{}};recent.set(s,log)}
 return log;
}
/** Diagnostic projection only. Cleared on restore, never read for combat or grants. */
export function resolved(s:GameState,kind:Result,source:string,target:string,amount=1){
 if(!s.progress.growth||amount<=0)return;
 const log=resolutions(s);
 log.events.push({tick:s.tick,kind,source,target,amount});
 if(log.events.length>32)log.events.shift();
 log.counts[kind]=(log.counts[kind]??0)+amount;
}
