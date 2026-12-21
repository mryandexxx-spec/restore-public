import type Phaser from 'phaser';
import {heroSigns,enemySigns,areas,strokes,symbols,type Badge} from './battle-status.js';
import {skillPreview,type GameState,type Enemy} from './core.js';
import {project} from './projection.js';
import {headPose,roles,roleOf} from './gorynych.js';
import {getDefinition} from './content.js';

export function drawSigns(g:Phaser.GameObjects.Graphics,s:GameState,zoom:number){
 if(s.phase!=='arena')return;
 const scale=Math.min(2.6,Math.max(1.25,1.08/zoom));
 function row(x:number,y:number,list:Badge[]){
  list.forEach(({id},i)=>{
   const cx=x+(i-(list.length-1)/2)*17*scale;
   g.fillStyle(0x10232b,.96).fillCircle(cx,y,8.4*scale);
   g.lineStyle(1.5*scale,symbols[id][2],1);
   for(const line of strokes[id])for(let n=1;n<line.length;n++){
    const [a,b]=line[n-1], [c,d]=line[n];
    g.lineBetween(cx+(a-6)*scale,y+(b-6)*scale,cx+(c-6)*scale,y+(d-6)*scale);
   }
  });
 }
 const p=project(s.player.x,s.player.y);
 row(p.x,p.y-161,heroSigns(s,s.activeHeroId));
 for(const e of s.enemies){
  const badges=enemySigns(s,e);
  if(!badges.length)continue;
  const q=e.art==='dragon'?headPose(e).point:project(e.x,e.y);
  row(q.x,q.y-(e.art==='dragon'?65:e.art==='source'?158:213),badges);
 }
 const zones=[...s.tactics?.zones??[],...s.tactics?.fields??[]];
 areas(s).forEach((a,i)=>{const z=zones[i],p=project(z.x,z.y);row(p.x,p.y,[a]);});
}
const byId=(id:string)=>document.getElementById(id)!;
const time=(b:Badge)=>b.ticks===undefined?'':Math.ceil(b.ticks/6)/10+'с';
export function glyph({id}:Badge){
 return `<svg aria-hidden="true" viewBox="0 0 12 12" fill="none" stroke="#${symbols[id][2].toString(16)}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">${symbols[id][3].split('|').map(p=>'<polyline points="'+p+'"/>').join('')}</svg>`;
}
function strip(el:HTMLElement,list:Badge[],compact=false){
 const key=JSON.stringify(list.map(b=>[b.id,b.hp,time(b),b.source]));
 if(el.dataset.signs===key)return;
 el.dataset.signs=key;
 el.innerHTML=list.map(b=>`<i data-sign="${b.id}">${glyph(b)}${compact?'':symbols[b.id][0]+' '}${b.hp?b.hp+(compact?'':' · '):''}${compact&&b.hp?'':time(b)}</i>`).join('');
 el.hidden=!list.length;
}
export const combos:Record<string,['mark'|'slow','ability1'|'ability2'|'ultimate'][]>={
 ivan:[['mark','ability2']],dobrynya:[['mark','ability2'],['slow','ultimate']],vanguard:[['slow','ability1']]
};
export const rolesText:Record<string,string>={
 vanguard:'Защитник',warden:'Тяжёлый боец',ranger:'Стрелок · лечение',dobrynya:'Дуэлянт',
 ivan:'Точный стрелок',yaga:'Маг контроля',vasilisa:'Поддержка'
};
export const teamText:Record<string,string>={
 vanguard:'Волна превращает Скованность в Раскол',dobrynya:'Ответ ставит Метку, выпад расходует её. Финал натиска вызывает Раскол по Скованности',
 ivan:'Двойной выстрел ставит Метку, прицельный расходует её',yaga:'Двойные чары накладывают Скованность',vasilisa:'Узор ставит Метку, оберег защищает отряд'
};
function combo(s:GameState,id:string){
 const h=s.heroCombat[id],active=id===s.activeHeroId;
 if(!s.tactics||!h||!s.heroHp[id]||s.dodgeRemaining>0||(!active&&s.swapCooldown>0)||s.aim)return;
 for(const [sign,key] of combos[id]??[]){
  if(key==='ultimate'?h.ultimate<s.content.combat.ultimateMax:h.cooldowns[key]>0)continue;
  if(!s.enemies.some(e=>enemySigns(s,e).some(b=>b.id===sign)))continue;
  const probe=active?s:{...s,activeHeroId:id,selectedWeaponId:s.progress.items[s.progress.equipment[id]].definitionId};
  const preview=skillPreview(probe,key),target=s.enemies.find(e=>e.id===preview.targetId);
  if(preview.status==='ready'&&target&&enemySigns(s,target).some(b=>b.id===sign))return key;
 }
}
export function displayBattle(s:GameState,auto:string|null,enabled:boolean,pick:(id:string)=>void){
 const battle=s.phase==='arena',heads=byId('head-choice');
 heads.hidden=!battle||!s.tactics?.dragon;
 if(!heads.hidden){
  if(!heads.childElementCount)for(const label of ['Огонь','Дыхание','Выпад']){
   const b=document.createElement('button');b.textContent=label;b.onclick=()=>pick(b.dataset.id!);heads.append(b);
  }
  roles.forEach((role,i)=>{
   const e=s.enemies.find(e=>roleOf(e)===role),b=heads.children[i] as HTMLButtonElement;
   b.textContent=['Огонь','Дыхание','Выпад'][i]+' · '+Math.ceil(e?.hp??0);
   b.dataset.id=e?.id??'';b.disabled=!enabled||!e?.hp;
   b.setAttribute('aria-pressed',String(!!e?.hp&&e.id===s.targetId));
   b.classList.toggle('automatic',!!e?.hp&&auto===e.id);
  });
 }
 const desc:string[]=[];
 const name=(e:Enemy)=>getDefinition(s.content.enemies,e.definitionId).name;
 const short=(e:Enemy)=>e.art==='dragon'?name(e).split(' · ').at(-1):name(e);
 function describe(owner:string,list:Badge[]){
  for(const b of list){
   const source=s.enemies.find(a=>a.id===b.source);
   const from=source?name(source):s.content.heroes.find(h=>h.id===b.source)?.name;
   desc.push(owner+' · '+symbols[b.id][0]+(from?' ('+from+')':'')+' '+(b.hp?b.hp+' ед. ':'')+time(b)+' — '+symbols[b.id][1]);
  }
 }
 for(const key of ['ability1','ability2','ultimate'])byId(key).classList.remove('synergy');
 for(const id of s.progress.squad){
  const b=byId('hero-'+id),list=heroSigns(s,id);
  const next=battle&&enabled?combo(s,id):undefined;
  b.classList.toggle('synergy',!!next&&s.activeHeroId!==id);
  if(next&&s.activeHeroId===id)byId(next).classList.add('synergy');
  strip(b.querySelector('.reserve-signs')!,list,true);
  describe(getDefinition(s.content.heroes,id).name,list);
 }
 const e=s.enemies.find(e=>e.hp&&e.id===(s.targetId??auto));
 const list=e?enemySigns(s,e):[];
 const label=byId('priority');
 label.textContent=battle&&e?(s.targetId?'Выбор · ':'Авто · ')+short(e)+(auto&&auto!==e.id?' / авто → '+short(s.enemies.find(a=>a.id===auto)!):''):'';
 for(const other of s.enemies)describe(name(other),enemySigns(s,other));
 const zones=areas(s);describe('Зона',zones);
 strip(byId('foe-signs'),[...list,...zones]);
 strip(byId('own-signs'),heroSigns(s,s.activeHeroId));
 const panel=byId('status-guide');
 panel.hidden=!desc.length;panel.textContent=desc.join('\n');
}
