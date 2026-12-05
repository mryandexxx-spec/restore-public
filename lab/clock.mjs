export const DT=1/60;
export function clock(){return {carry:0,ticks:0,droppedMs:0};}
export function advance(c,ms,update){const safe=Math.max(0,ms);const admitted=Math.min(safe,250);c.droppedMs+=safe-admitted;c.carry+=admitted/1000;let n=0;while(c.carry+1e-9>=DT&&n<15){c.carry-=DT;c.ticks++;update(DT,c.ticks,n++);}return n;}
export function summarize(samples){const v=[...samples].sort((a,b)=>a-b);const total=v.reduce((a,b)=>a+b,0);const q=p=>v.length?v[Math.ceil(v.length*p)-1]:0;return {fps:total?1000*v.length/total:0,p50:q(.5),p95:q(.95),p99:q(.99),sampleCount:v.length,over33ms:v.filter(x=>x>1000/30).length};}
export function painterOrder(a,b){const layer=x=>x.id==='terrain'?0:x.id==='river'?1:x.id==='bridge'?2:/^(warn|strike)/.test(x.id)?3:4;return layer(a)-layer(b)||b.z-a.z||a.y-b.y;}
