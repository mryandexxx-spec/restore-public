import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {extractTextures} from '../src/textures.mjs';
import {createCharacter,compileOutfit} from '../src/character.mjs';
import {authorMotions,CLIPS} from '../src/motions.mjs';
import {exportClip,hash} from '../src/export.mjs';
import {encodePng} from '../vendor/rigby/src/mcp/png.js';
import {zip} from '../vendor/rigby/src/editor/zip.js';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),out=path.join(root,'dist');
await fs.mkdir(out,{recursive:true});
const source=await fs.readFile(path.join(root,'assets/guardian-parts.png'));
const bodyStudy=await fs.readFile(path.join(root,'assets/guardian-body-study.png'));
const textures=extractTextures(source,bodyStudy),character=createCharacter(textures);authorMotions(character);
const document=character.doc;const all={schema:1,character:document.name,view:'three-quarter-front-right',qualification:'experimental; owner visual acceptance pending',outfits:{}};
const files={};let decoded=0;
for(const outfit of ['teal','ochre']){
 const doc=compileOutfit(document,outfit);const entries=[{path:'project.json',bytes:new TextEncoder().encode(doc.toJson())}];
 for(const [name,tex] of textures)entries.push({path:'images/'+name+'.png',bytes:encodePng(tex)});
 const project=zip(entries);await fs.writeFile(path.join(out,outfit+'.rigby'),project);
 all.outfits[outfit]={};
 for(const clip of Object.keys(CLIPS)){
  const {output,metadata}=exportClip(doc,textures,clip,character.ids);
  for(const file of output.files){
   const filename=outfit+'-'+file.path;let bytes;
   if(file.png){bytes=encodePng({width:file.png.width,height:file.png.height,data:file.png.rgba});decoded+=file.png.width*file.png.height*4;}
   else {const json=JSON.parse(file.text);if(json.meta?.image)json.meta.image=outfit+'-'+json.meta.image;bytes=JSON.stringify(json);}
   await fs.writeFile(path.join(out,filename),bytes);files[filename]=hash(typeof bytes==='string'?bytes:bytes);
  }
  all.outfits[outfit][clip]={...metadata,atlas:outfit+'-'+clip+'.json',image:outfit+'-'+clip+'.png'};
 }
}
if(decoded>32*1024*1024)throw Error('Fixture decoded atlas budget exceeded');
await fs.writeFile(path.join(out,'animations.json'),JSON.stringify(all));
await fs.copyFile(path.join(root,'src/viewer.html'),path.join(out,'index.html'));
await fs.copyFile(path.join(root,'src/viewer.mjs'),path.join(out,'viewer.mjs'));
// Reuse accepted original world pixels read-only, without touching game/.
for(const name of ['landscape-kit.png','pine.png'])await fs.copyFile(path.join(root,'../../game/public/world',name),path.join(out,name));
const manifest={schema:1,sourceSha:process.env.FACTORY_SOURCE_SHA??'UNBOUND',baseSha:process.env.FACTORY_BASE_SHA??'UNBOUND',engine:{repository:'jaisurya-dev-art/rigby2d',commit:'2e06806d29a09ccbd3b535f148b1dfce67410383',version:'0.6.2',renderer:'upstream SoftRenderer'},sourceImageHash:hash(source),bodyStudyHash:hash(bodyStudy),files,decodedAtlasBytes:decoded,clips:Object.keys(CLIPS),outfits:['teal','ochre'],source:'Original parts and registered body study',limits:{maxAtlas:2048,maxRawBatchFrames:64,maxRawBatchBytes:67108864},excluded:['game integration','other views','sustained device tests','commercial quality approval']};
await fs.writeFile(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2));
const names=await fs.readdir(out);let size=0;for(const n of names)size+=(await fs.stat(path.join(out,n))).size;if(size>10*1024*1024)throw Error('Fixture output exceeds 10 MiB');
console.log(JSON.stringify({status:'BUILT',source:manifest.sourceSha,files:names.length,bytes:size,decodedAtlasBytes:decoded,renderer:manifest.engine.renderer}));
