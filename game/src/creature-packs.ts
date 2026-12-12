import { bestiaryData } from './bestiary-data.js';
import type Phaser from 'phaser';
import { creatureData } from './creature-data.js';

export interface ReferenceImage {key:string;file:string;width:number;height:number;sha256?:string;bytes?:number}
/** Explicit prepare/commit/cancel/release. A failed candidate leaves old art live. */
export class CreaturePacks {
  private resident = new Map<string,{asset:ReferenceImage;image:HTMLImageElement}>();
  private controller:AbortController|null=null;
  private epoch=0;
  private peak=0;
  private disposed=false;
  private evictions=0;
  private pending:Promise<void>=Promise.resolve();
  constructor(private scene:Phaser.Scene,private base:string){}
  cancel():void {this.epoch++;this.controller?.abort();this.controller=null;}
  async prepare(assets:ReferenceImage[]):Promise<()=>void>{
    this.cancel();if(this.disposed)throw Error('Образец закрыт');
    const previous=this.pending;let completed!:()=>void;this.pending=new Promise<void>(resolve=>{completed=resolve;});
    const generation=this.epoch,controller=new AbortController();this.controller=controller;
    const added:string[]=[];const abort=()=>{throw new DOMException('Загрузка отменена','AbortError');};
    const timer=setTimeout(()=>controller.abort(),15000);
    try{
      await previous;
      if(controller.signal.aborted||generation!==this.epoch)abort();
      // Sequential decode bounds temporary CPU/GPU overlap; only one candidate.
      for(const asset of assets){
        if(this.resident.has(asset.key))continue;
        const response=await fetch(this.base+asset.file,{signal:controller.signal});
        if(!response.ok)throw Error('Набор недоступен. Подключитесь к сети и повторите.');
        const buffer=await response.arrayBuffer();
        if(asset.bytes!==undefined&&buffer.byteLength!==asset.bytes)throw Error('Размер набора не совпал');
        if(asset.sha256){
          const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))].map(x=>x.toString(16).padStart(2,'0')).join('');
          if(hash!==asset.sha256)throw Error('Проверка набора не пройдена');
        }
        if(controller.signal.aborted||generation!==this.epoch)abort();
        const image=new Image(),url=URL.createObjectURL(new Blob([buffer],{type:'image/webp'}));
        const onAbort=()=>image.removeAttribute('src');controller.signal.addEventListener('abort',onAbort,{once:true});
        try{
          image.src=url;await image.decode();
          if(controller.signal.aborted||generation!==this.epoch)abort();
          if(image.width!==asset.width||image.height!==asset.height)throw Error('Размер изображения не совпал');
          if(asset.width*asset.height*4>8*1024*1024)throw Error('Превышен бюджет изображения');
          if(this.scene.textures.exists(asset.key))throw Error('Конфликт набора');
          this.scene.textures.addImage(asset.key,image);this.resident.set(asset.key,{asset,image});added.push(asset.key);
          for(const f of creatureData.frames.filter(f=>f.key===asset.key))this.scene.textures.get(asset.key).add(String(f.id),0,f.x,f.y,256,256);
          const model=Object.values(bestiaryData).find(m=>m.asset.key===asset.key);
          const columns=asset.width/256;
          model?.masks.forEach((_,i)=>this.scene.textures.get(asset.key).add(String(i),0,(i%columns)*256,Math.floor(i/columns)*256,256,256));
          this.peak=Math.max(this.peak,this.diagnostics().estimatedRgbaBytes);
          if(this.diagnostics().estimatedRgbaBytes>48*1024*1024)throw Error('Превышен бюджет перехода');
        }finally{URL.revokeObjectURL(url);controller.signal.removeEventListener('abort',onAbort);}
      }
      if(controller.signal.aborted||generation!==this.epoch)abort();
      return ()=>{if(generation!==this.epoch||this.disposed)throw Error('Устаревший набор');this.retain(new Set(assets.map(a=>a.key)));};
    }catch(error){for(const key of added)this.remove(key);throw error;}
    finally{clearTimeout(timer);if(this.controller===controller)this.controller=null;completed();}
  }
  private remove(key:string):void {const item=this.resident.get(key);if(!item)return;this.scene.textures.remove(key);item.image.removeAttribute('src');this.resident.delete(key);this.evictions++;}
  private retain(keys:Set<string>):void {for(const key of this.resident.keys())if(!keys.has(key))this.remove(key);}
  release():void {this.cancel();this.retain(new Set());}
  destroy():void {this.disposed=true;this.release();}
  diagnostics(){return {resident:[...this.resident.keys()].sort(),loading:!!this.controller,evictions:this.evictions,
    estimatedRgbaBytes:[...this.resident.values()].reduce((s,x)=>s+x.asset.width*x.asset.height*4,0),peakEstimatedRgbaBytes:this.peak};}
}
