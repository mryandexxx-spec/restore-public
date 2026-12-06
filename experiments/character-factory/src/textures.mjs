import {decodePng} from '../vendor/rigby/src/mcp/png.js';

export const PARTS=['head','torso','pelvis','arm_far','arm_near','leg_far','leg_near','hand_far','hand_near','hand_open','sword','bow','staff','arrow','torso_ochre','pelvis_ochre'];
// Source normalization only. This mask removes the arm painted into the torso cell;
// it is authored once for this master and is not an animation correction.
const torsoHull=[[.35,0],[.82,0],[1,.20],[.91,.96],[.32,1],[.28,.44]];
function inside(x,y,poly){let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;}
export function extractTextures(bytes){
 const image=decodePng(bytes),textures=new Map();
 for(let cell=0;cell<16;cell++){
  const x0=Math.floor(cell%4*image.width/4),y0=Math.floor(Math.floor(cell/4)*image.height/4);
  const w=Math.floor((cell%4+1)*image.width/4)-x0,h=Math.floor((Math.floor(cell/4)+1)*image.height/4)-y0;
  const rgba=new Uint8ClampedArray(w*h*4);let minx=w,miny=h,maxx=-1,maxy=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const from=((y0+y)*image.width+x0+x)*4,to=(y*w+x)*4;
   if((cell===1||cell===14)&&!inside(x/w,y/h,torsoHull))continue;
   rgba.set(image.data.subarray(from,from+4),to);
   if(rgba[to+3]>16){minx=Math.min(minx,x);miny=Math.min(miny,y);maxx=Math.max(maxx,x);maxy=Math.max(maxy,y);}
  }
  if(maxx<0)throw Error('Empty original source cell: '+PARTS[cell]);
  const width=maxx-minx+1,height=maxy-miny+1,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)data.set(rgba.subarray(((miny+y)*w+minx)*4,((miny+y)*w+maxx+1)*4),y*width*4);
  // The generated shirt still includes sleeves. Cut along the authored armhole seams
  // in the measured opaque bounds; the separate weighted arms provide the sleeves.
  if(cell===1||cell===14){
   const seams=[[.30,0],[.65,0],[.92,.17],[.78,.27],[.79,.77],[.86,1],[.20,1],[.23,.77],[.25,.26],[.12,.15]];
   for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(!inside(x/width,y/height,seams))data[(y*width+x)*4+3]=0;
  }
  textures.set(PARTS[cell],{width,height,data});
 }
 textures.set('thread',{width:1,height:1,data:Uint8ClampedArray.from([226,218,191,255])});
 return textures;
}
