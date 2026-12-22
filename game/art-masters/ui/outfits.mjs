// Run after tsc -p tsconfig.test.json, from game/. Body-only idle crops.
import {execFileSync as exec} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {factoryFrames} from '../../test-build/factory-frames.js';
import {factoryCatalog} from '../../test-build/factory-catalog.js';
import {directClips,directAssets} from '../../test-build/direct-art.js';
import {bodyForActor,ACTOR_TEXTURE_ASSETS} from '../../test-build/actor-assets.js';
const frames=[],inputs=[];
function add(key,[x,y,w,h]){
 const {file}= [...factoryCatalog,...directAssets,...ACTOR_TEXTURE_ASSETS].find(a=>a.key===key);
 inputs.push([file,x,y,w,h]);
 frames.push('(','public/'+file,'-gravity','NorthWest','-crop',w+'x'+h+'+'+x+'+'+y,'+repage','-trim','+repage','-resize','64x88','-background','none','-gravity','center','-extent','64x88',')');
}
for(const key of ['ivan-prince','ivan-travel','yaga-forest','yaga-winter','dobrynya-mail','vasilisa-jade']){
 const k='factory-'+key;
 add(k,factoryFrames[k].idle[0]);
}
for(const look of ['forest','scarlet']){
 const clip=directClips[look+'-base'];add(clip.texture,clip.frames[0].rect);
}
for(const id of ['vanguard','warden']){
 const body=bodyForActor(id),{x,y,width,height}=body.frames.idle.rect;
 add(body.texture,[x,y,width,height]);
}
const data=exec('convert',[...frames,'+append','-quality','83','webp:-']);
const sha256=createHash('sha256').update(data).digest('hex'),path='ui/outfits-'+sha256.slice(0,12)+'.webp';
writeFileSync('public/'+path,data);
const manifest=JSON.parse(readFileSync('public/ui/manifest.json'));
manifest.assets[path]={sha256,bytes:data.length,width:640,height:88,source:'art-masters/ui/outfits.mjs',inputs,license:'RESTORE original'};
writeFileSync('public/ui/manifest.json',JSON.stringify(manifest,null,2)+'\n');
console.log(path,data.length,Object.values(manifest.assets).reduce((a,b)=>a+b.bytes,0));
