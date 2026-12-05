// 2D painter and true 3D renderer use the same village layout and character textures.
import {height,groundColor,riverX,bridgeY,noise} from './village-scene.mjs';
import {spriteCanvas} from './sprites.mjs';
const W=960,H=540,X=48,Z=30.73,Y=36.87;
const px=(x,y,z)=>[W/2+x*X,H/2-z*Z-(y-.4)*Y];
const rgb=n=>[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255];
const shade=(n,k)=>'#'+[16,8,0].map(b=>Math.min(255,Math.round((n>>b&255)*k)).toString(16).padStart(2,'0')).join('');
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
function poly(g,p,fill,stroke=null,width=1){g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fillStyle=fill;g.fill();if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.lineJoin='round';g.stroke();}}
function line(g,pts,color,width=1){g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.strokeStyle=color;g.lineWidth=width;g.lineCap='round';g.stroke();}
function oval(g,x,y,rx,ry,col){g.beginPath();g.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),0,0,Math.PI*2);g.fillStyle=col;g.fill();}
function grad(g,x,y,x2,y2,stops){const a=g.createLinearGradient(x,y,x2,y2);stops.forEach(([n,c])=>a.addColorStop(n,c));return a;}
function prism(g,a,project){const co=Math.cos(a.rz||0),si=Math.sin(a.rz||0);const pt=(dx,dy,dz)=>project(a.x+dx*co-dy*si,a.y+dx*si+dy*co,a.z+dz);
 const A=pt(-a.sx/2,a.sy/2,-a.sz/2),B=pt(a.sx/2,a.sy/2,-a.sz/2),C=pt(a.sx/2,a.sy/2,a.sz/2),D=pt(-a.sx/2,a.sy/2,a.sz/2),E=pt(-a.sx/2,-a.sy/2,-a.sz/2),F=pt(a.sx/2,-a.sy/2,-a.sz/2),G=pt(a.sx/2,-a.sy/2,a.sz/2);
 poly(g,[B,C,G,F],shade(a.color,.72));poly(g,[A,B,F,E],grad(g,A[0],A[1],F[0],F[1],[[0,shade(a.color,.98)],[1,shade(a.color,.75)]]),shade(a.color,.63),.65);poly(g,[A,D,C,B],shade(a.color,1.15),shade(a.color,.91),.65);
 if(a.sy>.4){for(let i=1;i<=3;i++){const t=i/4;line(g,[[A[0]*(1-t)+E[0]*t,A[1]*(1-t)+E[1]*t],[B[0]*(1-t)+F[0]*t,B[1]*(1-t)+F[1]*t]],shade(a.color,.88),.7);}}
}
function shape2d(g,a,project,detail=true){
 const p=project(a.x,a.y,a.z),[x,y]=p,rx=a.sx*X/2,ry=Math.max(2,Math.hypot(a.sy*Y,a.sz*Z)/2);
 if(a.kind==='box'){prism(g,a,project);return;}
 if(a.kind==='cone'){const top=project(a.x,a.y+a.sy/2,a.z),b=project(a.x,a.y-a.sy/2,a.z),left=[b[0]-rx,b[1]],right=[b[0]+rx,b[1]];
  const pts=[top,[x-rx*.32,y-ry*.25],[x-rx*.6,y+ry*.02],left,[b[0]-rx*.75,b[1]+ry*.18],[b[0]-rx*.28,b[1]+ry*.24],[b[0]+rx*.25,b[1]+ry*.23],[b[0]+rx*.72,b[1]+ry*.17],right,[x+rx*.57,y+ry*.01],[x+rx*.26,y-ry*.24]];
  poly(g,pts,grad(g,x-rx,y,x+rx,y,[[0,shade(a.color,1.31)],[.47,shade(a.color,1.03)],[1,shade(a.color,.65)]]),shade(a.color,.77),.8);
  if(detail)for(let i=0;i<5;i++){const k=(i+1)/6;line(g,[[top[0],top[1]+(b[1]-top[1])*k],[x-rx*k*.72,b[1]-ry*.08*(1-k)]],shade(a.color,1.23),.8);}
  return;
 }
 if(a.kind==='cylinder'){const t=project(a.x,a.y+a.sy/2,a.z),b=project(a.x,a.y-a.sy/2,a.z),d=a.sz*Z/2;g.fillStyle=grad(g,x-rx,y,x+rx,y,[[0,shade(a.color,1.12)],[1,shade(a.color,.73)]]);g.fillRect(x-rx,t[1],rx*2,b[1]-t[1]);oval(g,b[0],b[1],rx,d,shade(a.color,.76));oval(g,t[0],t[1],rx,d,shade(a.color,1.14));return;}
 oval(g,x,y,rx,ry,grad(g,x-rx,y-ry,x+rx,y+ry,[[0,shade(a.color,1.29)],[.58,shade(a.color,1)],[1,shade(a.color,.61)]]));if(detail)line(g,[[x-rx*.7,y-ry*.22],[x-rx*.15,y-ry*.6],[x+rx*.28,y-ry*.39]],shade(a.color,1.25),1.5);
}
function groundPaint(l){
 const c=canvas(W,H),g=c.getContext('2d');g.fillStyle=grad(g,0,0,0,H,[[0,'#42604f'],[.47,'#758963'],[1,'#334e40']]);g.fillRect(0,0,W,H);
 const step=.5;for(let z=8;z>-8;z-=step)for(let x=-11;x<11;x+=step){const pts=[[x,z],[x+step,z],[x+step,z-step],[x,z-step]].map(([xx,zz])=>px(xx,height(l.scene,xx,zz),zz));const co=groundColor(l.scene,l.restored,x+step/2,z-step/2);poly(g,pts,shade(co,1),shade(co,1),.6);}
 // Hand-painted brush texture follows the terrain, not screen-space noise.
 for(let i=0;i<1500;i++){const x=-10.3+noise(i+2400)*20.6,z=-7.8+noise(i+4200)*15.6;
  if(l.scene==='map'&&l.restored&&Math.abs(x-riverX(z))<.85)continue;const [sx,sy]=px(x,height(l.scene,x,z)+.014,z),color=groundColor(l.scene,l.restored,x,z);
  if(i%5===0)oval(g,sx,sy,.9+noise(i+34)*2.9,.55+noise(i+98)*1.4,shade(color,.82));else line(g,[[sx-1,sy],[sx+noise(i+310)*4,sy-noise(i+19)*3]],shade(color,i%2?1.13:.9),.75);
 }
 if(l.scene==='map'&&l.restored){
  const left=[],right=[];for(let z=8;z>=-8;z-=.25){const r=riverX(z);left.push(px(r-.85,-.13,z));right.unshift(px(r+.85,-.13,z));}
  poly(g,[...left,...right],grad(g,455,0,505,H,[[0,'#6da9a7'],[.35,'#40878c'],[1,'#2c6878']]));
  for(let i=0;i<48;i++){const z=-7.8+noise(i+750)*15.6,x=riverX(z)+(noise(i+800)-.5)*1.37,p=px(x,-.119,z);line(g,[[p[0]-3,p[1]],[p[0]+5+noise(i+900)*8,p[1]-.5]],i%3?'#8ebfbd':'#4c969d',.9);}
 }
 // Painted soft cast shadows. Props are separate depth-sorted layers.
 for(const p of l.props){const [x,y]=px(p.x,p.y+.01,p.z);const radius=p.type==='house'||p.type==='mill'?58:p.type==='tree'?34:16;
  const shadow=g.createRadialGradient(x+radius*.42,y+3,1,x+radius*.42,y+3,radius);shadow.addColorStop(0,'rgba(28,48,39,.32)');shadow.addColorStop(1,'rgba(28,48,39,0)');g.save();g.translate(x+radius*.4,y+3);g.scale(1,.43);g.translate(-x-radius*.4,-y-3);oval(g,x+radius*.4,y+3,radius,radius,shadow);g.restore();
 }
 for(const a of [...l.ground].sort((a,b)=>b.z-a.z||a.y-b.y))shape2d(g,a,px);
 return c;
}
function propPaint(p){
 const c=canvas(300,300),g=c.getContext('2d'),proj=(x,y,z)=>[150+x*X,244-z*Z-y*Y];
 for(const a of [...p.parts].sort((a,b)=>b.z-a.z||a.y-b.y))shape2d(g,a,proj);
 // Original drawn grain, windows, ridge decoration and details on the projected structure.
 if(p.type==='house'||p.type==='mill'){
   const k=p.parts[0].sx/2.1;for(let i=0;i<5;i++){const y=.37*k+i*.235*k,pt=proj(-.84*k,y,-.84*k);line(g,[pt,[pt[0]+12,pt[1]-.2]],'#d6b283',.9);}
   const w=proj(-.49*k,.98*k,-.86*k);line(g,[[w[0]-7*k,w[1]],[w[0]+7*k,w[1]]],'#6b4a32',1.5);line(g,[[w[0],w[1]-7*k],[w[0],w[1]+7*k]],'#6b4a32',1.5);
   if(p.parts.length>11)for(let i=0;i<4;i++){const y=1.77*k+i*.12*k;line(g,[proj(-.85*k+i*.17*k,y,-.94*k),proj(.85*k-i*.17*k,y,-.94*k)],'#a98250',1);}
 }
 if(p.type==='tree'){for(let i=0;i<22;i++){const v=noise(i+77),xx=(noise(i+91)-.5)*p.k*.9,yy=(1+v*1.35)*p.k;const [x,y]=proj(xx,yy,-.12);line(g,[[x,y],[x-3,y+1.6]],i%2?'rgba(169,194,127,.36)':'rgba(32,71,48,.42)',.9);}}
 return c;
}
const loadCache=new Map();
function load(id){if(!loadCache.has(id))loadCache.set(id,new Promise((ok,no)=>{const s=document.createElement('script');s.src='./vendor/'+(id==='phaser'?'phaser.js':'playcanvas.js');s.onload=ok;s.onerror=()=>no(Error('Engine bundle unavailable'));document.head.append(s);}));return loadCache.get(id);}
function wheelPaint(){const c=canvas(128,128),g=c.getContext('2d');oval(g,64,64,53,53,'#604633');oval(g,64,64,43,43,'#a98250');oval(g,64,64,35,35,'#513a2b');for(let i=0;i<8;i++){const a=i*Math.PI/4;line(g,[[64,64],[64+47*Math.cos(a),64+47*Math.sin(a)]],'#c6a271',6);}oval(g,64,64,8,8,'#d0b482');return c;}
export async function makeVillageRenderer(id,cv,{frameCanvas=spriteCanvas}={}){
 await load(id);
 if(id==='phaser'){
  const P=window.Phaser;let scene,game;await new Promise((ok,no)=>{game=new P.Game({type:P.WEBGL,canvas:cv,width:W,height:H,backgroundColor:'#496351',render:{antialias:true},audio:{noAudio:true},scene:{create(){scene=this;ok();}}});setTimeout(()=>{if(!scene)no(Error('Phaser initialization timed out'));},15000);});
  const ground=scene.add.image(0,0,'__WHITE').setOrigin(0).setDepth(-1000),props=[],actors=new Map(),shadows=scene.add.graphics().setDepth(-20),effects=scene.add.graphics().setDepth(-10),water=scene.add.graphics().setDepth(-100),propTextures=[];
  let current='',wheel=null,worldTex=null;
  function texture(key,img){if(!scene.textures.exists(key)){scene.textures.addCanvas(key,img);}return key;}
  function rebuild(l){if(current===l.key)return;for(const p of props)p.destroy();props.length=0;for(const key of propTextures)scene.textures.remove(key);propTextures.length=0;if(wheel){wheel.destroy();wheel=null;}if(worldTex){ground.setTexture('__WHITE');scene.textures.remove(worldTex);}
   worldTex='village-ground:'+l.key;ground.setTexture(texture(worldTex,groundPaint(l))).setDisplaySize(W,H);
   for(const p of l.props){const key='prop:'+l.key+':'+p.id,[x,y]=px(p.x,p.y,p.z);const o=scene.add.image(x,y,texture(key,propPaint(p))).setOrigin(.5,244/300).setDepth(y);props.push(o);propTextures.push(key);
     if(p.type==='mill'){const q=px(p.x+1.05,p.y+.68,p.z-.81);wheel=scene.add.image(q[0],q[1],texture('mill-wheel',wheelPaint())).setDisplaySize(51,48).setDepth(y+3);}
   }current=l.key;
  }
  return {draw(f){rebuild(f.layout);water.clear();if(f.layout.restored){water.lineStyle(1.4,0xb4dcce,.65);for(let i=0;i<8;i++){const z=((i*1.71+f.time*.43)%13)-6.5,x=riverX(z)+(i%2?.28:-.3),p=px(x,-.11,z);if(Math.abs(z)>.88)water.lineBetween(p[0]-6,p[1],p[0]+7,p[1]);}}if(wheel)wheel.rotation=f.layout.restored?f.time*.7:0;
   shadows.clear();effects.clear();const seen=new Set();for(const a of f.actors){seen.add(a.id);const [x,y]=px(a.x,a.y,a.z);shadows.fillStyle(0x243b31,.34);shadows.fillEllipse(x,y,44,16);
    const key=texture('actor:'+a.key,frameCanvas(a.key));let o=actors.get(a.id);if(!o){o=scene.add.image(x,y,key);actors.set(a.id,o);}o.setTexture(key).setPosition(x,y).setOrigin(.5,a.anchorY??.906).setDisplaySize((a.sizeX??1.88)*X,(a.sizeY??2.64)*Y).setDepth(y+.5).setVisible(true);}
   for(const [k,o] of actors)if(!seen.has(k))o.setVisible(false);
   for(const e of f.effects){const [x,y]=px(e.x,e.y+.025,e.z);effects.fillStyle(e.color,.23+.23*e.progress);effects.fillEllipse(x,y,e.radius*X*2,e.radius*Z*2);effects.lineStyle(2,e.color,.9);effects.strokeEllipse(x,y,e.radius*X*2,e.radius*Z*2);}
  },dispose(){game.destroy(false);}};
 }
 if(id!=='playcanvas')throw Error('Unknown comparison engine');
 const P=window.pc,device=await P.createGraphicsDevice(cv,{deviceTypes:[P.DEVICETYPE_WEBGL2],antialias:false});const app=new P.Application(cv,{graphicsDevice:device});
 app.setCanvasFillMode(P.FILLMODE_NONE);app.setCanvasResolution(P.RESOLUTION_FIXED,W,H);app.scene.ambientLight=new P.Color(.47,.52,.48);
 const cam=new P.Entity('camera');cam.addComponent('camera',{projection:P.PROJECTION_ORTHOGRAPHIC,orthoHeight:5.625,clearColor:new P.Color(.26,.37,.31)});cam.setPosition(0,15.4,18);cam.lookAt(0,.4,0);app.root.addChild(cam);
 const sun=new P.Entity('sun');sun.addComponent('light',{type:'directional',color:new P.Color(1,.87,.7),intensity:1.04,castShadows:true,shadowResolution:512,shadowDistance:38,shadowBias:.05,normalOffsetBias:.035});sun.setEulerAngles(47,-34,0);app.root.addChild(sun);
 const fill=new P.Entity('fill');fill.addComponent('light',{type:'directional',color:new P.Color(.61,.77,.93),intensity:.24});fill.setEulerAngles(-20,140,0);app.root.addChild(fill);
 const mats=new Map(),spriteMats=new Map(),dynamic=new Map();let staticRoot=null,current='',wheel=null;const terrainMat=new P.StandardMaterial();terrainMat.diffuse=new P.Color(1,1,1);terrainMat.diffuseVertexColor=true;terrainMat.gloss=0;terrainMat.update();
 function material(n,unlit=false){const key=n+':'+unlit;if(!mats.has(key)){const m=new P.StandardMaterial();m.diffuse=new P.Color(...rgb(n));m.gloss=.12;if(unlit){m.useLighting=false;m.diffuse=new P.Color(0,0,0);m.emissive=new P.Color(...rgb(n));}m.update();mats.set(key,m);}return mats.get(key);}
 function primitive(parent,id,a,cast=true){const m=new P.Entity(id);m.addComponent('render',{type:a.kind,castShadows:cast,receiveShadows:true});parent.addChild(m);m.render.material=material(a.color);m.setLocalPosition(a.x,a.y,-a.z);m.setLocalScale(a.sx,a.sy,a.sz);m.setLocalEulerAngles((a.rx||0)*180/Math.PI,0,(a.rz||0)*180/Math.PI);return m;}
 function meshEntity(parent,id,pos,indices,colors,co=null){const mesh=new P.Mesh(device);mesh.setPositions(pos);mesh.setIndices(indices);mesh.setNormals(P.calculateNormals(pos,indices));if(colors)mesh.setColors(colors);mesh.update(P.PRIMITIVE_TRIANGLES);
  const m=co===null?terrainMat:material(co);
  const e=new P.Entity(id),mi=new P.MeshInstance(mesh,m,e);e.addComponent('render',{meshInstances:[mi],castShadows:false,receiveShadows:true});parent.addChild(e);return e;
 }
 function terrain(l){const pos=[],colors=[],idx=[],nx=44,nz=32;for(let iz=0;iz<=nz;iz++)for(let ix=0;ix<=nx;ix++){const x=-11+ix*.5,z=-8+iz*.5;pos.push(x,height(l.scene,x,z),-z);colors.push(...rgb(groundColor(l.scene,l.restored,x,z)),1);}
  for(let iz=0;iz<nz;iz++)for(let ix=0;ix<nx;ix++){const a=iz*(nx+1)+ix,b=a+1,c=a+nx+1,d=c+1;idx.push(a,b,c,b,d,c);}meshEntity(staticRoot,'relief',pos,idx,colors);
  if(l.restored){const p=[],i=[];for(let k=0;k<=64;k++){const z=-8+k*.25,x=riverX(z);p.push(x-.85,-.13,-z,x+.85,-.13,-z);if(k<64){const j=k*2;i.push(j,j+1,j+2,j+1,j+3,j+2);}}meshEntity(staticRoot,'river surface',p,i,null,0x4b9ba0);}
 }
 function rebuild(l){if(current===l.key)return;if(staticRoot){staticRoot.destroy();}staticRoot=new P.Entity('landscape:'+l.key);app.root.addChild(staticRoot);terrain(l);wheel=null;
  for(const a of l.ground)primitive(staticRoot,a.id,a,false);
  for(const p of l.props){const group=new P.Entity(p.id);group.setLocalPosition(p.x,p.y,-p.z);staticRoot.addChild(group);p.parts.forEach((a,i)=>primitive(group,p.id+':'+i,a,p.type==='tree'||p.type==='house'||p.type==='mill'||p.type==='pillar'||p.type==='gate'));
    if(p.type==='mill'){wheel=new P.Entity('wheel');group.addChild(wheel);wheel.setLocalPosition(1.05,.68,.86);primitive(wheel,'hub',{kind:'cylinder',x:0,y:0,z:0,sx:.92,sy:.18,sz:.92,color:0x684a34,rx:Math.PI/2},false);
      for(let i=0;i<8;i++){const t=i*Math.PI/4;primitive(wheel,'spoke'+i,{kind:'box',x:Math.cos(t)*.23,y:Math.sin(t)*.23,z:-.11,sx:.46,sy:.075,sz:.06,color:0xc2a06b,rz:t},false);}
    }
  }current=l.key;if(P.SHADOWUPDATE_THISFRAME!==undefined)sun.light.shadowUpdateMode=P.SHADOWUPDATE_THISFRAME;
 }
 function spriteMaterial(key){if(!spriteMats.has(key)){const img=frameCanvas(key),tex=new P.Texture(device,{width:img.width,height:img.height,format:P.PIXELFORMAT_RGBA8,mipmaps:false,minFilter:P.FILTER_LINEAR,magFilter:P.FILTER_LINEAR,addressU:P.ADDRESS_CLAMP_TO_EDGE,addressV:P.ADDRESS_CLAMP_TO_EDGE,flipY:false});tex.setSource(img);const mat=new P.StandardMaterial();mat.diffuse=new P.Color(0,0,0);mat.emissive=new P.Color(1,1,1);mat.emissiveMap=tex;mat.opacityMap=tex;mat.opacityMapChannel='a';mat.alphaTest=.25;mat.useLighting=false;mat.cull=P.CULLFACE_NONE;mat.update();spriteMats.set(key,mat);}return spriteMats.get(key);}
 const warningMats=new Map();function warningMat(color){if(!warningMats.has(color)){const m=new P.StandardMaterial();m.useLighting=false;m.diffuse=new P.Color(0,0,0);m.emissive=new P.Color(...rgb(color));m.opacity=.48;m.blendType=P.BLEND_NORMAL;m.depthWrite=false;m.update();warningMats.set(color,m);}return warningMats.get(color);}
 function get(id,type){if(!dynamic.has(id)){const e=new P.Entity(id);e.addComponent('render',{type,castShadows:false,receiveShadows:false});app.root.addChild(e);dynamic.set(id,e);}const e=dynamic.get(id);e.enabled=true;return e;}
 app.autoRender=false;app.start();
 return {draw(f){rebuild(f.layout);const seen=new Set();if(wheel)wheel.setLocalEulerAngles(0,0,f.layout.restored?f.time*40:0);
  for(const a of f.actors){const id='sprite:'+a.id,sh='shadow:'+a.id;seen.add(id);seen.add(sh);const e=get(id,'plane');e.render.material=spriteMaterial(a.key);e.setLocalEulerAngles(90,0,0);const sx=a.sizeX??1.88,sy=a.sizeY??2.64,anchor=a.anchorY??.906;e.setPosition(a.x,a.y+sy*(anchor-.5),-a.z);e.setLocalScale(sx,1,sy);const s=get(sh,'cylinder');s.render.material=material(0x405845,true);s.setPosition(a.x,a.y+.025,-a.z);s.setLocalScale(.86,.018,.49);}
  for(const a of f.effects){const id='effect:'+a.id;seen.add(id);const e=get(id,'cylinder');e.render.material=a.ring?warningMat(a.color):material(a.color,true);e.setPosition(a.x,a.y+.045,-a.z);e.setLocalScale(a.radius*2,.025,a.radius*2);}
  if(f.layout.restored){for(let i=0;i<10;i++){const id='ripple'+i,z=((i*1.37+f.time*.43)%13)-6.5;seen.add(id);const e=get(id,'box');e.render.material=material(i%3?0x88c8c0:0xc2dfc8,true);e.setPosition(riverX(z)+(i%2?.26:-.27),-.112,-z);e.setLocalScale(.29,.012,.035);}}
  for(const [id,e] of dynamic)if(!seen.has(id))e.enabled=false;app.renderNextFrame=true;
 },dispose(){app.destroy();}};
}
