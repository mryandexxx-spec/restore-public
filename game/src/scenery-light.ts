import Phaser from 'phaser';

export type SceneryShadowKind = 'pine' | 'rock' | 'forge' | 'bridge';
type Point = { x: number; y: number };
export interface ShadowFoot extends Point { weight: number }

// Every painted module uses the same upper-left light. These are projected
// screen-space coordinates, independent of world travel and actor facing.
const LIGHT_ANGLE = .54;
const SHADOW_COLOR = 0x101f1b;
const SHADOW_DEPTH = -5800;

/** Small soft contacts only; the object's actual alpha supplies the cast shape. */
function softContact(g: Phaser.GameObjects.Graphics, at: Point, width: number, height: number, opacity: number): void {
  for (let layer = 0; layer < 7; layer++) {
    const scale = 1.18 - layer * .105;
    g.fillStyle(SHADOW_COLOR, opacity / 7).fillEllipse(at.x, at.y, width * scale, height * scale);
  }
}

const softShadows=new WeakMap<Phaser.Scene,Map<string,{users:number;key:string;width:number;height:number;pad:number;ratio:number}>>();
/** A bounded nine-tap penumbra baked once per source frame, shared by scenery.
 * It softens the original alpha rather than inventing a generic oval or using a
 * live blur/filter. Texture lifetime is ref-counted across the real cast roots.
 */
function softenedScenery(scene:Phaser.Scene,source:Phaser.GameObjects.Image):{image:Phaser.GameObjects.Image;release():void} {
  let cache=softShadows.get(scene);if(!cache){cache=new Map();softShadows.set(scene,cache);}
  const id=source.texture.key+'/'+source.frame.name;
  let item=cache.get(id);
  if(!item) {
    const f=source.frame,ratio=Math.min(1,384/Math.max(f.cutWidth,f.cutHeight)),width=Math.ceil(f.cutWidth*ratio),height=Math.ceil(f.cutHeight*ratio),pad=8;
    const key='scenery-soft-'+id,texture=scene.textures.createCanvas(key,width+pad*2,height+pad*2);
    if(!texture)throw new Error('Cannot create scenery penumbra');
    const ctx=texture.getContext(),src=source.texture.getSourceImage() as HTMLImageElement;
    for(let i=0;i<9;i++) {
      const angle=i*Math.PI/4,r=i===8?0:2.1;
      ctx.globalAlpha=i===8?.28:.09;
      ctx.drawImage(src,f.cutX,f.cutY,f.cutWidth,f.cutHeight,pad+Math.cos(angle)*r,pad+Math.sin(angle)*r,width,height);
    }
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-in';ctx.fillStyle='#192e2a';ctx.fillRect(0,0,width+pad*2,height+pad*2);texture.refresh();
    item={users:0,key,width,height,pad,ratio};cache.set(id,item);
  }
  item.users++;
  const entry=item,image=scene.add.image(0,0,entry.key)
    .setOrigin((entry.pad+source.originX*entry.width)/(entry.width+entry.pad*2),(entry.pad+source.originY*entry.height)/(entry.height+entry.pad*2))
    .setScale(source.scaleX/entry.ratio,source.scaleY/entry.ratio);
  return{image,release(){entry.users--;if(entry.users===0){cache!.delete(id);if(scene.textures.exists(entry.key))scene.textures.remove(entry.key);}}};
}

/**
 * Factor the fixed affine projection into two ordinary Container transforms.
 * (x,y) -> (x - cos(light) * reach * y, -sin(light) * reach * y).
 * Ground-level x stays unchanged; height above the foot projects right/down.
 * A rotated flattened sprite alone would rotate the feet away from their contact.
 * No mesh, render target, shader, mask or new texture is needed.
 */
function projectedPlane(scene: Phaser.Scene, reach: number): { root: Phaser.GameObjects.Container; contents: Phaser.GameObjects.Container } {
  const a = -Math.cos(LIGHT_ANGLE) * reach, b = -Math.sin(LIGHT_ANGLE) * reach;
  const xx = 1 + a * a, xy = a * b, yy = b * b;
  const angle = .5 * Math.atan2(2 * xy, xx - yy);
  const largest = (xx + yy + Math.hypot(xx - yy, 2 * xy)) / 2;
  const scaleX = Math.sqrt(largest), scaleY = b / scaleX;
  const innerAngle = Math.atan2(-Math.sin(angle) / scaleY, Math.cos(angle) / scaleX);
  const contents = scene.add.container(0, 0).setRotation(innerAngle);
  const root = scene.add.container(0, 0, [contents]).setRotation(angle).setScale(scaleX, scaleY);
  return { root, contents };
}

function silhouette(scene: Phaser.Scene, source: Phaser.GameObjects.Image): Phaser.GameObjects.Image {
  // Phaser 4 separates tint colour from mode; setTintFill is a deprecated no-op.
  return scene.add.image(0, 0, source.texture.key, source.frame.name)
    .setTint(SHADOW_COLOR).setTintMode(Phaser.TintModes.FILL);
}

/** Reuse one original alpha silhouette, anchored to the same measured root. */
export function createSceneryShadow(scene: Phaser.Scene, contacts: Phaser.GameObjects.Graphics, source: Phaser.GameObjects.Image, kind: SceneryShadowKind): Phaser.GameObjects.Container {
  const width = source.displayWidth;
  const at = { x: source.x, y: source.y };
  const contactWidth = width * (kind === 'pine' ? .16 : kind === 'rock' ? .55 : .65);
  const contactHeight = width * (kind === 'pine' ? .045 : kind === 'rock' ? .13 : .12);
  softContact(contacts, at, contactWidth, contactHeight, kind === 'pine' ? .36 : .28);
  const softened=softenedScenery(scene,source),cast=softened.image;
  if (kind === 'bridge') {
    // A low deck is mostly ground-plane area: preserve its footprint and displace
    // it a few pixels. Projecting it like an upright tree would collapse the deck.
    cast.setPosition(Math.cos(LIGHT_ANGLE) * 13, Math.sin(LIGHT_ANGLE) * 13);
    const root=scene.add.container(at.x, at.y, [cast]).setDepth(SHADOW_DEPTH).setAlpha(.25)
      .setName('scenery-cast-' + kind);
    root.once('destroy',softened.release);return root;
  }
  const reach = kind === 'pine' ? .63 : kind === 'forge' ? .48 : .45;
  const plane = projectedPlane(scene, reach);
  plane.contents.add(cast);
  plane.root.once('destroy',softened.release);
  return plane.root.setPosition(at.x, at.y).setDepth(SHADOW_DEPTH)
    .setAlpha(kind === 'pine' ? .3 : kind === 'forge' ? .26 : .27)
    .setName('scenery-cast-' + kind);
}

const RESTING_FEET: readonly ShadowFoot[] = [{ x: -7, y: 1, weight: 1 }, { x: 8, y: 0, weight: 1 }];

/** Feet are already in root-local screen coordinates; never mirror the light. */
export function paintActorGroundShadow(g: Phaser.GameObjects.Graphics, feet: readonly ShadowFoot[] = RESTING_FEET): void {
  g.clear();
  for (const foot of feet) {
    const weight = Math.max(0, Math.min(1, foot.weight));
    if (weight <= .05) continue;
    softContact(g, foot, 14, 5, .36 * weight);
  }
}

/**
 * The current body, separated walking legs and equipped weapon share one fixed
 * ground projection. Original images/frames are reused; there is no image bake
 * or per-frame texture generation. The parent actor owns this entire root.
 */
export class ActorGroundShadow {
  readonly root: Phaser.GameObjects.Container;
  private readonly contacts: Phaser.GameObjects.Graphics;
  private readonly puppet: Phaser.GameObjects.Container;
  private readonly images: Phaser.GameObjects.Image[] = [];

  constructor(private readonly scene: Phaser.Scene) {
    this.contacts = scene.add.graphics().setName('actor-foot-contacts');
    const plane = projectedPlane(scene, .48);
    plane.root.setAlpha(.29).setName('actor-cast-shadow');
    this.puppet = scene.add.container(0, 0);
    plane.contents.add(this.puppet);
    this.root = scene.add.container(0, 0, [this.contacts, plane.root]).setName('actor-ground-shadow');
  }

  update(sources: readonly Phaser.GameObjects.Image[], mirrored: boolean, feet: readonly ShadowFoot[] = RESTING_FEET): void {
    this.puppet.setScale(mirrored ? -1 : 1, 1);
    sources.forEach((source, index) => {
      let cast = this.images[index];
      if (!cast) {
        cast = silhouette(this.scene, source);
        this.images.push(cast);
        this.puppet.add(cast);
      }
      cast.setTexture(source.texture.key, source.frame.name)
        .setOrigin(source.originX, source.originY).setPosition(source.x, source.y)
        .setScale(source.scaleX, source.scaleY).setRotation(source.rotation)
        .setFlip(source.flipX, source.flipY).setVisible(source.visible).setAlpha(source.alpha);
    });
    for (let index = sources.length; index < this.images.length; index++) this.images[index]!.setVisible(false);
    paintActorGroundShadow(this.contacts, feet);
  }
}
