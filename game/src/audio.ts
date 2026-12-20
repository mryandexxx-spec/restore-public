import type {Move} from './bestiary.js';
import { soundPriority } from './combat-cues.js';
import { SOUND_KINDS, soundSamples, type SoundKind } from './sound-recipes.js';
import type { FeedbackTier } from './core.js';
const enemySounds:Record<string,[SoundKind,number]>={
  anvil:['blade-hit',.85],bells:['ward',1.33],birds:['ice-release',1.75],brook:['brook',.28],
  fireball:['fire-release',1.45],breath:['ward',.57],lunge:['blade-swing',.58],
  whistle:['ice-release',1.81],cry:['fire-release',.83],echo:['ice-release',1.16],
  axe:['blade-hit',.55],sweep:['blade-swing',.79],blight:['ward',.45],
  thread:['bow-release',1.31],bind:['arrow-hit',.52],song:['ice-release',1.46],dance:['ward',1.19],
  claw:['blade-swing',.65],drain:['fire-release',.53],absorb:['ward',.74],
  stone:['fire-hit',.59],steam:['blade-swing',.42],curse:['ice-release',.56],mischief:['bow-release',.67],
} satisfies Record<Move|'absorb'|'anvil'|'bells'|'birds'|'brook',[SoundKind,number]>;
type AudioStatus='off'|'running'|'suspended'|'blocked'|'unavailable';
type Voice={source:AudioBufferSourceNode;gain:GainNode;priority:number};
/** One WebAudio stack; synthesis is lazy and buffers are bounded by recipe × 2.
 * Nothing is queued while off, paused or interrupted. Only a gesture enables it. */
export class SoundPort {
  private context:AudioContext|null=null;
  private bus:GainNode|null=null;
  private music:AudioBufferSourceNode|null=null;
  private musicGain:GainNode|null=null;
  private musicBuffer:AudioBuffer|null=null;
  private wanted=false;private status:AudioStatus='off';
  private paused=true;private operation=0;private destroyed=false;
  private activeEffects=new Set<Voice>();
  private effects=new Map<string,AudioBuffer>();
  private recent=new Map<string,number>();
  private counts:Record<string,number>={};
  private played=0;private dropped=0;private peak=0;
  constructor(private readonly baseline=false){}
  async setEnabled(on:boolean){
    if(this.destroyed)return;
    const operation=++this.operation;this.wanted=on;
    if(!on){this.status='off';this.stopSources();await this.context?.suspend().catch(()=>{});return;}
    if(this.paused){this.status='suspended';return;}
    try{
      const ctor=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
      if(!ctor){this.status='unavailable';return;}
      if(!this.context){
        this.context=new ctor();this.bus=this.context.createGain();this.bus.gain.value=.55;this.bus.connect(this.context.destination);
        this.context.onstatechange=()=>{
          const ctx=this.context;if(!ctx||this.destroyed)return;
          if(ctx.state!=='running'){this.stopSources();this.status=this.wanted?'suspended':'off';}
          else if(this.wanted&&!this.paused){this.status='running';this.startMusic();}
          else {this.stopSources();this.status=this.wanted?'suspended':'off';void ctx.suspend().catch(()=>{});}
        };
      }
      const ctx=this.context;
      await ctx.resume();
      if(operation!==this.operation||ctx!==this.context||!this.wanted||this.paused||this.destroyed){
        // A late resume after mute/pause cannot leave a running context behind.
        if(ctx===this.context&&(!this.wanted||this.paused||this.destroyed))void ctx.suspend().catch(()=>{});
        return;
      }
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
    const source=ctx.createBufferSource(),gain=ctx.createGain();gain.gain.value=.1;
    source.buffer=this.musicBuffer;source.loop=true;source.connect(gain);gain.connect(this.bus);source.start();this.music=source;this.musicGain=gain;
  }
  play(kind:string,tier:FeedbackTier='auto',variation=0){
    const ctx=this.context;if(this.destroyed||this.paused||!this.wanted||this.status!=='running'||!ctx||ctx.state!=='running'||!this.bus)return;
    // Pitch variants share existing procedural buffers, including their voice limits.
    const variantCue=enemySounds[kind];
    const voiceCue=variantCue?.[0];
    const name=voiceCue??(kind==='parry'?'blade-hit':kind==='mirror-release'?'ward':kind==='restore'?'victory':kind==='hit'?'blade-hit':kind==='skill'?'ward':kind);
    if(!SOUND_KINDS.includes(name as SoundKind))return;
    const tone=name as SoundKind,priority=Math.max(soundPriority(tone),soundPriority(kind)),now=ctx.currentTime;
    const cue=voiceCue||kind==='parry'||kind==='mirror-release'?kind:tone;
    if(now-(this.recent.get(cue)??-Infinity)<.055){this.dropped++;return;}
    if(this.activeEffects.size>=6){
      const weakest=[...this.activeEffects].sort((a,b)=>a.priority-b.priority)[0]!;
      if(weakest.priority>=priority){this.dropped++;return;}
      this.stopVoice(weakest);
    }
    const variant=Math.abs(variation)%2,key=tone+'/'+variant;
    let buffer=this.effects.get(key);
    if(!buffer){
      let samples:Float32Array;
      if(this.baseline){const seconds=tone==='victory'?.48:.12;samples=new Float32Array(Math.floor(ctx.sampleRate*seconds));const frequency=tone==='victory'?523.25:tone==='dodge'?380:tone==='hurt'?110:240;for(let i=0;i<samples.length;i++){const t=i/ctx.sampleRate;samples[i]=Math.sin(2*Math.PI*(frequency*t-(tone==='dodge'?600:80)*t*t))*Math.exp(-t*(tone==='victory'?8:28))*.20*(.18/.55);}}
      else samples=soundSamples(tone,ctx.sampleRate,variant);
      buffer=ctx.createBuffer(1,samples.length,ctx.sampleRate);buffer.getChannelData(0).set(samples);this.effects.set(key,buffer);
    }
    const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=buffer;
    if(variantCue)source.playbackRate.value=variantCue[1];
    if(kind==='mirror-release')source.playbackRate.value=1.85;
    if(kind==='parry')source.playbackRate.value=1.4;
    gain.gain.value=tier==='ultimate'?1.1:tier==='skill'?.95:.8;
    source.connect(gain);gain.connect(this.bus);
    const voice:Voice={source,gain,priority};this.activeEffects.add(voice);
    source.onended=()=>{this.activeEffects.delete(voice);source.disconnect();gain.disconnect();};
    try{source.start();}catch{this.stopVoice(voice);return;}
    this.recent.set(cue,now);this.played++;this.counts[cue]=(this.counts[cue]??0)+1;this.peak=Math.max(this.peak,this.activeEffects.size);
  }
  private stopVoice(voice:Voice){voice.source.onended=null;try{voice.source.stop();}catch{}voice.source.disconnect();voice.gain.disconnect();this.activeEffects.delete(voice);}
  private stopSources(){
    if(this.music){try{this.music.stop();}catch{}this.music.disconnect();this.music=null;}
    this.musicGain?.disconnect();this.musicGain=null;
    for(const voice of this.activeEffects)this.stopVoice(voice);
    this.recent.clear();
  }
  pause(){this.paused=true;this.operation++;this.stopSources();if(this.context)void this.context.suspend().catch(()=>{});this.status=this.wanted?'suspended':'off';}
  resume(){if(this.destroyed)return;this.paused=false;if(this.wanted&&(this.context?.state!=='running'||this.status!=='running'))void this.setEnabled(true);}
  diagnostics(){return{mode:this.baseline?'before':'after',enabled:this.wanted,paused:this.paused,status:this.status,contextState:this.context?.state??'not-created',activeMusic:this.music?1:0,activeEffects:this.activeEffects.size,effectBuffers:this.effects.size,bufferBytes:[...this.effects.values()].reduce((n,b)=>n+b.length*4,0),played:this.played,counts:{...this.counts},dropped:this.dropped,peakEffects:this.peak};}
  destroy(){this.destroyed=true;this.paused=true;this.operation++;this.wanted=false;this.stopSources();this.bus?.disconnect();if(this.context){this.context.onstatechange=null;void this.context.close().catch(()=>{});}this.context=null;this.bus=null;this.musicBuffer=null;this.effects.clear();this.status='off';}
}
