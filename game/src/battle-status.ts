import type {Enemy,GameState} from './core.js';
import {SEAL,SOURCE} from './thicket.js';

// Each stroke is shared by the overhead badge and its HUD key.
export const symbols={
 mark:['Метка','точный удар +35%, расход при попадании',0xffda73,'1,6 6,1 11,6 6,11 1,6|6,5 6,7'],
 slow:['Скованность','медленнее, тяжёлый удар вызывает Раскол',0x91ddff,'1,2 6,5 11,2|1,7 6,10 11,7'],
 expose:['Раскол','следующие удары +20%',0xffa497,'4,1 1,2 2,8 4,10|8,1 11,2 10,8 8,10|7,1 5,6 7,6 5,11'],
 stun:['Оглушение','не движется и не атакует',0xe8c2ff,'6,1 7,5 11,5 8,7 9,11 6,8 3,11 4,7 1,5 5,5 6,1'],
 shield:['Щит','личное поглощение',0x8fffc1,'6,1 11,3 10,8 6,11 2,8 1,3 6,1'],
 ward:['Оберег','поглощение от Василисы',0x86fff9,'6,10 1,5 3,2 6,5 9,2 11,5 6,10|6,5 6,10'],
 parry:['Парирование','защита от удара, ответ вблизи',0xffce68,'1,1 10,10|2,10 11,1|1,7 5,11|7,11 11,7'],
 focus:['Прицел','усиление автострелы',0xffed9b,'2,1 6,6 2,11|1,6 11,6 9,4|11,6 9,8'],
 boost:['Усиление','следующее автопопадание',0xffb565,'7,1 2,7 6,7 5,11 10,5 6,5 7,1'],
 wide:['Размах','следующая волна шире',0xffda73,'1,1 9,6 1,11|4,1 11,6 4,11'],
 feast:['Дар','усиление следующего автопопадания',0x99ecff,'1,2 11,2 9,6 6,7 3,6 1,2|6,7 6,11|3,11 9,11'],
 snared:['Путы','скорость −25%',0xffb1b8,'1,2 9,2 11,6 9,10 1,10 4,6 11,6'],
 curse:['Сглаз','усилит подходящий удар другого врага',0xff90d1,'1,6 4,3 8,3 11,6 8,9 4,9 1,6|6,5 6,7'],
 evade:['Уклонение','защита от урона',0xffffff,'2,1 6,6 2,11|7,1 11,6 7,11'],
 circle:['Ведьмин круг','урон врагам в круге',0xc8bcff,'1,6 6,1 11,6 6,11 1,6|4,6 8,6|6,4 6,8'],
 field:['Опасное поле','периодический урон',0xff927d,'6,1 11,11 1,11 6,1|6,5 6,7'],
 seal:['Печать','поддерживает повторный импульс',0xf3afff,'2,4 10,4 10,11 2,11 2,4|4,4 4,1 8,1 8,4'],
 echo:['Эхо','готовится повторный удар',0xffb48a,'2,3 5,6 2,9|6,1 10,6 6,11']
} as const;
export const combos:Record<string,['mark'|'slow','ability1'|'ability2'|'ultimate'][]>={
 ivan:[['mark','ability2']],dobrynya:[['mark','ability2'],['slow','ultimate']],vanguard:[['slow','ability1']]
};
export const setters:Record<'mark'|'slow',string[]>={mark:['ivan','dobrynya','vasilisa'],slow:['yaga']};
export function links(owned:Record<string,unknown>,id:string,sign:'mark'|'slow'){
 const starts=setters[sign].filter(h=>owned[h]);
 const ends=Object.keys(combos).filter(h=>owned[h]&&combos[h]!.some(([tag])=>tag===sign));
 return {own:starts.includes(id)&&ends.includes(id),
  receives:ends.includes(id)?starts.filter(h=>h!==id):[],
  passes:starts.includes(id)?ends.filter(h=>h!==id):[]};
}
export type Sign=keyof typeof symbols;
export type Badge={id:Sign,ticks?:number,hp?:number,source?:string};
export const strokes=Object.fromEntries(Object.entries(symbols).map(([k,v])=>[k,v[3].split('|').map(line=>line.split(' ').map(p=>p.split(',').map(Number))) ])) as Record<Sign,number[][][]>;
export function heroSigns(s:GameState,id:string):Badge[]{
 const out:Badge[]=[],h=s.heroCombat[id];
 if(s.phase!=='arena'||!h||!s.heroHp[id])return out;
 if(id===s.activeHeroId&&s.invulnerableFor>0)out.push({id:'evade',ticks:Math.ceil(s.invulnerableFor*60)});
 if(!s.tactics)return out;
 const add=(id:Sign,until?:number,source?:string,hp?:number)=>{
   if(until&&until>s.tick)out.push({id,ticks:until-s.tick,source,hp});
 };
 if(h.shield&&h.shield.hp>0)add(h.shield.source?'ward':'shield',h.shield.until,h.shield.source,h.shield.hp);
 add('parry',h.parryUntil);add('curse',h.curse?.until,h.curse?.owner);add('snared',h.snared?.until);
 add('wide',h.wideUntil);add('focus',h.focusUntil);add('boost',h.boostUntil);add('feast',h.feastUntil);
 return out;
}
export function enemySigns(s:GameState,e:Enemy):Badge[]{
 const out:Badge[]=[];
 if(s.phase!=='arena'||!s.tactics||e.hp<=0)return out;
 const st=e.status;
 if(st)for(const id of ['mark','slow','expose','stun'] as const){
   const ticks=st[`${id}Until`]-s.tick;
   if(ticks>0)out.push({id,ticks});
 }
 if(e.definitionId===SOURCE&&s.enemies.some(a=>a.definitionId===SEAL&&a.hp>0))out.push({id:'seal'});
 if(e.echoPending||e.telegraph?.second)out.push({id:'echo'});
 return out;
}
export function areas(s:GameState):Badge[]{
 if(s.phase!=='arena'||!s.tactics)return [];
 return [...s.tactics.zones.map(z=>({id:'circle' as const,source:z.owner,ticks:z.nextTick-s.tick+(3-z.pulses)*30})),
 ...(s.tactics.fields??[]).map(f=>({id:'field' as const,source:f.owner,ticks:f.nextTick-s.tick+(f.remaining-1)*30}))];
}
