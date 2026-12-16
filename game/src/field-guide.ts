import type {BattleResume} from './battle-resume.js';
import type {SaveSnapshot} from './progression.js';

export const guide = {
 upyr:['Упырь','Околица','Крадёт здоровье при захвате. Отступите за пределы досягаемости и атакуйте, пока он восстанавливает силы.'],
 volkolak:['Волколак','Околица','Перед броском замирает. Уклонитесь поперёк линии и бейте сбоку.'],
 bannik:['Банник','Старая баня','Накрывает землю паром. Покиньте отмеченную область и укройтесь за камнем.'],
 zlyden:['Злыдень','Баня и двор','Сглаз усиливает следующий прямой удар другого врага. Уклоняйтесь, пока метка не исчезнет.'],
 solovey:['Соловей-разбойник','Лесная засека · элита','Запоминает ранние уклонения. Пересекайте свист поперёк и оставляйте рывок на второй удар.'],
 kikimora:['Кикимора','Заклятая чаща','Стреляет нитью и связывает цель. Пересеките отмеченную полосу до удара.'],
 rusalka:['Русалка','Заклятая чаща','Песня летит по прямой. Шагните в сторону и выйдите из круга хоровода.'],
 likho:['Лихо Одноглазое','Проклятый двор · элита','Меняет приём в ответ на дистанцию. При замахе зайдите за спину или парируйте удар.'],
 dragon:['Змей Горыныч','Логово · владыка перевала','Коснитесь головы, чтобы сосредоточить огонь. После потери головы оставшиеся атакуют сериями.']
} as const;
export type Species=keyof typeof guide;
export function observeBattle(save:SaveSnapshot,b:BattleResume,victory=false){
 const seen=new Set<Species>(), beaten=new Set<Species>();
 for(const e of b.enemies){
  const key=e.definitionId.startsWith('dragon-')?'dragon':e.definitionId;
  if(!Object.hasOwn(guide,key))continue;
  // Distant guards on unvisited paths are not discoveries.
  if(e.watch?.mode==='guard'&&e.hp===e.maxHp&&Math.hypot(e.x-b.player.x,e.y-b.player.y)>520)continue;
  seen.add(key as Species);
  if(e.hp===0)beaten.add(key as Species);
 }
 for(const key of seen){
  const entries=save.guide??={};
  entries[key]=(entries[key]??0)+Number(victory&&beaten.has(key));
 }
}
