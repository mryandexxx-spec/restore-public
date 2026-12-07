const fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(__dirname+'/RESTORE-07-resolution.html','utf8');
if(/(?:src|href)=["']https?:/.test(html))throw new Error('External dependency');
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
const assert=(x,m)=>{if(!x)throw new Error(m);};
(async()=>{
const checks=[];
for(const [width,height,dpr] of [[956,300,1],[430,740,3]]){
 const calls=[],grad={addColorStop(){}};
 const ctx=new Proxy({createLinearGradient:()=>grad,createRadialGradient:()=>grad,drawImage:(...a)=>calls.push(a)}, {get:(x,k)=>k in x?x[k]:(()=>{})});
 const elements={};const get=id=>elements[id]??(elements[id]={style:{},textContent:'',getContext:()=>ctx,getBoundingClientRect:()=>({width,height})});
 const buttons=['bow','cast'].map(action=>({dataset:{action},classList:{toggle(){}}}));
 const context={window:{},devicePixelRatio:dpr,document:{getElementById:get,querySelectorAll:()=>buttons,addEventListener(){}},ResizeObserver:class{constructor(cb){this.cb=cb}observe(){this.cb()}},Image:class{set src(v){this.url=v;queueMicrotask(()=>this.onload())}},requestAnimationFrame(){},setTimeout(){},console};
 vm.createContext(context);vm.runInContext(script,context);await new Promise(r=>setImmediate(r));
 const api=context.window.REPEAT_REVIEW;assert(api.state.ready,'Player not ready');
 for(const b of buttons){b.onclick();assert(api.state.action===b.dataset.action,'Action failed');const observed=[];let t=0;for(const duration of [.42,.16,.16,.22,.12,.18,.18,.48]){observed.push(api.renderAt(t+duration/2,{paused:true}).frame);t+=duration;}assert(observed.join(',')==='0,1,2,3,4,5,6,7','Timeline');}
 api.renderAt(0,{paused:true});get('step').onclick();assert(api.state.frame===1,'Step');get('speed').onclick({target:get('speed')});assert(api.state.speed===.25,'Speed');get('size').onclick({target:get('size')});assert(api.state.large,'Size');get('background').onclick({target:get('background')});assert(!api.state.forest,'Background');
 assert(calls.length>20,'No draw calls');const recent=calls.slice(-3);assert(recent.every(x=>typeof x[0]==='object'),'Missing decoded image handles');checks.push({width,height,dpr,logic:'PASS',drawCalls:calls.length});
}
const result={checks,method:'Node VM with DOM/canvas stubs: player logic/draw arguments only; not browser, decoding or layout qualification',browser:'UNAVAILABLE: pruned browser binaries; CDN download403',externalHTTPDependencies:false};fs.writeFileSync(__dirname+'/verification.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
})().catch(e=>{console.error(e);process.exit(1)});
