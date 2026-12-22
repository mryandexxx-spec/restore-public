import { ACTOR_TEXTURE_ASSETS, BODY_ART, WEAPON_ART, bodyForActor, weaponAngle } from './actor-assets.js';
import { directAssets, directClips, heldBowFrames } from './direct-art.js';
import { factoryCatalog } from './factory-catalog.js';
import { factoryFrames } from './factory-frames.js';
import { factoryItems, factoryOutfit, isFactoryHero } from './factory-content.js';
import { getDefinition, type Content } from './content.js';
import type { SaveSnapshot } from './progression.js';

type Rect = readonly [number, number, number, number];
interface Layer { file: string; rect: Rect; x: number; y: number; scale: number; angle: number }
const previewFiles = new Map([...ACTOR_TEXTURE_ASSETS, ...directAssets, ...factoryCatalog].map(a => [a.key, a.file]));
const sourceFile = (key: string) => {
  const asset = previewFiles.get(key);
  if (!asset) throw new Error('Unknown preview source: ' + key);
  return asset;
};

// Reuse the game's source crops, foot/hand anchors, outfit map and equipped item.
// These are display projections; preview clocks never advance the simulation.
function layers(save: SaveSnapshot, content: Content, hero: string, tick = 0): Layer[] {
  const outfit = save.costumes?.[hero] ?? 'forest';
  const weapon = save.equipment[hero] ? getDefinition(content.weapons, save.items[save.equipment[hero]!]!.definitionId) : undefined;
  const layer = (file: string, rect: Rect, x: number, y: number, scale = 1, angle = 0): Layer => ({file, rect, x, y, scale, angle});
  if (isFactoryHero(hero)) {
    const body = 'factory-' + hero + '-' + factoryOutfit(hero, outfit)[0];
    const keys=weapon?[body,'factory-'+hero+'-'+factoryItems[weapon.id]!.layer]:[body];
    return keys.map(key => {
      const frames = factoryFrames[key]!.idle!, [x,y,w,h,fx,fy] = frames[tick % frames.length]!;
      return layer(sourceFile(key), [x!,y!,w!,h!], -fx!, -fy!);
    });
  }
  if (weapon?.kind==='mirror') throw Error('Mirror requires the registered factory actor');
  const direct = !!getDefinition(content.heroes, hero).costumes && (save.settings.directClips || new URLSearchParams(location.search).get('combat') === 'direct' || weapon?.kind === 'bow' || outfit === 'scarlet');
  let body: Layer, hand: Layer, hx: number, hy: number, bodyScale: number;
  if (direct) {
    const clip = directClips[`${outfit}-base`], frame = clip.frames[0]!;
    const [x,y,w,h] = frame.rect, [fx,fy] = frame.foot, [handX,handY] = frame.hand;
    bodyScale = 116 / clip.bodyHeight;
    body = layer(sourceFile(clip.texture), frame.rect, -fx * bodyScale, -fy * bodyScale, bodyScale);
    hx = (handX-fx)*bodyScale; hy = (handY-fy)*bodyScale;
    const cx=Math.round(x+handX-13), cy=Math.round(y+handY-13), cw=26, ch=26;
    hand = layer(body.file, [cx,cy,cw,ch], hx-cw/2*bodyScale, hy-ch/2*bodyScale, bodyScale);
  } else {
    const art = bodyForActor(hero), frame = art.frames.idle, r = frame.rect, crop = frame.handRect;
    bodyScale = art.scale;
    body = layer(sourceFile(art.texture), [r.x,r.y,r.width,r.height], (frame.trim.x-frame.foot.x)*bodyScale, (frame.trim.y-frame.foot.y)*bodyScale, bodyScale);
    hx = (frame.hand.x-frame.foot.x)*bodyScale; hy = (frame.hand.y-frame.foot.y)*bodyScale;
    hand = layer(body.file, [crop.x,crop.y,crop.width,crop.height], (crop.x-(r.x-frame.trim.x)-frame.foot.x)*bodyScale, (crop.y-(r.y-frame.trim.y)-frame.foot.y)*bodyScale, bodyScale);
  }
  if(!weapon)return [body];
  let held: Layer;
  if (weapon.kind === 'bow') {
    const i = weapon.appearance === 'composite' ? 1 : 0, bow = heldBowFrames[i];
    held = layer(sourceFile('direct-held-bows'), bow.rect, -bow.grip[0]*.42, -bow.grip[1]*.42, .42, -.08);
  } else {
    const art = WEAPON_ART[weapon.kind], r = art.rect, scale = direct ? art.scale : art.scale * bodyScale / BODY_ART.guardian.scale;
    held = layer(sourceFile(art.texture), [r.x,r.y,r.width,r.height], (art.trim.x-art.grip.x)*scale, (art.trim.y-art.grip.y)*scale, scale, weaponAngle('idle', weapon.kind));
  }
  // Weapon rotates about the same authored hand anchor as the live actor.
  const c = Math.cos(held.angle), s = Math.sin(held.angle), x = held.x, y = held.y;
  held.x = hx+x*c-y*s; held.y = hy+x*s+y*c;
  return [body, held, hand];
}

function bounds(list: Layer[]): [number,number,number,number] {
  const points = list.flatMap(l => [[0,0],[l.rect[2]*l.scale,0],[0,l.rect[3]*l.scale],[l.rect[2]*l.scale,l.rect[3]*l.scale]].map(([x,y]) => [l.x+x!*Math.cos(l.angle)-y!*Math.sin(l.angle), l.y+x!*Math.sin(l.angle)+y!*Math.cos(l.angle)]));
  return [Math.min(...points.map(p=>p[0]!)), Math.min(...points.map(p=>p[1]!)), Math.max(...points.map(p=>p[0]!)), Math.max(...points.map(p=>p[1]!))];
}

/** Visible previews only: one decode job, temporary bitmaps, no Phaser textures.
 * Static cards retain just their small canvas; the single detail animates idle.
 * Reuse visible, unchanged figures across ACKs and selection redraws.
 * Scroll-out, close, outfit/item and visibility changes release resources.
 */
export class ActorPreviews {
  private observer: IntersectionObserver | null = null;
  private jobs = new Map<HTMLElement, AbortController>();
  private pending: Promise<void> = Promise.resolve();
  private release(node: HTMLElement): void {
    this.jobs.get(node)?.abort();
    this.jobs.delete(node);
    const canvas = node.querySelector('canvas')!;
    canvas.width = canvas.height = 0;
    delete node.dataset.ready;
    node.dispatchEvent(new Event('actor-ready',{bubbles:true}));
  }
  clear(): void {
    this.observer?.disconnect();
    this.observer = null;
    for (const node of this.jobs.keys()) this.release(node);
  }
  mount(root: HTMLElement, save: SaveSnapshot, content: Content): void {
    this.observer?.disconnect();
    const observer = new IntersectionObserver(entries => {
      if (observer !== this.observer) return;
      for (const entry of entries) {
        const node = entry.target as HTMLElement;
        if (!entry.isIntersecting) { this.release(node); continue; }
        if (this.jobs.has(node)) continue;
        const control = new AbortController(); this.jobs.set(node, control);
        this.pending = this.pending.catch(()=>{}).then(async()=>{
          if(control.signal.aborted)return;
          const look=node.dataset.look,hero=node.dataset.actorPreview!;
          const view=look==='forest'||look==='scarlet'?{...save,costumes:{...save.costumes,[hero]:look}} as SaveSnapshot:save;
          await this.draw(node,view,content,control.signal);
          if(!control.signal.aborted)node.dispatchEvent(new Event('actor-ready',{bubbles:true}));
        });
      }
    }, {root, threshold: .01});
    this.observer = observer;
    const unused = new Set(this.jobs.keys());
    for (const node of root.querySelectorAll<HTMLElement>('[data-actor-preview]')) {
      const id = node.dataset.actorPreview!, item = save.equipment[id]!;
      const key = JSON.stringify([id, item, save.items[item]?.definitionId, save.costumes?.[id], save.settings.directClips, node.dataset.animate,node.dataset.look]);
      const reuse = [...unused].find(old => old.dataset.previewKey === key && old.dataset.ready !== 'error');
      if (reuse) {
        unused.delete(reuse);
        node.replaceWith(reuse);
      } else node.dataset.previewKey = key;
      observer.observe(reuse ?? node);
      if(reuse)reuse.dispatchEvent(new Event('actor-ready',{bubbles:true}));
    }
    for (const node of unused) this.release(node);
  }
  private async draw(node: HTMLElement, save: SaveSnapshot, content: Content, signal: AbortSignal): Promise<void> {
    const images = new Map<string,ImageBitmap>(), hero = node.dataset.actorPreview!;
    const status = node.querySelector<HTMLElement>('.preview-status')!, canvas = node.querySelector('canvas')!;
    const release = () => { for(const bitmap of images.values())bitmap.close(); images.clear(); };
    signal.addEventListener('abort',release,{once:true});
    try {
      status.hidden=false; status.textContent='Загрузка…';
      // A squad slot and the same visible candidate share a completed static
      // rendering. Keep no separate bitmap cache after either card scrolls out.
      const duplicate = [...this.jobs.keys()].find(other => other !== node &&
        other.dataset.previewKey === node.dataset.previewKey && other.dataset.ready === 'true');
      if (duplicate && !node.dataset.animate) {
        canvas.width = 240; canvas.height = 280;
        canvas.getContext('2d')!.drawImage(duplicate.querySelector('canvas')!, 0, 0);
        node.dataset.frame = '0'; node.dataset.ready = 'true'; status.hidden = true;
        node.dataset.outfit = save.costumes?.[hero] ?? 'forest';
        node.dataset.item = save.equipment[hero]??'';
        return;
      }
      const first = layers(save,content,hero);
      for (const file of new Set(first.map(l=>l.file))) {
        const url=import.meta.env.BASE_URL+file;
        // A missing offline optional image is a local preview state. Do not
        // ask the worker to fetch a known miss or open a second cache.
        if(!navigator.onLine&&file.startsWith('actors/factory-')){
          const cached=await caches.match(url,{cacheName:'restore-game-v1-factory-packs'});
          if(signal.aborted)return;
          if(!cached?.ok)throw Error('optional appearance is not cached');
        }
        const response=await fetch(url,{signal,headers:{'X-Restore-Preview':'1'}});
        if(!response.ok)throw Error('preview unavailable');
        const bitmap=await createImageBitmap(await response.blob());
        if(signal.aborted){bitmap.close();return;} images.set(file,bitmap);
      }
      canvas.width=240;canvas.height=280;
      const ctx=canvas.getContext('2d')!;
      const animate=node.dataset.animate==='true'&&isFactoryHero(hero)&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
      // Authored idle previews use the same 30-tick cycle as the original bounds pass.
      const frames = animate ? Array.from({length: 30}, (_, tick) => layers(save, content, hero, tick)) : [first];
      const [x,y,right,bottom]=bounds(frames.flat()), scale=Math.min(208/(right-x),248/(bottom-y));
      const paint=(tick:number)=>{
        ctx.clearRect(0,0,240,280);ctx.save();
        ctx.translate(120-(x+right)/2*scale,264-bottom*scale);ctx.scale(scale,scale);
        for(const l of frames[tick % frames.length]!) {
          ctx.save();ctx.translate(l.x,l.y);ctx.rotate(l.angle);
          ctx.drawImage(images.get(l.file)!,...l.rect,0,0,l.rect[2]*l.scale,l.rect[3]*l.scale);ctx.restore();
        }
        ctx.restore();node.dataset.frame=String(tick);
      };
      paint(0);status.hidden=true;node.dataset.ready='true';
      node.dataset.outfit=save.costumes?.[hero]??'forest';node.dataset.item=save.equipment[hero]??'';
      if(animate){
        // Let subsequent static cards finish; only the hero detail owns a timer.
        let tick=0;
        const timer=window.setInterval(()=>{if(!signal.aborted&&!document.hidden)paint(++tick);},40);
        signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
      } else release();
    } catch (e) {
      if(!signal.aborted){status.textContent=navigator.onLine?'Не удалось показать облик. Откройте героя снова.':'Облик недоступен без сети';node.dataset.ready='error';}
      release();
    } finally { if(signal.aborted)release(); }
  }
}
