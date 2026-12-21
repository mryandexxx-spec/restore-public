import {API} from 'typescript/unstable/sync';
import {SyntaxKind as K} from 'typescript/unstable/ast';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readdirSync} from 'node:fs';

const root=fileURLToPath(new URL('../',import.meta.url));
const domain=['core','stats','progression','battle-resume','content','chapter','activities','practice','growth','equipment','rewards'];
const platform=['persistence','main','renderer','input','pwa','ui-factory','audio','mock-commerce','commerce'];
export function verifyGraph(graph){
 const visiting=new Set(),done=new Set();
 function visit(id,restricted){
  const key=id+restricted;
  if(done.has(key))return;
  if(visiting.has(id))throw Error('Cycle '+[...visiting,id].join(' -> '));
  visiting.add(id);
  for(const module of graph[id]??[]){
   if(!module.startsWith('.')){
    if(restricted)throw Error('External dependency '+id+' -> '+module);
    continue;
   }
   const target=path.posix.normalize(path.posix.join(path.posix.dirname(id),module)).replace(/\.(js|ts)$/,'');
   if(target.startsWith('..')||target.includes('/internal/')||target.startsWith('lab/'))throw Error('Boundary '+module);
   if(restricted&&(platform.includes(target)||module.endsWith('.css')))throw Error('Domain dependency '+id+' -> '+target);
   if(id==='practice'&&target==='persistence')throw Error('Practice storage');
   if(module.endsWith('.css'))continue;
   if(!Object.hasOwn(graph,target))throw Error('Missing module '+target);
   visit(target,restricted||domain.includes(target));
  }
  visiting.delete(id);done.add(key);
 }
 for(const id of Object.keys(graph))visit(id,domain.includes(id));
}
export function readGraph(){
 const api=new API(),graph={};
 try{
  const snapshot=api.updateSnapshot({openProjects:[path.join(root,'tsconfig.json')]});
  const program=snapshot.getProjects()[0].program;
  for(const name of readdirSync(path.join(root,'src'),{recursive:true}).filter(x=>x.endsWith('.ts'))){
   const file=program.getSourceFile(path.join(root,'src',name));
   const edges=graph[name.slice(0,-3)]=[];
   function scan(n){
    if(n.moduleSpecifier&&!n.importClause?.isTypeOnly&&!n.isTypeOnly)edges.push(n.moduleSpecifier.text);
    if(n.kind===K.CallExpression&&(n.expression.kind===K.ImportKeyword||n.expression.text==='require')){
     if(n.arguments[0]?.kind!==K.StringLiteral)throw Error('Unresolved import '+name);
     edges.push(n.arguments[0].text);
    }
    n.forEachChild(scan);
   }
   scan(file);
  }
  return graph;
 }finally{api.close()}
}
if(import.meta.main){const graph=readGraph();verifyGraph(graph);console.log(Object.keys(graph).length,'modules checked')}
