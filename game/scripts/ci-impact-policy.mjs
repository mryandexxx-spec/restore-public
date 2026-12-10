// Reviewed path families at main 248e9ad1bafcc73ee96063f9c23307e56454e831; shadow proposals only.
// The runtime entry graph is not proof of behavioral noninterference.
import assert from 'node:assert/strict';

export const shardOrder=Object.freeze(['foundation','foundation-full','resource-ui','direct','factory','creature','map-forward','map-reverse','platform']);
export const sourceFamilies=Object.freeze({
  "game/src/assets.ts": "core",
  "game/src/battle-resume.ts": "core",
  "game/src/body-hit-data.ts": "core",
  "game/src/clock.ts": "core",
  "game/src/commerce.ts": "core",
  "game/src/content.ts": "core",
  "game/src/core.ts": "core",
  "game/src/encounter-art-model.ts": "core",
  "game/src/env.d.ts": "core",
  "game/src/graybox-layout.ts": "core",
  "game/src/input.ts": "core",
  "game/src/main.ts": "core",
  "game/src/mock-commerce.ts": "core",
  "game/src/persistence.ts": "core",
  "game/src/progression.ts": "core",
  "game/src/projectile-body.ts": "core",
  "game/src/projectiles.ts": "core",
  "game/src/projection.ts": "core",
  "game/src/renderer.ts": "core",
  "game/src/waterway.ts": "core",
  "game/src/pwa.ts": "platform",
  "game/src/pwa-updates.ts": "platform",
  "game/src/worker-readiness.ts": "platform",
  "game/src/actor-art-data.ts": "actor",
  "game/src/actor-assets.ts": "actor",
  "game/src/painted-actor.ts": "actor",
  "game/src/factory-actor.ts": "factory",
  "game/src/factory-catalog.ts": "factory",
  "game/src/factory-content.ts": "factory",
  "game/src/factory-frames.ts": "factory",
  "game/src/factory-plan.ts": "factory",
  "game/src/factory-residency.ts": "factory",
  "game/src/creature-data.ts": "creature",
  "game/src/creature-packs.ts": "creature",
  "game/src/creature-reference-model.ts": "creature",
  "game/src/creature-reference.ts": "reference",
  "game/src/creature-reference.css": "reference",
  "game/src/reference-platform.ts": "reference",
  "game/src/graybox-art.ts": "map",
  "game/src/graybox-content.ts": "map",
  "game/src/map-navigation.ts": "map",
  "game/src/map-ui.ts": "map",
  "game/src/map-ui.css": "map",
  "game/src/arena-art.ts": "world",
  "game/src/grass-assets.ts": "world",
  "game/src/landscape-assets.ts": "world",
  "game/src/landscape-edge.ts": "world",
  "game/src/meadow-art.ts": "world",
  "game/src/meadow-layout.ts": "world",
  "game/src/scene-atmosphere.ts": "world",
  "game/src/scenery-light.ts": "world",
  "game/src/terrain-art.ts": "world",
  "game/src/terrain-layout.ts": "world",
  "game/src/world-art.ts": "world",
  "game/src/world-assets.ts": "world",
  "game/src/style.css": "ui",
  "game/src/ui-actors.ts": "ui",
  "game/src/ui-assets.ts": "ui",
  "game/src/ui-factory.ts": "ui",
  "game/src/ui-r5.css": "ui",
  "game/src/actor-accent.ts": "combat",
  "game/src/audio.ts": "combat",
  "game/src/combat-art.ts": "combat",
  "game/src/combat-cues.ts": "combat",
  "game/src/combat-feedback.ts": "combat",
  "game/src/direct-actor.ts": "combat",
  "game/src/direct-art.ts": "combat",
  "game/src/direct-art-data.ts": "combat",
  "game/src/feedback.ts": "combat",
  "game/src/projectile-art.ts": "combat",
  "game/src/projectile-feel.ts": "combat",
  "game/src/projectile-visual.ts": "combat",
  "game/src/sound-recipes.ts": "combat"
});
const auditedPublic=new Set([
  "game/public/actors/README.md",
  "game/public/actors/direct-forest-base.webp",
  "game/public/actors/direct-forest-bow.webp",
  "game/public/actors/direct-forest-cast.webp",
  "game/public/actors/direct-forest-composite.webp",
  "game/public/actors/direct-held-bows.webp",
  "game/public/actors/direct-provenance.json",
  "game/public/actors/direct-scarlet-base.webp",
  "game/public/actors/direct-scarlet-bow.webp",
  "game/public/actors/direct-scarlet-cast.webp",
  "game/public/actors/direct-scarlet-composite.webp",
  "game/public/actors/equipment.webp",
  "game/public/actors/factory-ivan-birch-d8f618a925937d86.webp",
  "game/public/actors/factory-ivan-hunter-85274fc2dbac7996.webp",
  "game/public/actors/factory-ivan-prince-fc64e6d64791fd89.webp",
  "game/public/actors/factory-ivan-travel-e0e7d5ebcaeb170f.webp",
  "game/public/actors/factory-yaga-broom-f9ab768366371349.webp",
  "game/public/actors/factory-yaga-forest-ae0490f9ef1b6c9b.webp",
  "game/public/actors/factory-yaga-staff-05797db3508c3f80.webp",
  "game/public/actors/factory-yaga-winter-6a90aba67ffad2b3.webp",
  "game/public/actors/guardian-variant.webp",
  "game/public/actors/guardian.webp",
  "game/public/actors/projectile-feel.svg",
  "game/public/actors/provenance.json",
  "game/public/actors/shadow-guardian.webp",
  "game/public/actors/technical-atlas.json",
  "game/public/actors/technical-atlas.svg",
  "game/public/creatures/creature-body-4015aa2357c60a2b.webp",
  "game/public/creatures/creature-heads-a-9fc1b010fa969387.webp",
  "game/public/creatures/creature-wolf-a-6f8aa01c69905194.webp",
  "game/public/creatures/creature-wolf-b-cf730e625a06f48e.webp",
  "game/public/manifest.webmanifest",
  "game/public/maps/adventure.svg",
  "game/public/maps/world.svg",
  "game/public/pwa-updates.js",
  "game/public/ui/detail-ivan-c1399ccec453.webp",
  "game/public/ui/detail-vanguard-5152f8b55d67.webp",
  "game/public/ui/detail-yaga-1393beea163b.webp",
  "game/public/ui/manifest.json",
  "game/public/ui/portrait-ivan-5a703d79a94f.webp",
  "game/public/ui/portrait-ranger-84c73d6c1143.webp",
  "game/public/ui/portrait-vanguard-2196d3dde71c.webp",
  "game/public/ui/portrait-warden-53b3fbf7e6ba.webp",
  "game/public/ui/portrait-yaga-27df55f7bd3e.webp",
  "game/public/ui/r4-hero-arch-74ef8ec1c18d.png",
  "game/public/ui/r5-action-a62adb2e6e6a.png",
  "game/public/ui/r5-page-71ee907f0d4b.png",
  "game/public/ui/r5-paper-a643bd26489d.png",
  "game/public/ui/r5-seal-1c4ae10909a5.png",
  "game/public/ui/r5-shield-9f564aaf32b9.png",
  "game/public/ui/r5-title-785804897cfd.png",
  "game/public/ui/r5-woven-56cbb3f62e37.png",
  "game/public/ui/sentinel-9a891fd92e69.webp",
  "game/public/ui/symbols-a7b22379bbbd.svg",
  "game/public/world/bridge-ready.webp",
  "game/public/world/bridge-ruined.webp",
  "game/public/world/forge-ready.webp",
  "game/public/world/forge-ruined.webp",
  "game/public/world/landscape-kit.webp",
  "game/public/world/meadow-grass.webp",
  "game/public/world/pine.webp",
  "game/public/world/provenance.json",
  "game/public/world/rock.webp"
]);
const auditedTests=new Set([
  "game/tests/actor-assets.test.mjs",
  "game/tests/actor-render-check.mjs",
  "game/tests/build-contract.test.mjs",
  "game/tests/ci-evidence.test.mjs",
  "game/tests/ci-shards.test.mjs",
  "game/tests/combat-integration.test.mjs",
  "game/tests/controlled-boot.mjs",
  "game/tests/core.test.mjs",
  "game/tests/creature-reference.test.mjs",
  "game/tests/creature-smoke.mjs",
  "game/tests/direct-assets.test.mjs",
  "game/tests/direct-combat-smoke.mjs",
  "game/tests/factory-game-smoke.mjs",
  "game/tests/feedback-cases.mjs",
  "game/tests/feedback-review.html",
  "game/tests/feedback-review.mjs",
  "game/tests/feedback-review.ts",
  "game/tests/feedback.test.mjs",
  "game/tests/fixtures/feedback-parity.json",
  "game/tests/fixtures/projectile-parity.json",
  "game/tests/gl-allocation-probe.mjs",
  "game/tests/graybox-smoke.mjs",
  "game/tests/graybox.test.mjs",
  "game/tests/image-info.mjs",
  "game/tests/meadow-layout.test.mjs",
  "game/tests/meadow-render-check.mjs",
  "game/tests/mixed-roster-smoke.mjs",
  "game/tests/persistence.test.mjs",
  "game/tests/preview-requests.mjs",
  "game/tests/preview-requests.test.mjs",
  "game/tests/progression.test.mjs",
  "game/tests/projectile-cases.mjs",
  "game/tests/projectile-feel.test.mjs",
  "game/tests/projectile-review.html",
  "game/tests/projectile-review.mjs",
  "game/tests/projectile-review.ts",
  "game/tests/projectiles.test.mjs",
  "game/tests/pwa-smoke.mjs",
  "game/tests/pwa-updates.test.mjs",
  "game/tests/reference-update-smoke.mjs",
  "game/tests/release-check.mjs",
  "game/tests/resource-budget.test.mjs",
  "game/tests/resource-cancel-smoke.mjs",
  "game/tests/resource-smoke.mjs",
  "game/tests/sensory.test.mjs",
  "game/tests/smoke.mjs",
  "game/tests/tactical-kit.test.mjs",
  "game/tests/terrain-render-check.mjs",
  "game/tests/terrain.test.mjs",
  "game/tests/ui-actions.mjs",
  "game/tests/ui-art.test.mjs",
  "game/tests/ui-r5-smoke.mjs",
  "game/tests/unified-geometry.test.mjs",
  "game/tests/video-evidence.mjs",
  "game/tests/wolf-contact.test.mjs",
  "game/tests/worker-readiness.test.mjs",
  "game/tests/world-assets.test.mjs"
]);
const ordinary=shardOrder.filter(name=>name!=='creature');
export const families=Object.freeze({
  core:{shards:shardOrder,why:'Shared simulation, layout, collision, input, transactions, boot or rendering'},
  platform:{shards:shardOrder,why:'Worker, update, persistence and controlled boot contract'},
  actor:{shards:shardOrder,why:'Common actor/body geometry, reference art, render and resource contracts'},
  factory:{shards:shardOrder,why:'Factory roster, mixed combat, equipment, map kits, optional packs and reference roster'},
  creature:{shards:shardOrder,why:'Creature packs/model used by reference and ordinary encounters, hit logic, caching and map routes'},
  reference:{shards:['foundation','creature','platform'],why:'Dedicated reference entry and migration/worker coverage plus common game checks'},
  map:{shards:ordinary,why:'Both map routes, ordinary entry, shared UI and persistence, legacy return and offline'},
  mapOverlay:{shards:['foundation','resource-ui','map-forward','map-reverse','platform'],why:'Map overlay, map UI/routes, ordinary boot and cache/resource contract'},
  world:{shards:ordinary,why:'World/arena scenes, movement, collision, art, resources and offline ordinary routes'},
  ui:{shards:ordinary,why:'Ordinary UI commands, portraits/equipment, rotation, touch and persistence'},
  combat:{shards:ordinary,why:'Ordinary combat variants, factory/mixed, map encounters, feedback and busy-worker gate'},
});
export const browserRoots=Object.freeze({
  foundation:['game/tests/common-smoke.mjs'],
  'foundation-full':['game/tests/smoke.mjs'],
  'resource-ui':['game/tests/resource-cancel-smoke.mjs','game/tests/resource-smoke.mjs','game/tests/ui-r5-smoke.mjs'],
  direct:['game/tests/direct-combat-smoke.mjs'],
  factory:['game/tests/factory-game-smoke.mjs'],
  creature:['game/tests/creature-smoke.mjs','game/tests/reference-update-smoke.mjs'],
  'map-forward':['game/tests/graybox-smoke.mjs'],
  'map-reverse':['game/tests/graybox-smoke.mjs'],
  platform:['game/tests/pwa-smoke.mjs'],
});
export const fixtureEdges=Object.freeze({
  'game/tests/feedback-review.mjs':['game/tests/feedback-review.html'],
  'game/tests/projectile-review.mjs':['game/tests/projectile-review.html'],
});
const runtimeRoots=['game/index.html','game/creatures.html'];
export function reachable(graph,roots) {
  const seen=new Set(),pending=[...roots];
  while(pending.length){
    const path=pending.pop();if(seen.has(path))continue;seen.add(path);
    const node=graph.nodes[path];if(node)pending.push(...node.modules,...node.assets);
  }
  return seen;
}
function assetFamily(path) {
  if(/^game\/public\/actors\/factory-[a-z-]+-[a-f0-9]{16}\.webp$/.test(path))return 'factory';
  if(/^game\/public\/creatures\/creature-[a-z-]+-[a-f0-9]{16}\.webp$/.test(path))return 'creature';
  if(/^game\/public\/actors\/direct-/.test(path)||path==='game/public/actors/projectile-feel.svg')return 'combat';
  if(path.startsWith('game/public/actors/'))return 'actor';
  if(path.startsWith('game/public/maps/'))return 'mapOverlay';
  if(path.startsWith('game/public/ui/'))return 'ui';
  if(path.startsWith('game/public/world/'))return 'world';
  if(/^game\/public\/(?:manifest\.webmanifest|pwa-updates\.js)$/.test(path))return 'platform';
  return null;
}
function declared(graph,path){return Object.values(graph.nodes).some(node=>node.assets.includes(path));}
const signature=(node,key)=>JSON.stringify([...(node?.[key]||[])].sort());
const differs=(a,b,key)=>signature(a,key)!==signature(b,key);
function docsOnly(path){return path==='game/README.md'||path.startsWith('game/docs/');}
function infra(path){return path==='.github/workflows/game.yml'||path==='.github/workflows/lab-pages.yml'||/^game\/(?:scripts\/|\.gitignore$|package(?:-lock)?\.json$|(?:vite|pwa)\.config\.mjs$|tsconfig.*\.json$)/.test(path)||/^qualify\/package(?:-lock)?\.json$/.test(path);}
function isPolicy(path){return /^game\/(?:scripts\/ci-|tests\/ci-)/.test(path)||path==='.github/workflows/game.yml';}

export function previewImpact(changes,before,after) {
  assert.ok(Array.isArray(changes)&&before&&after,'Both Git snapshots required');
  const selected=new Set(['foundation']),reasons=[],unknown=[],reviews=[];
  const needReview=(path,reason)=>reviews.push({path,reason});
  const add=names=>{for(const name of names)selected.add(name);};
  const snapshots=[before,after],consumers=Object.fromEntries(shardOrder.map(name=>[name,snapshots.map(g=>reachable(g,browserRoots[name]))]));
  const entries=Object.fromEntries(runtimeRoots.map(root=>[root,snapshots.map(g=>reachable(g,[root]))]));
  const unit=snapshots.map(g=>reachable(g,g.unitRoots));
  for(const g of snapshots){
    for(const error of g.errors)needReview(error.path,'Graph could not be parsed: '+error.reason);
    for(const [path,node] of Object.entries(g.nodes))if(node.unresolved.length)needReview(path,'Unresolved dependency: '+node.unresolved.join(', '));
  }
  const bfiles=new Set(before.files),hfiles=new Set(after.files),seen=new Set();
  for(const {path,status} of changes){
    assert.ok(typeof path==='string'&&path.length>0&&typeof status==='string');
    if(seen.has(path)){needReview(path,'Duplicate changed path');continue;}seen.add(path);
    const old=bfiles.has(path),now=hfiles.has(path),a=before.nodes[path],b=after.nodes[path];
    if(!({A:!old&&now,D:old&&!now,M:old&&now,T:old&&now})[status])needReview(path,'Unexpected diff status or inconsistent base/head path');
    if(docsOnly(path)){reasons.push({path,status,reason:'Documentation only',shards:[]});continue;}
    const usedBy=shardOrder.filter(name=>consumers[name].some(s=>s.has(path)));
    const runtimeEntries=runtimeRoots.filter(root=>entries[root].some(s=>s.has(path)));
    let family=sourceFamilies[path],why,owned=[];
    if(infra(path)||isPolicy(path)){
      owned=shardOrder;why='Shared build, CI policy, generator, publisher or locked dependency';
      if(isPolicy(path))needReview(path,'Selector or gate policy cannot self-authorise exclusions');
      if(!path.startsWith('game/')&&path!=='.github/workflows/game.yml')needReview(path,'Shared historical/publisher dependency needs separate review');
    }else if(path==='game/index.html')family='core';
    else if(path==='game/creatures.html')family='reference';
    else if(path.startsWith('game/public/')){
      family=assetFamily(path);
      if(!family||(!auditedPublic.has(path)&&!declared(before,path)&&!declared(after,path))){
        unknown.push(path);needReview(path,'New or unowned public asset has no declared dependency');
      }
    }else if(path.startsWith('game/tests/')){
      if(status==='D'||status==='T')needReview(path,'Test or fixture removed/replaced; review coverage loss');
      if(status==='A'&&!path.endsWith('.test.mjs'))needReview(path,'New test helper/fixture needs ownership review');
      if(path.endsWith('.test.mjs')){owned=['foundation'];why='All unit tests are mandatory; add browser consumers below';}
      else if(usedBy.length){owned=usedBy;why='Transitive test consumer(s), including fixture and dynamic literal edges';}
      else if(auditedTests.has(path)&&unit.some(s=>s.has(path))){owned=['foundation'];why='Transitive mandatory unit helper';}
      else{unknown.push(path);needReview(path,'Unowned test/helper/fixture requires an active test owner');}
    }else if(path.startsWith('game/art-masters/')){
      owned=shardOrder;why='Offline art pipeline and derivative/provenance review';
      needReview(path,'Verify matching generated assets and art provenance');
    }else if(!family){
      unknown.push(path);needReview(path,'No audited behavioral ownership (including external/historical paths)');
    }
    if(family){
      const rule=families[family];assert.ok(rule,'Unknown family '+family);
      owned=[...rule.shards];why=rule.why;
      if(runtimeEntries.includes('game/creatures.html')&&!owned.includes('creature'))owned.push('creature');
      if(family==='reference'&&runtimeEntries.includes('game/index.html')){
        owned=[...shardOrder];needReview(path,'Previously reference-only code is reachable from ordinary game');
      }
    }
    if(path.startsWith('game/src/')&&status!=='M')needReview(path,'Added, deleted or type-changed runtime source needs ownership/coverage review');
    if(a&&b&&differs(a,b,'modules'))needReview(path,'Base/head local module graph changed; review new and removed edges');
    if(a&&b&&differs(a,b,'opaque'))needReview(path,'Base/head computed/external dependency or loader expression changed');
    if((!a||!b)&&((a?.opaque.length||0)+(b?.opaque.length||0)>0))needReview(path,'Computed dependency added or removed with a file');
    const chosen=shardOrder.filter(name=>owned.includes(name)||usedBy.includes(name)||name==='foundation');
    add(chosen);
    reasons.push({path,status,family:family||null,reason:why||'Unreviewed ownership',runtimeEntries,browserConsumers:usedBy,
      modulesAdded:(b?.modules||[]).filter(x=>!(a?.modules||[]).includes(x)),
      modulesRemoved:(a?.modules||[]).filter(x=>!(b?.modules||[]).includes(x)),
      assetsAdded:(b?.assets||[]).filter(x=>!(a?.assets||[]).includes(x)),
      assetsRemoved:(a?.assets||[]).filter(x=>!(b?.assets||[]).includes(x)),shards:chosen});
  }
  if(!changes.length)needReview('(diff)','Empty diff requires explicit review');
  const reviewRequired=reviews.length>0;if(reviewRequired)add(shardOrder);
  return {schema:2,mode:'shadow-only-no-exclusions',reviewRequired,proposed:shardOrder.filter(n=>selected.has(n)),executed:[...shardOrder],
    mandatory:['foundation'],unknown:[...new Set(unknown)].sort(),reviews,reasons,
    graphSummary:{baseNodes:Object.keys(before.nodes).length,headNodes:Object.keys(after.nodes).length,baseFiles:before.files.length,headFiles:after.files.length,
      baseErrors:before.errors,headErrors:after.errors,baseOpaque:Object.values(before.nodes).reduce((n,x)=>n+x.opaque.length,0),headOpaque:Object.values(after.nodes).reduce((n,x)=>n+x.opaque.length,0)},
    proposedExclusions:shardOrder.filter(name=>!selected.has(name)).map(shard=>({shard,reason:'Outside reviewed behavioral groups and transitive test consumers for this exact diff; proposal only, not qualified to skip'})),
    note:'Shadow proposal only. Full active game checks still execute; no claim of noninterference or authority to exclude. Review graph/behavior and qualify short common smoke before enabling selective routing.'};
}
