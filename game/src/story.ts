import type {Content,Vec2} from './content.js';
export interface ChapterScene {
 place:string;approach?:Vec2;npc:string;action:string;before:string;after:string;question:string;answer:string;
 sound:string;duration:number;local?:boolean;
}
export const scenes:Record<string,ChapterScene>={
 crossing:{place:'crossing',npc:'Марфа · ткачиха',action:'Разведать переправу',sound:'brook',duration:5,
 before:'Раньше здесь каждый день шли обозы. Теперь даже птиц не слышно. А за рекой кто-то зовёт на помощь…',
 after:'Гляди-ка, вода снова зашумела! Значит, ещё не всё потеряно.',
 question:'Что за рекой?',answer:'Мастерская Тихона. Страж преградил путь у сломанного моста. Обойти реку можно по краю долины.'},
 workshop:{place:'workshop',npc:'Тихон · кузнец',action:'Разведать мастерскую',sound:'anvil',duration:3,
 before:'Горн погас. Пока во дворе страж, мне к наковальне не подойти.',
 after:'Держи оружие покрепче. Если идёшь в Лесоречье, без него там теперь никак. Последний обоз оттуда так и не вернулся.',
 question:'Куда шёл обоз?',answer:'Через лесной перевал. Проводник Федот ждёт вестей у Околицы. Открой карту, чтобы отправиться в Лесоречье.'},
 'q11-s1':{place:'outskirts',npc:'Федот · проводник',action:'Разведать Околицу',approach:{x:1340,y:1270},sound:'bells',duration:4,
 before:'Обоз пропал у перевала. А тут упырь повадился к избам, следом волколак. Помоги вызволить людей.',
 after:'Теперь есть куда вернуться. Но дорогу к перевалу перекрыли с двух сторон — у засеки и в чаще.',
 question:'Где искать пропавших?',answer:'Соловей засел у дороги. В чаще тропу спутали чары. Безопасный путь к перевалу откроется, когда минуют обе беды.'},
 'q11-s2':{place:'bath',npc:'Путник',local:true,action:'Разведать баню',approach:{x:1300,y:2070},sound:'brook',duration:3,
 before:'Банька цела, а пар из неё такой, что к броду не подойти. Разбей источник чар.',
 after:'Теперь домой можно пройти южной тропой, без обхода.',question:'Что за бродом?',answer:'На востоке кузнечный двор, к северу — засека.'},
};
export function approaches(base:Content):Content{
 return {...base,configVersion:base.configVersion+1,encounters:base.encounters.map(e=>{
   const at=scenes[e.activity?.site??e.id]?.approach;
   return at?{...e,...at,radius:36,oldEntry:{x:e.x,y:e.y,radius:e.radius}}:e;
 })};
}
