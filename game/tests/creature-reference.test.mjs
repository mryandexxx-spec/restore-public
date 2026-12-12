import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {bestiaryData} from '../test-build/bestiary-data.js';
import {creatureData as data} from '../test-build/creature-data.js';
import {newBoss,damageHead,nextHead,heads,headWorld,headLocal,frameAt,skull,alphaContact,attackReach} from '../test-build/creature-reference-model.js';
import {pwaOptions} from '../pwa.config.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');

test('creature export provenance, image size, fingerprint, frame bounds and optional delivery are exact',()=>{
  const receipt=JSON.parse(readFileSync('art-masters/creatures/export-receipt.json'));
  for(const [file,sha]of Object.entries(receipt.inputs))assert.equal(hash(readFileSync('art-masters/creatures/'+file)),sha,file);
  assert.equal(data.frames.length,64);assert.equal(receipt.frameCount,64);
  const catalog=[...data.assets,...Object.values(bestiaryData).map(model=>model.asset)];
  assert.deepEqual(readdirSync('public/creatures').sort(),catalog.map(a=>a.file.slice('creatures/'.length)).sort());
  for(const asset of catalog){
    const bytes=readFileSync('public/'+asset.file);assert.equal(bytes.length,asset.bytes);assert.equal(hash(bytes),asset.sha256);
    assert.ok(asset.file.endsWith('-'+asset.sha256.slice(0,16)+'.webp'));assert.ok(bytes.length<=750000);
    assert.ok(asset.width<=2048&&asset.height<=2048&&asset.width*asset.height*4<=8*1024*1024);
    assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.readUInt32LE(4)+8,bytes.length);
    assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.equal(bytes.toString('ascii',12,16),'VP8X');
    const width=bytes.readUIntLE(24,3)+1,height=bytes.readUIntLE(27,3)+1;assert.deepEqual([width,height],[asset.width,asset.height]);
    const url=new URL('/restore-public/game/'+asset.file,'https://example.test');
    const route=pwaOptions.workbox.runtimeCaching[0];assert.equal(route.options.expiration.maxEntries,64);
    assert.equal(route.urlPattern({url,sameOrigin:true}),true);assert.equal(route.urlPattern({url,sameOrigin:false}),false);
    url.search='?mutable=1';assert.equal(route.urlPattern({url,sameOrigin:true}),false);
  }
  for(const [i,f] of data.frames.entries()){
    assert.equal(f.id,i);const image=data.assets.find(a=>a.key===f.key);assert.ok(image);
    assert.ok(f.x>=0&&f.y>=0&&f.x+256<=image.width&&f.y+256<=image.height);assert.equal(f.mask.length,32);
    assert.equal(alphaContact(i,{x:-1,y:0}),false);assert.equal(alphaContact(i,{x:256,y:100}),false);
  }
  assert.ok(data.assets.reduce((n,a)=>n+a.bytes,0)<900000);
});

test('all elimination orders preserve independent HP, summed total, phases and one serial scheduler',()=>{
  const orders=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  for(const order of orders){const b=newBoss();assert.equal(damageHead(b,0,-1),false);
    for(let i=0;i<3;i++){const id=order[i];assert.equal(damageHead(b,id,36),true);assert.equal(b.hp.filter((_,n)=>n!==id).reduce((a,c)=>a+c,0),(2-i)*108);
      assert.equal(damageHead(b,id,1000),true);assert.equal(b.phase,2-i);assert.equal(damageHead(b,id,36),false);
      for(let j=0;j<6;j++){const head=nextHead(b);assert.equal(head===null,b.phase===0);if(head!==null)assert.ok(b.hp[head]>0);}}
    assert.deepEqual(b.history,[3,2,1,0]);assert.equal(b.hp.reduce((a,c)=>a+c,0),0);
  }
});

test('transformed head contacts follow the painted skull in every authored frame and all roles have ground approaches',()=>{
  for(const clip of ['head-idle','head-attack','head-hit','head-down'])for(const frame of data.clips[clip].indices){
    const p=skull(frame);assert.ok(alphaContact(frame,p),'Skull contact misses visible alpha: '+frame);
    for(let id=0;id<3;id++){const w=headWorld(id,p),back=headLocal(id,w);assert.ok(Math.hypot(back.x-p.x,back.y-p.y)<1e-8);
      for(const range of Object.values(attackReach)){const approach={x:w.x-range*.75,y:w.y+16};assert.ok(approach.x>=190&&approach.x<=810&&approach.y>=105&&approach.y<=455);assert.ok(Math.hypot(w.x-approach.x,w.y-approach.y)<range);}}
  }
  for(const [name,clip]of Object.entries(data.clips)){assert.ok(clip.indices.length>=4);if(!clip.loop)assert.equal(frameAt(name,9999),clip.indices.at(-1));if(clip.event!==null)assert.ok(clip.event>=0&&clip.event<clip.indices.length);}
  const bodyCount=data.assets.filter(a=>a.key==='creature-body').length;assert.equal(bodyCount,1);assert.equal(heads.length,3);
});
