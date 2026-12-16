import { getDefinition } from './content.js';
import type { FeedbackTier, GameState } from './core.js';
import { project } from './projection.js';

export type CombatSound = import('./bestiary.js').Move | 'absorb' | 'parry' | 'mirror-release' | 'bow-release' | 'ice-release' | 'fire-release' | 'blade-swing' | 'ward'
  | 'blade-hit' | 'arrow-hit' | 'ice-hit' | 'fire-hit' | 'wall' | 'hurt' | 'kill' | 'dodge';
export interface SoundCue { kind: CombatSound; tier: FeedbackTier; id: number }

/** Read-only presentation consumer. Advance watermarks even while muted/paused:
 * resuming must never play the backlog, and repeated renders never repeat a hit. */
export class CombatCues {
  private event = 0;
  private effect = 0;
  reset(s: GameState): void { this.event = s.eventSerial; this.effect = s.effectSerial; }
  read(s: GameState, enabled: boolean): SoundCue[] {
    const cues: SoundCue[] = [];
    if (enabled && (s.phase === 'arena' || s.phase === 'result' && s.result?.kind !== 'retreat')) {
      for (const event of s.events) if (event.id > this.event && s.tick - event.tick <= 8) {
        if (event.type === 'dodge') cues.push({kind:'dodge', tier:'auto', id:event.id});
        if (event.type === 'release' && event.sourceId) {
          const item = s.progress.items[s.progress.equipment[event.sourceId]!];
          if (!item) continue;
          const weapon = getDefinition(s.content.weapons, item.definitionId);
          const family = weapon.kind === 'bow' ? 'bow' : weapon.projectile?.visual === 'fire' ? 'fire' : 'ice';
          cues.push({kind: weapon.kind === 'mirror' ? 'mirror-release' : family === 'bow' ? 'bow-release' : family === 'fire' ? 'fire-release' : 'ice-release', tier:'auto', id:event.id});
        }
      }
      for (const effect of s.effects) if (effect.id > this.effect && effect.maxTtl - effect.ttl <= .14) {
        const hit = effect.feedback;
        if (hit && hit.damage > 0) {
          const visual = effect.projectile?.shot.spec.visual;
          cues.push({ kind: hit.targetId === 'player' ? 'hurt' : hit.fatal ? 'kill' : visual === 'arrow' ? 'arrow-hit' : visual === 'ice' ? 'ice-hit' : visual === 'fire' ? 'fire-hit' : 'blade-hit', tier:hit.tier, id:effect.id });
        } else if (effect.projectile?.outcome === 'wall') cues.push({kind:'wall', tier:'auto', id:effect.id});
        // Resolved swing, including a real miss; never the start of a cancelled windup.
        else if (effect.tell) cues.push({kind:effect.tell,tier:'skill',id:effect.id});
        else if (effect.healed) cues.push({kind:'absorb',tier:'skill',id:effect.id});
        else if (effect.parried) cues.push({kind:'parry',tier:'skill',id:effect.id});
        else if (effect.melee) cues.push({kind:'blade-swing', tier:effect.tier ?? 'auto', id:effect.id});
        else if (effect.heroId && effect.kind === 'pulse') cues.push({kind:'ward', tier:effect.tier ?? 'skill', id:effect.id});
      }
    }
    this.reset(s);
    // Important damage/death survives a fan or a busy enemy frame. SoundPort
    // additionally groups identical cues in a short audio-time window.
    return cues.sort((a,b) => soundPriority(b.kind) - soundPriority(a.kind));
  }
}
export function soundPriority(kind: string): number {
  if(kind==='fireball'||kind==='breath'||kind==='lunge')return 3;
  return kind === 'hurt' || kind === 'kill' ? 3 : kind === 'victory' || kind === 'restore' ? 4 : kind.endsWith('-hit') ? 2 : 1;
}

/** Bounded displacement in CSS pixels. No Phaser shake, timeScale, zoom, RNG,
 * gameplay writes, timer, or displacement accumulating into the tracking focus. */
export class CameraImpulse {
  private watermark = 0;
  private elapsed = 1;
  private cooldown = 0;
  private direction = {x:0,y:0};
  private strength = 0;
  private triggered = 0;
  private offset = {x:0,y:0};
  reset(s: GameState): void { this.watermark=s.effectSerial; this.elapsed=1; this.strength=0; this.offset={x:0,y:0}; }
  update(s: GameState, deltaMs: number, reduced: boolean, enabled=true): {x:number;y:number} {
    const dt=Math.max(0,Number.isFinite(deltaMs)?deltaMs:0)/1000;
    this.elapsed+=dt; this.cooldown=Math.max(0,this.cooldown-dt);
    if (reduced || !enabled || s.phase !== 'arena') { this.reset(s); return this.offset; }
    const hit=s.effects.filter(e => e.id>this.watermark && e.feedback && e.feedback.damage>0 && e.feedback.tier!=='auto' && e.maxTtl-e.ttl<.12)
      .sort((a,b)=>(b.feedback!.tier==='ultimate'?2:1)-(a.feedback!.tier==='ultimate'?2:1))[0];
    this.watermark=s.effectSerial;
    if (hit && this.cooldown===0) {
      this.direction=project(hit.feedback!.direction.x,hit.feedback!.direction.y);
      const length=Math.hypot(this.direction.x,this.direction.y)||1;
      this.direction={x:this.direction.x/length,y:this.direction.y/length};
      this.strength=hit.feedback!.tier==='ultimate'?3:1.8;
      this.elapsed=0; this.cooldown=.28; this.triggered++;
    }
    const t=Math.min(1,this.elapsed/.18), envelope=Math.sin(t*Math.PI*3)*(1-t)**2;
    this.offset={x:this.direction.x*this.strength*envelope,y:this.direction.y*this.strength*envelope};
    return this.offset;
  }
  diagnostics(){return {offset:{...this.offset},triggered:this.triggered,maxPixels:3};}
}
