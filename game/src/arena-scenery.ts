import type Phaser from 'phaser';
import {project} from './projection.js';
import {getWorldAsset} from './world-assets.js';
import {siteFrames,type SiteFrame} from './regional-sites.js';
import {createSceneryShadow} from './scenery-light.js';
import {buildForestDetails} from './terrain-art.js';
import type {Rect} from './content.js';

type Prop=[SiteFrame|'forge-ruined',number,number,number,number?,boolean?];
// Root, projected width, daylight tint and direction. Keep inhabited buildings
// and working fires on the restored map only. The fighting grounds remain cursed.
const groups:Record<string,Prop[]>={
 'village-green':[
  ['abandoned',-5,295,288],['abandoned',202,-100,179,0xb7bbb4,true],
  ['logs',-10,554,130],['oak',420,-26,326],['abandoned',725,-15,236,0xe6d6ba,true]
 ],
 'bath-springs':[
  ['oak',-75,152,299,0xa0c9cd],['bath',376,6,330,0xc0c4e7],['briar',-25,515,173,0xb7afdc],
  ['logs',740,4,125,0xcacdd9],['briar',916,586,129,0xaba7dc,true]
 ],
 'timber-pass':[
  ['oak',3,245,325,0xb7d8aa],['logs',10,454,206],['logs',217,12,164,0xcfd4bd,true],
  ['oak',612,-71,288,0xaacaad],['logs',767,13,195],['logs',990,23,156,0xcfdbb9,true],
  ['briar',1052,353,228,0xada7ca]
 ],
 'smith-yard':[
  ['forge-ruined',-5,350,377],['logs',-17,664,151,0xc6b49b,true],
  ['abandoned',476,9,242,0xcab29c],['logs',745,22,192],['briar',856,329,181,0xe7b4bd]
 ]
};

export function dressArena(scene:Phaser.Scene,id:string,bounds:Rect,walls:Rect[],
  contacts:Phaser.GameObjects.Graphics,objects:Phaser.GameObjects.GameObject[],occluders:Phaser.GameObjects.Image[]){
 const key=getWorldAsset('lesorechye').key,texture=scene.textures.get(key);
 for(const [name,[x,y,w,h]] of Object.entries(siteFrames))if(!texture.has(name))texture.add(name,0,x,y,w,h);
 const place=([frame,x,y,width,tint=0xffffff,flip=false]:Prop)=>{
  const p=project(x,y),forge=frame==='forge-ruined'?getWorldAsset(frame):null;
  const image=forge?scene.add.image(p.x,p.y,forge.key).setOrigin(forge.anchorX,forge.anchorY):
   scene.add.image(p.x,p.y,key,frame).setOrigin(siteFrames[frame as SiteFrame][4],siteFrames[frame as SiteFrame][5]);
  if(frame==='bath')image.setCrop(0,53,image.width,image.height-53);
  image.setTint(tint).setFlipX(flip).setDepth(p.y).setScale(width/image.width).setName('arena-'+frame);
  objects.push(image,createSceneryShadow(scene,contacts,image,'forge'));occluders.push(image);
 };
 objects.push(...buildForestDetails(scene,bounds));
 groups[id]!.forEach(place);
 if(id==='timber-pass'||id==='smith-yard')walls.forEach((w,i)=>
   place(['logs',w.x+w.width*.5,w.y+w.height*.5,id==='timber-pass'?149:119,0xf0dfbb,!!i]));
}

// A faceted stone seated in a split plinth. Preserve the existing source body
// rectangle and projectile profile. All light comes from the fixed game clock.
export function drawSeal(g:Phaser.GameObjects.Graphics,x:number,y:number,time:number,hit:boolean){
 const light=hit?0xffbe92:0xc2a1ff;
 const face=(color:number,...points:number[])=>{
  g.fillStyle(color).beginPath().moveTo(x+points[0]!,y+points[1]!);
  for(let i=2;i<points.length;i+=2)g.lineTo(x+points[i]!,y+points[i+1]!);
  g.closePath().fillPath();
 };
 g.fillStyle(0x1e142a,.48).fillEllipse(x,y-4,83,27);
 face(0x332640,-30,-12,-25,-76,-13,-101,10,-109,25,-82,30,-12,6,-3);
 face(0x79628c,-27,-18,-22,-76,-13,-100,9,-108,16,-75,10,-21);
 face(0xae96af,-22,-76,-13,-100,9,-108,-2,-85);
 face(0x51405e,-20,-22,-16,-73,0,-88,15,-74,9,-26);
 for(let i=4;i>0;i--)g.fillStyle(light,.08).fillCircle(x,y-62,11+i*(6+Math.sin(time*3)));
 face(light,-15,-61,0,-83,15,-61,0,-35);
 face(0x553995,-10,-61,0,-76,10,-61,0,-44);
 face(0xfff6fa,-5,-61,0,-70,5,-61,0,-50);
 face(0x9a8896,-31,-12,-24,-27,-5,-23,10,-16,23,-25,31,-13,4,-7);
 face(0x40344c,-31,-12,-31,-6,3,0,31,-8,31,-13,4,-7);
}
