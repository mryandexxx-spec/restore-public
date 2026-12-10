// Read immutable base/head Git objects, not a possibly dirty checkout.
// Babel is already pinned in the qualified package-lock; no new dependencies.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { previewImpact, fixtureEdges, shardOrder } from './ci-impact-policy.mjs';
import { shardNames } from './ci-shards.mjs';

const require=createRequire(import.meta.url), parserVersion='7.29.17';
const gitAt=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:16*1024*1024});
const git=(...args)=>gitAt(process.cwd(),...args);
const hash=text=>createHash('sha256').update(text).digest('hex');
const unique=values=>[...new Set(values)].sort();
const assetSuffix=/\.(?:webp|png|jpe?g|svg|json|webmanifest|css|mp3|ogg|wav|webm|mp4)(?:\?.*)?$/i;
const moduleSuffix=/\.(?:[cm]?js|tsx?|css|html|json)$/i;
const generated=new Set(['game/public/build-info.json','game/public/THIRD_PARTY_NOTICES.txt','game/public/icons/icon-192.png','game/public/icons/icon-512.png']);
const knownAssetPrefixes=/^(?:actors|creatures|maps|ui|world|icons)\//;

export function loadParser(){
  assert.equal(require('@babel/parser/package.json').version,parserVersion,'Impact parser differs from audited lock');
  return require('@babel/parser').parse;
}
export function parseNameStatus(raw){
  const fields=raw.split('\0');assert.equal(fields.pop(),'','Git diff must use NUL termination');
  assert.equal(fields.length%2,0,'Unexpected rename/combined diff format');
  const changes=[];
  for(let i=0;i<fields.length;i+=2){
    assert.match(fields[i],/^[ADMTUXB]$/,'Unexpected diff status '+fields[i]);
    assert.ok(fields[i+1],'Empty diff path');
    changes.push({status:fields[i],path:fields[i+1]});
  }
  return changes;
}
function literal(node){
  if(!node)return null;
  if(node.type==='StringLiteral'||node.type==='Literal')return typeof node.value==='string'?node.value:null;
  if(node.type==='TSLiteralType')return literal(node.literal);
  if(node.type==='TemplateLiteral'&&node.expressions.length===0)return node.quasis[0].value.cooked;
  return null;
}
function memberName(node){
  if(!node)return '';
  if(node.type==='Identifier')return node.name;
  if(node.type==='Import')return 'import';
  if(node.type==='MetaProperty')return memberName(node.meta)+'.'+memberName(node.property);
  if(node.type==='MemberExpression'||node.type==='OptionalMemberExpression'){
    const property=node.computed?literal(node.property):memberName(node.property);
    return memberName(node.object)+'.'+(property??'[*]');
  }
  return '';
}
export function resolveLocal(from,specifier,files){
  if(!specifier.startsWith('.')&&!specifier.startsWith('/src/')&&!specifier.startsWith('/restore-public/game/'))return null;
  let target=specifier.startsWith('/src/')?'game'+specifier:specifier.startsWith('/restore-public/game/')?'game/public/'+specifier.slice('/restore-public/game/'.length):posix.normalize(posix.join(posix.dirname(from),specifier));
  target=target.replace(/^game\/test-build\//,'game/src/');
  const candidates=[target];
  if(/\.js$/.test(target))candidates.push(target.replace(/\.js$/,'.ts'),target.replace(/\.js$/,'.tsx'));
  if(!moduleSuffix.test(target))candidates.push(target+'.ts',target+'.js',target+'.mjs',target+'/index.ts',target+'/index.js');
  return candidates.find(p=>files.has(p)||generated.has(p))||false;
}
function assetPath(from,value,files){
  if(typeof value!=='string'||!assetSuffix.test(value)||/^(?:https?:|data:|blob:)/.test(value))return null;
  const path=value.split('?')[0];let candidate;
  if(knownAssetPrefixes.test(path))candidate='game/public/'+path;
  else if(path.startsWith('/restore-public/game/'))candidate='game/public/'+path.slice('/restore-public/game/'.length);
  else if(path.startsWith('public/'))candidate='game/'+path;
  else if(path.startsWith('./')||path.startsWith('../'))candidate=posix.normalize(posix.join(posix.dirname(from),path));
  else if(from.startsWith('game/public/')&&!path.includes('/'))candidate=posix.join(posix.dirname(from),path);
  return candidate&&(files.has(candidate)||generated.has(candidate))?candidate:null;
}
export function inspectFile(path,source,files,parse=loadParser()){
  const modules=[],assets=[],opaque=[],unresolved=[];
  const edge=(specifier,kind)=>{
    if(typeof specifier!=='string'){opaque.push(kind+':unknown');return;}
    const target=resolveLocal(path,specifier,files);
    if(target)modules.push(target);
    else if(target===false)unresolved.push(kind+':'+specifier);
    else opaque.push('external:'+kind+':'+specifier);
  };
  const asset=value=>{const target=assetPath(path,value,files);if(target)assets.push(target);};
  const computed=(kind,node)=>opaque.push(kind+':'+hash(source.slice(node.start,node.end)));
  if(/\.(?:ts|tsx|mjs|cjs|js)$/.test(path)){
    const ast=parse(source,{sourceType:'module',plugins:/\.tsx?$/.test(path)?['typescript']:[],
      createImportExpressions:true,errorRecovery:false,attachComment:false});
    const pending=[ast.program];
    while(pending.length){
      const node=pending.pop();
      if(!node||typeof node!=='object')continue;
      if(Array.isArray(node)){pending.push(...node);continue;}
      if(node.type==='ImportDeclaration'||node.type==='ExportNamedDeclaration'||node.type==='ExportAllDeclaration'){
        if(node.source)edge(literal(node.source),node.type);
      }else if(node.type==='TSImportType'){
        const spec=literal(node.argument)||literal(node.source);
        if(spec)edge(spec,'type import');else computed('type-import',node);
      }else if(node.type==='ImportExpression'){
        const spec=literal(node.source);
        if(spec)edge(spec,'dynamic import');else computed('dynamic-import',node);
      }else if(node.type==='CallExpression'||node.type==='OptionalCallExpression'){
        const name=memberName(node.callee),value=literal(node.arguments?.[0]);
        if(name==='import'||name==='require'){
          if(value!==null)edge(value,name);else computed(name,node);
        }else if(name==='import.meta.glob'||name==='import.meta.globEager'){
          computed('glob',node);
        }else if(name==='fetch'||name.endsWith('.fetch')||/\.(?:load|textures)\.(?:image|spritesheet|atlas|json|audio|addBase64|addImage)$/.test(name)){
          for(const arg of node.arguments||[])asset(literal(arg));
          computed('resource:'+name,node);
        }else if(/(?:^|\.)(?:readFileSync|readFile|createReadStream)$/.test(name)){
          if(value!==null)asset(value);
          computed('file-read:'+name,node);
        }
      }else if(node.type==='NewExpression'&&memberName(node.callee)==='URL'){
        const value=literal(node.arguments?.[0]);
        if(value!==null){
          asset(value);
          if(memberName(node.arguments?.[1])==='import.meta.url'&&/^\.\.?\//.test(value)){
            const target=resolveLocal(path,value,files);
            if(target)modules.push(target);else computed('file-url',node);
          }
        }else computed('url',node);
      }
      if(node.type==='StringLiteral')asset(node.value);
      if(node.type==='TemplateLiteral'){const value=literal(node);if(value!==null)asset(value);}
      for(const [key,value] of Object.entries(node)){
        if(['loc','start','end','extra','comments','leadingComments','trailingComments','innerComments','tokens','errors'].includes(key))continue;
        if(value&&typeof value==='object')pending.push(value);
      }
    }
  }else if(path.endsWith('.html')){
    for(const match of source.matchAll(/<script\b[^>]*\bsrc\s*=\s*(['"])(.*?)\1/gi))edge(match[2],'HTML script');
    for(const match of source.matchAll(/(?:src|href)\s*=\s*(['"])(.*?)\1/gi))asset(match[2]);
    for(const match of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
      if(match[2].trim()||!/\bsrc\s*=\s*(['"])/i.test(match[1]))opaque.push('html-script:'+hash(match[0]));
    }
  }else if(path.endsWith('.css')){
    for(const match of source.matchAll(/@import\s+(?:url\(\s*)?(['"])(.*?)\1/gi))edge(match[2],'CSS import');
    for(const match of source.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi))asset(match[2].trim());
    if(/@import\s+(?!['"]|url\(\s*['"])/i.test(source))opaque.push('css-import:'+hash(source));
  }else if(path.endsWith('.json')||path.endsWith('.webmanifest')){
    const pending=[JSON.parse(source)];
    while(pending.length){const v=pending.pop();if(typeof v==='string')asset(v);else if(v&&typeof v==='object')pending.push(...Object.values(v));}
  }
  for(const dependency of fixtureEdges[path]||[]){
    if(files.has(dependency))modules.push(dependency);else unresolved.push('fixture:'+dependency);
  }
  return {modules:unique(modules),assets:unique(assets),opaque:unique(opaque),unresolved:unique(unresolved)};
}
function scanPath(path){
  return /^game\/(?:src|tests|scripts)\/.*\.(?:tsx?|[cm]?js|html|css)$/.test(path)
    ||/^game\/(?:index\.html|creatures\.html|vite\.config\.mjs|pwa\.config\.mjs)$/.test(path)
    ||/^game\/public\/.*\.(?:json|webmanifest|js|css)$/.test(path);
}
// ls-tree is relative to the caller's directory by default. CI runs in game/;
// --full-tree is essential for the repository-relative policy and for cross-root
// dependencies. Verify both inventories again in the separate aggregate job.
function treeEntries(ref,cwd) {
  assert.match(ref,/^[a-f0-9]{40}$/);
  return gitAt(cwd,'ls-tree','--full-tree','-r','-z',ref).split('\0').filter(Boolean).map(line=>{
    const tab=line.indexOf('\t');assert.ok(tab>0,'Invalid Git tree entry');
    const [mode,type,blob]=line.slice(0,tab).split(' ');
    return {path:line.slice(tab+1),mode,type,blob};
  });
}
const requiredEntries=Object.freeze({
  'game/index.html':'game/src/main.ts',
  'game/creatures.html':'game/src/creature-reference.ts',
});
const unitPaths=paths=>paths.filter(path=>/^game\/tests\/.*\.test\.mjs$/.test(path)).sort();
export function validateSnapshotInventory(snapshot,ref,cwd=process.cwd()){
  assert.equal(snapshot.ref,ref,'Wrong snapshot ref');
  assert.equal(snapshot.tree,gitAt(cwd,'rev-parse',ref+'^{tree}').trim(),'Wrong snapshot tree');
  const expected=treeEntries(ref,cwd).map(e=>e.path).sort();
  assert.deepEqual(snapshot.files,expected,'Snapshot does not contain the full repository-relative Git inventory');
  assert.deepEqual(snapshot.unitRoots,unitPaths(expected),'Unit-root inventory mismatch');
  const expectedNodes=expected.filter(scanPath);
  assert.ok(expectedNodes.length>0,'Empty dependency graph input');
  assert.deepEqual(snapshot.errors,[],'Dependency parse errors: '+JSON.stringify(snapshot.errors));
  assert.deepEqual(Object.keys(snapshot.nodes).sort(),expectedNodes,'Incomplete scanned dependency graph');
  for(const [html,entry] of Object.entries(requiredEntries)){
    assert.ok(Object.hasOwn(snapshot.nodes,html)&&Object.hasOwn(snapshot.nodes,entry),'Missing required runtime entry '+html);
    assert.ok(snapshot.nodes[html].modules.includes(entry),'HTML entry edge missing: '+html+' -> '+entry);
  }
  const available=new Set(expected);
  for(const [path,node] of Object.entries(snapshot.nodes)){
    for(const key of ['modules','assets','opaque','unresolved'])assert.ok(Array.isArray(node[key]),'Malformed graph node '+path+'/'+key);
    for(const target of [...node.modules,...node.assets])assert.ok(available.has(target)||generated.has(target),'Unknown graph target '+path+' -> '+target);
  }
  // Existing unresolved imports cannot certify a reviewed narrow policy. Keep
  // the exact causal list in the error; all actual game jobs still run.
  const unresolved=Object.entries(snapshot.nodes).flatMap(([path,node])=>node.unresolved.map(edge=>({path,edge})));
  assert.deepEqual(unresolved,[],'Unresolved graph dependencies: '+JSON.stringify(unresolved));
  return {files:expected.length,nodes:expectedNodes.length,units:snapshot.unitRoots.length,unresolved:0};
}
export function scanSnapshot(ref,parse=loadParser(),cwd=process.cwd()){
  const entries=treeEntries(ref,cwd);
  const files=new Set(entries.map(e=>e.path)),nodes={},errors=[];
  for(const entry of entries.filter(e=>scanPath(e.path))){
    try{
      assert.ok(entry.type==='blob'&&entry.mode!=='120000','Code/manifest symlink or non-file');
      nodes[entry.path]=inspectFile(entry.path,gitAt(cwd,'show',ref+':'+entry.path),files,parse);
    }catch(error){errors.push({path:entry.path,reason:String(error).slice(0,500)});}
  }
  return {ref,tree:gitAt(cwd,'rev-parse',ref+'^{tree}').trim(),files:[...files].sort(),nodes,errors,
    unitRoots:unitPaths([...files])};
}
export function analyzeRepository(base,head){
  assert.match(base,/^[a-f0-9]{40}$/);assert.match(head,/^[a-f0-9]{40}$/);
  assert.deepEqual(shardOrder,shardNames,'Impact matrix and real CI shard inventory differ');
  const changes=parseNameStatus(git('diff','--no-relative','--name-status','--no-renames','-z',base,head,'--'));
  const parse=loadParser(),before=scanSnapshot(base,parse),after=scanSnapshot(head,parse);
  const coverage={base:validateSnapshotInventory(before,base),head:validateSnapshotInventory(after,head)};
  const graphSha256={base:hash(JSON.stringify(before.nodes)),head:hash(JSON.stringify(after.nodes))};
  const plan={...previewImpact(changes,before,after),baseSha:base,headSha:head,baseTree:before.tree,headTree:after.tree,
    parser:{name:'@babel/parser',version:parserVersion},changes,graphSha256,coverage};
  return {plan,graph:{schema:1,status:'available',base:before,head:after,graphSha256}};
}
