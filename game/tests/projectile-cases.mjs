import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const weapons = ['bow', 'composite-bow', 'staff', 'fire-staff'];
export const directions = [{x:1,y:0},{x:0,y:1},{x:-1,y:0},{x:0,y:-1}];
export function cases() {
  return weapons.flatMap(weapon => ['near','mid','edge'].flatMap(distance => directions.flatMap((direction,side) =>
    ['single','parallel',weapon==='composite-bow'?'burst':'fan'].flatMap(pattern => ['hit','miss','wall','cancel','swap','retreat'].map(outcome=>({weapon,distance,direction,side,pattern,outcome}))))));
}
export function fixture(api, c) {
  const content = api.factoryContent(structuredClone(api.DEFAULT_CONTENT));
  content.enemies[0].speed = .00001; content.enemies[0].maxHp = 10000;
  const hero = c.weapon.includes('bow') ? 'ivan' : 'yaga';
  let save = api.initialSave(content);
  save = api.applyAction(save,{type:'squad',squadIds:['ivan','yaga'],activeHeroId:hero},content).save;
  if (c.weapon==='composite-bow'||c.weapon==='fire-staff') save=api.applyAction(save,{type:'equip',heroId:hero,itemId:'spare-'+c.weapon},content).save;
  const s = api.createState(content,api.toProgressView(save));
  assert.ok(api.command(s,{type:'scout',id:'crossing'}));assert.ok(api.command(s,{type:'enter'}));
  content.arenas[0].zone.walls=[];
  const range=content.weapons.find(w=>w.id===c.weapon).range;
  const distance=c.distance==='near'?70:c.distance==='mid'?180:range+15;
  s.player.x=700-c.direction.x*distance; s.player.y=380-c.direction.y*distance;
  s.enemies[0].x=700;s.enemies[0].y=380;s.enemies[0].attackCooldown=999;
  s.player.facing={...c.direction};
  for(const h of Object.values(s.heroCombat)){h.cooldowns.auto=999;h.ultimate=100;}
  // Burst is the composite bow's existing ultimate; other weapons exercise fan.
  const input={x:0,y:0,aim:c.direction};
  if(c.pattern==='parallel')input.ability1=true;
  else if(c.pattern==='fan'||c.pattern==='burst')input.ultimate=true;
  else s.heroCombat[hero].cooldowns.auto=0;
  return {s,input,hero};
}
function gameplay(s) {
  const {effects,effectSerial,content,...copy}=s;
  return copy;
}

export function runCase(api,c,observe=()=>{}) {
  const {s,input,hero}=fixture(api,c), hash=createHash('sha256');let launched=false,displaced=false;
  for(let i=0;i<300;i++) {
    if(i===5 && c.outcome==='cancel') api.step(s,{x:0,y:0,dodge:true});
    else if(i===5 && c.outcome==='swap')api.command(s,{type:'swap',id:hero==='ivan'?'yaga':'ivan'});
    else if(i===60 && c.outcome==='retreat')api.command(s,{type:'retreat'});
    else api.step(s,i===0?input:{x:0,y:0});
    if(s.projectiles.length)launched=true;
    if(launched&&!displaced) {
      displaced=true;
      if(c.outcome==='miss') {s.enemies[0].x-=c.direction.y*140;s.enemies[0].y+=c.direction.x*140;}
      if(c.outcome==='wall') {
        const x=s.player.x+c.direction.x*45,y=s.player.y+c.direction.y*45;
        s.content.arenas[0].zone.walls=[{x:x-5,y:y-5,width:10,height:10}];
      }
    }
    // Prevent later automatic attacks from obscuring the action under test.
    for(const h of Object.values(s.heroCombat))h.cooldowns.auto=999;
    observe(s,i); hash.update(JSON.stringify(gameplay(s),(key,value)=>key==='visualSpan'?undefined:value));
  }
  return {digest:hash.digest('hex'),damage:10000-s.enemies[0].hp,releases:s.events.filter(e=>e.type==='release').length};
}
