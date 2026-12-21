import type { ProjectileSpec, Rect, Vec2 } from './content.js';

export type ContactTag = 'heavy' | 'mark' | 'precision' | 'snare' | 'knockback' | 'vortex';
export interface Projectile extends Vec2 {
  id: number; attackId: number; heroId: string; direction: Vec2; spec: ProjectileSpec;
  damage: number; charge: number; travelled: number; maximum: number; color: number;
  emitter: { x: number; y: number }; // Presentation offset, never collision geometry.
  visualSpan?: number; // Release-time predicted contact distance; cosmetic, never homing.
  contactTag?: ContactTag;
  pierced?:string;
  tacticalTier?: 'auto' | 'skill' | 'ultimate';
}
export interface ProjectileContact {
  shot: Projectile; outcome: 'enemy' | 'wall' | 'expire'; targetId?: string;
}
/** Swept tests return the first segment parameter, including a start overlap. */
export function segmentCircle(a: Vec2, b: Vec2, centre: Vec2, radius: number): number | null {
  const x = a.x - centre.x, y = a.y - centre.y, dx = b.x - a.x, dy = b.y - a.y;
  const c = x * x + y * y - radius * radius;
  if (c <= 0) return 0;
  const aa = dx * dx + dy * dy, bb = 2 * (x * dx + y * dy), disc = bb * bb - 4 * aa * c;
  if (aa < 1e-16 || disc < 0) return null;
  const t = (-bb - Math.sqrt(disc)) / (2 * aa);
  return t >= 0 && t <= 1 ? t : null;
}
function segmentBox(a: Vec2, b: Vec2, r: Rect): number | null {
  let lo = 0, hi = 1;
  for (const [at, d, min, max] of [[a.x, b.x - a.x, r.x, r.x + r.width], [a.y, b.y - a.y, r.y, r.y + r.height]]) {
    if (Math.abs(d!) < 1e-12) { if (at! < min! || at! > max!) return null; }
    else { const p = (min! - at!) / d!, q = (max! - at!) / d!; lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q)); if (lo > hi) return null; }
  }
  return lo;
}
/** Exact swept circle versus wall: straight sides and rounded corners. */
export function segmentRect(a: Vec2, b: Vec2, r: Rect, radius = 0): number | null {
  const candidates = [
    segmentBox(a, b, { x: r.x - radius, y: r.y, width: r.width + radius * 2, height: r.height }),
    segmentBox(a, b, { x: r.x, y: r.y - radius, width: r.width, height: r.height + radius * 2 }),
    ...[r.x, r.x + r.width].flatMap(x => [r.y, r.y + r.height].map(y => segmentCircle(a, b, { x, y }, radius)))
  ].filter((t): t is number => t !== null);
  return candidates.length ? Math.min(...candidates) : null;
}
export type ShotPattern = 'single' | 'parallel' | 'fan';
/** Bounded configurable counts; no special case tied to two or three arrows. */
export function shotPattern(direction: Vec2, count: number, pattern: ShotPattern): { direction: Vec2; offset: Vec2 }[] {
  if (!Number.isInteger(count) || count < 1 || count > 16 || Math.abs(Math.hypot(direction.x, direction.y) - 1) > 1e-6) throw new Error('Invalid shot pattern');
  const angle = Math.atan2(direction.y, direction.x);
  return Array.from({ length: count }, (_, i) => {
    const lane = i - (count - 1) / 2, turn = pattern === 'fan' ? lane * .16 : 0;
    return { direction: { x: Math.cos(angle + turn), y: Math.sin(angle + turn) }, offset: pattern === 'parallel' ? { x: -direction.y * lane * 10, y: direction.x * lane * 10 } : { x: 0, y: 0 } };
  });
}
