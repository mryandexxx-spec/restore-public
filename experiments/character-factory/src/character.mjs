import {Skeleton,makeBone,makeSlot,makeAttachment} from '../vendor/rigby/src/core/model.js';
import {transform} from '../vendor/rigby/src/core/math.js';
import {Pose} from '../vendor/rigby/src/core/pose.js';

const clamp = x => Math.max(0, Math.min(1, x));
function at(stops, value) {
  for (let i=1; i<stops.length; i++) {
    const [x0,y0]=stops[i-1], [x1,y1]=stops[i];
    if (value<=x1) return y0+(y1-y0)*clamp((value-x0)/(x1-x0));
  }
  return stops.at(-1)[1];
}

export function createCharacter(textures) {
  const doc = new Skeleton(), ids = {}, slots = {};
  doc.name = 'Borderland guardian — registered figure';
  function bone(name,parent,x,y,rotation=0,length=0) {
    const id=doc.bones.length;
    doc.bones.push(makeBone(name,parent,transform(x,y,rotation),length));
    ids[name]=id;
    return id;
  }
  function slot(name,parent,attachment) {
    slots[name]=doc.slots.length;
    doc.slots.push(makeSlot(name,parent,attachment));
    return slots[name];
  }
  function region(name,image,parent,w,h,x=0,y=0,rotation=0) {
    return slot(name,parent,makeAttachment(name,image,transform(x,y,rotation),w,h));
  }
  function mesh(name,image,parent,bind,textureV=v=>v,rows=28,cols=8) {
    const weights=[], uvs=[], triangles=[];
    for (let row=0; row<=rows; row++) for (let col=0; col<=cols; col++) {
      const u=col/cols, v=row/rows;
      weights.push(bind(u,v).filter(point => point.weight>0));
      uvs.push(u,textureV(v));
      if (row<rows && col<cols) {
        const a=row*(cols+1)+col;
        triangles.push(a,a+1,a+cols+1,a+1,a+cols+2,a+cols+1);
      }
    }
    return slot(name,parent,{name,type:'mesh',image,uvs,triangles,weights,color:[1,1,1,1]});
  }
  const hip=bone('hip',0,0,190,0,75);
  const chest=bone('chest',hip,0,75,0,60);
  const head=bone('head',chest,7,67,0,50);
  // Same projected shoulder, wrist, waist and hem landmarks as the intact standing study.
  for (const [side,legX,armX,shoulderY,upperAngle,elbowAngle] of [
    ['far',21,33,38,-78,-8], ['near',-22,-36,38,-102,16]
  ]) {
    const thigh=bone('thigh_'+side,hip,legX,-3,-90,91);
    const shin=bone('shin_'+side,thigh,91,0,0,96);
    const foot=bone('foot_'+side,shin,96,0,0,25);
    doc.bones[foot].inherit='onlyTranslation';
    const upper=bone('upperarm_'+side,chest,armX,shoulderY,upperAngle,58);
    const fore=bone('forearm_'+side,upper,58,0,elbowAngle,58);
    doc.bones[fore].inherit='noScale';
    const wrist=bone('hand_'+side,fore,58,0);
    const grip=bone('grip_'+side,wrist,10,0);
    // Keep prop orientation independently keyed while the wrist art follows the forearm.
    const mount=bone('mount_'+side,grip,0,0);
    doc.bones[mount].inherit='onlyTranslation';
    const pose=new Pose(doc);
    for(const [type,chain,end,bend] of [
      ['hand',[upper,fore],wrist,true],['foot',[thigh,shin],foot,false]
    ]) {
      const target=bone('target_'+type+'_'+side,0,...pose.world[end].apply([0,0]));
      doc.ik.push({name:'ik_'+type+'_'+side,order:doc.ik.length,skinRequired:false,
        bones:chain,target,mix:1,softness:0,bendPositive:bend,compress:false,stretch:false,uniform:false});
    }
  }
  for(const name of ['sword','bow','staff'])
    bone('weapon_'+name,ids[name==='bow'?'mount_far':'mount_near'],0,0);

  const rest=new Pose(doc);
  const vertex=(bone,x,y,weight)=>({bone,x,y,weight});
  function sleeve(side) {
    const near=side==='near', upper=ids['upperarm_'+side], fore=ids['forearm_'+side];
    // Centerline sampled on the source painting (cap, elbow, cuff). Texture width
    // includes the bend painted into each sleeve, not just its fabric thickness.
    const centers=near?[[0,.24],[.14,.28],[.48,.57],[.76,.75],[1,.74]]:
      [[0,.76],[.14,.67],[.52,.38],[.78,.37],[1,.49]];
    const fabric='arm_'+side;
    const lengthStops=[[0,-15],[.16,4],[.53,58],[.92,112],[1,120]];
    // Rounded overlapping ends rotate independently. A single shared row at a
    // folded elbow would collapse when its two bone transforms face each other.
    for(const lower of [false,true]) {
      const first=lower?.445:0, last=lower?1:.615;
      const mapV=t=>first+(last-first)*t;
      mesh(lower?'cuff_'+side:fabric,fabric,lower?fore:upper,(u,t)=>{
        const v=mapV(t), s=at(lengthStops,v);
        const overlap=lower?Math.max(0,58-s):Math.max(0,s-58);
        const radius=lower?58-at(lengthStops,first):at(lengthStops,last)-58;
        const round=Math.sqrt(Math.max(0,1-(overlap/radius)**2));
        const cross=(u-at(centers,v))*(near?58:55)*round;
        if(lower) return [vertex(fore,s-58,cross,1)];
        const cap=.78*(1-clamp((s+10)/21));
        const [cx,cy]=rest.world[chest].inverse().apply(rest.world[upper].apply([s,cross]));
        return [vertex(chest,cx,cy,cap),vertex(upper,s,cross,1-cap)];
      },mapV,15,6);
    }
  }
  function leg(side) {
    const near=side==='near', thigh=ids['thigh_'+side], shin=ids['shin_'+side], foot=ids['foot_'+side];
    const centers=near?[[0,.37],[.49,.50],[.82,.38],[1,.38]]:[[0,.59],[.5,.43],[.84,.32],[1,.32]];
    mesh('leg_'+side,'leg_'+side,thigh,(u,v)=>{
      const s=at([[0,-25],[.5,91],[.89,169],[1,188]],v);
      const cross=(u-at(centers,v))*(near?69:64);
      const knee=clamp((s-75)/32), boot=clamp((s-156)/24);
      return [vertex(thigh,s,cross,1-knee),vertex(shin,s-91,cross,knee-boot),
        vertex(foot,cross,187-s,boot)];
    });
  }
  leg('far'); sleeve('far'); leg('near');
  mesh('torso','core',chest,(u,v)=>{
    const x=(u-.51)*107, y=389-v*212;
    const neck=clamp((y-321)/23), trunk=clamp((y-219)/48);
    return [[hip,1-trunk],[chest,trunk-neck],[head,neck]].map(([joint,weight])=>{
      const [lx,ly]=rest.world[joint].inverse().apply([x,y]);
      return vertex(joint,lx,ly,weight);
    });
  });
  sleeve('near');
  region('sword','sword',ids.weapon_sword,35,161,0,63);
  region('bow','bow',ids.weapon_bow,43,133,-15,0);
  region('staff','staff',ids.weapon_staff,24,214,0,45);
  const arrow=bone('arrow_aim',ids.mount_near,0,0);
  region('arrow','arrow',arrow,8,157,76,0,-90);
  const weights=[],uvs=[],triangles=[];
  for(const [a,b] of [[[ids.weapon_bow,-33,64],[ids.mount_near,0,0]],
    [[ids.mount_near,0,0],[ids.weapon_bow,-33,-64]]]) {
    const start=weights.length;
    for(const [p,dx] of [[a,-.55],[a,.55],[b,-.55],[b,.55]]) {
      weights.push([vertex(p[0],p[1]+dx,p[2],1)]); uvs.push(dx<0?0:1,p===a?0:1);
    }
    triangles.push(start,start+1,start+2,start+1,start+3,start+2);
  }
  slot('string',0,{name:'string',type:'mesh',image:'thread',uvs,triangles,weights,color:[1,1,1,1]});
  const released = structuredClone(doc.slots[slots.string].attachments[0]);
  released.name='released';
  for(const point of released.weights.flat()) if(point.bone===ids.mount_near) {
    point.bone=ids.weapon_bow; point.x-=33; point.y=0;
  }
  doc.slots[slots.string].attachments.push(released);
  for(const side of ['far','near']) {
    const name='hand_'+side;
    region(name,name,ids[name],side==='near'?17:18,27,9,0,side==='near'?111:57);
    const attachments=doc.slots[slots[name]].attachments;
    attachments.push(makeAttachment('grip_'+side,'grip_'+side,transform(7,0),24,17));
    if(side==='far') attachments.push(makeAttachment('hand_open','hand_open',transform(11,1,-17),32,24));
  }
  const outfitSlots=[slots.torso,slots.arm_near,slots.arm_far,slots.cuff_near,slots.cuff_far].map(slot => {
    const attachment=structuredClone(doc.slots[slot].attachments[0]);
    attachment.image+='_ochre';
    return {slot,attachments:[attachment]};
  });
  doc.skins.push({name:'ochre',slots:outfitSlots,bones:[],ik:[],color:null,extra:{}});
  for(const [name,tex] of textures) doc.images.push({name,path:null,width:tex.width,height:tex.height});
  for(const name of ['sword','bow','staff','arrow','string']) doc.slots[slots[name]].attachment=null;
  const error=doc.validate(); if(error) throw Error(error);
  return {doc,ids,slots};
}
export function compileOutfit(doc,name){
 const result=doc.clone();if(name==='teal')return result;
 const skin=doc.skins.find(s=>s.name===name);if(!skin)throw Error('Unsupported outfit: '+name);
 for(const entry of skin.slots){const slot=result.slots[entry.slot];for(const att of entry.attachments){const i=slot.attachments.findIndex(a=>a.name===att.name);if(i<0)slot.attachments.push(structuredClone(att));else slot.attachments[i]=structuredClone(att);}}
 result.skin=null;result.extraSkins=[];return result;
}
