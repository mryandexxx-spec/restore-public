import {gear,type GearPage} from './hero-gear.js';
import {abilities} from './hero-skills.js';
import {growth,teaching,stylesText} from './hero-growth.js';
import * as ui from './hero-components.js';
import {getDefinition,type Content} from './content.js';
import {wardrobe,wearing,readyLook} from './hero-wardrobe.js';
import type {Costume} from './content.js';
import {btn,model,escapeUI as esc,type CollectionContext,type CollectionHost} from './ui-controls.js';
import {rolesText} from './battle-display.js';
import {CHAPTER_LEDGER,applyAction,type SaveAction,type SaveSnapshot as Save} from './progression.js';
import {definition,forgeOpen,type Slot} from './equipment.js';
import {pending,growthPrice,starCost,type Skill,skills,slots,type Develop} from './growth.js';
import {squadChange} from './party.js';
import * as v from './hero-values.js';
import './hero-hub.css';

type Page='growth'|'wardrobe'|'collection'|'squad'|'hero'|'skills'|'equipment'|'claims'|'help'|'join';
const block=ui.block;
const source=(key:string)=>key==='first-wing'?'Первая освобождённая ветвь':'Победа · '+(['','Околица','Баня','Лесная засека','Заклятая чаща','Двор','Логово'][Number(key.slice(-1))]);
const name=(c:Content,id:string)=>esc(getDefinition(c.heroes,id).name);
const family=(c:Content,s:Save,id:string)=>name(c,id)+' · '+rolesText[id]+' · ур. '+s.heroes[id]!.level;
const lessonList=(s:Save)=>{
 const owned=Object.keys(s.heroes),book=s.growth!.book;
 return [
 [owned.some(id=>book[id]!.xp),'Опыт','Опыт за победу получает каждый участник. Опыт обучения можно передать любому герою.'],
 [forgeOpen(s.restoredIds),'Мастерская','В Экипировке можно надеть защиту. Улучшение сохраняет предмет, изготовление создаёт новый.'],
 [owned.some(id=>s.heroes[id]!.level>=3),'Ранг II','Откройте «Навыки». Выберите один навык и сравните эффект до траты знаний.'],
 [pending(s).some(r=>r.fragments),'Фрагменты','В Наградах на выбор укажите героя или оставьте награду до встречи с новым союзником.'],
 [s.heroes.dobrynya||s.heroes.vasilisa,'Новые союзники','Доступны аксессуары. Добавьте героя в свободное место или явно выберите замену.'],
 [owned.some(id=>s.heroes[id]!.level>=5),'Ранг III','Третий ранг меняет приём. Испытайте его в тренировке на освобождённом месте.'],
 [owned.some(id=>book[id]!.star===1&&book[id]!.fragments>=starCost(id)),'Возвышение','Вторая звезда усиливает особенность героя. Фрагменты списываются по подтверждению.'],
 [owned.some(id=>s.heroes[id]!.level>=6),'Специализация','Сравните два стиля. Сменить стиль или вернуться к исходному можно бесплатно.']
 ] as const;
};
function lesson(s:Save,help=false){
 const rows=lessonList(s).filter(([ready])=>ready);
 if(help)return rows.map(([,title,text])=>block(title,text)).join('')||'Выберите героя. Опыт и материалы дают победы, тренировка бесплатна и не даёт наград.';
 try{
  const row=rows.reverse().find(([,title])=>!localStorage.getItem('restore-hint-1-'+title));
  if(row)return block(row[1],row[2],btn('Понятно','seen:'+row[1],'quiet'));
 }catch{/* Optional hints. */}
 return '';
}
function detail(c:Content,s:Save,id:string){
 const key=s.equipment[id];
 return family(c,s,id)+' · '+(key?definition(s.items[key]!.definitionId).name:'нужно оружие');
}
function subject(c:Content,s:Save,d:Develop){
 if(d.kind==='claim')return s.heroes[d.choice]?name(c,d.choice):definition(d.choice).name;
 if(d.kind==='craft')return definition(d.definition).name+' · в запас';
 if(d.kind==='improve'){
  const item=definition(s.items[d.item]!.definitionId);
  const owners=slots(s,item.slot),owner=Object.keys(owners).find(h=>owners[h]===d.item);
  return item.name+' · '+(owner?name(c,owner):'В запасе');
 }
 return name(c,d.hero);
}
function describe(c:Content,s:Save,op:SaveAction,id:string){
 if(op.type==='squad')return s.checkpoint.squadIds.map(h=>detail(c,s,h)+(h===s.checkpoint.activeHeroId?' · ведущий':'')).join('<br>');
 if(op.type!=='develop')return '';
 const d=op.change;
 switch(d.kind){
 case 'claim':{
  const key='choice-'+d.key;
  if(s.heroes[d.choice])return source(d.key.replace('shards-',''))+'<br>'+name(c,d.choice)+' · фрагменты '+s.growth!.book[d.choice]!.fragments+' / '+starCost(d.choice)+' · '+v.passive(c,s,d.choice);
  return s.items[key]?v.itemText(s,key):source(d.key)+' · Один предмет на выбор';
 }
 case 'craft':return definition(d.definition).name+' I · '+v.property(d.definition)+' · в запасе и на героях '+Object.values(s.items).filter(i=>i.definitionId===d.definition).length;
 case 'improve':case 'wear':{
  const slot=d.kind==='wear'?d.slot:definition(s.items[d.item]!.definitionId).slot;
  if(d.kind==='improve'){
   const hero=Object.keys(slots(s,slot)).find(h=>slots(s,slot)[h]===d.item);
   return v.itemText(s,d.item)+'<br>'+(hero?name(c,hero)+' · '+v.profile(c,s,hero,slot):'В запасе · примерка на '+name(c,id)+'<br>'+v.profile(c,v.fitting(s,id,s.items[d.item]!.definitionId,s.items[d.item]!.level),id,slot));
  }
  return [id,...d.from?[d.from]:[]].map(hero=>name(c,hero)+' · '+v.itemText(s,slots(s,slot)[hero])+'<br>'+v.profile(c,s,hero,slot)).join('<hr>')+
   (d.item&&!d.from&&!Object.values(slots(s,slot)).includes(d.item)?'<p>Из запаса · '+v.itemText(s,d.item)+'</p>':'');
 }
 case 'style':return v.styleName(s,id)+' · '+stylesText(c,s,id);
 case 'rank':return v.skillText(c,s,id,d.skill);
 case 'star':return v.stars(s,id)+' · '+s.growth!.book[id]!.fragments+' фр. · '+v.passive(c,s,id);
 case 'teach':{
  return ui.xp(s,id)+v.vital(c,s,id,true);
 }
 }
}
function claims(c:Content,s:Save){
 return pending(s).map(r=>block(source(r.key.replace('shards-','')),r.fragments?'Личные фрагменты × '+r.fragments:'Новый предмет I',
 r.options.map(key=>btn(r.fragments?name(c,key)+' · '+s.growth!.book[key]!.fragments+' / '+starCost(key):definition(key).name+' · '+v.property(key),'claim:'+r.key+':'+key)).join(''))).join('')||'Все награды получены.';
}

export class HeroHub {
 private page:Page='collection';
 private from:Page='collection';
 private id='';
 private slot:Slot='weapon';
 private mode:GearPage='wear';
 private free=false;
 private real=false;
 private equipmentPortrait=false;
 private gameCards=false;
 private selectedSkill:Skill|'passive'='ability1';
 private amount?:number;
 private receipt='';
 private section='level';
 private filter=0;
 private sort='default';
 private role='';
 private rarity='';
 private options=false;
 private target:number|null=null;
 private selected='';
 private caller:Page='collection';
 private recruits=new Map<string,string>();
 private seen=new Set<string>();
 private fresh(s:Save,h:string){
  if(!s.rewardedIds.some(key=>this.recruits.get(key)===h)||!s.heroes[h]||this.seen.has(h))return false;
  try{return !localStorage.getItem('restore-seen-'+h)}catch{return false}
 }
 private order:string[]=[];
 private visible:string[]=[];
 private direct=false;
 private claimBack?:Page;
 private lookBack:Page='hero';
 private fitting?:{look:Costume;revision:number};
 private syncLook(){
  const apply=this.foot.querySelector<HTMLButtonElement>('[data-ui="apply-look"]');
  const retry=this.foot.querySelector<HTMLButtonElement>('[data-ui="retry-look"]');
  if(apply)apply.disabled=!this.fitting||!readyLook(this.body,this.fitting.look,this.id);
  if(retry)retry.hidden=!this.body.querySelector('.dressing [data-ready="error"]');
 }
 private previous=document.createElement('button');
 private sig='';
 private positions=new Map<Page,number>();
 private draft?:{op:SaveAction;revision:number};
 private feedback='';
 constructor(private body:HTMLElement,private foot:HTMLElement,private title:HTMLElement,private host:CollectionHost){
  this.body.addEventListener('actor-ready',()=>this.syncLook());
  this.previous.className='icon-button';this.previous.id='hub-back';
  this.previous.setAttribute('aria-label','Назад');
  this.previous.textContent='‹';
  this.previous.hidden=true;
  this.title.closest('.bookhead')!.prepend(this.previous);
  this.previous.onclick=()=>this.foot.dispatchEvent(new CustomEvent('hub-back'));
  this.body.addEventListener('change',event=>{
   const el=event.target as HTMLSelectElement;
   if(!el.dataset.order)return;
   if(el.dataset.order==='role')this.role=el.value;
   if(el.dataset.order==='rarity')this.rarity=el.value;
   if(el.dataset.order==='sort')this.sort=el.value;
   this.positions.delete('collection');this.sig='';this.previous.dispatchEvent(new CustomEvent('hub-refresh',{bubbles:true}));
   this.body.querySelector<HTMLElement>('[data-order="'+el.dataset.order+'"]')?.focus({preventScroll:true});
  });
  this.body.closest<HTMLElement>('.cover')!.style.setProperty('--valley',ui.scene());
 }
 invalidate(){this.sig=''}
 open(page:Page,id=''){
  this.page=page;this.mode=page==='equipment'?'improve':'wear';this.free=false;this.id=id;this.slot='weapon';this.filter=0;this.from='collection';
  this.draft=undefined;this.feedback='';this.sig='';this.positions.clear();this.order=[];this.visible=[];this.real=false;this.equipmentPortrait=false;this.gameCards=false;
  this.sort='default';this.role=this.rarity=this.selected='';this.options=false;this.target=null;this.caller=page;
  this.amount=undefined;this.section='level';this.selectedSkill='ability1';this.fitting=undefined;this.claimBack=undefined;this.direct=!!id||page==='claims';
 }
 private area(){return this.body.querySelector('article')??this.body}
 handle(ctx:CollectionContext,action:string){
  const [verb,key,choice]=action.split(':'),s=ctx.save,id=this.id;
  const go=(page:Page)=>{if(page!==this.page){this.positions.set(this.page,this.area().scrollTop);this.page=page}};
  const propose=(op:SaveAction)=>{
   this.positions.set(this.page,this.area().scrollTop);
   this.draft={op,revision:s.revision};
  };
  const change=(d:Develop)=>propose({type:'develop',change:d});
  this.feedback='';
  if(verb==='cancel'||verb==='back'&&this.draft)this.draft=undefined;
  else if(this.draft){
   if(verb==='confirm'&&this.draft.revision===s.revision){
    const op=this.draft.op;
    this.receipt='';
    if(op.type==='develop'){
     const d=op.change;
     if(d.kind==='teach'){
      const after=applyAction(s,op,ctx.content,CHAPTER_LEDGER).save;
      this.receipt=after.heroes[id]!.level>s.heroes[id]!.level?'Новый уровень · '+after.heroes[id]!.level:'Опыт +'+d.amount+' · '+v.xpText(after,id);
     }else this.receipt=({star:'Возвышение ★★',style:'Стиль сохранён',rank:'Ранг повышен',wear:'Экипировка сохранена',craft:'Предмет изготовлен и лежит в запасе',improve:'Предмет улучшен',claim:'Награда получена'})[d.kind];
    }
    this.draft=undefined;this.sig='';this.host.act(op);return true;
   }
   this.feedback='Данные изменились. Сравните ещё раз.';this.draft=undefined;
  }else if(verb==='back'){
   if(this.page==='equipment'&&this.direct&&this.from==='collection'&&this.caller==='equipment'){this.host.returnToCaller();return true}
   if(this.page==='wardrobe'){this.fitting=undefined;go(this.lookBack)}
   else if(this.page==='claims'&&this.claimBack){go(this.claimBack);this.claimBack=undefined}
   else if(this.page==='hero'||this.page==='claims'){
    if(this.direct){this.host.returnToCaller();return true}
    go(this.from);
   }else if(this.page==='help')go('collection');
   else if(this.page==='squad'){this.caller='collection';go('hero')}
   else go('hero');
  }
  else if(verb==='look'&&this.page==='wardrobe'){
   const look=key as Costume;
   if(getDefinition(ctx.content.heroes,id).costumes?.includes(look))this.fitting={look,revision:s.revision};
  }
  else if(verb==='retry-look'&&this.page==='wardrobe'){this.sig=''}
  else if(verb==='apply-look'&&this.page==='wardrobe'){
   const f=this.fitting;
   if(f&&f.revision===s.revision&&f.look!==wearing(s,id)&&readyLook(this.body,f.look,id)){
    this.host.act({type:'costume',heroId:id,costume:f.look});return true;
   }
   this.fitting=undefined;this.feedback='Проверьте выбранный облик ещё раз.';
  }
  else if(verb==='view'){if(this.page==='equipment')this.equipmentPortrait=!this.equipmentPortrait;else this.real=!this.real;this.positions.set(this.page,this.area().scrollTop)}
  else if(verb==='mode')this.gameCards=!this.gameCards;
  else if(verb==='switch'){
   const list=this.visible,i=list.indexOf(id);
   if(list.length>1&&i>=0)this.id=list[(i+Number(key)+list.length)%list.length]!;
   this.selected=this.id;this.amount=undefined;this.free=false;
   this.positions.delete(this.page);
  }
  else if(verb==='develop'){this.section=key;go('growth');this.positions.delete('growth')}
  else if(verb==='skill'){this.selectedSkill=key as Skill|'passive';go('skills');this.positions.delete('skills')}
  else if(verb==='go'){
   if(key==='wardrobe'){this.lookBack=this.page;this.fitting=undefined}
   if(key==='squad'&&this.page!=='squad')this.caller=this.page;
   if(key==='claims')this.claimBack=this.page;
   if(key==='collection'){this.direct=false;this.caller='collection';this.target=null}
   go(key as Page);
  }
  else if(verb==='options')this.options=!this.options;
  else if(verb==='reset'){this.role=this.rarity='';this.filter=0;this.sort='default';this.positions.delete('collection')}
  else if(verb==='slot'){this.target=Number(key);this.positions.set('squad',this.area().scrollTop)}
  else if(verb==='unselect')this.target=null;
  else if(verb==='detail'){if(this.page==='squad')this.visible=[...this.order];this.direct=false;this.from=this.page;this.caller=this.page;this.real=false;this.selected=key;this.id=key;this.amount=undefined;this.section='level';this.selectedSkill='ability1';this.slot='weapon';this.mode='wear';this.free=false;go('hero');this.positions.delete('hero')}
  else if(verb==='group'){this.filter=Number(key);this.positions.delete('collection')}
  else if(verb==='manage'){this.mode=key as GearPage;this.free=false;this.positions.delete('equipment')}
  else if(verb==='stock'){this.free=key==='free';this.positions.set('equipment',this.area().scrollTop)}
  else if(verb==='gear'){this.free=false;if(this.page!=='equipment')this.mode='wear';this.slot=key as Slot;if(this.page!=='equipment')go('equipment');this.positions.set('equipment',0)}
  else if(verb==='seen'){try{localStorage.setItem('restore-hint-1-'+key,'1')}catch{}}
  else if(verb==='amount'){
   const input=this.body.querySelector<HTMLInputElement>('#teach')!;
   input.value=String(Math.max(0,Math.min(+input.max,(input.valueAsNumber||0)+Number(key))));
   input.dispatchEvent(new Event('input'));
   return true;
  }
  else if(verb==='teach'){
   const input=this.body.querySelector<HTMLInputElement>('#teach')!;
   if(!input.value||!input.reportValidity()||input.valueAsNumber<=0){input.focus();return true}
   change({kind:'teach',hero:id,amount:input.valueAsNumber});
  }else if(verb==='rank')change({kind:'rank',skill:key as typeof skills[number],hero:id});
  else if(verb==='style')change({kind:'style',hero:id,style:Number(key) as 0|1|2});
  else if(verb==='star')change({kind:'star',hero:id});
  else if(verb==='claim')change({kind:'claim',key,choice});
  else if(verb==='craft')change({kind:'craft',definition:key});
  else if(verb==='improve')change({kind:'improve',item:key});
  else if(verb==='off'||verb==='pick'){
   const map=slots(s,this.slot),item=key??null;
   change({kind:'wear',slot:this.slot,hero:id,item,from:Object.keys(map).find(h=>map[h]===item)??null});
  }else if(verb==='active')propose({type:'squad',squadIds:s.checkpoint.squadIds,activeHeroId:key});
  else if(verb==='remove'||verb==='member'||verb==='assign'||verb==='join'){
   const op=squadChange(s,ctx.content.combat.defaultSquadSize,verb==='join'?Number(key):this.target??s.checkpoint.squadIds.length,verb==='join'?'assign':verb,verb==='join'?id:key);
   if(op)propose(op);
  }else return false;
  this.sig='';this.host.changed();return true;
 }
 ack(op:SaveAction){
  this.feedback=op.type==='squad'?'Состав сохранён':op.type==='develop'?this.receipt||'Сохранено':'Сохранено';
  this.amount=undefined;this.receipt='';
  if(op.type==='squad')this.target=null;
  if(op.type==='develop'&&op.change.kind==='craft'){this.mode='wear';this.free=true;this.positions.delete('equipment')}
  if(this.page==='join')this.page='hero';
  if(op.type==='costume'){this.fitting=undefined;this.real=true;this.equipmentPortrait=false;this.page=this.lookBack;this.feedback='Облик сохранён'}
  this.sig='';
 }
 render(ctx:CollectionContext){
  const {save:s,content:c,busy}=ctx,party=s.checkpoint.squadIds,leader=s.checkpoint.activeHeroId;
  if(!s.heroes[this.id])this.id=leader;
  const id=this.id,page=this.page;
  for(const reward of c.rewards)if(reward.recruit)this.recruits.set(reward.id,reward.recruit.hero);
  const signature=JSON.stringify([s.revision,busy,page,id,ctx.canClose]);
  if(signature===this.sig&&page!=='squad')return false;
  if(this.draft&&this.draft.revision!==s.revision){this.draft=undefined;this.feedback='Данные изменились. Сравните ещё раз.'}
  if(this.sig&&!this.draft)this.positions.set(page,this.area().scrollTop);
  this.sig=signature;
  const focus=(document.activeElement as HTMLElement)?.dataset.ui;
  const art=(h:string,animate=false)=>s.equipment[h]?model(h,name(c,h),animate):'<span>Без оружия</span>';
  const all=Object.keys(s.heroes);
  if(!this.order.length)this.order=[...party,...all.filter(h=>!party.includes(h))];
  const list=this.order.filter(h=>s.heroes[h]);
  if(!this.visible.length||this.direct)this.visible=list;
  this.body.closest('.cover')!.classList.add('earth');
  this.previous.hidden=!this.draft&&(page==='collection'||page==='squad'&&this.caller!=='hero');
  if(page==='hero'&&this.fresh(s,id)){
   this.seen.add(id);try{localStorage.setItem('restore-seen-'+id,'1')}catch{}
  }
  this.previous.disabled=busy;
  const set=(title:string,body:string,foot:string)=>{
   this.title.textContent=title;this.body.innerHTML=body;this.foot.innerHTML=foot;
  };
  const back=btn('Герои','go:collection'),owed=pending(s).length;
  this.body.classList.remove('hub');
  if(this.draft){
   const op=this.draft.op,wear=op.type==='develop'&&op.change.kind==='wear';
   const next=applyAction(s,op,c,CHAPTER_LEDGER).save;
   const cost=op.type==='develop'?(op.change.kind==='star'?'Фрагменты × '+starCost(id):v.priceText(s,growthPrice(s,op.change))):'';
   set('Подтвердите выбор',(op.type==='develop'?'<h3>'+subject(c,s,op.change)+'</h3>':'')+block('Сейчас',describe(c,s,op,id))+block('После',describe(c,next,op,id)+(op.type==='develop'&&op.change.kind==='wear'&&slots(s,op.change.slot)[id]?'<p>В запас · '+v.itemText(s,slots(s,op.change.slot)[id])+'</p>':''))+(cost?block('Расход',cost):''),
    btn('Отмена','cancel')+btn(wear?'Применить':'Подтвердить','confirm','primary',busy,wear?'id="equip-confirm"':'id="action-confirm"'));
  }else if(page==='wardrobe'){
   if(this.fitting?.revision!==s.revision)this.fitting=undefined;
   const w=wardrobe(c,s,id,this.fitting?.look??wearing(s,id));
   this.body.classList.add('hub');
   set('Облик · '+name(c,id),w.body,w.foot);
  }else if(page==='collection'){
   this.visible=list.filter(h=>(!this.filter||party.includes(h)===(this.filter===1))&&(!this.role||rolesText[h]===this.role)&&(!this.rarity||v.rarity(h)===this.rarity));
   const collator=new Intl.Collator('ru');
   const catalogue=c.heroes.map(h=>h.id);
   if(this.sort!=='default')this.visible.sort((a,b)=>(this.sort==='name'?collator.compare(name(c,a),name(c,b)):this.sort==='level'?s.heroes[b]!.level-s.heroes[a]!.level:starCost(b)-starCost(a))||catalogue.indexOf(a)-catalogue.indexOf(b));
   const select=(key:string,label:string,value:string,pairs:string[][])=>'<label>'+label+'<select data-order="'+key+'">'+pairs.map(([k,t])=>'<option value="'+esc(k)+'" '+(k===value?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
   const choices=(values:string[])=>[['','Все'],...[...new Set(values)].map(v=>[v,v])];
   const options=this.options?'<div class="options">'+select('role','Роль',this.role,choices(all.map(h=>rolesText[h]!)))+select('rarity','Редкость',this.rarity,choices(all.map(v.rarity)))+select('sort','Порядок',this.sort,[['default','Сначала отряд'],['name','По имени'],['level','По уровню'],['rarity','По редкости']])+btn('Сбросить','reset')+btn(this.gameCards?'Портреты':'Игровой вид','mode')+'</div>':'';
   const empty=block('Никого не найдено','Попробуйте другие условия.',this.options?'':btn('Сбросить фильтры','reset'));
   const cards=this.visible.map(h=>btn('<span class="portraiture">'+(this.gameCards?art(h):ui.face(c,h))+'<span class="badges">'+ui.identity(s,h)+(this.fresh(s,h)?'<b class="new">Новый</b>':'')+'</span><span class="level">Ур. '+s.heroes[h]!.level+'</span></span><strong>'+name(c,h)+'</strong>'+ui.role(h)+ui.status(s,h),'detail:'+h,'tile'+(this.selected===h?' selected':''),busy,'data-hero="'+h+'"')).join('');
   set('Дружина','<div class="row">'+ui.tab('Герои · '+all.length,'go:collection',true)+ui.tab('Отряд · '+party.length+'/'+c.combat.defaultSquadSize,'go:squad',false)+'</div>'+
    (owed?btn('Награды на выбор · '+owed,'go:claims','primary'):'')+
    '<div class="row">'+['Все','В отряде','Резерв'].map((l,i)=>ui.tab(l,'group:'+i,this.filter===i)).join('')+ui.tab(this.role||this.rarity||this.sort!=='default'?'Фильтры ✓':'Фильтры','options',this.options)+'</div>'+options+(cards?'<div class="rack" id="roster">'+cards+'</div>':empty)+lesson(s)+btn('Помощь','go:help'),'');
  }else if(page==='claims')set('Награды на выбор',claims(c,s),back+btn('Позже','close','primary'));
  else if(page==='help')set('Развитие героев',lesson(s,true),back);
  else if(page==='squad'){
   const size=c.combat.defaultSquadSize;
   const target=this.target,full=party.length===size;
   const places=Array.from({length:size},(_,i)=>{
    const h=party[i];
    const pick=ui.tab(h?'Сменить':'Добавить','slot:'+i,i===target);
    return '<div class="place">'+(h?btn(art(h)+'<strong>'+name(c,h)+'</strong><small>Ур. '+s.heroes[h]!.level+'</small>'+ui.role(h)+ui.status(s,h),'detail:'+h,'fighter')+pick+
     btn('Вести','active:'+h,'quiet',h===leader)+btn('Убрать','remove:'+h,'quiet',party.length===1):i===party.length?pick:'Свободно')+'</div>';
   }).join('');
   const reserve=list.filter(h=>!party.includes(h)).map(h=>{
    const action=target!==null?'assign:':'member:';
    const label=!s.equipment[h]?'Нет оружия':target!==null&&party[target]?'Заменить':full?'Выберите место':'Добавить';
    return '<div class="bench">'+btn(ui.face(c,h)+'<span>'+name(c,h)+' · ур. '+s.heroes[h]!.level+'<br>'+ui.role(h)+'</span>','detail:'+h)+btn(label,action+h,'secondary',!s.equipment[h]||full&&target===null)+'</div>';
   }).join('');
   set('Дружина','<div class="row">'+ui.tab('Герои · '+all.length,'go:collection',false)+ui.tab('Отряд · '+party.length+'/'+size,'go:squad',true)+'</div>'+
    '<div class="party-layout"><section><div class="places">'+places+'</div><small>Последнего участника нельзя убрать. У каждого должно быть оружие.</small></section><section><h3>'+(target!==null&&party[target]?'Вместо героя · '+name(c,party[target]):'Резерв')+'</h3>'+
    (target!==null?btn('Отменить выбор места','unselect'):full?'Сначала выберите «Сменить» у участника.':'')+reserve+'</section></div>','');
  }
  else if(page==='join'){
   const picks=party.map((h,i)=>btn('Вместо '+detail(c,s,h),'join:'+i)).join('');
   set('В отряд · '+name(c,id),block('Выберите место',detail(c,s,id),(party.length<c.combat.defaultSquadSize?btn('Свободное место','join:'+party.length,'primary'):'')+picks),btn('Назад','go:hero'));
  }else{
   const tab=(label:string,p:Page)=>ui.tab(label,'go:'+p,p===page);
   this.body.classList.add('hub');
   const article=page==='hero'?ui.overview(c,s,id):page==='growth'?growth(c,s,id,this.section,this.amount):page==='skills'?abilities(c,s,id,this.selectedSkill):gear(c,s,id,this.slot,this.mode,this.free);
   const main=party.includes(id)?btn('Отряд','go:squad'):btn(s.equipment[id]?'В отряд':'Нужно оружие','go:join','secondary',!s.equipment[id]);
   set(name(c,id),ui.spotlight(c,s,id,page==='equipment'?!this.equipmentPortrait:this.real,page!=='hero',this.visible.length>1,page==='hero'?main:'')+
    '<div class="folio"><nav>'+tab('Обзор','hero')+tab('Развитие','growth')+tab('Навыки','skills')+tab('Экипировка','equipment')+'</nav><article>'+article+'</article></div>','');
  }
  const input=this.body.querySelector<HTMLInputElement>('#teach');
  if(input)input.oninput=()=>{
   const n=input.valueAsNumber,max=Number(input.max);
   const valid=Number.isInteger(n)&&n>=0&&n<=max;
   this.amount=valid?n:0;
   const train=this.body.querySelector<HTMLButtonElement>('[data-ui="teach"]')!;
   train.disabled=!valid||!n;train.textContent='Обучить'+(valid?' · '+n:'');
   this.body.querySelector<HTMLButtonElement>('[data-ui="amount:-1"]')!.disabled=n<=0;
   this.body.querySelector<HTMLButtonElement>('[data-ui="amount:1"]')!.disabled=n>=max;
   this.body.querySelector('#projection')!.innerHTML=teaching(c,s,id,n);
  };
  if(this.feedback||busy)this.foot.insertAdjacentHTML('afterbegin','<span role="status">'+(busy?'Сохраняем…':esc(this.feedback))+'</span>');
  this.body.inert=busy;this.foot.inert=busy&&!ctx.canClose;
  if(this.area()!==this.body)this.body.scrollTop=0;
  this.area().scrollTop=this.draft?0:this.positions.get(page)??0;
  const restore=Array.from(this.body.querySelectorAll<HTMLButtonElement>('[data-ui]')).find(el=>el.dataset.ui===focus);
  if(page==='wardrobe')this.syncLook();
  if(!busy)(this.draft?this.foot.querySelector('button'):restore??(page==='collection'?this.body.querySelector<HTMLElement>('.tile.selected'):this.previous))?.focus({preventScroll:true});
  return true;
 }
}
