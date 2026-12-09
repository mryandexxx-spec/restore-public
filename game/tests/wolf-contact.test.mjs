import {test} from 'node:test';
import assert from 'node:assert/strict';
import {creatureData} from '../test-build/creature-data.js';
import {encounterArtContact,wolfFrame,WOLF_SCALE,WOLF_ORIGIN_X,WOLF_ORIGIN_Y} from '../test-build/encounter-art-model.js';
import {project,ISO_X,ISO_Y} from '../test-build/projection.js';

test('enlarged wolf projectile contacts match painted cells, including transparent gaps, all poses and both mirrors',()=>{
 for(const [name,clip]of Object.entries(creatureData.clips).filter(([name])=>name.startsWith('wolf-'))){
  for(const [i,id]of clip.indices.entries())for(const mirror of [1,-1]){
   const e={art:'wolf',x:800,y:500,hp:name==='wolf-death'?0:1,pose:name==='wolf-walk'?'walk':name==='wolf-hit'?'hit':'idle',poseTime:(i+.1)/clip.fps,facing:{x:mirror,y:0},telegraph:null};
   if(name==='wolf-attack'){
    if(i<clip.event)e.telegraph={duration:clip.event/clip.fps,remaining:(clip.event-i-.1)/clip.fps};
    else{e.pose='attack';e.poseTime=(i-clip.event+.1)/clip.fps;}
   }
   assert.equal(wolfFrame(e),id);
   const frame=creatureData.frames[id],foot=project(e.x,e.y);
   for(let row=0;row<32;row++)for(let col=0;col<32;col++){
    const px=foot.x+(col*8+4-WOLF_ORIGIN_X)*WOLF_SCALE*mirror,py=foot.y+(row*8+4-WOLF_ORIGIN_Y)*WOLF_SCALE;
    // Put the actual flight's visible point at this authored cell centre.
    const shot={x:(px/ISO_X+(py+72)/ISO_Y)/2,y:((py+72)/ISO_Y-px/ISO_X)/2,direction:{x:1,y:0},travelled:1,maximum:1,emitter:{x:0,y:-72},spec:{visual:'arrow',speed:600,radius:3}};
    assert.equal(encounterArtContact(shot,0,e)!==null,!!((frame.mask[row]>>>col)&1),`${name}/${i}/${mirror}/${col},${row}`);
   }
  }
 }
});
