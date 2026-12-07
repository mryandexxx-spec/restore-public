import { bodyHitProfiles } from './body-hit-data.js';
import { selectActorPose } from './actor-assets.js';
import type { Actor } from './core.js';
import { project } from './projection.js';
import { projectileVisual } from './projectile-visual.js';
import { segmentRect, type Projectile } from './projectiles.js';

const profileBounds: Record<string, Record<string,{x:number;y:number;width:number;height:number}>> = {};
for(const [id,poses] of Object.entries(bodyHitProfiles)) {
  profileBounds[id]={};
  for(const [pose,rows] of Object.entries(poses)) {
    const left=Math.min(...rows.map(r=>r[0]!)),top=Math.min(...rows.map(r=>r[1]!));
    profileBounds[id]![pose]={x:left,y:top,width:Math.max(...rows.map(r=>r[0]!+r[2]!))-left,height:Math.max(...rows.map(r=>r[1]!+r[3]!))-top};
  }
}

/** Swept visible-body contact. Ground radius remains navigation/melee authority. */
export function projectileBodyContact(shot: Projectile, travel: number, actor: Actor, profile: string): number | null {
  const pose = selectActorPose(actor, 0, true), bands = bodyHitProfiles[profile]?.[pose];
  if (!bands) throw new Error('Unknown projectile body profile/pose');
  const foot = project(actor.x, actor.y), mirror = actor.facing.x - actor.facing.y < 0 ? -1 : 1;
  const radius = shot.spec.visual === 'arrow' ? 3 : shot.spec.visual === 'fire' ? 10 : 8;
  const cuts = [0, travel];
  const bend = (shot.visualSpan ?? shot.maximum) - shot.travelled;
  if (bend > 0 && bend < travel) cuts.splice(1, 0, bend);
  for (let k=0;k<cuts.length-1;k++) {
    const from=cuts[k]!,to=cuts[k+1]!;
    const at=(d:number)=>projectileVisual({...shot,x:shot.x+shot.direction.x*d,y:shot.y+shot.direction.y*d,travelled:shot.travelled+d});
    const a=at(from),b=at(to),box=profileBounds[profile]![pose]!;
    if(segmentRect(a,b,{x:foot.x+(mirror<0?-box.x-box.width:box.x),y:foot.y+box.y,width:box.width,height:box.height},radius)===null)continue;
    let first:number|null=null;
    for (const [x,y,w,h] of bands) {
      const t=segmentRect(a,b,{x:foot.x+(mirror<0?-x!-w!:x!),y:foot.y+y!,width:w!,height:h!},radius);
      if(t!==null&&(first===null||t<first))first=t;
    }
    if(first!==null)return travel>0?(from+(to-from)*first)/travel:0;
  }
  return null;
}
