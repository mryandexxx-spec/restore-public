// Test-only deterministic replay of the actual renderer/core. Not a game entry or save editor.
import {createRenderer} from '../src/renderer.js';
import {createState,command,step,DEFAULT_CONTENT} from '../src/core.js';
import {factoryContent} from '../src/factory-content.js';
import {initialSave,toProgressView,applyAction} from '../src/progression.js';
const q=new URLSearchParams(location.search),weapon=q.get('weapon')??'staff',hero=weapon.includes('bow')?'ivan':'yaga';
const c=factoryContent(structuredClone(DEFAULT_CONTENT));c.enemies[0].speed=.00001;c.enemies[0].maxHp=10000;
let save=initialSave(c);save=applyAction(save,{type:'squad',squadIds:['ivan','yaga'],activeHeroId:hero},c).save;
if(weapon==='composite-bow'||weapon==='fire-staff')save=applyAction(save,{type:'equip',heroId:hero,itemId:'spare-'+weapon},c).save;
const s=createState(c,toProgressView(save));command(s,{type:'scout',id:'crossing'});command(s,{type:'enter'});
c.arenas[0].zone.walls=[];
const direction=q.get('side')==='left'?{x:-1,y:0}:{x:1,y:0},distance=Number(q.get('distance')??220);
s.player.x=700-direction.x*distance;s.player.y=380;s.player.facing=direction;
s.enemies[0].x=700;s.enemies[0].y=380;s.enemies[0].attackCooldown=999;
let ready=false,error='';
const renderer=createRenderer(document.querySelector('#scene')!,{factoryMode:true,getState:()=>s,onFrame(){},fps:60,onReady(){ready=true;},onError(e){error=e.message;},onContextLost(){error='context lost';},onContextRestored(){},onTarget(){}});
Object.assign(window,{cfReview:{
 next(n=1){for(let i=0;i<n;i++){step(s,{x:0,y:0});s.heroCombat[hero]!.cooldowns.auto=999;}},
 snapshot(){return structuredClone({ready,error,tick:s.tick,player:s.player,shots:s.projectiles,effects:s.effects,enemies:s.enemies,renderer:renderer.diagnostics()});}
}});
