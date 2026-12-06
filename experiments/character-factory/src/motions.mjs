import {Animation,setKey} from '../vendor/rigby/src/core/animation.js';
import {Pose} from '../vendor/rigby/src/core/pose.js';

export const CLIPS={idle:{duration:2,loop:true},walk:{duration:1,loop:true,nominalSpeed:60},sword:{duration:1.2,loop:false,event:{name:'contact',time:.48}},bow:{duration:1.6,loop:false,event:{name:'release',time:1}},cast:{duration:1.8,loop:false,event:{name:'cast',time:1.1}}};
export function authorMotions({doc,ids,slots}){
 const setup=new Pose(doc);const positions=Object.fromEntries(Object.entries(ids).map(([name,id])=>[name,setup.world[id].apply([0,0])]));
 function key(anim,name,ch,t,value){setKey(anim.boneTimelineMut(ids[name])[ch],t,value);}
 function target(anim,name,t,point){const s=doc.bones[ids['target_'+name]].setup;key(anim,'target_'+name,'translate',t,[point[0]-s.x,point[1]-s.y]);}
 function visible(anim,name,on,t=0){setKey(anim.slotTimelineMut(slots[name]).attachment,t,on?name:null,'stepped');}
 function hand(anim,t,near,far){target(anim,'hand_near',t,near);target(anim,'hand_far',t,far);}
 for(const [name,spec] of Object.entries(CLIPS)){
  const anim=new Animation(name,spec.duration);doc.animations.push(anim);
  for(const item of ['sword','bow','staff','arrow','string'])visible(anim,item,false);
  if(spec.event){anim.events.push(spec.event);if(!doc.events.some(e=>e.name===spec.event.name))doc.events.push({name:spec.event.name,int:0,float:0,string:''});}
  if(name==='idle'){
   for(const [t,bob,tilt] of [[0,0,0],[.5,1.3,-.4],[1,2,-.8],[1.5,1.3,-.4],[2,0,0]]){key(anim,'chest','translate',t,[0,bob]);key(anim,'head','rotate',t,tilt);}
  }
  if(name==='walk'){
   // Original contact/down/passing/up poses. Native IK solves joints; these are authored targets.
   const samples=[
    [0,15,0,-15,0,0], [.125,7.5,0,-9,10,-3], [.25,0,0,0,19,0], [.375,-7.5,0,10,13,2],
    [.5,-15,0,15,0,0], [.625,-9,10,7.5,0,-3], [.75,0,19,0,0,0], [.875,10,13,-7.5,0,2], [1,15,0,-15,0,0]
   ];
   for(const [t,nx,ny,fx,fy,bob] of samples){
    target(anim,'foot_near',t,[15+nx,ny]);target(anim,'foot_far',t,[-15+fx,fy]);key(anim,'hip','translate',t,[0,bob]);
    const pn=positions.target_hand_near,pf=positions.target_hand_far;hand(anim,t,[pn[0]-nx*.5,pn[1]+2],[pf[0]-fx*.5,pf[1]+2]);
    key(anim,'chest','rotate',t,nx*.08);key(anim,'head','rotate',t,-nx*.04);
   }
  }
  if(name==='sword'){
   visible(anim,'sword',true);
   for(const [t,n,f,lean,angle] of [[0,[2,205],[35,210],0,0],[.24,[-28,310],[12,245],7,-48],[.42,[30,325],[15,240],3,-20],[.52,[82,255],[10,230],-7,-112],[.78,[56,214],[30,215],-3,-140],[1.2,[2,205],[35,210],0,0]]){
    hand(anim,t,n,f);key(anim,'chest','rotate',t,lean);key(anim,'weapon_sword','rotate',t,angle);
   }
  }
  if(name==='bow'){
   for(const item of ['bow','string','arrow'])visible(anim,item,true);
   // Extended left arm, drawing hand near the face, release then recovery.
   for(const [t,n,f,lean] of [[0,[18,221],[43,234],0],[.30,[32,281],[96,308],-2],[.64,[14,335],[134,335],-3],[.95,[14,335],[134,335],-3],[1,[10,335],[134,335],-3],[1.10,[0,339],[134,335],-2],[1.35,[16,267],[90,272],-1],[1.6,[18,221],[43,234],0]]){hand(anim,t,n,f);key(anim,'chest','rotate',t,lean);}
   visible(anim,'arrow',false,1.0);
  }
  if(name==='cast'){
   visible(anim,'staff',true);setKey(anim.slotTimelineMut(slots.hand_far).attachment,0,'hand_far','stepped');
   // Staff held by near hand; far hand opens forward and releases the spell.
   const far=doc.slots[slots.hand_far];far.attachments.push({...structuredClone(doc.slots[slots.hand_near].attachments[1]),name:'hand_open'});
   for(const [t,n,f,lean,staffAngle] of [[0,[20,215],[40,211],0,0],[.35,[8,254],[48,270],4,-12],[.75,[8,268],[72,304],7,-18],[1.1,[25,270],[84,300],-5,-7],[1.25,[20,250],[78,282],-3,-3],[1.8,[20,215],[40,211],0,0]]){hand(anim,t,n,f);key(anim,'chest','rotate',t,lean);key(anim,'weapon_staff','rotate',t,staffAngle);}
   setKey(anim.slotTimelineMut(slots.hand_far).attachment,.35,'hand_open','stepped');setKey(anim.slotTimelineMut(slots.hand_far).attachment,1.6,'hand_far','stepped');
  }
 }
 return doc;
}
