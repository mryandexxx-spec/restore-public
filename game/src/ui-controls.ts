import type {Content} from './content.js';import type {SaveAction,SaveSnapshot} from './progression.js';
export const escapeUI = (value: unknown) => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export const btn = (label: string, action: string, cls = 'secondary', disabled = false, extra = '') => `<button class="${cls}" data-ui="${action}" ${disabled?'disabled':''} ${extra}>${label}</button>`;
export const model=(id:string,name:string,detail=false,look?:'forest'|'scarlet')=>`<span class="actor-preview${detail?' master':''}" data-actor-preview="${id}" ${look?'data-look="'+look+'"':''} ${detail?'data-animate="true"':''} role="img" aria-label="${escapeUI(name)} · игровой облик"><canvas width="0" height="0" aria-hidden="true"></canvas><span class="preview-status">Загрузка…</span></span>`;
export interface CollectionContext { save: SaveSnapshot; content: Content; busy: boolean; canClose: boolean; factoryMode: boolean }
export interface CollectionHost { act(action: SaveAction): void; active(hero: string): void; close(): void; returnToCaller():void; changed(): void }
