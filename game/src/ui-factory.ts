import {escapeUI,btn,model,type CollectionContext,type CollectionHost} from './ui-controls.js';
export {escapeUI} from './ui-controls.js';
import {HeroHub} from './hero-hub.js';
import {heroMaxHp} from './stats.js';
import {rolesText,teamText} from './battle-display.js';
import { UI_ART } from './ui-assets.js';
import { COMBAT_KIT, getDefinition, type Content } from './content.js';
import { factoryOutfit, isFactoryHero } from './factory-content.js';
import type { SaveAction, SaveSnapshot } from './progression.js';
import { ActorPreviews } from './ui-actors.js';
import { ownedDamageScale } from './core.js';
import { itemProfile, skillCard, squadChange } from './party.js';

const referenceInfo:Record<string,{passive:string;skills:string[]}>= {
  dobrynya:{passive:'Выдержка · после парирования усиливает следующую попавшую автоатаку',skills:['Снижает один удар. Вблизи отвечает и накладывает Метку.','Выпад расходует Метку и усиливает удар.','Три удара. Последний превращает Скованность в уязвимость.']},
  vasilisa:{passive:'Премудрость · поглощение оберегом усиливает следующий попавший автоснаряд',skills:['Каждый живой союзник получает свой оберег.','Снаряд накладывает Метку при попадании.','Волна чар усиливает следующую попавшую автоатаку каждого героя.']},
  vanguard:{passive:'Стойкость · снижает входящий урон активному герою',skills:['Тяжёлый удар по сектору. Скованность превращается в Раскол: временную уязвимость.','Временный личный щит. Не лечит и не передаётся при смене.','Круговой удар. Отбрасывает обычных врагов.']},
  ivan:{passive:'Ускользающая стрела · после уклонения от реальной угрозы усиливает следующую автоатаку',skills:['Две стрелы накладывают Метку при попадании.','Сильная стрела расходует Метку для усиленного попадания.','Веер стрел. Урон и попадания зависят от траектории.']},
  yaga:{passive:'Хозяйка леса · усиливает собственные атаки по замедленным целям',skills:['Два снаряда накладывают Скованность: временное замедление.','Зона периодического урона. Можно направить удержанием и перетаскиванием; сохраняется после смены.','Зональный урон и краткий контроль обычных врагов.']}
};

// Presentation only. The host owns validation, preflight, transactions and ACK.

export const artURL = (key: keyof typeof UI_ART) => import.meta.env.BASE_URL + UI_ART[key];
const marks = new Set(['wave','ward','bulwark','charms','circlecharm','vortex','doublearrow']);
export const icon = (name: string, cls = 'ico') => `<svg class="${cls}" aria-hidden="true"><use href="${artURL('symbols')}#${marks.has(name) ? 'r5-' : ''}${name}"/></svg>`;
const portraitKey = (id: string, detail: boolean) => ((detail && ['vanguard','ivan','yaga'].includes(id) ? 'detail-' : 'portrait-') + id) as keyof typeof UI_ART;
export const portrait = (id: string, name: string, detail = false) => `<img class="roster-portrait${detail ? ' master' : ''}" src="${artURL(portraitKey(id, detail))}" alt="Портрет героя «${escapeUI(name)}»" decoding="async" draggable="false">`;
export const skillIcons: Record<string, string[]> = {dobrynya:['ward','slash','crush'],vasilisa:['bulwark','charms','vortex'],vanguard:['wave','ward','bulwark'],ranger:['farshot','breath','volley'],warden:['crush','earth','awaken'],ivan:['doublearrow','breath','volley'],yaga:['charms','circlecharm','vortex']};
export const skillLabels: Record<string,string[]> = {dobrynya:['Парирование','Выпад','Натиск'],vasilisa:['Оберег','Узор','Пир чудес'],vanguard:['Волна','Защита','Рубеж'],ranger:['Всплеск','Дыхание','Залп'],warden:['Удар','Земля','Пробужд.'],yaga:['Две чары','Круг','Вихрь']};
export function installUIFactory(): void {
  const root = document.documentElement;
  for (const key of ['r5-title','r5-action','r5-woven','r5-paper','r5-shield','r5-seal','r5-page','r4-hero-arch'] as const) root.style.setProperty('--'+key, `url("${artURL(key)}")`);
  document.querySelector('.topbar')!.insertAdjacentHTML('afterbegin',icon('bird','header-orn')+icon('bird','header-orn right'));
  document.querySelector('.supplies > span')!.innerHTML = icon('sack');
  document.getElementById('settings-open')!.innerHTML = icon('menu');
  (document.getElementById('scout-portrait') as HTMLImageElement).src=artURL('sentinel');
  document.getElementById('thumb')!.innerHTML = icon('rosette');
  for (const id of ['ability1','ability2','ultimate']) document.getElementById(id)!.insertAdjacentHTML('afterbegin',icon('wave')+'<i class="recovery" aria-hidden="true"></i>');
  document.getElementById('dodge')!.insertAdjacentHTML('afterbegin',icon('dodge'));
  const toggle = document.getElementById('objective-toggle')!, detail = document.getElementById('objective-detail')!, journey = document.getElementById('journey')!;
  const expand = (expanded: boolean) => { toggle.setAttribute('aria-expanded', String(expanded)); detail.hidden = !expanded; journey.classList.toggle('is-collapsed', !expanded); toggle.innerHTML = (expanded ? 'Свернуть цель' : 'Цель') + '<span aria-hidden="true">' + (expanded ? '⌃' : '⌄') + '</span>'; };
  try { expand(localStorage.getItem('restore-ui-objective-expanded') === 'true'); } catch { expand(false); }
  toggle.addEventListener('click', () => { const expanded = toggle.getAttribute('aria-expanded') !== 'true'; expand(expanded); try { localStorage.setItem('restore-ui-objective-expanded', String(expanded)); } catch { /* UI preference is optional; gameplay storage keeps its own contract. */ } });
}

export type CollectionScreen = 'collection'|'squad'|'hero'|'equipment';


export class CollectionUI {
  screen: CollectionScreen = 'collection';
  private hero = ''; private slot = 0; private pick = ''; private all = false; private from: CollectionScreen = 'collection';
  private signature = ''; private context: CollectionContext | null = null;
  private hub:HeroHub;
  ack(op:SaveAction){this.hub.ack(op);this.signature=''}
  private previews = new ActorPreviews();
  setVisible(visible: boolean): void { if (!visible) { this.previews.clear();this.hub.invalidate(); this.signature=''; } }
  constructor(private body: HTMLElement, private footer: HTMLElement, private title: HTMLElement, private host: CollectionHost) {
    this.hub=new HeroHub(body,footer,title,host);
    window.addEventListener('pagehide',()=>this.setVisible(false));
    const click = (event: Event) => {const target = (event.target as Element).closest<HTMLButtonElement>('[data-ui]');if(target&&!target.disabled)this.handle(target.dataset.ui!);};
    title.closest('.bookhead')!.addEventListener('hub-refresh',()=>{this.signature='';this.host.changed()});
    footer.addEventListener('hub-back',()=>this.handle('back'));
    body.addEventListener('click',click);footer.addEventListener('click',click);
    body.addEventListener('change',event=>{const target=event.target as HTMLSelectElement;if(target.dataset.costume&&this.context&&!this.context.save.growth&&!this.context.busy)this.host.act({type:'costume',heroId:target.dataset.costume,costume:target.value as 'forest'|'scarlet'});});
  }
  open(screen: CollectionScreen|'claims',id=''): void {this.hub.open(screen,id);this.screen=screen==='claims'?'collection':screen;this.pick='';this.signature='';}
  private go(screen: CollectionScreen): void {this.open(screen);this.body.scrollTop=0;this.host.changed();requestAnimationFrame(()=>this.body.querySelector<HTMLElement>('button,select')?.focus({preventScroll:true}));}
  render(context: CollectionContext): void {
    this.context=context;const {save:s,content:c,busy}=context;
    if(!this.hero||!s.heroes[this.hero])this.hero=s.checkpoint.activeHeroId;
    const signature=JSON.stringify([s.revision,busy,this.screen,this.hero,this.slot,this.pick,this.all]);
    if(signature===this.signature)return;this.signature=signature;
    const scroll=this.body.scrollTop, focus=(document.activeElement as HTMLElement)?.dataset.ui;
    const heroes=c.heroes.filter(h=>s.heroes[h.id]), squad=s.checkpoint.squadIds, active=s.checkpoint.activeHeroId;
    const h=getDefinition(c.heroes,this.hero), current=s.equipment[this.hero]!, names={mirror:'Зеркальце',blade:'Клинок',staff:'Посох',bow:'Лук'};
    const weapon=(itemId:string)=>itemProfile(c,s,itemId).weapon;
    const owner=(itemId:string)=>itemProfile(c,s,itemId).owner?.id;
    const compatible=(itemId:string)=>h.weaponKinds.includes(weapon(itemId).kind);
    const footer=(content:string)=>{this.footer.innerHTML=content;};

    const party=()=>{
      this.title.textContent='Походная дружина';
      const capacity = c.combat.defaultSquadSize;
      this.slot = Math.min(this.slot, squad.length, capacity - 1);
      const selected = squad[this.slot], full = squad.length === capacity;
      const place = selected ? escapeUI(getDefinition(c.heroes, selected).name) : '';
      const destination = selected ? 'Замена · ' + place : 'Добавить';
      const referenceRegion=c.encounters.some(e=>e.regionId===s.checkpoint.regionId&&e.tacticalRules==='reference-v1');
      const candidates = heroes.map(hero => {
        const member = squad.includes(hero.id), name = escapeUI(hero.name);
        const label = member ? 'Убрать' : full ? destination : 'Взять в отряд';
        const disabled = busy || (member ? squad.length === 1 : !s.equipment[hero.id]);
        const info=[rolesText[hero.id],hero.weaponKinds.map(k=>names[k]).join(' / '),referenceRegion&&teamText[hero.id]].filter(Boolean).join(' · ');
        return `<div class="candidate roster-card" data-hero="${hero.id}">${btn(
          (s.equipment[hero.id]?model(hero.id,hero.name):'Без оружия')+`<b>${name}</b>`, 'assign:'+hero.id,'candidate-pick',disabled||member,
          `aria-label="${name} · ${member?'В отряде':destination}"`)}<small class="team-role">${escapeUI(info)}</small>${btn(
          label,'member:'+hero.id,'quiet',disabled, member ? `title="Убрать из отряда · ${name}"` : '')}${s.growth?btn('Подробнее','detail:'+hero.id,'quiet'):''}</div>`;
      }).join('');
      this.body.innerHTML=`<div class="exp-split"><section><h3>Состав · ${squad.length}/${c.combat.defaultSquadSize}</h3><p class="sectionlead">Выберите место и коснитесь героя из резерва. ${s.growth?'Проверьте замену и подтвердите.':'Изменение сохранится сразу.'}</p><div class="slots">${Array.from({length:c.combat.defaultSquadSize},(_,j)=>{const id=squad[j],hero=id?getDefinition(c.heroes,id):null;return `<div class="slotbox">${btn(hero?model(id!,hero.name)+`<b>${escapeUI(hero.name)}</b><small>${id===active?'Ведущий':'В отряде'}</small>`:'<span class="empty-slot">+</span><b>Добавить</b>','slot:'+j,'slotpick'+(this.slot===j?' selected':''),busy||j>squad.length,`aria-pressed="${this.slot===j}"`)}${id?btn('Вести','active:'+id,'slot-action',busy||active===id)+btn('Убрать','remove:'+id,'slot-action',busy||squad.length===1):''}</div>`;}).join('')}</div><p class="tiny">Последнего участника нельзя убрать.</p></section><section><h3>${selected?'Смена · '+place:'Свободное место'}</h3><div class="candidategrid">${candidates}</div></section></div>`;
      footer(btn('Коллекция','go:collection')+btn('Готово','close','primary',!context.canClose));
    };
    if(s.growth){
      if(this.hub.render(context))this.previews.mount(this.body,s,c);
      return;
    }
    if(this.screen==='collection') {
      this.title.textContent='Герои сказания';
      this.body.innerHTML=`<p class="sectionlead">Коллекция · ${heroes.length} героев. Выберите героя, чтобы увидеть умения, облик и оружие.</p><div class="gallery" id="roster">${heroes.map(hero=>btn(model(hero.id,hero.name)+`<strong>${escapeUI(hero.name)}</strong><small>Ур. ${s.heroes[hero.id]!.level} · ${active===hero.id?'Ведущий':squad.includes(hero.id)?'В отряде':'В резерве'}</small>`,'detail:'+hero.id,'gallerycard roster-card'+(active===hero.id?' is-active':''),busy,`data-hero="${hero.id}" aria-label="Открыть героя ${escapeUI(hero.name)}"`)).join('')}</div>`;
      footer(btn('В отряд','go:squad')+btn('Вернуться','close','primary',!context.canClose));
    } else if(this.screen==='squad') {
      party();
    } else if(this.screen==='hero') {
      this.title.textContent=h.name;
      const look=s.costumes?.[h.id]??'forest',w=weapon(current),level=s.heroes[h.id]!.level;
      const tactical = c.encounters.some(e=>e.regionId===s.checkpoint.regionId&&e.tacticalRules==='reference-v1');
      const reference = tactical ? referenceInfo[h.id] : undefined;
      const region = getDefinition(c.regions,s.checkpoint.regionId);
      const scale = ownedDamageScale(c,s,h.id);
      const skills = (['ability1','ability2','ultimate'] as const).map((key,j)=>{
        const card = skillCard(h,w,key,tactical,scale);
        const effect = reference?.skills[j];
        return `<div class="skillline">${icon(skillIcons[h.id]![j]!)}<div><b>${escapeUI(card.name)}</b><small>${escapeUI(card.details)}${effect?'<br>'+escapeUI(effect):''}</small></div></div>`;
      }).join('');
      this.body.innerHTML=`<div class="exp-split hero-detail"><section><div class="hero-display">${model(h.id,h.name,true)}<div class="hero-attributes"><span>Уровень <b>${level}</b></span><span>Здоровье <b>${heroMaxHp(c,s,h.id)}</b></span><span>Особенность <b>${escapeUI(reference?.passive??h.passive.name)}</b></span></div></div><div class="equip-summary">${icon(w.kind==='staff'||w.kind==='mirror'?'magic':w.kind==='bow'?'bow':'slash')}<div><b>${escapeUI(w.name)}</b><small>Ур. ${s.items[current]!.level} · дальность ${w.range}</small></div></div></section><section><h3>Умения · ${escapeUI(region.name)}</h3>${c.configId==='restore-hero-lab'?'<p class="tiny">Испытание героев</p>':''}<div class="skill-list">${skills}</div><h3>Облик</h3>${h.costumes?.length?`<label class="field-label" for="costume-${h.id}">Костюм</label><select id="costume-${h.id}" data-costume="${h.id}" ${busy?'disabled':''}>${h.costumes.map(costume=>`<option value="${costume}" ${look===costume?'selected':''}>${isFactoryHero(h.id)?factoryOutfit(h.id,costume)[1]:costume==='forest'?'Лесной костюм':'Алый костюм'}</option>`).join('')}</select><p class="tiny">Выбранный костюм и снаряжённое оружие показаны на герое.</p>`:'<p class="tiny">Других костюмов пока нет.</p>'}<div class="hero-stat">Совместимое оружие <b>${h.weaponKinds.map(k=>names[k]).join(' · ')}</b></div></section></div>`;
      footer(btn('Назад','go:'+this.from)+btn('Экипировка','go:equipment','primary',busy));
    } else {
      this.title.textContent='Оружейная · '+h.name;
      const p=this.pick&&s.items[this.pick]?this.pick:current,w=weapon(p),o=owner(p),kit=!context.factoryMode&&COMBAT_KIT.some(id=>!s.items['probe-'+id]);
      this.body.innerHTML=`<div class="exp-split equip-detail"><section><div class="equip-summary">${icon(w.kind==='staff'||w.kind==='mirror'?'magic':w.kind==='bow'?'bow':'slash')}<div><b>${escapeUI(w.name)}</b><small>Ур. ${s.items[p]!.level} · дальность ${w.range}</small></div></div><div class="choiceblock"><h3>${p===current?'Снаряжено сейчас':!compatible(p)?'Не подходит герою':o?'У другого героя':'Готово к замене'}</h3><p>${o&&o!==h.id?'Владелец: '+escapeUI(getDefinition(c.heroes,o).name):'Прежний экземпляр освободится после подтверждения.'}</p><p>Дальность: ${weapon(current).range} → ${w.range}</p></div><p class="tiny">Один экземпляр — один владелец. Улучшение оружия доступно в восстановленной мастерской.</p></section><section>${kit?btn('Взять луки и огненный посох','kit','secondary',busy,'id="receive-combat-kit"'):''}<div class="equipment-tabs">${btn('Подходит','filter:0','secondary',busy,`aria-pressed="${!this.all}"`)}${btn('Все предметы','filter:1','secondary',busy,`aria-pressed="${this.all}"`)}</div><div class="inventory">${Object.keys(s.items).filter(id=>this.all||compatible(id)).map(itemId=>{const def=weapon(itemId),own=owner(itemId);return btn(`${icon(def.kind==='staff'||def.kind==='mirror'?'magic':def.kind==='bow'?'bow':'slash')}<div><b>${escapeUI(def.name)}</b><small>Ур. ${s.items[itemId]!.level} · ${!compatible(itemId)?'Не подходит':own?escapeUI(getDefinition(c.heroes,own).name):'Свободно'}</small></div>`,'pick:'+itemId,'itemcard'+(itemId===p?' selected':'')+(itemId===current?' current':''),busy||!compatible(itemId)||!!own&&own!==h.id,`data-item="${itemId}" aria-pressed="${itemId===p}"`);}).join('')}</div></section></div>`;
      footer(btn('Отмена','go:hero','secondary',busy)+btn('Экипировать','confirm','primary',busy||p===current||!compatible(p)||!!o,'id="equip-confirm"'));
    }
    this.previews.mount(this.body, s, c);
    this.body.scrollTop=scroll;
    if(focus) Array.from(this.body.querySelectorAll<HTMLElement>('[data-ui]')).find(el=>el.dataset.ui===focus)?.focus({preventScroll:true});
  }
  private handle(action: string): void {
    const ctx=this.context;if(!ctx)return;const s=ctx.save,[verb,value]=action.split(':');
    if(verb==='close'){if(ctx.canClose)this.host.close();return;}
    if(ctx.busy)return;
    if(s.growth){this.signature='';this.hub.invalidate();if(this.hub.handle(ctx,action))return;}
    if(verb==='go'){this.go(value as CollectionScreen);return;}
    if(verb==='detail'){this.from=this.screen;this.hero=value!;this.go('hero');return;}
    if(verb==='slot'){this.slot=Number(value);this.signature='';this.host.changed();return;}
    if(verb==='pick'){this.pick=value!;this.signature='';this.host.changed();return;}
    if(verb==='filter'){this.all=value==='1';this.signature='';this.host.changed();return;}
    if(verb==='active'){this.host.active(value!);return;}
    if(verb==='kit'){this.host.act({type:'receive-combat-kit'});return;}
    if(verb==='confirm'){if(this.pick)this.host.act({type:'equip',heroId:this.hero,itemId:this.pick});return;}
    if (value && (verb === 'remove' || verb === 'member' || verb === 'assign')) {
      const change = squadChange(s, ctx.content.combat.defaultSquadSize, this.slot, verb, value);
      if (change) this.host.act(change);
    }
  }
}

// Modal focus containment and caller restoration, without replacing held controls.
export function syncDialogFocus(): void {
  const covers=Array.from(document.querySelectorAll<HTMLElement>('.cover')).filter(el=>!el.hidden);
  const cover=covers.at(-1), active=document.activeElement as HTMLElement|null;
  for(const node of document.querySelectorAll<HTMLElement>('#app > :not(.cover)'))node.inert=!!cover;
  for(const node of document.querySelectorAll<HTMLElement>('.cover'))node.inert=!!cover&&node!==cover;
  if(cover&&!cover.contains(active))Array.from(cover.querySelectorAll<HTMLElement>('button:not(:disabled),select:not(:disabled),[tabindex]')).find(el=>el.getClientRects().length&&!el.closest('[inert]'))?.focus({preventScroll:true});
}
