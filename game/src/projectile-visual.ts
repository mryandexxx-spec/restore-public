import type { Projectile } from './projectiles.js';
import { project } from './projection.js';

/** A straight screen segment from the registered release socket to the original
 * predicted contact, then continuation along the real ray on a miss. Never aim
 * again at a moving target. The same transform is used for flights and impacts. */
export function projectileVisual(shot: Projectile, baseline = false) {
  const ground = project(shot.x, shot.y), axis = project(shot.direction.x, shot.direction.y);
  const span = baseline ? 90 : Math.max(1, shot.visualSpan ?? shot.maximum);
  const lift = baseline ? 36 : 72; // Torso contact in the existing painted enemy scale.
  const remaining = Math.max(0, 1 - shot.travelled / span);
  const x = ground.x + shot.emitter.x * remaining;
  const y = ground.y - lift + (shot.emitter.y + lift) * remaining;
  const vx = axis.x - (remaining > 0 && !baseline ? shot.emitter.x / span : 0);
  const vy = axis.y - (remaining > 0 && !baseline ? (shot.emitter.y + lift) / span : 0);
  const magnitude = Math.hypot(vx, vy) || 1;
  return { x, y, dx: vx / magnitude, dy: vy / magnitude, ground };
}
