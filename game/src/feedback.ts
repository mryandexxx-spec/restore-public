import type { Actor, Effect, FeedbackTier, GameState } from './core.js';
import { project } from './projection.js';

export const tierStrength = (tier: FeedbackTier | undefined): number => tier === 'ultimate' ? 2.2 : tier === 'skill' ? 1.5 : 1;
export interface FeedbackSample { effect: Effect; age: number; life: number }
export interface ActorAccent { x: number; y: number; warmth: number }
const zero: ActorAccent = { x: 0, y: 0, warmth: 0 };

/** A bounded presentation clock. Core TTL catches skipped simulation frames;
 * render age lets the final fatal cue settle when the result freezes core time.
 * No timers, gameplay writes, RNG, action holds or accumulated particle objects. */
export class FeedbackTimeline {
  private clock = 0;
  private watermark = 0;
  private readonly births = new Map<number, number>();
  readonly samples: FeedbackSample[] = [];
  constructor(readonly baseline = false) {}
  reset(s: GameState): void {
    this.births.clear(); this.samples.length = 0; this.watermark = s.effectSerial;
  }
  update(s: GameState, deltaMs: number): void {
    this.clock += Math.max(0, Number.isFinite(deltaMs) ? deltaMs : 0) / 1000;
    this.samples.length = 0;
    if (this.baseline || s.phase === 'world' || s.phase === 'scout' || s.result?.kind === 'retreat') { this.reset(s); return; }
    const fatalId = s.effects.reduce((id, effect) => effect.feedback?.fatal ? Math.max(id, effect.id) : id, 0);
    const present = new Set<number>();
    for (const effect of s.effects) {
      if (!effect.feedback && effect.kind !== 'dodge-dust' && effect.kind !== 'slash' && !effect.melee) continue;
      present.add(effect.id);
      let birth = this.births.get(effect.id);
      if (birth === undefined) {
        if (effect.id <= this.watermark) continue;
        birth = this.clock - Math.max(0, effect.maxTtl - effect.ttl);
        this.births.set(effect.id, birth);
      }
      const age = Math.max(this.clock - birth, effect.maxTtl - effect.ttl);
      // Result keeps only the last lethal contact, then naturally finishes it.
      if (s.phase !== 'arena' && !effect.feedback?.fatal && !(effect.melee && fatalId > 0 && effect.id > fatalId)) continue;
      if (effect.heroId && effect.heroId !== s.activeHeroId) continue;
      if (effect.feedback?.heroId && effect.feedback.heroId !== s.activeHeroId) continue;
      const life = effect.maxTtl;
      if (age >= life || effect.ttl <= 0) continue;
      this.samples.push({ effect, age, life });
    }
    this.watermark = Math.max(this.watermark, s.effectSerial);
    for (const id of this.births.keys()) if (!present.has(id)) this.births.delete(id);
  }
  accent(actor: Actor, reduced: boolean): ActorAccent {
    let best: FeedbackSample | undefined;
    for (const sample of this.samples) if (sample.effect.feedback?.targetId === actor.id && sample.age < .26) best = sample;
    if (!best) return zero;
    const hit = best.effect.feedback!, t = Math.min(1, best.age / .18);
    const direction = project(hit.direction.x, hit.direction.y), length = Math.hypot(direction.x, direction.y) || 1;
    const moving = actor.pose === 'dodge' || actor.pose === 'attack' || actor.pose === 'skill';
    const distance = reduced || moving ? 0 : Math.sin(Math.PI * t) * 4 * tierStrength(hit.tier);
    // Reduced motion keeps a static colour cue. Input suppresses lean, not damage feedback.
    return { x: distance ? direction.x / length * distance : 0, y: distance ? direction.y / length * distance : 0,
      warmth: best.age < .1 ? 1 : Math.max(0, 1 - (best.age - .1) / .16) };
  }

  diagnostics() {
    return { mode: this.baseline ? 'before' : 'after', tracked: this.births.size,
      active: this.samples.map(({ effect, age, life }) => ({ id: effect.id, kind: effect.kind, age, life, tier: effect.feedback?.tier ?? effect.tier,
        targetId: effect.feedback?.targetId, fatal: effect.feedback?.fatal, damage: effect.feedback?.damage })) };
  }
}
