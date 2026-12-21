import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {extractTextures} from '../src/textures.mjs';
import {createCharacter,compileOutfit} from '../src/character.mjs';
import {authorMotions,CLIPS} from '../src/motions.mjs';
import {exportClip,guardPixels,hash} from '../src/export.mjs';
const textures=extractTextures(fs.readFileSync(new URL('../assets/guardian-parts.png',import.meta.url)),fs.readFileSync(new URL('../assets/guardian-body-study.png',import.meta.url)));
const character=createCharacter(textures);authorMotions(character);
test('native original rig is valid, weighted, and contains all three combat families',()=>{assert.equal(character.doc.validate(),null);assert.ok(character.doc.slots.some(s=>s.attachments.some(a=>a.weights)));assert.deepEqual(character.doc.animations.map(a=>a.name),['idle','walk','sword','bow','cast']);});
test('a different costume changes shape source and keeps all authored motion bytes',()=>{const a=compileOutfit(character.doc,'teal'),b=compileOutfit(character.doc,'ochre');assert.equal(JSON.stringify(a.animations),JSON.stringify(b.animations));assert.notEqual(a.slots[character.slots.torso].attachments[0].image,b.slots[character.slots.torso].attachments[0].image);assert.throws(()=>compileOutfit(a,'unknown'),/Unsupported/);});
test('sword, bow and cast events survive export once, loop and one-shot endpoints differ',()=>{for(const name of ['sword','bow','cast']){const {metadata,output}=exportClip(character.doc,textures,name,character.ids);assert.equal(metadata.events.length,1);const e=metadata.events[0];assert.ok(Math.abs(e.time-e.sampleTime)<=.5/metadata.fps+1e-8);assert.equal(metadata.sockets.at(-1).time,CLIPS[name].duration);assert.equal(output.gpu,false);}const {metadata}=exportClip(character.doc,textures,'walk',character.ids);assert.equal(metadata.frameCount,20);assert.equal(metadata.sockets.at(-1).time,.95);});
test('frozen CPU source renders identical pixels and metadata on a second release build',()=>{const a=exportClip(character.doc,textures,'bow',character.ids),b=exportClip(character.doc,textures,'bow',character.ids);assert.equal(JSON.stringify(a.metadata),JSON.stringify(b.metadata));const pixelHashes=x=>x.output.files.filter(f=>f.png).map(f=>hash(f.png.rgba));assert.deepEqual(pixelHashes(a),pixelHashes(b));});
test('oversized or unbounded jobs fail before rendering',()=>{assert.throws(()=>guardPixels(1000,1000,65),/budget/);assert.throws(()=>guardPixels(10000,10000,1),/budget/);assert.throws(()=>guardPixels(NaN,1,1),/budget/);});
test('preflight uses real native frame bounds rather than an assumed canvas',()=>{const doc=character.doc.clone();doc.slots[character.slots.sword].attachments[0].width=100000;assert.throws(()=>exportClip(doc,textures,'sword',character.ids),/budget/);});

test('at full draw the near elbow clears the shoulder and the extended hand aims forward', async () => {
  const {Pose} = await import('../vendor/rigby/src/core/pose.js');
  const {doc,ids} = character;
  const pose = new Pose(doc);
  pose.apply(doc,doc.animations.find(clip => clip.name === 'bow'),.9,1);
  pose.updateWorld(doc);
  assert.ok(pose.world[ids.forearm_near].tx < pose.world[ids.upperarm_near].tx - 12);
  assert.ok(pose.world[ids.mount_far].tx > pose.world[ids.upperarm_far].tx + 100);
  assert.ok(Math.abs(pose.world[ids.mount_far].ty - pose.world[ids.mount_near].ty) < 14);
});

// These are the two actions where the first master actually lost visible pieces.
// At this export scale, ten opaque pixels distinguish a hand from edge noise.
function largeIslands(png, rect) {
  const {w,h,x,y}=rect;
  const mask=new Uint8Array(w*h), queue=new Int32Array(w*h);
  for(let row=0; row<h; row++) for(let col=0; col<w; col++)
    mask[row*w+col]=png.rgba[4*((row+y)*png.width+x+col)+3]>=64;
  let islands=0;
  for(let start=0; start<mask.length; start++) {
    if(!mask[start]) continue;
    let tail=1; queue[0]=start; mask[start]=0;
    for(let i=0; i<tail; i++) {
      const px=queue[i]%w, py=Math.floor(queue[i]/w);
      for(let ny=Math.max(0,py-1); ny<=Math.min(h-1,py+1); ny++)
        for(let nx=Math.max(0,px-1); nx<=Math.min(w-1,px+1); nx++) {
          const index=ny*w+nx;
          if(mask[index]) {mask[index]=0; queue[tail++]=index;}
        }
    }
    if(tail>=10) islands++;
  }
  return islands;
}
test('walk and cast keep the rendered figure connected throughout both outfits',()=>{
  for(const outfit of ['teal','ochre']) for(const clip of ['walk','cast']) {
    const doc=compileOutfit(character.doc,outfit);
    const {output}=exportClip(doc,textures,clip,character.ids);
    const png=output.files.find(file=>file.png).png;
    const {frames}=JSON.parse(output.files.find(file=>file.path.endsWith('.json')).text);
    for(const [name,{frame}] of Object.entries(frames))
      assert.equal(largeIslands(png,frame),1,outfit+' '+name);
  }
});

test('both knees lead toward +X in swing, arms counter-swing and the supporting boot stays planted',async()=>{
  const {Pose}=await import('../vendor/rigby/src/core/pose.js');
  const {doc,ids}=character, walk=doc.animations.find(clip=>clip.name==='walk');
  function joints(time,side){
    const pose=new Pose(doc);pose.apply(doc,walk,time,1);pose.updateWorld(doc);
    return ['thigh_','shin_','foot_','upperarm_','hand_'].map(n=>pose.world[ids[n+side]]);
  }
  for(const [side,stance] of [['near',0],['far',.5]]){
    const phase=t=>(t+stance)%1;
    const planted=joints(phase(0),side)[2].tx;
    for(let tick=0;tick<=10;tick++){
      const t=tick/20, foot=joints(phase(t),side)[2];
      assert.ok(Math.abs(foot.tx+t*CLIPS.walk.nominalSpeed-planted)<1,side+' stance slide');
      assert.ok(Math.abs(foot.ty)<1,side+' stance lift');
    }
    for(const t of [.6,.7,.75,.8,.9]){
      const [hip,knee,foot]=joints(phase(t),side);
      const axisAtKnee=hip.tx+(foot.tx-hip.tx)*(knee.ty-hip.ty)/(foot.ty-hip.ty);
      assert.ok(knee.tx-axisAtKnee>12,side+' reversed knee at '+t);
    }
    const a=joints(phase(0),side), b=joints(phase(.5),side);
    assert.ok((b[4].tx-b[3].tx)-(a[4].tx-a[3].tx)>35,side+' arm swing');
  }
});
