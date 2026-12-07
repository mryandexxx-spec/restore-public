// Test-only original renderer/core fixture. Never built into the game or used for saves.
import { createRenderer } from '../src/renderer.js';
import { createState, command, step, DEFAULT_CONTENT, type Input } from '../src/core.js';
import { factoryContent } from '../src/factory-content.js';
import { initialSave, toProgressView, applyAction } from '../src/progression.js';
const q = new URLSearchParams(location.search), family = q.get('family') ?? 'blade', factory = family !== 'blade' && family !== 'direct';
const c = factory ? factoryContent(structuredClone(DEFAULT_CONTENT)) : structuredClone(DEFAULT_CONTENT);
c.enemies[0].speed = .00001; c.enemies[0].maxHp = q.has('fatal') ? 1 : 10000;
let save = initialSave(c);
if (factory) save = applyAction(save, { type: 'squad', squadIds: ['ivan', 'yaga'], activeHeroId: family === 'bow' ? 'ivan' : 'yaga' }, c).save;
if (family === 'fire') save = applyAction(save, {type:'equip',heroId:'yaga',itemId:'spare-fire-staff'},c).save;
const s = createState(c, toProgressView(save));
s.player.x = c.encounters[0].x; s.player.y = c.encounters[0].y;
command(s, {type:'scout',id:'crossing'}); command(s, {type:'enter'});
s.content.arenas[0].zone.walls = [];
const side = q.get('side') === 'left' ? -1 : 1, distance = family === 'blade' ? 85 : 150;
s.player.x = 700 - side * distance; s.player.y = 380; s.player.facing = {x:side,y:0};
s.enemies[0].x = 700; s.enemies[0].y = 380; s.enemies[0].attackCooldown = 999;
if (q.has('incoming')) s.enemies[0].telegraph = {x:s.player.x,y:s.player.y,radius:82,remaining:.85,duration:.85};
let ready = false, error = '', playing = false, accumulator = 0, renderedTick = -1;
const action = q.get('action') ?? 'auto';
for (const h of Object.values(s.heroCombat)) { h.cooldowns.auto = action === 'auto' ? 0 : 999; h.ultimate = 100; }
function next(input?: Input) {
  if (!input) {
    input = {x:0,y:0};
    if (s.tick === 0 && action !== 'auto') { input.aim = {x:side,y:0}; (input as Record<string, unknown>)[action] = true; }
  }
  step(s,input); for (const h of Object.values(s.heroCombat)) h.cooldowns.auto = 999;
}
const renderer = createRenderer(document.querySelector('#scene')!, { factoryMode:factory, directClips:family==='direct', getState:()=>s, fps:q.get('fps')==='30'?30:60,
  onFrame(time){ if (!playing) { accumulator=time;renderedTick=s.tick;return; } const count=Math.min(8,Math.floor((time-accumulator)/(1000/60)));for(let i=0;i<count;i++)next();accumulator+=count*(1000/60); renderedTick=s.tick; },
  onReady(){ready=true;},onError(e){error=e.message;},onContextLost(){error='context lost';},onContextRestored(){},onTarget(){} });
Object.assign(window, {cf2Review:{
  next(n=1,input?:Input){for(let i=0;i<n;i++)next(input);}, play(){playing=true;},
  retreat(){command(s,{type:'retreat'});}, swap(){command(s,{type:'swap',id:factory?'ivan':'warden'});},
  pause(){renderer.pause();},resume(){renderer.resume();},
  snapshot(){return structuredClone({ready,error,tick:s.tick,renderedTick,phase:s.phase,player:s.player,enemies:s.enemies,events:s.events,shots:s.projectiles,effects:s.effects,renderer:renderer.diagnostics()});}
}});
