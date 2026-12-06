// Original procedural launcher icon. No external images, services or image dependencies.
import {mkdirSync,writeFileSync} from 'node:fs';
import {deflateSync} from 'node:zlib';
const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
const crc=buffer=>{let c=0xffffffff;for(const b of buffer)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
function chunk(type,data){const name=Buffer.from(type),len=Buffer.alloc(4),sum=Buffer.alloc(4);len.writeUInt32BE(data.length);sum.writeUInt32BE(crc(Buffer.concat([name,data])));return Buffer.concat([len,name,data,sum]);}
function icon(size){
 const raw=Buffer.alloc(size*(size*4+1)),stride=size*4+1;
 const glyph=['11110','10001','10001','11110','10100','10010','10001'];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=(x+.5)/size,v=(y+.5)/size,d=Math.hypot(u-.5,v-.5);
  let c=[17+18*(1-v),40+33*(1-v),44+22*(1-v),255];
  const ring=d>.365&&d<.376;
  const gx=Math.floor((u-.35)/.06),gy=Math.floor((v-.29)/.06);
  const mark=gx>=0&&gx<5&&gy>=0&&gy<7&&glyph[gy][gx]==='1';
  const leaf=((u-.66)**2/.002+(v-.26)**2/.006<1)&&u+v>.86;
  if(ring)c=[143,170,135,255];if(mark)c=[230,202,137,255];if(leaf)c=[118,178,139,255];
  const i=y*stride+1+x*4;for(let k=0;k<4;k++)raw[i+k]=Math.round(c[k]);
 }
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(size,0);ihdr.writeUInt32BE(size,4);ihdr[8]=8;ihdr[9]=6;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
mkdirSync('public/icons',{recursive:true});for(const size of [192,512])writeFileSync('public/icons/icon-'+size+'.png',icon(size));

