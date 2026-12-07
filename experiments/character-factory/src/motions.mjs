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
  if (['sword','bow','cast'].includes(name)) {
    setKey(anim.slotTimelineMut(slots.hand_near).attachment,0,'grip_near','stepped');
  }
  if (name==='bow') setKey(anim.slotTimelineMut(slots.hand_far).attachment,0,'grip_far','stepped');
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
    target(anim,'foot_near',t,[-22+nx,ny]);target(anim,'foot_far',t,[21+fx,fy]);key(anim,'hip','translate',t,[0,bob]);
    const pn=positions.target_hand_near,pf=positions.target_hand_far;hand(anim,t,[pn[0]-nx*.5,pn[1]+2],[pf[0]-fx*.5,pf[1]+2]);
    key(anim,'chest','rotate',t,nx*.08);key(anim,'head','rotate',t,-nx*.04);
   }
  }
  if(name==='sword'){
   visible(anim,'sword',true);
   for(const [t,n,f,lean,angle] of [[0,[2,205],[35,210],0,0],[.24,[-28,310],[12,245],7,-48],[.42,[30,325],[68,245],3,-20],[.52,[82,255],[57,235],-7,-112],[.78,[56,214],[54,218],-3,-140],[1.2,[2,205],[35,210],0,0]]){
    hand(anim,t,n,f);key(anim,'chest','rotate',t,lean);key(anim,'weapon_sword','rotate',t,angle);
   }
  }
  if(name==='bow'){
   for(const item of ['bow','string','arrow'])visible(anim,item,true);
   // Extended left arm, drawing hand near the face, release then recovery.
   for(const [t,n,f,lean] of [[0,[18,221],[43,234],0],[.30,[32,281],[96,308],-2],[.64,[14,335],[146,329],-3],[.95,[14,335],[146,329],-3],[1,[10,335],[146,329],-3],[1.10,[0,339],[146,329],-2],[1.35,[16,267],[90,272],-1],[1.6,[18,221],[43,234],0]]){hand(anim,t,n,f);key(anim,'chest','rotate',t,lean);}
   // Project the drawing elbow behind the shoulder. The forearm retains its length
   // as the upper arm turns into depth. Native FK keys control this one chain.
   const constraint=doc.ik.findIndex(ik=>ik.name==='ik_hand_near');
   anim.ik.push({constraint,keys:[{time:0,value:{mix:0},curve:'stepped'}]});
   for (const [t,upper,relative,projection] of [
    [0,-78,58,1],[.30,-108,113,.83],[.64,-202,215,.46],[.95,-202,215,.46],
    [1,-202,215,.46],[1.10,-206,222,.57],[1.35,-127,123,.84],[1.6,-78,58,1]
   ]) {
    key(anim,'upperarm_near','rotate',t,upper+102);
    key(anim,'upperarm_near','scaleX',t,projection);
    key(anim,'forearm_near','rotate',t,relative-16);
   }
   setKey(anim.slotTimelineMut(slots.string).attachment,1,'released','stepped');
   // Align the nocked arrow through the bow grip at the authored drawing poses.
   for(const time of [0,.15,.30,.48,.64,.95]) {
    const pose=new Pose(doc);pose.apply(doc,anim,time,1);pose.updateWorld(doc);
    const nock=pose.world[ids.mount_near], grip=pose.world[ids.mount_far];
    key(anim,'arrow_aim','rotate',time,Math.atan2(grip.ty-nock.ty,grip.tx-nock.tx)*180/Math.PI);
   }
   visible(anim,'arrow',false,1.0);
  }
  if(name==='cast'){
   visible(anim,'staff',true);setKey(anim.slotTimelineMut(slots.hand_far).attachment,0,'hand_far','stepped');
   // Staff held by near hand; far hand opens forward and releases the spell.

   for(const [t,n,f,lean,staffAngle] of [[0,[4,215],[40,211],0,22],[.35,[-8,254],[77,274],4,27],[.75,[-8,268],[114,314],7,30],[1.1,[4,270],[138,311],-5,24],[1.25,[0,250],[122,290],-3,24],[1.8,[4,215],[40,211],0,22]]){hand(anim,t,n,f);key(anim,'chest','rotate',t,lean);key(anim,'weapon_staff','rotate',t,staffAngle);}
   setKey(anim.slotTimelineMut(slots.hand_far).attachment,.35,'hand_open','stepped');setKey(anim.slotTimelineMut(slots.hand_far).attachment,1.6,'hand_far','stepped');
  }
 }
 return doc;
}
