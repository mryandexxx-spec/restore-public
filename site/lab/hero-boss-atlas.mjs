// Exact approved generated sprites. Both renderers use the same normalized pixels.
import {spriteCanvas} from './sprites.mjs';
const definitions={
 marya:{idle:[[0,1],[650,650],true],walk:[[2,3],[180,180],true],attack:[[4,5,0],[210,190,300],false],dodge:[[6,0],[200,300],false],hit:[[7,0],[240,300],false]},
 koschei:{idle:[[0,1],[650,650],true],walk:[[2,3],[180,180],true],cast:[[4,5,0],[210,190,300],false],hit:[[6,0],[200,300],false],death:[[7],[1000],false]}
};
export const atlasRoles=Object.freeze(Object.keys(definitions));
export const anchorY=238/256;
export function frameIndex(role,pose,ms){const [frames,times,loop]=definitions[role]?.[pose]??definitions[role]?.idle??[[0],[1],false];const total=times.reduce((a,b)=>a+b,0);let t=Math.max(0,ms);t=loop?t%total:Math.min(t,total-1);for(let i=0;i<times.length;i++){if(t<times[i])return frames[i];t-=times[i];}return frames.at(-1);}
export function atlasKey(role,pose,ms,dir=1){return role+':'+frameIndex(role,pose,ms)+':'+(dir<0?'l':'r');}
let loaded=null;const images=new Map(),frames=new Map();
export function loadHeroAtlases(){if(!loaded)loaded=Promise.all(atlasRoles.map(role=>new Promise((ok,no)=>{const img=new Image();img.onload=()=>{if(img.naturalWidth!==1024||img.naturalHeight!==512){no(Error('Invalid '+role+' atlas dimensions'));return;}images.set(role,img);ok();};img.onerror=()=>no(Error('Unable to decode '+role+' atlas'));img.src=new URL('./assets/'+role+'-atlas.png',import.meta.url).href;}))).catch(e=>{loaded=null;images.clear();throw e;});return loaded;}
export function characterCanvas(key){const [role,index,dir]=key.split(':');if(!atlasRoles.includes(role))return spriteCanvas(key);if(!images.has(role))throw Error('Atlas not loaded: '+role);if(!/^[0-7]$/.test(index)||!['l','r'].includes(dir))throw Error('Invalid frame '+key);if(!frames.has(key)){const cv=document.createElement('canvas');cv.width=cv.height=256;const ctx=cv.getContext('2d');if(dir==='l'){ctx.translate(256,0);ctx.scale(-1,1);}const i=Number(index);ctx.drawImage(images.get(role),(i%4)*256,Math.floor(i/4)*256,256,256,0,0,256,256);frames.set(key,cv);}return frames.get(key);}
