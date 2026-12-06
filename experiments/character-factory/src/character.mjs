import {Skeleton,makeBone,makeSlot,makeAttachment} from '../vendor/rigby/src/core/model.js';
import {transform} from '../vendor/rigby/src/core/math.js';
import {Pose} from '../vendor/rigby/src/core/pose.js';
import {autoWeights} from '../vendor/rigby/src/core/meshgeom.js';

export function createCharacter(textures){
 const doc=new Skeleton();doc.name='Borderland guardian — original CF1';const ids={};
 function bone(name,parent,x,y,rotation=0,length=0){const id=doc.bones.length;doc.bones.push(makeBone(name,parent,transform(x,y,rotation),length));ids[name]=id;return id;}
 const hip=bone('hip',0,0,190,0,75),chest=bone('chest',hip,0,75,0,60),head=bone('head',chest,6,61,0,55);
 for(const [side,x,armx,army,armrot] of [['far',-15,23,31,-74],['near',15,-23,27,-88]]){
  const thigh=bone('thigh_'+side,hip,x,-3,-90,91),shin=bone('shin_'+side,thigh,91,0,0,96),foot=bone('foot_'+side,shin,96,0,0,25);doc.bones[foot].inherit='onlyTranslation';
  const upper=bone('upperarm_'+side,chest,armx,army,armrot,62),fore=bone('forearm_'+side,upper,62,0,side==='near'?18:-6,60),hand=bone('hand_'+side,fore,60,0,0,12);doc.bones[hand].inherit='onlyTranslation';
  let pose=new Pose(doc);
  for(const [type,chain,end,bend] of [['hand',[upper,fore],hand,side==='near'],['foot',[thigh,shin],foot,true]]){
   const world=pose.world[end].apply([0,0]);const target=bone('target_'+type+'_'+side,0,...world);
   doc.ik.push({name:'ik_'+type+'_'+side,order:doc.ik.length,skinRequired:false,bones:chain,target,mix:1,softness:0,bendPositive:bend,compress:false,stretch:false,uniform:false});
  }
 }
 const sword=bone('weapon_sword',ids.hand_near,0,0,0),bow=bone('weapon_bow',ids.hand_far,0,0,0),staff=bone('weapon_staff',ids.hand_near,0,0,0);
 function region(name,image,parent,width,height,x=0,y=0){const a=makeAttachment(name,image,transform(x,y),width,height);const slot=doc.slots.length;doc.slots.push(makeSlot(name,parent,a));return slot;}
 function mesh(name,image,parent,cx,cy,width,height,bones){
  const pose=new Pose(doc),cols=4,rows=12,points=[],uvs=[],triangles=[];
  for(let y=0;y<=rows;y++)for(let x=0;x<=cols;x++){points.push([cx+(x/cols-.5)*width,cy+(.5-y/rows)*height]);uvs.push(x/cols,y/rows);}
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){const a=y*(cols+1)+x;triangles.push(a,a+1,a+cols+1,a+1,a+cols+2,a+cols+1);}
  const segments=bones.map(bone=>({bone,from:pose.world[bone].apply([0,0]),to:pose.world[bone].apply([doc.bones[bone].length,0])}));
  const weights=autoWeights(points,segments).map((ws,i)=>ws.map(({bone,weight})=>{const [x,y]=pose.world[bone].inverse().apply(points[i]);return {bone,x,y,weight};}));
  const att={name,type:'mesh',image,width,height,uvs,triangles,weights,color:[1,1,1,1]};const slot=doc.slots.length;doc.slots.push(makeSlot(name,parent,att));return slot;
 }
 const slots={};
 slots.leg_far=mesh('leg_far','leg_far',hip,-15,96,43,207,[ids.thigh_far,ids.shin_far,ids.foot_far]);
 slots.arm_far=mesh('arm_far','arm_far',chest,36,239,35,127,[ids.upperarm_far,ids.forearm_far]);
 slots.hand_far=region('hand_far','hand_far',ids.hand_far,21,28,2,-7);
 slots.leg_near=mesh('leg_near','leg_near',hip,17,96,47,207,[ids.thigh_near,ids.shin_near,ids.foot_near]);
 slots.pelvis=region('pelvis','pelvis',hip,87,68,0,0);
 slots.torso=mesh('torso','torso',chest,2,264,83,139,[hip,chest]);
 slots.head=region('head','head',head,62,77,5,31);
 slots.arm_near=mesh('arm_near','arm_near',chest,-18,235,38,132,[ids.upperarm_near,ids.forearm_near]);
 slots.hand_near=region('hand_near','hand_near',ids.hand_near,23,29,2,-7);
 doc.slots[slots.hand_near].attachments.push(makeAttachment('hand_open','hand_open',transform(7,-3),35,27));
 slots.sword=region('sword','sword',sword,35,161,0,62);
 slots.bow=region('bow','bow',bow,43,133,4,0);
 slots.staff=region('staff','staff',staff,24,214,0,45);
 slots.arrow=region('arrow','arrow',ids.hand_near,9,119,57,0);doc.slots[slots.arrow].attachments[0].offset.rotation=-90;
 // A string is a native weighted mesh: tips follow the bow hand, middle follows the draw hand.
 const setup=new Pose(doc),weights=[],uvs=[],triangles=[];
 for(const [a,b] of [[[ids.hand_far,0,65],[ids.hand_near,3,0]],[[ids.hand_near,3,0],[ids.hand_far,0,-65]]]){
  const start=weights.length;
  for(const [p,dx] of [[a,-.55],[a,.55],[b,-.55],[b,.55]]){weights.push([{bone:p[0],x:p[1]+dx,y:p[2],weight:1}]);uvs.push(dx<0?0:1,p===a?0:1);}
  triangles.push(start,start+1,start+2,start+1,start+3,start+2);
 }
 slots.string=doc.slots.length;doc.slots.push(makeSlot('string',0,{name:'string',type:'mesh',image:'thread',uvs,weights,triangles,color:[1,1,1,1]}));
 const outfitSlots=[slots.torso,slots.pelvis];
 doc.skins.push({name:'ochre',slots:outfitSlots.map(slot=>{const a=structuredClone(doc.slots[slot].attachments[0]);a.image+='_ochre';return {slot,attachments:[a]};}),bones:[],ik:[],color:null,extra:{}});
 for(const [name,tex] of textures)doc.images.push({name,path:null,width:tex.width,height:tex.height});
 for(const name of ['sword','bow','staff','arrow','string'])doc.slots[slots[name]].attachment=null;
 const err=doc.validate();if(err)throw Error(err);return {doc,ids,slots};
}

export function compileOutfit(doc,name){
 const result=doc.clone();if(name==='teal')return result;
 const skin=doc.skins.find(s=>s.name===name);if(!skin)throw Error('Unsupported outfit: '+name);
 for(const entry of skin.slots){const slot=result.slots[entry.slot];for(const att of entry.attachments){const i=slot.attachments.findIndex(a=>a.name===att.name);if(i<0)slot.attachments.push(structuredClone(att));else slot.attachments[i]=structuredClone(att);}}
 result.skin=null;result.extraSkins=[];return result;
}
