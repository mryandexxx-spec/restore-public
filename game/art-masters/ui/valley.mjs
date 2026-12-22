// Original RESTORE valley. Rebuild offline from game/ with Inkscape and ImageMagick.
import {execFileSync as exec} from 'node:child_process';
import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
let seed=756;
const rnd=n=>Math.floor(n*((seed=(1664525*seed+1013904223)>>>0)/4294967296));
let svg='<svg xmlns="http://www.w3.org/2000/svg" width="960" height="480" viewBox="0 0 960 480"><defs>';
for(const [id,a,b] of [['sky','#4d8787','#ffe8a5'],['river','#ffda86','#5caca3'],['grass','#a7bb4b','#233e31']])
 svg+='<linearGradient id="'+id+'" x2="0%" y2="100%"><stop stop-color="'+a+'"/><stop offset="1" stop-color="'+b+'"/></linearGradient>';
svg+='</defs><path fill="url(#sky)" d="M0 0h960v315H0z"/><circle fill="#fff3ba" cx="683" cy="169" r="63"/>';
const paint=(color,d,alpha=1)=>svg+='<path fill="'+color+'" opacity="'+alpha+'" d="M'+d+'z"/>';
const dot=(color,x,y,rx,ry)=>svg+='<ellipse fill="'+color+'" cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'"/>';
for(let i=0;i<55;i++)paint('#ffedbf',rnd(980)+' '+(45+rnd(170))+'q45 -12 '+rnd(185)+' -5l45 2 -100 2',.36);
function fir(x,y,h,tone){
 let d=x+' '+(y-h);
 for(const side of [1,-1]){
  for(let i=1;i<=9;i++){
   const j=side===1?i:10-i,dx=side*j*h/40;
   d+='L'+(x+dx*.42|0)+' '+(y-h+(j-.9)*h/9|0)+' '+(x+dx|0)+' '+(y-h+j*h/9|0);
  }
  if(side===1)d+='L'+(x-h*.23|0)+' '+y;
 }
 paint(tone,d);
}
for(const [n,tone]of ['#94a488','#71947b','#497868','#316253'].entries()){
 let d='-10 340';
 for(let x=-5;x<=970;x+=5){
  const y=Math.round(172+n*36+Math.sin(x/107+n)*23+Math.sin(x/38)*7+rnd(6));
  d+='L'+x+' '+y;
  if(n>0)fir(x,y+5,10+rnd(9*n),tone);
 }
 paint(tone,d+'V340H0');
}
function tower(x,y,h){
 const w=h/4|0;
 paint('#75472e',x+' '+y+'v-'+h+'h'+2*w+'v'+h);
 paint('#dfa35e',x+' '+y+'v-'+h+'h'+w+'v'+h);
 paint('#94472b',(x-6)+' '+(y-h)+'l'+(w+6)+' -'+h+' '+(w+6)+' '+h);
 paint('#ed9651',(x-6)+' '+(y-h)+'l'+(w+6)+' -'+h+' -3 '+h);
 for(let i=0;i<2;i++)dot('#3c4642',x+w/2+i*w,y-h+7,2,4);
 dot('#f6cb64',x+w,y-2*h,3,4);
}
for(const x of [141,184,207,229,810,841,873,890])tower(x,267+rnd(20),24+rnd(31));
paint('url(#river)','0 305H960V480H0');
for(let i=0;i<200;i++)dot(i%2?'#ffebae':'#9ab795',rnd(960),310+rnd(151),4+rnd(44),1);
paint('#56743a','0 260Q144 269 365 334L0 367');
paint('url(#grass)','960 262Q645 340 689 351L960 398');
paint('url(#grass)','0 323 Q284 340 569 427L960 367V480H0');
for(const side of [0,1]){
 for(let i=0;i<60;i++){
  const t=rnd(275),x=side?960-t:t,y=310+rnd(62);
  fir(x,y,Math.round((320-t)*(.26+rnd(55)/100)),['#305842','#214e42','#173e35','#315234'][rnd(4)]);
 }
 for(let i=0;i<1200;i++){
  const t=rnd(480),x=side?960-t:t,y=333+rnd(160)+t*.22|0;
  paint(['#668142','#365230','#a4a946','#b5bb51','#324b32','#748c38'][rnd(6)],x+' '+y+'l'+(rnd(24)-12)+' -'+(4+rnd(26))+' 5 19');
  if(i%13===0)dot(i%2?'#fff5b2':'#ebb447',x,y,3,2)
 }
 paint('#1b382c',side?'960 0H908Q890 65 734 79Q919 79 960 20':'0 0H75Q42 63 272 108Q66 96 0 36');
 for(let i=0;i<520;i++){
  const t=rnd(415),x=side?960-t:t,y=rnd(144)-t*.25|0;
  paint(['#16382d','#3a5830','#697934','#a4a63a','#2e502f'][rnd(5)],x+' '+y+'q-18 -3 -20 -19q17 1 20 19')
 }
}
for(const x of [571,615,597,681])paint('#5d513e',x+' '+(89+rnd(50))+'q12 1 15 7q3 -7 18 -8q-13 4 -18 13');
const data=exec('inkscape',['--pipe','--export-type=png','--export-filename=-'],{input:svg+'</svg>',maxBuffer:8000000});
const file=exec('convert',['png:-','-quality','87','webp:-'],{input:data});
const sha256=createHash('sha256').update(file).digest('hex'),path='ui/valley-'+sha256.slice(0,12)+'.webp';
writeFileSync('public/'+path,file);
const manifest=JSON.parse(readFileSync('public/ui/manifest.json'));
manifest.assets[path]={sha256,bytes:file.length,width:960,height:480,source:'art-masters/ui/valley.mjs',license:'RESTORE original'};
writeFileSync('public/ui/manifest.json',JSON.stringify(manifest,null,2)+'\n');
console.log(path,file.length);
