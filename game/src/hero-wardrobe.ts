import {getDefinition,type Content,type Costume} from './content.js';
import {factoryOutfit,isFactoryHero} from './factory-content.js';
import type {SaveSnapshot as Save} from './progression.js';
import {btn,model} from './ui-controls.js';
import {UI_ART} from './ui-assets.js';
import {itemText} from './hero-values.js';

export const wearing=(save:Save,id:string)=>save.costumes?.[id]??'forest';
function card(save:Save,c:Content,id:string,look:Costume){
 const weapon=save.items[save.equipment[id]!];
 if(isFactoryHero(id)){
  const [name,label]=factoryOutfit(id,look);
  return {label,index:['prince','travel','forest','winter','mail','jade'].indexOf(name)};
 }
 if(id==='warden')return {label:'Основной',index:9};
 const bow=weapon&&getDefinition(c.weapons,weapon.definitionId).kind==='bow';
 return look==='scarlet'?{label:'Алый',index:7}:{label:'Лесной',index:bow||save.settings.directClips?6:8};
}
export function wardrobe(c:Content,s:Save,id:string,look:Costume){
 const h=getDefinition(c.heroes,id),current=wearing(s,id);
 const choices=h.costumes??['forest'],changed=current!==look;
 const tiles=choices.map(k=>{
  const {label,index}=card(s,c,id,k);
  const state=k===current?'✓ Надет':k===look?'Примерка':'Примерить';
  const picture='<i aria-hidden="true" style="background-image:url('+import.meta.env.BASE_URL+UI_ART.outfits+');background-position:'+index/9*100+'% center"></i>';
  return btn(picture+'<b>'+label+'</b><small>'+state+'</small>','look:'+k,'segment',choices.length===1,'aria-pressed="'+(k===look)+'"');
 }).join('');
 const body='<div class="dressing"><div class="scene">'+model(id,h.name,true,look)+'</div><article><div class="row clothes">'+tiles+
  '</div><p>'+(s.equipment[id]?itemText(s,s.equipment[id]).split(' · ').slice(0,2).join(' · '):'Без оружия')+'</p>'+
  '<small>Облик не меняет снаряжение и характеристики.</small></article></div>';
 const foot=btn(changed?'Отмена':'Назад','back')+btn('Повторить','retry-look','secondary',false,'hidden')+
  (changed?btn('Применить облик','apply-look','primary',true):'');
 return {body,foot};
}
export function readyLook(root:HTMLElement,look:Costume,id:string){
 const node=root.querySelector<HTMLElement>('.dressing .actor-preview');
 return node?.dataset.ready==='true'&&node.dataset.actorPreview===id&&node.dataset.outfit===look;
}
