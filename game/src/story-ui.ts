import {scenes} from './story.js';
import type {GameState} from './core.js';
import type {SaveSnapshot} from './progression.js';
const el=(id:string)=>document.getElementById(id)!;
export function nearScene(s:GameState){
 return s.phase==='world'?s.content.encounters.find(e=>e.regionId===s.regionId&&scenes[e.id]&&Math.hypot(s.player.x-e.x,s.player.y-e.y)<(e.oldEntry?168:137)):undefined;
}
export function storyPage(s:GameState,save:SaveSnapshot,topic:string){
 const e=nearScene(s),scene=e&&scenes[e.id],done=save.restoredIds;
 const panel=el('story-body');
 if(topic==='talk'&&scene&&e){
   el('story-title').textContent=scene.npc;
   panel.innerHTML=`<p>${done.includes(e.restorationId)?scene.after:scene.before}</p><details><summary>${scene.question}</summary><p>${scene.answer}</p></details>`;
 }
}
