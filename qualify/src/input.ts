export type ActionKey='ability1'|'ability2'|'dodge';
export type InputSample={x:number;y:number;ability1?:boolean;ability2?:boolean;dodge?:boolean};
export class Controls {
  private pointer:number|null=null;
  private x=0;private y=0;
  private keys=new Set<string>();
  private pending:Partial<Record<ActionKey,boolean>>={};
  private cleanups:Array<()=>void>=[];
  private destroyed=false;
  constructor(private joystick:HTMLElement,private thumb:HTMLElement,private enabled:()=>boolean) {
    this.listen(joystick,'pointerdown',(event:Event)=>{
      const e=event as PointerEvent;if(!this.enabled()||this.pointer!==null||(e.pointerType==='mouse'&&e.button!==0))return;
      e.preventDefault();this.pointer=e.pointerId;
      try{joystick.setPointerCapture(e.pointerId);}catch{/* Synthetic pointer smoke may not have a native capture target. */}
      this.move(e);
    });
    this.listen(joystick,'pointermove',(e:Event)=>this.move(e as PointerEvent));
    for(const name of ['pointerup','pointercancel','lostpointercapture'])this.listen(joystick,name,(event:Event)=>{
      if((event as PointerEvent).pointerId===this.pointer)this.clearPointer();
    });
    this.listen(window,'keydown',(event:Event)=>{
      const e=event as KeyboardEvent,k=e.key.toLowerCase();
      if(!this.enabled())return;
      if(['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d',' ','1','2'].includes(k))e.preventDefault();
      this.keys.add(k);if(!e.repeat){if(k==='1')this.queue('ability1');if(k==='2')this.queue('ability2');if(k===' ')this.queue('dodge');}
    });
    this.listen(window,'keyup',(e:Event)=>this.keys.delete((e as KeyboardEvent).key.toLowerCase()));
    this.listen(window,'blur',()=>this.clear());
    this.listen(document,'visibilitychange',()=>{if(document.hidden)this.clear();});
  }
  private listen(target:EventTarget,name:string,fn:EventListener) {target.addEventListener(name,fn,{passive:false});this.cleanups.push(()=>target.removeEventListener(name,fn));}
  bindAction(button:HTMLElement,key:ActionKey) {
    this.listen(button,'pointerdown',(event:Event)=>{if(!this.enabled())return;event.preventDefault();this.queue(key);});
    this.listen(button,'keydown',(event:Event)=>{const e=event as KeyboardEvent;if(!e.repeat&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopPropagation();this.queue(key);}});
  }
  queue(key:ActionKey){if(this.enabled())this.pending[key]=true;}
  private move(e:PointerEvent) {
    if(e.pointerId!==this.pointer)return;
    if(!this.enabled()){this.clear();return;}
    const r=this.joystick.getBoundingClientRect(),radius=r.width*.40;
    const dx=(e.clientX-r.left-r.width/2)/radius,dy=(e.clientY-r.top-r.height/2)/radius,len=Math.max(1,Math.hypot(dx,dy));
    this.x=dx/len;this.y=dy/len;this.thumb.style.transform='translate('+this.x*radius*.58+'px,'+this.y*radius*.58+'px)';
    e.preventDefault();
  }
  private clearPointer(){
    const old=this.pointer;this.pointer=null;this.x=this.y=0;this.thumb.style.transform='';
    if(old!==null)try{if(this.joystick.hasPointerCapture(old))this.joystick.releasePointerCapture(old);}catch{/* Already released by the browser. */}
  }
  clear(){this.clearPointer();this.keys.clear();this.pending={};}
  consume():InputSample{
    if(!this.enabled()){this.clear();return{x:0,y:0};}
    const x=this.x+(this.keys.has('d')||this.keys.has('arrowright')?1:0)-(this.keys.has('a')||this.keys.has('arrowleft')?1:0);
    const y=this.y+(this.keys.has('s')||this.keys.has('arrowdown')?1:0)-(this.keys.has('w')||this.keys.has('arrowup')?1:0);
    const length=Math.max(1,Math.hypot(x,y)),sample={x:x/length,y:y/length,...this.pending};
    this.pending={};return sample;
  }
  diagnostics(){return {pointerActive:this.pointer!==null,keys:this.keys.size,pending:Object.keys(this.pending).length,trackedListeners:this.cleanups.length,destroyed:this.destroyed};}
  destroy(){if(this.destroyed)return;this.clear();for(const cleanup of this.cleanups)cleanup();this.cleanups=[];this.destroyed=true;}
}
