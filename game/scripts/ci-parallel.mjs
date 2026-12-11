import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, closeSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { shards, shardNames, identityFields, expectedChecks, validateReceipts, validateMapReports, validateCommonReport, validateSelected } from './ci-shards.mjs';
import { validateSnapshotInventory } from './ci-impact-graph.mjs';
import { validatePwaReport, validateRequiredKitSwap } from '../tests/ci-browser-proof.mjs';
import { checkRoute, routeDigest } from './ci-routing.mjs';
import { pendingAdmission } from './ci-admission.mjs';

import { artifactName, describePackage, evidenceKinds, hashFile, inventory as files, inventoryDigest, makeManifest, partitionEvidence, verifyInventory, verifyPackageSet } from './ci-evidence.mjs';
const read = path=>JSON.parse(readFileSync(path,'utf8'));
const write = (path,value)=>{mkdirSync(dirname(path),{recursive:true});writeFileSync(path,JSON.stringify(value,null,2)+'\n');};
const git = (...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const identity = ()=>({sourceSha:git('rev-parse','HEAD'),sourceTree:git('rev-parse','HEAD^{tree}'),
  baseSha:process.env.GAME_BASE_SHA,baseTree:git('rev-parse',process.env.GAME_BASE_SHA+'^{tree}'),
  runId:process.env.GITHUB_RUN_ID,runAttempt:process.env.GITHUB_RUN_ATTEMPT});
const digest = root=>inventoryDigest(files(root));
function routeBinding(name){
  const selected=JSON.parse(process.env.CI_ROUTE_SELECTED);
  validateSelected(selected);assert.ok(selected.includes(name),'Shard not selected: '+name);
  assert.match(process.env.CI_ROUTE_DIGEST,/^[a-f0-9]{64}$/);
  return process.env.CI_ROUTE_DIGEST;
}
function run(command,args,env=process.env) {
  const result=spawnSync(command,args,{stdio:'inherit',env});
  if(result.error)throw result.error;
  assert.equal(result.status,0,command+' '+args.join(' ')+' failed ('+result.signal+')');
}
function clean() {
  run('git',['diff','--exit-code']);
  assert.equal(git('status','--porcelain','--untracked-files=all'),'','Checked-in sources changed');
}
function assertIdentity(value,expected) {
  for(const key of identityFields) assert.equal(value[key],expected[key],'Wrong '+key);
}
async function runShard(name) {
  assert.ok(Object.hasOwn(shards,name),'Unknown shard '+name);
  const spec=shards[name], checks=[];
  let preview, failure, initialDigest, id, boundRoute;
  const started=Date.now();
  // verify:inputs requires a clean checkout before dependencies or evidence.
  const check=async(label,fn)=>{
    const at=Date.now();
    try {await fn();checks.push({name:label,status:'passed',elapsedMs:Date.now()-at});}
    catch(error){checks.push({name:label,status:'failed',elapsedMs:Date.now()-at,error:String(error)});throw error;}
  };
  try {
    await check('inputs',()=>{
      run('git',['fetch','--no-tags','--depth=1','origin',process.env.GAME_BASE_SHA]);
      run('npm',['run','verify:inputs']);id=identity();
      assert.equal(id.sourceSha,process.env.GAME_SOURCE_SHA);boundRoute=routeBinding(name);
      const input=read('evidence/inputs.json');
      for(const key of identityFields.slice(0,4))assert.equal(input[key],id[key]);

    });
    await check('install',()=>run('npm',['ci','--ignore-scripts','--no-audit','--no-fund']));
    if(name==='foundation') {
      // B1 is observational only; graph unavailability cannot suppress any test.
      await check('impact-shadow',async()=>{
        try {
          const {analyzeRepository}=await import('./ci-impact-graph.mjs');
          const audit=analyzeRepository(id.baseSha,id.sourceSha);
          write('evidence/ci-impact-shadow.json',audit.plan);
          write('evidence/ci-impact-graph.json',audit.graph);
          console.log('CI impact graph: '+JSON.stringify({parser:audit.plan.parser,reviewRequired:audit.plan.reviewRequired,proposed:audit.plan.proposed,summary:audit.plan.graphSummary,coverage:audit.plan.coverage,reviews:audit.plan.reviews.slice(0,25)}));
        } catch(error) {
          console.warn('CI impact graph unavailable: '+String(error));
          write('evidence/ci-impact-graph.json',{schema:1,status:'unavailable',baseSha:id.baseSha,headSha:id.sourceSha,error:String(error)});
          write('evidence/ci-impact-shadow.json',{schema:2,mode:'impact-preview-only',
            baseSha:id.baseSha,headSha:id.sourceSha,baseTree:id.baseTree,headTree:id.sourceTree,
            reviewRequired:true,proposed:[...shardNames],baseline:[...shardNames],
            proposedExclusions:[],reviews:[{path:'(graph)',reason:String(error)}],
            note:'Analysis unavailable; no selective execution permitted.'});
        }
      });
      await check('typecheck',()=>run('npm',['run','typecheck']));
      await check('unit',()=>run('npm',['test']));
    } else await check('compile',()=>run('npm',['exec','--','tsc','-p','tsconfig.test.json']));
    await check('build',()=>{
      run('npm',['run','build']);assertIdentity(read('dist/build-info.json'),id);
      assertIdentity(read('evidence/provenance.json'),id);
      initialDigest=digest('dist');
    });
    // The pinned container provides the exact Playwright browser binaries and OS deps.
    // Probe actual native launch (not a mock or a skipped install).
    await check('browser',()=>run('node',['--input-type=module','-e',
      "import {webkit,chromium} from 'playwright'; for(const kind of "+JSON.stringify(spec.browser==='both'?['webkit','chromium']:[spec.browser])+"){const b=await (kind==='webkit'?webkit:chromium).launch({headless:true});try{console.log(kind+' '+b.version());}finally{await b.close();}}"]));
    if(name!=='platform') await check('preview',async()=>{
      const fd=openSync('evidence/preview-'+name+'.log','w');
      try{preview=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4173','--strictPort'],{stdio:['ignore',fd,fd]});}finally{closeSync(fd);}
      let launchError;preview.on('error',error=>{launchError=error;});
      for(let attempt=0;attempt<30;attempt++){
        if(launchError)throw launchError;
        assert.equal(preview.exitCode,null,'Preview exited');
        try{if((await fetch(process.env.GAME_BASE_URL,{signal:AbortSignal.timeout(1000)})).ok)return;}catch{}
        await new Promise(r=>setTimeout(r,1000));
      }
      throw Error('Preview did not become ready');
    });
    for(const script of spec.scripts) await check(script,()=>run('node',['tests/'+script],{...process.env,RESTORE_GRAYBOX_ORDER:spec.order||''}));
    await check('clean',()=>{
      assert.equal(digest('dist'),initialDigest,'Shard changed canonical dist');
      assertIdentity(read('evidence/provenance.json'),id);
      for(const report of spec.reports)assert.ok(lstatSync(join('evidence',report)).size>0,'Missing report '+report);
      clean();
    });
    assert.deepEqual(checks.map(x=>x.name),expectedChecks(name));
  } catch(error) {failure=error;console.error(error);}
  finally {
    if(preview&&preview.exitCode===null&&preview.signalCode===null) {
      // Wait until the writer has closed before hashing/transferring its log.
      await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>{preview.kill('SIGKILL');},2000);
        preview.once('close',()=>{clearTimeout(timeout);resolve();});
        preview.once('error',error=>{clearTimeout(timeout);reject(error);});
        preview.kill();
      }).catch(error=>{failure||=error;});
    }
    mkdirSync('evidence',{recursive:true});
    const receipt={schema:1,shard:name,status:failure?'failed':'passed',identity:id||null,distDigest:initialDigest||null,routeDigest:boundRoute||null,
      checks,elapsedMs:Date.now()-started,files:files('evidence')};
    write('evidence/ci-shard.json',receipt);
  }
  if(failure)throw failure;
}
function stageShard(name,out) {
  assert.ok(Object.hasOwn(shards,name),'Unknown shard '+name);
  assert.ok(!existsSync(out),'Artifact staging directory must be fresh');
  const receiptPath='evidence/ci-shard.json', receipt=read(receiptPath);
  assert.equal(receipt.shard,name);
  const observed=files('evidence'), receiptMeta=observed['ci-shard.json'];
  delete observed['ci-shard.json'];
  verifyInventory(observed,receipt.files,'local shard '+name);
  if(receipt.status==='passed') {
    assertIdentity(receipt.identity,identity());assert.equal(receipt.routeDigest,routeBinding(name));
    assert.equal(digest('dist'),receipt.distDigest,'Local dist changed');
    assertRequiredMedia(name,observed);
  }
  // The receipt belongs to reports, not the receipt's own self-referential inventory.
  const parts=partitionEvidence({...observed,'ci-shard.json':receiptMeta});
  const outputs={build:false,reports:false,screenshots:false,videos:false};
  for(const kind of evidenceKinds) {
    if(!Object.keys(parts[kind]).length)continue;
    for(const [rel,meta] of Object.entries(parts[kind])) {
      const dest=join(out,kind,rel);
      mkdirSync(dirname(dest),{recursive:true});
      copyFileSync(join('evidence',rel),dest);
      assert.deepEqual(hashFile(dest),meta,'Staging changed '+rel);
    }
    verifyInventory(files(join(out,kind)),parts[kind],name+'/'+kind);
    outputs[kind]=true;
  }
  if(name==='foundation'&&receipt.distDigest&&existsSync('dist')&&digest('dist')===receipt.distDigest) {
    cpSync('dist',join(out,'build'),{recursive:true,errorOnExist:true,force:false});
    assert.equal(digest(join(out,'build')),receipt.distDigest);
    outputs.build=true;
  }
  assert.ok(outputs.reports,'Missing shard reports');
  if(name==='foundation'&&receipt.status==='passed')assert.ok(outputs.build,'Missing canonical build');
  assert.ok(process.env.GITHUB_OUTPUT,'Missing Actions output file');
  for(const [kind,value] of Object.entries(outputs))appendFileSync(process.env.GITHUB_OUTPUT,kind+'='+value+'\n');
  console.log('Split artifact groups '+name+': '+JSON.stringify(outputs));
}
const requiredVideos = Object.freeze({
  'foundation-full':['game-motion-guardian-landscape.webm','game-motion-guardian-variant-portrait.webm'],
  direct:['direct-combat-motion.webm'],
  factory:['projectile-after.webm','cf2-melee.webm'],
  creature:['creature-motion-landscape.webm','creature-motion-portrait.webm'],
});
function assertRequiredMedia(name,observed) {
  const parts=partitionEvidence(observed);
  assert.ok(Object.values(parts.screenshots).some(meta=>meta.bytes>0),'Missing screenshots in '+name);
  if(name==='foundation')for(const path of ['common-boot.jpg','common-victory.jpg','common-reopen.jpg'])assert.ok(parts.screenshots[path]?.bytes>0,'Missing common screenshot '+path);
  for(const path of requiredVideos[name]||[])assert.ok(parts.videos[path]?.bytes>0,'Missing native motion '+name+'/'+path);
}
function mergeShards(inbox) {
  const id=identity(), expected=read('evidence/inputs.json');
  for(const key of identityFields.slice(0,4))assert.equal(expected[key],id[key]);
  assert.equal(process.env.CI_SHARDS_RESULT,'success','One or more actual matrix jobs failed/skipped/cancelled');
  const names=readdirSync(inbox).sort(), expectedNames=[], packages=[], items=[];
  const routeName=artifactName(id,'route'),routeDir=join(inbox,routeName),routeFiles=files(routeDir);
  assert.deepEqual(Object.keys(routeFiles),['route.json'],'Missing or unexpected routing evidence');
  const route=read(join(routeDir,'route.json'));
  assertIdentity(route.identity,id);
  assert.equal(routeDigest(route),process.env.CI_ROUTE_DIGEST,'Route digest differs');
  const selected=JSON.parse(process.env.CI_ROUTE_SELECTED);validateSelected(selected);
  assert.deepEqual(route.selected,selected);
  expectedNames.push(routeName);packages.push(describePackage(routeName,'route',undefined,routeFiles));
  for(const name of selected) {
    const reportName=artifactName(id,'reports',name), reportDir=join(inbox,reportName);
    const receipt=read(join(reportDir,'ci-shard.json'));
    assert.equal(receipt.shard,name,'Artifact/shard mismatch');
    assertRequiredMedia(name,receipt.files);
    const partition=partitionEvidence(receipt.files);
    const locations={};
    for(const kind of evidenceKinds) {
      if(!Object.keys(partition[kind]).length)continue;
      const artifact=artifactName(id,kind,name), dir=join(inbox,artifact);
      expectedNames.push(artifact);
      const observed=files(dir), payload={...observed};
      if(kind==='reports')delete payload['ci-shard.json'];
      verifyInventory(payload,partition[kind],artifact);
      if(kind==='reports')assert.ok(observed['ci-shard.json']?.bytes>0);
      packages.push(describePackage(artifact,kind,name,observed));
      for(const path of Object.keys(partition[kind]))locations[path]=join(dir,path);
    }
    items.push({name,receipt,locations});
  }
  const receipts=items.map(x=>x.receipt);
  validateReceipts(receipts,id,selected,routeDigest(route));
  const buildName=artifactName(id,'build'), buildDir=join(inbox,buildName), buildFiles=files(buildDir);
  expectedNames.push(buildName);
  verifyPackageSet(names,expectedNames);
  const foundation=items.find(x=>x.name==='foundation');
  assert.equal(inventoryDigest(buildFiles),foundation.receipt.distDigest,'Transferred canonical dist differs');
  packages.push(describePackage(buildName,'build',undefined,buildFiles));
  assertIdentity(read(join(buildDir,'build-info.json')),id);
  // No second upload of build/media. Reconstruct only report paths for the
  // existing semantic verdict and duplicate-report checks in this job.
  const seen=new Map();
  for(const item of items) {
    for(const [rel,meta] of Object.entries(item.receipt.files)) {
      if(seen.has(rel))assert.deepEqual(seen.get(rel),meta,'Conflicting evidence '+rel);
      else seen.set(rel,meta);
      if(partitionEvidence({[rel]:meta}).reports[rel]) {
        const dest=join('evidence',rel);
        if(existsSync(dest))assert.deepEqual(hashFile(dest),meta,'Conflicting report '+rel);
        else {mkdirSync(dirname(dest),{recursive:true});copyFileSync(item.locations[rel],dest);}
      }
    }
  }
  const manifest=makeManifest(id,foundation.receipt.distDigest,packages);
  validateCommonReport(read('evidence/common-smoke.json'),id);
  const offlinePerformance=selected.includes('platform')?validatePwaReport(read('evidence/pwa-smoke.json'),id):null;
  if(offlinePerformance)console.log('Exact PWA functional PASS; performance '+JSON.stringify(offlinePerformance));
  const shadow=read('evidence/ci-impact-shadow.json'),graph=read('evidence/ci-impact-graph.json');
  for(const [key,value] of Object.entries({baseSha:id.baseSha,headSha:id.sourceSha,baseTree:id.baseTree,headTree:id.sourceTree}))assert.equal(shadow[key],value,'Wrong shadow '+key);
  assert.deepEqual(shadow.baseline,shardNames);assert.equal(shadow.mode,'impact-preview-only');
  // Qualification must reject an unavailable or empty graph even though the
  // shadow router never excludes tests. Read the actual Git trees independently.
  assert.equal(graph.status,'available','Impact graph unavailable: '+(graph.error||'unknown'));
  assert.equal(graph.base.ref,id.baseSha);assert.equal(graph.head.ref,id.sourceSha);
  assert.equal(graph.base.tree,id.baseTree);assert.equal(graph.head.tree,id.sourceTree);
  const graphCoverage={base:validateSnapshotInventory(graph.base,id.baseSha),head:validateSnapshotInventory(graph.head,id.sourceSha)};
  assert.deepEqual(shadow.coverage,graphCoverage,'Shadow graph coverage differs from actual Git inventory');
  assert.deepEqual(graph.graphSha256,shadow.graphSha256);
  assert.equal(inventoryDigest(graph.base.nodes),shadow.graphSha256.base);
  assert.equal(inventoryDigest(graph.head.nodes),shadow.graphSha256.head);
  console.log('Exact impact graph coverage: '+JSON.stringify(graphCoverage));
  assert.deepEqual(checkRoute(route,id,graph),selected,'Independently recomputed scope differs');
  console.log('Exact route verified '+routeDigest(route)+' / '+selected.join(','));
  let kitSwap=null;
  if(selected.includes('map-forward')){
    const forward=read('evidence/q11-graybox-s3-s4.json'),reverse=read('evidence/q11-graybox-s4-s3.json');
    validateMapReports(forward,reverse,id);kitSwap=validateRequiredKitSwap(forward,id);
    write('evidence/q11-graybox.json',{status:'passed',source:forward.source,orders:[...forward.orders,...reverse.orders],
      elapsedMs:Math.max(forward.elapsedMs,reverse.elapsedMs),serialEquivalentMs:forward.elapsedMs+reverse.elapsedMs,
      rows:[...forward.rows,...reverse.rows],errors:[],limitations:forward.limitations});
  }
  assertIdentity(read('evidence/provenance.json'),id);
  assert.equal(digest(buildDir),foundation.receipt.distDigest);
  clean();
  const env={...process.env};
  for(const key of ['INPUTS','INSTALL','TYPECHECK','UNIT','BUILD','BROWSER','SMOKE','CLEAN'])env['CHECK_'+key]='success';
  env.CHECK_PLATFORM=offlinePerformance?'success':'not-selected';
  run('node',['scripts/result.mjs'],env);
  const result=read('evidence/game-result.json');
  // Legacy result.mjs records raw check statuses. Only this verified aggregate
  // may certify planned exclusions; never relabel an unexecuted platform PASS.
  for(const [key,status] of Object.entries(result.checks))
    assert.equal(status,key==='platform'&&!offlinePerformance?'not-selected':'success');
  result.checksPassed=true;result.technicalChecksPassed=true;
  result.checksMeaning='Exact selected technical checks passed, not merge approval.';
  result.mergeAdmission=pendingAdmission(route,routeDigest(route));
  result.parallel={schema:2,mode:route.mode,distDigest:foundation.receipt.distDigest,routeDigest:routeDigest(route),
    selected,excluded:route.excluded,reviewRequired:route.reviewRequired,scopeReviewRequired:route.scopeReviewRequired,testCoverageReviewRequired:route.testCoverageReviewRequired,
    shards:receipts.map(r=>({name:r.shard,elapsedMs:r.elapsedMs,checks:r.checks})),shadow:read('evidence/ci-impact-shadow.json')};
  result.excluded.push(...route.excluded.map(e=>e.shard+': not selected — '+e.reason));
  result.pwaOffline=offlinePerformance?{functional:'passed',performance:offlinePerformance}:{functional:'not-selected',performance:null};
  result.requiredKitSwap=kitSwap??{status:'not-selected'};
  result.evidenceLayout='split-evidence';
  result.artifactManifest='artifact-manifest.json';
  const verdictDir='evidence/ci-verdict';
  write(join(verdictDir,'game-result.json'),result);
  write(join(verdictDir,'artifact-manifest.json'),manifest);
  write(join(verdictDir,'route.json'),route);
  write(join(verdictDir,'merge-admission.json'),result.mergeAdmission);
  if(offlinePerformance&&process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'\n## Offline PWA functional and performance results\n\nFunctional: PASS ('+offlinePerformance.totalMs+' ms / '+offlinePerformance.functionalLimitMs+' ms).\n\nDocument performance: '+offlinePerformance.status+' — DCL '+offlinePerformance.documentMs+' ms, API '+offlinePerformance.apiMs+' ms, target '+offlinePerformance.targetMs+' ms. This separate metric is not a physical-device performance certification.\n');
  // Retain the combined map receipt in addition to the two independently
  // uploaded original reports; no media or dist is copied into the verdict.
  if(selected.includes('map-forward'))copyFileSync('evidence/q11-graybox.json',join(verdictDir,'q11-graybox.json'));
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'\n## Exact CI route\n\nMode: '+route.mode+'; selected: '+selected.join(', ')+'; scope review required: '+route.scopeReviewRequired+'; test coverage review required: '+route.testCoverageReviewRequired+'; merge admission: '+result.mergeAdmission.status+' (not authorized by CI).\n\n'+route.excluded.map(e=>'- Not selected: '+e.shard+' — '+e.reason).join('\n')+'\n');
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'\n## Independent evidence packages\n\n'+manifest.packages.map(p=>'- '+p.name+': '+p.rawBytes+' bytes, '+p.fileCount+' files').join('\n')+'\n\nTotal raw payload: '+manifest.rawBytes+' bytes (not a release gate); retention 7 days.\n');
  console.log('Split evidence inventory: '+JSON.stringify({packages:manifest.packageCount,rawBytes:manifest.rawBytes,distDigest:manifest.distDigest}));
  console.log('Merge admission pending '+JSON.stringify(result.mergeAdmission));
  console.log('Exact aggregate PASS: '+id.sourceSha+' / '+id.sourceTree+' / '+id.runId+' attempt '+id.runAttempt);
}
if(process.argv[2]==='run')await runShard(process.argv[3]);
else if(process.argv[2]==='stage')stageShard(process.argv[3],resolve(process.argv[4]));
else if(process.argv[2]==='aggregate')mergeShards(resolve(process.argv[3]));
else throw Error('Use run <shard>, stage <shard> <directory>, or aggregate <inbox>');
