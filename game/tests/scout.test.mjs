import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_CONTENT,getDefinition} from '../test-build/content.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {unifiedContent} from '../test-build/factory-content.js';
import {chapterArenas} from '../test-build/chapter-arenas.js';
import {CACHE,chapterAdventure} from '../test-build/thicket.js';
import {withActivities,activityAt} from '../test-build/activities.js';
import {Q2_LEDGER,applyAction,initialSave,toProgressView,attemptQuote} from '../test-build/progression.js';
import {captureBattle,restoreBattle} from '../test-build/battle-resume.js';
import {command,step,getView,getCheckpoint,createState} from '../test-build/core.js';
import {outingName,scoutReward,scoutTactic,battleWait,receiptText} from '../test-build/scout.js';
import {pages,paintPage} from '../test-build/homecoming.js';
import {FieldTips} from '../test-build/field-tips.js';
import {ADVENTURE_MAP,WORLD_MAP} from '../test-build/graybox-layout.js';
import {prepareRegionalGround,isRegionalFloor} from '../test-build/regional-ground.js';
import {secretTracks,clipCaption} from '../test-build/regional-sites.js';

const c=withActivities(chapterAdventure(chapterArenas(grayboxContent(unifiedContent(DEFAULT_CONTENT)))));
const stage=id=>getDefinition(c.encounters,id);
const fresh=()=>initialSave(c,Q2_LEDGER,1000);
const act=(save,action)=>applyAction(save,action,c,Q2_LEDGER,false,1000).save;

test('one quote counts to a playable battle after partial recovery and reload',()=>{
  const save=fresh();save.balances.energy=0;
  for(const [now,label] of [[1000,'10:00'],[301000,'5:00'],[600999,'0:01'],[601000,'0:00']]){
    const q=attemptQuote(structuredClone(save),Q2_LEDGER,now);
    assert.equal(battleWait(q.readyAt,now),label);
  }
  assert.equal(save.balances.energy,0);
});

test('scout choice survives real entry. Repeat settles without payout, losing the outing keeps the rotation',()=>{
  function play(save,site,key,ordinary=false,defeat=false){
    const place=stage(site);
    const s=createState(c,{...toProgressView(save),regionId:place.regionId,point:{x:place.x,y:place.y}});
    const preview=activityAt(c,save,site);
    const open=()=>assert.ok(command(s,{type:'scout',id:preview?.id}));
    open();
    if(ordinary){
      assert.equal(outingName(getView(s).encounter),'Дозор');
      assert.ok(command(s,{type:'decline'}));open();
      assert.equal(getView(s).encounter.id,'watch');
      assert.ok(command(s,{type:'decline'}));
      assert.ok(command(s,{type:'scout',id:site}));
      assert.match(scoutReward(c,save,getView(s).encounter),/без награды/);
    }
    const id=getView(s).encounter.id;
    assert.equal(id,!preview||ordinary?site:preview.id);
    const before=act(save,{type:'begin-encounter',checkpoint:getCheckpoint(s),encounterId:id,sessionId:key,runId:'owner'});
    assert.equal(before.session.encounterId,id);
    const arena=restoreBattle(c,toProgressView(before),before.session.attempt.resume);
    for(let i=0;i<6500&&arena.phase==='arena';i++){
      const e=arena.enemies.find(f=>f.hp>0);
      const x=e?e.x-arena.player.x:0,y=e?e.y-arena.player.y:0,far=Math.hypot(x,y)>68;
      step(arena,defeat?{x:0,y:0}:{x:far?x:0,y:far?y:0,ability1:true,ability2:true,ultimate:true});
    }
    assert.equal(arena.result?.kind,defeat?'defeat':'victory');
    const op={type:'finish-encounter',outcome:arena.result.kind,sessionId:key,runId:'owner',proof:captureBattle(arena)};
    const after=act(before,op);
    assert.throws(()=>act(after,op));
    return {after,receipt:receiptText(c,before,after)};
  }
  const first=play(fresh(),'q11-s1','first');
  assert.match(first.receipt,/Получено сейчас · 3 припаса/);
  const repeat=play(first.after,'q11-s1','repeat',true);
  assert.match(repeat.receipt,/0 припасов · Потрачено энергии 2/);
  assert.deepEqual(repeat.after.rewardedIds,first.after.rewardedIds);
  const watch=play(repeat.after,'q11-s1','watch');
  assert.match(watch.receipt,/2 припаса · Потрачено энергии 2/);
  const recruited=play(watch.after,'q11-s3','barricade');
  assert.match(recruited.receipt,/0 припасов · Добрыня и Клинок/);
  assert.doesNotMatch(recruited.receipt,/Охота/);
  const solo=act(recruited.after,{type:'squad',squadIds:['vanguard'],activeHeroId:'vanguard'});
  const loss=play(solo,'q11-s3','loss',false,true);
  assert.match(loss.receipt,/0 припасов · Потрачено энергии 1 \(возвращено 1\)/);
  assert.equal(activityAt(c,loss.after,'q11-s3').id,'hunt-woods');
});

test('preview respects one-time cache, squad and committed legacy amount',()=>{
  const save=fresh(),thicket=stage('q11-s4');
  assert.match(scoutReward(c,save,thicket),/Василиса.*тайник.*\+2 припаса один раз/);
  save.rewardedIds.push(thicket.rewardId);
  assert.match(scoutReward(c,save,thicket),/без награды за бой.*тайник/);
  const before=structuredClone(save);before.session={id:'legacy'};
  save.rewardedIds.push(CACHE);save.balances.supplies++;
  assert.match(receiptText(c,before,save),/1 припас из тайника/);
  assert.doesNotMatch(scoutReward(c,save,thicket),/тайник/);
  for(const team of [['yaga'],['vanguard'],['ivan']])assert.doesNotMatch(scoutTactic(stage('q11-s1'),team),/Ягой/);
  assert.match(scoutTactic(stage('q11-s1'),['vanguard','yaga']),/Ягой/);
  assert.doesNotMatch(scoutTactic(stage('hunt-trail'),['ivan']),/Парируйте/);
});

test('workshop obstacle tip tracks line of sight until player contact',()=>{
  const tips=new FieldTips(),save=fresh();
  save.rewardedIds.push('first-crossing');save.restoredIds.push('old-bridge');
  const s=createState(c,{...toProgressView(save),point:{x:865,y:410}});
  assert.ok(command(s,{type:'scout'}));assert.ok(command(s,{type:'enter'}));
  const read=()=>tips.read(s,getView(s));read();tips.select();
  s.player.y=290;s.enemies[0].y=290;
  assert.match(read(),/камень/);
  s.player.y=460;s.enemies[0].y=460;assert.equal(read(),'');
  s.player.y=290;s.enemies[0].y=290;
  s.events.push({id:++s.eventSerial,tick:20,type:'hit',sourceId:s.enemies[0].id,targetId:'player'});
  assert.match(read(),/камень/);
  s.events.push({id:++s.eventSerial,tick:21,type:'hit',sourceId:'player',targetId:s.enemies[0].id});
  assert.equal(read(),'');
});

test('eight distinct before compositions and restoration captions, no gallery network assets',()=>{
  const before=new Set(),captions=new Set();
  for(const [id,page] of Object.entries(pages)){
    const stamps=[];
    const textures={get:key=>({getSourceImage:()=>({key,width:300,height:220})})};
    const ctx=new Proxy({createRadialGradient:()=>({addColorStop(){}}),
      drawImage:(image,...region)=>{if(region.length===8&&region[4]<360)stamps.push([image.key,...region]);}
    },{get:(o,k)=>o[k]??(()=>{})});
    paintPage(textures,{getContext:()=>ctx},id);
    assert.ok(stamps.length>0&&page.effect.length>5);
    before.add(JSON.stringify(stamps));captions.add(page.effect);
  }
  assert.equal(before.size,8);assert.equal(captions.size,8);
});

test('track marks remain on the existing spur. Portrait HUD masks the distant lair label',()=>{
  const plan=prepareRegionalGround(ADVENTURE_MAP);
  assert.deepEqual(secretTracks(WORLD_MAP),[]);
  const marks=secretTracks(ADVENTURE_MAP);
  assert.equal(marks.length,5);
  for(const p of marks)assert.ok(isRegionalFloor(plan,p)&&p.y<1520&&p.y>1040);
  const view={left:0,top:0,width:430,height:932},label={x:216,y:720,width:180,height:31};
  assert.ok(clipCaption(WORLD_MAP,view,label));
  assert.equal(clipCaption(WORLD_MAP,view,{...label,y:480}),false);
  assert.ok(clipCaption(WORLD_MAP,view,{...label,x:410,y:480}));
});
