import {createHash} from 'node:crypto';
import {Pose} from '../vendor/rigby/src/core/pose.js';
import {imageLookup} from '../vendor/rigby/src/core/draw.js';
import {buildSpriteSheet,frameCount,estimateSheet} from '../vendor/rigby/src/editor/spritesheet.js';
import {CLIPS} from './motions.mjs';
export const FPS=20,SCALE=.5;
export const hash=value=>createHash('sha256').update(typeof value==='string'?value:Buffer.from(value)).digest('hex');
export function guardPixels(width,height,count){if(![width,height,count].every(v=>Number.isFinite(v)&&v>0)||count>64||width*height*count*4>64*1024*1024)throw Error('CPU batch budget exceeded');}
export function exportClip(doc,textures,name,ids){
 const spec=CLIPS[name];if(!spec)throw Error('Unsupported motion: '+name);
 const options={fps:FPS,scale:SCALE,loop:spec.loop,maxWidth:2048,padding:2,trim:true,dedupe:true};
 const estimate=estimateSheet(doc,[name],options);if(!estimate)throw Error('Empty character');
 // estimateSheet does not expose a stable frame size API; bounds are sampled without pixels.
 const count=frameCount(spec.duration,FPS,spec.loop);
 guardPixels(600,600,count); // conservative maximum for this bounded original fixture
 const output=buildSpriteSheet(doc,imageLookup(textures),{...options,name,animations:[name],format:'json'});
 if(output.gpu)throw Error('CPU qualification unexpectedly changed renderer');
 const snapshots=[];const anim=doc.animations.find(a=>a.name===name);
 for(let i=0;i<count;i++){
  const pose=new Pose(doc);pose.apply(doc,anim,Math.min(i/FPS,spec.duration),1);pose.updateWorld(doc);
  const socket=n=>pose.world[ids[n]].apply([0,0]);snapshots.push({time:i/FPS,handNear:socket('hand_near'),handFar:socket('hand_far'),footNear:socket('foot_near'),footFar:socket('foot_far')});
 }
 const events=anim.events.map(e=>({...e,frame:Math.round(e.time*FPS),sampleTime:Math.round(e.time*FPS)/FPS}));
 return {output,metadata:{name,fps:FPS,duration:spec.duration,loop:spec.loop,frameCount:count,nominalSpeed:spec.nominalSpeed??0,events,sockets:snapshots,coordinates:'native Y-up world units; multiply by atlas scale before applying trim/pivot',scale:SCALE,motionHash:hash(JSON.stringify(anim))}};
}
