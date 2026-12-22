import {getDefinition,validId,type Content,type HeroDef} from './content.js';
import type {SaveSnapshot} from './progression.js';
import {fail,integer,own,record} from './validation.js';
import {craftQuote,definition,forgeOpen,recipes,type Slot} from './equipment.js';
import {awardQuote,firstAward,gearCosts,levelAt,rankCosts,thresholds,type Award,type Price} from './rewards.js';

export type Skill=keyof HeroDef['skills'];
export const skills:Skill[]=['ability1','ability2','ultimate'];
export const rankLevels=[3,5] as const;
export const styleLevel=6;
export const styles:Record<string,[string,string]>={
 vanguard:['Оплот','Ратник'],warden:['Несокрушимый','Сокрушитель'],ranger:['Дальний дозор','Странник'],
 ivan:['Наводчик','Меткий стрелок'],yaga:['Хозяйка чащи','Повелительница чар'],
 dobrynya:['Витязь','Дуэлянт'],vasilisa:['Обережница','Мастерица узоров']
};
export const starCost=(id:string)=>['vanguard','warden','ranger'].includes(id)?20:30;
export interface Training {xp:number;ranks:Record<Skill,number>;star:1|2;fragments:number;style:0|1|2}
export interface Growth {
 version:1; book:Record<string,Training>; armor:Record<string,string>; accessory:Record<string,string>;
 claims:Record<string,string>; next:number
}
export type Develop=
 | {kind:'teach';hero:string;amount:number}
 | {kind:'rank';hero:string;skill:Skill}
 | {kind:'star';hero:string}
 | {kind:'style';hero:string;style:0|1|2}
 | {kind:'claim';key:string;choice:string}
 | {kind:'craft';definition:string}
 | {kind:'improve';item:string}
 | {kind:'wear';slot:Slot;hero:string;item:string|null;from:string|null};
const cap=thresholds.at(-1)!;
const gearGifts:Record<string,string>={'q11-first-s1':'padded-coat','q11-first-s2':'rune-cloak','q11-first-s5':'chainmail'};
export interface Right {key:string;options:string[];fragments:number}
export function rights(s:SaveSnapshot){
 const result:Right[]=[];
 for(const id of s.rewardedIds){
  const {fragments}=firstAward(id);
  if(fragments)result.push({key:'shards-'+id,options:Object.keys(s.heroes),fragments});
  const options=id==='q11-first-s3'?['heavy-blade','composite-bow']:id==='q11-first-s4'?['ward-mirror','fire-staff']:
    id==='q11-first-s6'?recipes.filter(r=>craftQuote(r.id,s.restoredIds).available).map(r=>r.id):null;
  if(options)result.push({key:id,options,fragments:0});
 }
 if(s.rewardedIds.some(id=>id==='q11-first-s3'||id==='q11-first-s4'))result.push({key:'first-wing',options:['skill-knot','sun-bead'],fragments:0});
 return result;
}
export function pending(s:SaveSnapshot){return rights(s).filter(r=>!own(s.growth!.claims,r.key))}
function give(s:SaveSnapshot,id:string,key?:string){
 const item=key??'made-'+s.growth!.next++;
 if(own(s.items,item))fail('conflict','Item identity occupied');
 s.items[item]={definitionId:id,level:1};
 return item;
}
export function registerHero(s:SaveSnapshot,id:string,minimum=0){
 const h=s.heroes[id]!,base=thresholds[h.level-1];
 if(base===undefined||!own(styles,id)||own(s.growth!.book,id))fail('content-mismatch','Unsupported hero progression');
 const xp=Math.max(base,minimum);
 h.level=levelAt(xp);
 s.growth!.book[id]={xp,star:1,fragments:0,style:0,ranks:{ability1:1,ability2:1,ultimate:1}};
}
function pay(s:SaveSnapshot,a:Award){
 for(const [k,n] of Object.entries(a.resources)){
  const next=s.balances[k]!+n;
  if(!integer(n)||!integer(next))fail('balance','Invalid award');
  s.balances[k]=next;
 }
}
export const gearGift=(id:string)=>gearGifts[id];
function gift(s:SaveSnapshot,id:string){
 const gear=gearGift(id);
 if(gear)give(s,gear,'gift-'+id);
}
/** Only on a validated, idle legacy snapshot. Ownership, never current funds, is evidence. */
export function initializeGrowth(s:SaveSnapshot,c:Content){
 if(s.session||own(s,'growth'))fail('corrupt','Invalid growth transition');
 s.growth={version:1,book:{},claims:{},next:1,armor:{},accessory:{}};
 let floor=0;
 for(const id of s.rewardedIds){
  const a=firstAward(id),old=getDefinition(c.rewards,id);
  if(old.bonusFor)continue; // Old cache receipts cannot distinguish pre-table 1 from 2.
  pay(s,{...a,resources:{...a.resources,supplies:a.resources.supplies-old.resources.supplies!}});
  floor+=a.xp;
  gift(s,id);
 }
 for(const id of Object.keys(s.heroes))registerHero(s,id,c.starter.heroIds.includes(id)?thresholds[levelAt(floor)-1]!:thresholds[3]);
}
function teach(s:SaveSnapshot,id:string,n:number){
 const h=s.growth!.book[id]!;
 h.xp=Math.min(cap,h.xp+n);
 s.heroes[id]!.level=levelAt(h.xp);
}
export function grantVictory(s:SaveSnapshot,c:Content){
 const session=s.session!,e=getDefinition(c.encounters,session.encounterId);
 const a=awardQuote(e,s.rewardedIds);
 if(!a)return;
 pay(s,a);
 for(const id of session.checkpoint.squadIds)teach(s,id,a.xp);
 if(e.activity)s.growth!.book[session.target!]!.fragments+=a.fragments;
 else gift(s,e.rewardId);
}
export function slots(s:SaveSnapshot,slot:Slot){
 if(slot==='weapon')return s.equipment;
 if(slot==='armor'||slot==='accessory')return s.growth![slot];
 return fail('invalid','Unknown slot');
}
function requireHero(s:SaveSnapshot,id:string){
 if(!validId(id)||!own(s.heroes,id))fail('invalid','Hero unavailable');
 return s.growth!.book[id]!;
}
export function growthPrice(s:SaveSnapshot,d:Develop):Price{
 switch(d.kind){
 case 'rank':{
  const h=requireHero(s,d.hero);
  if(!skills.includes(d.skill))fail('invalid','Unknown skill');
  const rank=h.ranks[d.skill],price=rankCosts[rank-1];
  if(!price||s.heroes[d.hero]!.level<rankLevels[rank-1]!)fail('invalid','Rank locked');
  return price;
 }
 case 'teach':{
  const h=requireHero(s,d.hero);
  if(!integer(d.amount)||!d.amount||d.amount>cap-h.xp)fail('invalid','Invalid XP amount');
  return {teaching:d.amount};
 }
 case 'craft':{
  if(!validId(d.definition)||!recipes.some(r=>r.id===d.definition))fail('equipment','Unknown recipe');
  const q=craftQuote(d.definition,s.restoredIds);
  if(!q.available)fail('equipment','Recipe locked');
  return q.cost;
 }
 case 'improve':{
  if(!validId(d.item)||!own(s.items,d.item)||!forgeOpen(s.restoredIds))fail('equipment','Upgrade locked');
  return gearCosts[s.items[d.item]!.level-1]??fail('equipment','At maximum level');
 }
 case 'claim':case 'style':case 'star':case 'wear':return {};
 default:return fail('invalid','Unknown development action');
 }
}
export function develop(s:SaveSnapshot,d:Develop,c:Content){
 if(!s.growth||!record(d))fail('invalid','Growth unavailable');
 const g=s.growth;
 for(const [key,n] of Object.entries(growthPrice(s,d))){
  if(s.balances[key]!<n)fail('balance','Insufficient materials');
  s.balances[key]!-=n;
 }
 switch(d.kind){
 case 'rank':requireHero(s,d.hero).ranks[d.skill]++;break;
 case 'teach':teach(s,d.hero,d.amount);break;
 case 'style':{
  const h=requireHero(s,d.hero);
  if(s.heroes[d.hero]!.level<styleLevel||![0,1,2].includes(d.style))fail('invalid','Style unavailable');
  h.style=d.style;break;
 }
 case 'star':{
  const h=requireHero(s,d.hero),cost=starCost(d.hero);
  if(h.star!==1||h.fragments<cost)fail('balance','Cannot ascend');
  h.fragments-=cost;h.star=2;break;
 }
 case 'craft':return give(s,d.definition);
 case 'improve':s.items[d.item]!.level++;break;
 case 'claim':{
  const right=pending(s).find(r=>r.key===d.key);
  if(!right||!right.options.includes(d.choice))fail('invalid','Unavailable choice');
  g.claims[d.key]=d.choice;
  if(right.fragments)requireHero(s,d.choice).fragments+=right.fragments;
  else return give(s,d.choice,'choice-'+d.key);
  break;
 }
 case 'wear':{
  requireHero(s,d.hero);
  const map=slots(s,d.slot);
  if(d.item===null){
   if(d.from!==null||d.slot==='weapon'&&s.checkpoint.squadIds.includes(d.hero))fail('equipment','Cannot remove weapon');
   delete map[d.hero];break;
  }
  if(!validId(d.item)||!own(s.items,d.item)||definition(s.items[d.item]!.definitionId).slot!==d.slot)fail('equipment','Wrong item');
  const owner=Object.keys(map).find(id=>map[id]===d.item)??null;
  if(owner!==d.from||owner===d.hero)fail('conflict','Confirm current owner');
  if(d.slot==='weapon'){
   const hero=getDefinition(c.heroes,d.hero);
   if(!hero.weaponKinds.includes(getDefinition(c.weapons,s.items[d.item]!.definitionId).kind))fail('equipment','Incompatible weapon');
   if(owner&&s.checkpoint.squadIds.includes(owner))fail('equipment','Free the weapon first');
  }
  if(owner)delete map[owner];
  map[d.hero]=d.item;break;
 }
 }
 return d.kind;
}
export function validateGrowth(s:SaveSnapshot,c:Content){
 const g=s.growth;
 if(!g||g.version!==1||!record(g.book)||!record(g.claims)||!record(g.armor)||!record(g.accessory)||!integer(g.next)||!g.next)
  fail('corrupt','Missing progression fields');
 if(Object.keys(g.book).length!==Object.keys(s.heroes).length)fail('corrupt','Training roster mismatch');
 for(const [id,{level}] of Object.entries(s.heroes)){
  const h=g.book[id];
  if(!own(styles,id)||!h||!integer(h.xp)||h.xp>cap||levelAt(h.xp)!==level||!integer(h.fragments)||
    ![1,2].includes(h.star)||![0,1,2].includes(h.style)||h.style&&level<styleLevel||
    !record(h.ranks)||Object.keys(h.ranks).length!==skills.length||skills.some(k=>!integer(h.ranks[k])||h.ranks[k]<1||h.ranks[k]>(level>=rankLevels[1]?3:level>=rankLevels[0]?2:1)))fail('corrupt','Invalid hero growth');
 }
 for(const item of Object.values(s.items))if(item.level>gearCosts.length+1||!recipes.some(r=>r.id===item.definitionId))fail('corrupt','Invalid chapter item');
 const used=new Set(Object.values(s.equipment));
 for(const slot of ['armor','accessory'] as const)for(const [id,item] of Object.entries(g[slot])){
  if(!own(s.heroes,id)||!validId(item)||!own(s.items,item)||used.has(item)||definition(s.items[item]!.definitionId).slot!==slot)fail('corrupt','Invalid equipment slot');
  used.add(item);
 }
 const earned=rights(s);
 for(const [key,value] of Object.entries(g.claims)){
  const right=earned.find(r=>r.key===key);
  if(!right?.options.includes(value)||!right.fragments&&s.items['choice-'+key]?.definitionId!==value)fail('corrupt','Invalid claimed choice');
 }
 for(const id of s.rewardedIds){
  const recruit=getDefinition(c.rewards,id).recruit;
  if(recruit&&!own(s.heroes,recruit.hero)||gearGifts[id]&&s.items['gift-'+id]?.definitionId!==gearGifts[id])fail('corrupt','Incomplete award');
 }
 for(const id of Object.keys(s.items)){
  if(id.startsWith('choice-')&&!own(g.claims,id.slice(7))||id.startsWith('gift-')&&!s.rewardedIds.includes(id.slice(5)))fail('corrupt','Unconfirmed item');
 }
}
