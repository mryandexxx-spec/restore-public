import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../test-build/core.js';
import * as progression from '../test-build/progression.js';
import * as content from '../test-build/content.js';
import * as factory from '../test-build/factory-content.js';
import {projectileVisual} from '../test-build/projectile-visual.js';
import {project} from '../test-build/projection.js';
import {cases,runCase} from './projectile-cases.mjs';
const api={...core,...progression,...content,...factory};
const golden=JSON.parse(readFileSync(new URL('./fixtures/projectile-parity.json',import.meta.url)));

test('all 864 original per-tick gameplay traces survive new projectile presentation facts',()=>{
  assert.equal(golden.baseline,'8dff129be1a5922e7037fe3e40b3ee96bd019a5e');
  assert.equal(golden.count,cases().length);
  // Preserve the historical combat inputs for this old golden; the owner now
  // explicitly changed ranged reach. New-range collision tests run below.
  const legacy=structuredClone(api.DEFAULT_CONTENT), ranges={staff:235,'fire-staff':215,bow:270,'composite-bow':305};
  for(const w of legacy.weapons) if(ranges[w.id]){w.range=ranges[w.id];delete w.skillRangeMultiplier;}
  for(const e of legacy.enemies)delete e.projectileHurtProfile;
  const actual=cases().map(c=>runCase({...api,DEFAULT_CONTENT:legacy},c));
  assert.equal(createHash('sha256').update(JSON.stringify(actual)).digest('hex'),golden.digest);
});
test('registered sockets, tangent and contact are continuous across both mirrored views and all distances',()=>{
  for(const item of Object.values(factory.factoryItems))for(const face of [-1,1])for(const span of [30,90,280,400]){
    const emitter={x:(item.socket[0]-273)*factory.FACTORY_SCALE*face,y:(item.socket[1]-344)*factory.FACTORY_SCALE};
    const shot={x:400,y:380,direction:{x:face,y:0},emitter,maximum:400,visualSpan:span,travelled:0};
    const ground=project(shot.x,shot.y),start=projectileVisual(shot);
    assert.equal(start.x,ground.x+emitter.x);assert.equal(start.y,ground.y+emitter.y);
    const sample=d=>projectileVisual({...shot,x:400+face*d,travelled:d});
    const a=sample(span*.4),b=sample(span*.6),dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy);
    assert.ok(Math.abs(a.dx-dx/l)<1e-8&&Math.abs(a.dy-dy/l)<1e-8,'art points along its own flight');
    const end=sample(span),target=project(400+face*span,380);
    assert.ok(Math.abs(end.x-target.x)<1e-8&&Math.abs(end.y-target.y+72)<1e-8);
    const before=sample(span-1e-6),after=sample(span+1e-6);
    assert.ok(Math.hypot(before.x-after.x,before.y-after.y)<1e-4,'no position snap at original target');
  }
});
test('contact facts snapshot the actual swept point and distinguish enemy, wall, expiry and cancellation',()=>{
  const seen=new Set();let cues=0;
  for(const c of cases().filter(c=>c.side===0&&c.distance==='mid'&&c.pattern==='single')) {
    const ids=new Set();
    runCase(api,c,s=>{
      for(const effect of s.effects)if(effect.projectile&&!ids.has(effect.id)){
        ids.add(effect.id);const cue=effect.projectile;seen.add(cue.outcome);cues++;
        assert.ok(Number.isFinite(projectileVisual(cue.shot).x));
        if(cue.outcome==='enemy')assert.ok(cue.targetId);
        if(cue.outcome==='expire')assert.ok(Math.abs(cue.shot.travelled-cue.shot.maximum)<1e-7);
        const before=structuredClone(cue);projectileVisual(cue.shot);assert.deepEqual(cue,before);
        assert.equal(cue.shot.heroId,c.weapon.includes('bow')?'ivan':'yaga');
      }
      if(c.outcome==='cancel'||c.outcome==='swap')assert.equal(ids.size,0);
    });
  }
  assert.ok(cues>0);assert.deepEqual([...seen].sort(),['enemy','expire','wall']);
});
test('original projectile texture has three bounded cells, no external inputs, and offline coverage',()=>{
  const svg=readFileSync(new URL('../public/actors/projectile-feel.svg',import.meta.url),'utf8');
  assert.match(svg,/width="288" height="48"/);assert.ok(Buffer.byteLength(svg)<6000);
  assert.doesNotMatch(svg,/<script|<image|href=|filter=/i);
  assert.match(readFileSync(new URL('../pwa.config.mjs',import.meta.url),'utf8'),/actors\/\*\.\{svg,json,png,webp\}/);
});

test('extended ranged reach hits beyond the old range and retains wall collision',()=>{
  const old={staff:235,'fire-staff':215,bow:270,'composite-bow':305};
  for(const weapon of Object.keys(old)) {
    const def=api.DEFAULT_CONTENT.weapons.find(w=>w.id===weapon);
    assert.ok(def.range>=old[weapon]*1.45);
    const c={weapon,distance:'edge',direction:{x:1,y:0},side:0,pattern:'single',outcome:'hit'};
    assert.ok(runCase(api,c).damage>0,weapon+' cannot hit at extended edge');
    assert.equal(runCase(api,{...c,distance:'mid',outcome:'wall'}).damage,0);
  }
});
