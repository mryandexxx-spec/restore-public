import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, openSync, closeSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { shards, shardNames, identityFields, expectedChecks, validateReceipts, validateMapReports, previewImpact } from './ci-shards.mjs';

const sha = bytes=>createHash('sha256').update(bytes).digest('hex');
const read = path=>JSON.parse(readFileSync(path,'utf8'));
const write = (path,value)=>{mkdirSync(dirname(path),{recursive:true});writeFileSync(path,JSON.stringify(value,null,2)+'\n');};
const git = (...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const identity = ()=>({sourceSha:git('rev-parse','HEAD'),sourceTree:git('rev-parse','HEAD^{tree}'),
  baseSha:process.env.GAME_BASE_SHA,baseTree:git('rev-parse',process.env.GAME_BASE_SHA+'^{tree}'),
  runId:process.env.GITHUB_RUN_ID,runAttempt:process.env.GITHUB_RUN_ATTEMPT});
function files(root) {
  const map={};
  function walk(rel) {
    const path=join(root,rel), stat=lstatSync(path);
    assert.ok(!stat.isSymbolicLink(),'Unexpected symlink '+path);
    if(stat.isDirectory()) for(const name of readdirSync(path).sort()) walk(rel?rel+'/'+name:name);
    else {assert.ok(stat.isFile());const bytes=readFileSync(path);map[rel]={bytes:bytes.length,sha256:sha(bytes)};}
  }
  walk(''); return map;
}
const digest = root=>sha(JSON.stringify(files(root)));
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
  let preview, failure, initialDigest, id;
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
      assert.equal(id.sourceSha,process.env.GAME_SOURCE_SHA);
      const input=read('evidence/inputs.json');
      for(const key of identityFields.slice(0,4))assert.equal(input[key],id[key]);
      if(name==='foundation') {
        const paths=execFileSync('git',['diff','--name-only','--no-renames','-z',id.baseSha,id.sourceSha],{encoding:'utf8'}).split('\0').filter(Boolean);
        write('evidence/ci-impact-shadow.json',previewImpact(paths));
      }
    });
    await check('install',()=>run('npm',['ci','--ignore-scripts','--no-audit','--no-fund']));
    if(name==='foundation') {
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
    const receipt={schema:1,shard:name,status:failure?'failed':'passed',identity:id||null,distDigest:initialDigest||null,
      checks,elapsedMs:Date.now()-started,files:files('evidence')};
    write('evidence/ci-shard.json',receipt);
  }
  if(failure)throw failure;
}
function mergeShards(inbox) {
  const id=identity(), expected=read('evidence/inputs.json');
  for(const key of identityFields.slice(0,4))assert.equal(expected[key],id[key]);
  assert.equal(process.env.CI_SHARDS_RESULT,'success','One or more actual matrix jobs failed/skipped/cancelled');
  const names=readdirSync(inbox).sort(), prefix='ci-shard-'+id.runId+'-'+id.runAttempt+'-';
  assert.deepEqual(names,shardNames.map(name=>prefix+name).sort(),'Missing or unexpected artifact');
  const items=[];
  for(const name of shardNames) {
    const dir=join(inbox,prefix+name), archive=join(dir,'ci-shard.tar.gz'), unpack=join(dir,'unpacked');
    assert.ok(lstatSync(archive).size<=25000000,'Oversized shard transfer');
    const listing=execFileSync('tar',['-tzf',archive],{encoding:'utf8'}).split('\n').filter(Boolean);
    for(const path of listing)assert.ok(/^(evidence|dist)(\/|$)/.test(path)&&!path.split('/').includes('..'),'Unexpected archive path '+path);
    mkdirSync(unpack);
    run('tar',['-xzf',archive,'-C',unpack]);
    const evidence=join(unpack,'evidence'), receipt=read(join(evidence,'ci-shard.json'));
    assert.equal(receipt.shard,name,'Artifact/shard mismatch');
    const observed=files(evidence);delete observed['ci-shard.json'];
    assert.deepEqual(observed,receipt.files,'Evidence bytes changed in '+name);
    assert.equal(existsSync(join(unpack,'dist')),name==='foundation','Unexpected dist copy');
    items.push({name,unpack,evidence,receipt});
  }
  const receipts=items.map(x=>x.receipt);
  validateReceipts(receipts,id);
  const foundation=items.find(x=>x.name==='foundation');
  assert.equal(digest(join(foundation.unpack,'dist')),foundation.receipt.distDigest,'Transferred canonical dist differs');
  cpSync(join(foundation.unpack,'dist'),'dist',{recursive:true,errorOnExist:true,force:false});
  assertIdentity(read('dist/build-info.json'),id);
  for(const item of items) {
    for(const [rel,meta] of Object.entries(item.receipt.files)) {
      const dest=join('evidence',rel);
      if(existsSync(dest))assert.equal(sha(readFileSync(dest)),meta.sha256,'Conflicting evidence '+rel);
      else {mkdirSync(dirname(dest),{recursive:true});cpSync(join(item.evidence,rel),dest,{errorOnExist:true,force:false});}
    }
    write(join('evidence','ci-shards',item.name+'.json'),item.receipt);
  }
  const forward=read('evidence/q11-graybox-s3-s4.json'),reverse=read('evidence/q11-graybox-s4-s3.json');
  validateMapReports(forward,reverse,id);
  write('evidence/q11-graybox.json',{status:'passed',source:forward.source,orders:[...forward.orders,...reverse.orders],
    elapsedMs:Math.max(forward.elapsedMs,reverse.elapsedMs),serialEquivalentMs:forward.elapsedMs+reverse.elapsedMs,
    rows:[...forward.rows,...reverse.rows],errors:[],limitations:forward.limitations});
  assertIdentity(read('evidence/provenance.json'),id);
  assert.equal(digest('dist'),foundation.receipt.distDigest);
  clean();
  const env={...process.env};
  for(const key of ['INPUTS','INSTALL','TYPECHECK','UNIT','BUILD','BROWSER','SMOKE','PLATFORM','CLEAN'])env['CHECK_'+key]='success';
  run('node',['scripts/result.mjs'],env);
  const result=read('evidence/game-result.json');
  assert.equal(result.checksPassed,true);
  result.parallel={schema:1,mode:'all-current-game-checks',distDigest:foundation.receipt.distDigest,
    shards:receipts.map(r=>({name:r.shard,elapsedMs:r.elapsedMs,checks:r.checks})),shadow:read('evidence/ci-impact-shadow.json')};
  write('evidence/game-result.json',result);
  console.log('Exact aggregate PASS: '+id.sourceSha+' / '+id.sourceTree+' / '+id.runId+' attempt '+id.runAttempt);
}
if(process.argv[2]==='run')await runShard(process.argv[3]);
else if(process.argv[2]==='aggregate')mergeShards(resolve(process.argv[3]));
else throw Error('Use run <shard> or aggregate <inbox>');
