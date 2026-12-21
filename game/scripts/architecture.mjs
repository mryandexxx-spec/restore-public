import {API} from 'typescript/unstable/sync';
import {SyntaxKind as K} from 'typescript/unstable/ast';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readdirSync,readFileSync} from 'node:fs';

const root=fileURLToPath(new URL('../',import.meta.url));
// Runtime closure. Adding a new owner requires classifying it explicitly.
const domain=new Set((
 'activities actor-art-data actor-assets battle-resume bestiary bestiary-data body-hit-data chapter chapter-arenas content core '+
 'creature-data creature-reference-model elite encounter-art-model equipment factory-content field-guide gorynych graybox-layout '+
 'growth hero-atlases hostile map-navigation practice progression projectile-body projectile-visual projectiles projection resolution '+
 'rewards rhythm stats story thicket validation waterway'
).split(' '));
const phaser=new Set('assets creature-reference graybox-art landscape-edge renderer scenery-light world-art'.split(' '));
const training={
 practice:{content:['getDefinition'],core:['createState','command'],progression:['toProgressView','validateSave','CHAPTER_LEDGER','Q2_LEDGER']},
 'practice-ui':{content:['getDefinition'],growth:['styles'],practice:['practiceOptions'],resolution:['resolutions']}
};
const platformGlobals=new Set(['window','document','indexedDB','localStorage','sessionStorage','navigator','globalThis','fetch','PaymentRequest']);
const entryOnly=new Set(['persistence','mock-commerce','practice-ui','renderer']);
export function verifyGraph(graph){
 const visiting=new Set(),done=new Set();
 function visit(id){
  if(done.has(id))return;
  if(visiting.has(id))throw Error('Cycle '+[...visiting,id].join(' -> '));
  visiting.add(id);
  for(const module of graph[id]){
   if(!module.startsWith('.')){
    if(module==='phaser'&&phaser.has(id)||module==='idb'&&id==='persistence')continue;
    throw Error('External dependency '+id+' -> '+module);
   }
   const target=path.posix.normalize(path.posix.join(path.posix.dirname(id),module)).replace(/\.(js|ts)$/,'');
   if(/^(?:\.\.|main|creature-reference)$/.test(target)||/^(?:\.\.\/)|(?:^|\/)(?:lab|internal|training)(?:\/|$)/.test(target)||
      entryOnly.has(target)&&id!=='main'||target==='practice'&&!['main','practice-ui'].includes(id))
    throw Error('Boundary '+id+' -> '+target);
   if(Object.hasOwn(training,id)&&!Object.hasOwn(training[id],target))throw Error('Practice dependency '+id+' -> '+target);
   if(domain.has(id)&&!domain.has(target))throw Error('Domain dependency '+id+' -> '+target);
   if(module.endsWith('.css'))continue;
   if(!Object.hasOwn(graph,target))throw Error('Missing module '+target);
   visit(target);
  }
  visiting.delete(id);done.add(id);
 }
 for(const id of Object.keys(graph))visit(id);
}
export function readGraph(base=root){
 const api=new API(),graph=Object.create(null);
 try{
  const snapshot=api.updateSnapshot({openProjects:[path.join(base,'tsconfig.json')]});
  const program=snapshot.getProjects()[0].program;
  for(const name of readdirSync(path.join(base,'src'),{recursive:true})){
   if(/\.(?:[cm]?js|jsx|tsx|[cm]ts)$/.test(name))throw Error('Unclassified executable '+name);
   if(!name.endsWith('.ts'))continue;
   const file=program.getSourceFile(path.join(base,'src',name));
   const id=name.slice(0,-3),edges=graph[id]=[];
   function scan(n){
    if(n.moduleSpecifier&&!n.importClause?.isTypeOnly&&!n.isTypeOnly){
     const spec=n.moduleSpecifier.text;
     if(Object.hasOwn(training,id)){
      const source=path.posix.normalize(spec).replace(/\.(js|ts)$/,'');
      const clause=n.importClause,list=clause?.namedBindings?.elements;
      const allowed=Object.hasOwn(training[id],source)&&training[id][source];
      if(!allowed||clause?.name||!list||list.some(item=>!item.isTypeOnly&&!allowed.includes((item.propertyName??item.name).text)))
       throw Error('Practice requires the read-only projection');
     }
     edges.push(spec);
    }
    if(n.kind===K.Identifier&&domain.has(id)&&platformGlobals.has(n.text))throw Error('Platform global '+n.text+' in '+id);
    if(n.kind===K.ImportEqualsDeclaration)throw Error('Import alias '+name);
    if(n.kind===K.CallExpression&&(n.expression.kind===K.ImportKeyword||n.expression.text==='require')){
     if(n.arguments[0]?.kind!==K.StringLiteral||Object.hasOwn(training,id))throw Error('Unresolved import '+name);
     edges.push(n.arguments[0].text);
    }
    n.forEachChild(scan);
   }
   scan(file);
  }
  return graph;
 }finally{api.close()}
}
export function checkEntries(base=root){
 for(const [html,id] of [['index','main'],['creatures','creature-reference']]){
  const page=readFileSync(path.join(base,html+'.html'),'utf8');
  const scripts=page.match(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi)??[];
  if(scripts.length!==1||scripts[0]!=='<script type="module" src="/src/'+id+'.ts"></script>'||
    (page.match(/<script\b/gi)??[]).length!==1)throw Error('Entry '+html);
 }
}
if(import.meta.main){
 const graph=readGraph();
 checkEntries();verifyGraph(graph);
 console.log(Object.keys(graph).length,'modules checked,',Object.values(graph).flat().length,'runtime import occurrences, two entries');
}
