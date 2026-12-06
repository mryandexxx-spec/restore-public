// Original, quiet procedural audio. Context creation/resume occurs only from a user gesture.
type AudioStatus='off'|'running'|'suspended'|'blocked'|'unavailable';
export class SoundPort {
  private context:AudioContext|null=null;
  private bus:GainNode|null=null;
  private music:AudioBufferSourceNode|null=null;
  private musicBuffer:AudioBuffer|null=null;
  private wanted=false;private status:AudioStatus='off';
  private paused=true;private operation=0;
  private activeEffects=new Set<AudioBufferSourceNode>();
  private effects=new Map<string,AudioBuffer>();
  private played=0;
  async setEnabled(on:boolean){
    const operation=++this.operation;this.wanted=on;
    if(!on){this.status='off';this.stopSources();await this.context?.suspend().catch(()=>{});return;}
    if(this.paused){this.status='suspended';return;}
    try{
      const ctor=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
      if(!ctor){this.status='unavailable';return;}
      if(!this.context){this.context=new ctor();this.bus=this.context.createGain();this.bus.gain.value=.18;this.bus.connect(this.context.destination);}
      const ctx=this.context;
      await ctx.resume();
      if(operation!==this.operation||ctx!==this.context||!this.wanted||this.paused)return;
      this.status=ctx.state==='running'?'running':'blocked';
      if(this.status==='running')this.startMusic();
    }catch{if(operation===this.operation&&!this.paused&&this.wanted)this.status='blocked';}
  }
  private startMusic(){
    const ctx=this.context;if(!ctx||!this.bus||this.music||this.paused||!this.wanted||ctx.state!=='running')return;
    if(!this.musicBuffer){
      const seconds=8,b=ctx.createBuffer(1,Math.floor(ctx.sampleRate*seconds),ctx.sampleRate),out=b.getChannelData(0);
      const notes=[146.83,196,220,174.61,146.83,220,196,130.81];
      for(let i=0;i<out.length;i++){const t=i/ctx.sampleRate,k=Math.floor(t),u=t-k;out[i]=Math.sin(2*Math.PI*notes[k]*t)*Math.exp(-u*5)*.11+Math.sin(2*Math.PI*73.416*t)*.025*Math.sin(Math.PI*t/seconds)**2;}
      this.musicBuffer=b;
    }
    const source=ctx.createBufferSource();source.buffer=this.musicBuffer;source.loop=true;source.connect(this.bus);source.start();this.music=source;
  }
  play(kind:string){
    const ctx=this.context;if(this.paused||!this.wanted||this.status!=='running'||!ctx||!this.bus||this.activeEffects.size>=6)return;
    const tone=kind.includes('victory')||kind.includes('restore')?'victory':kind.includes('dodge')?'dodge':kind.includes('hurt')||kind.includes('damage')?'hurt':'hit';
    let buffer=this.effects.get(tone);
    if(!buffer){const duration=tone==='victory'?.48:.12;buffer=ctx.createBuffer(1,Math.floor(ctx.sampleRate*duration),ctx.sampleRate);const out=buffer.getChannelData(0);
      const frequency=tone==='victory'?523.25:tone==='dodge'?380:tone==='hurt'?110:240;
      for(let i=0;i<out.length;i++){const t=i/ctx.sampleRate,phase=2*Math.PI*(frequency*t-(tone==='dodge'?600:80)*t*t);out[i]=Math.sin(phase)*Math.exp(-t*(tone==='victory'?8:28))*.20;}
      this.effects.set(tone,buffer);
    }
    const source=ctx.createBufferSource();source.buffer=buffer;source.connect(this.bus);this.activeEffects.add(source);source.onended=()=>{this.activeEffects.delete(source);source.disconnect();};source.start();this.played++;
  }
  private stopSources(){
    if(this.music){try{this.music.stop();}catch{}this.music.disconnect();this.music=null;}
    for(const source of this.activeEffects){source.onended=null;try{source.stop();}catch{}source.disconnect();}this.activeEffects.clear();
  }
  pause(){this.paused=true;this.operation++;this.stopSources();if(this.context)void this.context.suspend().catch(()=>{});this.status=this.wanted?'suspended':'off';}
  resume(){this.paused=false;if(this.wanted)void this.setEnabled(true);}
  diagnostics(){return{enabled:this.wanted,paused:this.paused,status:this.status,contextState:this.context?.state??'not-created',activeMusic:this.music?1:0,activeEffects:this.activeEffects.size,effectBuffers:this.effects.size,played:this.played};}
  destroy(){this.paused=true;this.operation++;this.wanted=false;this.stopSources();this.bus?.disconnect();if(this.context)void this.context.close().catch(()=>{});this.context=null;this.bus=null;this.musicBuffer=null;this.effects.clear();this.status='off';}
}

