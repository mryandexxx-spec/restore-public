import { createHash } from 'node:crypto';

export const meleeCases = () => ['auto','ability1','ability2','ultimate'].flatMap(action =>
  ['hit','miss','wall','dodge','swap','retreat','fatal','incoming'].flatMap(outcome =>
    [1,-1].map(side => ({action,outcome,side}))));
export function meleeFixture(api, {side = 1, outcome = 'hit'} = {}) {
  const c = structuredClone(api.DEFAULT_CONTENT);
  c.enemies[0].speed = .00001;
  c.enemies[0].maxHp = outcome === 'fatal' ? 1 : 10000;
  const s = api.createState(c, api.toProgressView(api.initialSave(c)));
  s.player.x = c.encounters[0].x; s.player.y = c.encounters[0].y;
  api.command(s, {type:'scout',id:'crossing'}); api.command(s, {type:'enter'});
  s.content.arenas[0].zone.walls = [];
  s.player.x = 700 - side * 85; s.player.y = 380; s.player.facing = {x:side,y:0};
  const enemy = s.enemies[0]; enemy.x = 700; enemy.y = 380; enemy.attackCooldown = 999;
  if(outcome === 'miss') { enemy.x = s.player.x - side * 90; s.targetId = null; }
  if(outcome === 'wall') s.content.arenas[0].zone.walls = [{x:Math.min(s.player.x,700)+40,y:340,width:2,height:80}];
  if(outcome === 'incoming') { s.player.hp = 5; s.heroHp[s.activeHeroId] = 5; enemy.telegraph = {x:s.player.x,y:s.player.y,radius:82,remaining:.1,duration:.85}; }
  for(const hero of Object.values(s.heroCombat)) { hero.cooldowns.auto = 999; hero.ultimate = 100; }
  return s;
}
export function meleeRun(api, c, observe = () => {}) {
  const s = meleeFixture(api,c), hash = createHash('sha256');
  if(c.action === 'auto' && c.outcome !== 'miss') s.heroCombat[s.activeHeroId].cooldowns.auto = 0;
  for(let i=0;i<180;i++) {
    if(i===2 && c.outcome==='swap') api.command(s,{type:'swap',id:'warden'});
    if(i===2 && c.outcome==='retreat') api.command(s,{type:'retreat'});
    const input={x:0,y:0};
    if(i===0 && c.action!=='auto') { input[c.action]=true; input.aim={x:c.side,y:0}; }
    if(i===2 && c.outcome==='dodge') input.dodge=true;
    api.step(s,input);
    for(const hero of Object.values(s.heroCombat)) hero.cooldowns.auto=999;
    observe(s,i);
    const {effects,effectSerial,content,...gameplay}=s;
    hash.update(JSON.stringify(gameplay));
  }
  return hash.digest('hex');
}
