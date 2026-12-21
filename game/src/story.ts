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
 'q11-s3':{place:'barricade',npc:'Следы обоза',action:'Разведать засеку',approach:{x:2070,y:1490},sound:'whistle',duration:4,
 before:'Разбитая телега. Между пнями свистит ветер. Соловей сбивает с ног каждого, кто идёт к перевалу.',
 after:'Добрыня присоединился к дружине. «Дорогу мы расчистили. Я видел, как людей погнали к перевалу. Пойду с вами».',
 question:'Как пройти к холму?',answer:'После победы над Соловьём откроется прямая дорога на восток.'},
 'q11-s4':{place:'thicket',npc:'Солнечная арка',action:'Разведать чащу',approach:{x:3530,y:600},sound:'birds',duration:5,
 before:'Колючие ветви оплели старый солнечный знак. Местные говорят, что тропа здесь раз за разом возвращает к тем же деревьям.',
 after:'Василиса с зеркальцем вступила в дружину. «Сила в старом знаке чужая. Источник погас, путь свободен от чар».',
 question:'Что ждёт за аркой?',answer:'Три тропы сходятся у источника. У реки есть печать. Разбей её, чтобы унять эхо, или иди прямо к цели.'},
 'q11-s5':{place:'yard',npc:'Прохор · кузнец',local:true,action:'Разведать двор',approach:{x:3450,y:2100},sound:'anvil',duration:3,
 before:'Из-за ворот слышен голос. «Помогите выбраться! Горн давно погас, а Лихо не даёт выйти».',
 after:'«Коль снова понадобится клинок поправить — заходите. Тут теперь можно жить».',
 question:'Кто сторожит двор?',answer:'Лихо Одноглазое. Злыдень помогает ему сглазом, но достаточно справиться с Лихом.'},
 'q11-s6':{place:'lair',npc:'Следы пленников',action:'Разведать логово',approach:{x:4330,y:1410},sound:'bells',duration:9,
 before:'На выжженной земле следы обоза. Здесь Горыныч держит людей. За дымом видны три головы.',
 after:'Степан, бывший пленник. «Перед тем как нас схватили, мы видели у другого перевала такой же знак. И дорога там тоже исчезала». Василиса тихо отвечает. «Значит, это началось не здесь».',
 question:'Что стало с дорогой?',answer:'Перевал свободен. Причина Великого Разрыва всё ещё неизвестна. Следующая земля пока недоступна.'},
};
export function approaches(base:Content):Content{
 return {...base,configVersion:base.configVersion+1,encounters:base.encounters.map(e=>{
   const at=scenes[e.activity?.site??e.id]?.approach;
   return at?{...e,...at,radius:36,oldEntry:{x:e.x,y:e.y,radius:e.radius}}:e;
 })};
}
export const observations:Record<string,Vec2 & {region:string;name:string;text:string}>={
 bank:{region:'borderland',x:364,y:205,name:'Старая табличка',text:'«До Лесоречья — день пути». В доске остались зарубки от колёс. По этому берегу шли целые обозы.'},
 oak:{region:'lesorechye',x:2240,y:640,name:'Резьба на дубе',text:'На указателе вырезано солнце. Одна борозда совсем свежая. Восточная дорога ведёт к чаще.'},
 ford:{region:'lesorechye',x:2240,y:2240,name:'Путник у брода',text:'«Воз застрял в грязи. На западе баня, на востоке двор Прохора. К засекам иди на север». '},
 hill:{region:'lesorechye',x:3360,y:1440,name:'Вид с холма',text:'За холмом виден перевал.'}
};
export function roadReport(done:readonly string[]){
 if(done.includes('q11-r6'))return 'Солнечные ворота открыты. Люди свободны. Следующая земля пока недоступна.';
 const timber=done.includes('q11-r3'),forest=done.includes('q11-r4');
 return timber&&forest?'Дорога свободна от Соловья и чар. Следы обоза ведут к логову.':
   (timber?'Засека открыта. ':'Соловей держит засеку. ')+(forest?'Чары сняты.':'В чаще ещё действуют чары.');
}
export function storyLine(id:string,won:boolean,done:readonly string[],party:readonly string[]=[]){
 const end=done.includes('q11-r6');
 if(id==='workshop'&&won&&end)return 'От перевала снова идут обозы. Скоро во всей долине зазвенят мои подковы!';
 if(id==='crossing'&&!won&&done.includes('old-forge'))return 'Слышишь молот за рекой? Кузня уже работает. Осталось прогнать стража с моста.';
 if(id==='q11-s1'&&won&&(done.includes('q11-r3')||done.includes('q11-r4')))return 'Жители вернулись в свои дома. '+roadReport(done);
 if(id==='q11-s6'&&won&&!party.includes('vasilisa'))return scenes[id].after.split(' Василиса')[0]+' У дальней дороги знак остался таким же.';
 return won?scenes[id].after:scenes[id].before;
}
export function testimony(id:string,done:readonly string[]){
 const extra=id==='hill'?roadReport(done):id==='ford'?(done.includes('q11-r2')?'«Снова можно ехать домой короткой дорогой».':'Со стороны бани тянется лиловый пар.'):
  id==='bank'&&done.includes('old-bridge')?'Под настилом снова слышен плеск воды.':id==='oak'&&done.includes('q11-r4')?'Тот же знак был под чарами в чаще.':'';
 return observations[id].text+' '+extra;
}
export function nearPoint(point:Vec2,region:string){
 return Object.keys(observations).find(id=>{
  const o=observations[id];return region===o.region&&Math.hypot(point.x-o.x,point.y-o.y)<116;
 });
}
export function canRecord(content:Content,at:Vec2,region:string,key:string){
 if(Object.hasOwn(observations,key))return nearPoint(at,region)===key;
 const site=content.encounters.find(e=>e.id===key&&e.regionId===region);
 return !!site&&!!scenes[key]?.local&&Math.hypot(at.x-site.x,at.y-site.y)<168;
}
