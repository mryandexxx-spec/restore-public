import {symbols,type Sign} from './battle-status.js';
import {glyph} from './battle-display.js';

export function settingsMenu(root:HTMLElement){
 const back=root.querySelector<HTMLButtonElement>('#settings-back')!;
 const title=root.querySelector<HTMLElement>('#settings-title')!;
 const pages=Array.from(root.querySelectorAll<HTMLElement>('[data-page]'));
 const home='Настройки',about='Об игре',demo='Тестовые инструменты';
 let current=home;
 function show(page:string){
  const previous=current;current=page;
  for(const node of pages){node.hidden=node.dataset.page!==page;node.scrollTop=0}
  title.textContent=page;back.hidden=page===home;
  const from=root.querySelector<HTMLButtonElement>('[data-open="'+previous+'"]');
  (from?.getClientRects().length?from:page===home?root.querySelector<HTMLButtonElement>('#settings-close')!:back).focus({preventScroll:true});
 }
 root.addEventListener('click',event=>{
  const target=(event.target as Element).closest<HTMLButtonElement>('[data-open]');
  if(target?.dataset.open&&!target.disabled)show(target.dataset.open);
 });
 back.onclick=()=>show(current===demo?about:home);
 root.querySelector('#sign-key')!.innerHTML=(Object.keys(symbols) as Sign[]).map(id=>'<p><span class="seal">'+glyph({id})+symbols[id][0]+'</span> · '+symbols[id][1]+'</p>').join('');
 return {reset:()=>show(home),testing:()=>current===demo};
}
