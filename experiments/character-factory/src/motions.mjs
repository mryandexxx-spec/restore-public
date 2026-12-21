import {Animation,setKey} from '../vendor/rigby/src/core/animation.js';
import {Pose} from '../vendor/rigby/src/core/pose.js';

export const CLIPS={idle:{duration:2,loop:true},walk:{duration:1,loop:true,nominalSpeed:144},sword:{duration:1.2,loop:false,event:{name:'contact',time:.48}},bow:{duration:1.6,loop:false,event:{name:'release',time:1}},cast:{duration:1.8,loop:false,event:{name:'cast',time:1.1}}};
export function authorMotions({doc,ids,slots}){

 function key(anim,name,ch,t,value){setKey(anim.boneTimelineMut(ids[name])[ch],t,value);}
 function target(anim,name,t,point){const s=doc.bones[ids['target_'+name]].setup;key(anim,'target_'+name,'translate',t,[point[0]-s.x,point[1]-s.y]);}
 function visible(anim,name,on,t=0){setKey(anim.slotTimelineMut(slots[name]).attachment,t,on?name:null,'stepped');}
 // Directed shoulder/elbow poses. Wrist lag is an independent orientation key.
 // Angles are in the chest plane; the solver remains active on prop-constrained arms.
 function directArm(anim, side) {
  const constraint=doc.ik.findIndex(ik=>ik.name==='ik_hand_'+side);
  anim.ik.push({constraint,keys:[{time:0,value:{mix:0},curve:'stepped'}]});
 }
 function armPose(anim,side,t,upper,elbow,wrist=0) {
  for(const [joint,angle] of [['upperarm_',upper],['forearm_',elbow],['hand_',wrist]]) {
   const id=ids[joint+side];
   setKey(anim.boneTimelineMut(id).rotate,t,angle-doc.bones[id].setup.rotation);
  }
 }
 function body(anim,t,x,y,pelvis,chest,head) {
  key(anim,'hip','translate',t,[x,y]);
  key(anim,'hip','rotate',t,pelvis);
  key(anim,'chest','rotate',t,chest);
  key(anim,'head','rotate',t,head);
 }
 function stance(anim,near,far){
  target(anim,'foot_near',0,[near,0]);
  target(anim,'foot_far',0,[far,0]);
 }
 for(const [name,spec] of Object.entries(CLIPS)){
  const anim=new Animation(name,spec.duration);doc.animations.push(anim);
  for(const item of ['sword','bow','staff','arrow','string'])visible(anim,item,false);
  if(spec.event){anim.events.push(spec.event);if(!doc.events.some(e=>e.name===spec.event.name))doc.events.push({name:spec.event.name,int:0,float:0,string:''});}
  if (['sword','bow','cast'].includes(name)) {
    setKey(anim.slotTimelineMut(slots.hand_near).attachment,0,'grip_near','stepped');
  }
  if (name==='bow') setKey(anim.slotTimelineMut(slots.hand_far).attachment,0,'grip_far','stepped');
  if(name==='idle'){
   directArm(anim,'near'); directArm(anim,'far');
   for(const [t,h,tilt] of [[0,0,0],[.5,.9,-.35],[1,1.5,-.6],[1.5,.8,-.25],[2,0,0]]){
    key(anim,'chest','translate',t,[0,h]); key(anim,'head','rotate',t,tilt);
    armPose(anim,'near',t,-101+h*.6,17-h*.5,0);
    armPose(anim,'far',t,-91-h*.4,13+h*.3,-2);
   }
  }
  if(name==='walk'){
   directArm(anim,'near'); directArm(anim,'far');
   // Facing +X. Half a cycle of stance advances 72 units at 144 units/s.
   // During swing the heel lifts behind the body before the knee carries it through.
   const step=[
    // phase, foot x/y, boot pitch, upper arm, elbow flexion, wrist lag
    [0,36,0,0,-109,12,4], [.10,21.6,0,0,-112,11,3],
    [.25,0,0,0,-99,17,1], [.40,-21.6,0,0,-82,26,-4],
    [.50,-36,0,0,-77,28,-6], [.60,-41,9,-11,-78,31,-5],
    [.75,-9,16,-7,-91,28,-1], [.90,28,8,7,-105,18,3], [1,36,0,0,-109,12,4]
   ];
   for(const [side,origin,offset] of [['near',-22,0],['far',21,.5]]){
    const sample=(t,dx,dy,pitch,upper,elbow,wrist)=>{
     target(anim,'foot_'+side,t,[origin+dx,dy]); key(anim,'foot_'+side,'rotate',t,pitch);
     armPose(anim,side,t,upper+(side==='far'?4:0),elbow,wrist);
    };
    for(const [phase,...pose] of step.slice(0,-1)){
     const t=(phase+offset)%1; sample(t,...pose); if(t===0) sample(1,...pose);
    }
   }
   for(const [t,x,y,roll,turn] of [
    [0,0,-7,-1.2,3],[.10,1.2,-11,-.8,2.1],[.25,2.2,-6,.2,.3],[.4,.8,-3,.9,-2.3],
    [.5,0,-7,1.2,-3],[.6,-1.2,-11,.8,-2.1],[.75,-2.2,-6,-.2,-.3],
    [.9,-.8,-3,-.9,2.3],[1,0,-7,-1.2,3]
   ]) body(anim,t,x,y,roll,turn-2,-.65*turn);
  }
  if(name==='sword'){
   visible(anim,'sword',true); stance(anim,-38,47);
   directArm(anim,'near'); directArm(anim,'far');
   // Shoulder winds first; blade, wrist and free arm settle at different times.
   for(const [t,x,y,roll,lean,upper,elbow,wrist,blade,freeUpper,freeElbow] of [
    [0,0,-7,0,-2,-85,63,-7,-22,-99,46],
    [.16,-7,-12,3,7,-113,92,-8,15,-79,66],
    [.30,-11,-14,4,10,-151,112,4,35,-58,54],
    [.39,0,-13,-1,3,-116,97,5,20,-68,58],
    [.48,18,-15,-5,-11,-30,38,-3,-76,-113,62],
    [.59,23,-19,-6,-14,-27,13,-8,-118,-124,49],
    [.72,17,-15,-4,-10,-48,20,-10,-135,-119,38],
    [.93,5,-11,0,-4,-74,31,-5,-74,-102,35],
    [1.2,0,-7,0,-2,-85,63,-7,-22,-99,46]
   ]){
    body(anim,t,x,y,roll,lean,-.55*(roll+lean)); armPose(anim,'near',t,upper,elbow,wrist);
    armPose(anim,'far',t,freeUpper,freeElbow,2); key(anim,'weapon_sword','rotate',t,blade);
   }
  }
  if(name==='bow'){
   for(const item of ['bow','string','arrow'])visible(anim,item,true);
   stance(anim,-38,46); directArm(anim,'near');
   // Reach toward the bow before drawing. The near upper arm turns into depth,
   // then reappears behind the shoulder; the wrist settles before release.
   for(const [t,hx,hy,roll,lean,upper,elbow,projected,wrist,farX,farY] of [
    [0,0,-7,0,-1,-64,28,1,-1,69,219],
    [.20,3,-10,-1,-2,-49,48,.94,0,91,251],
    [.38,5,-8,-1,-2,-13,36,.94,-5,119,297],
    [.52,1,-7,1,1,-55,74,.68,-3,134,318],
    [.66,-3,-8,1,1,-144,164,.44,0,141,328],
    [.80,-4,-8,1,1,-208,222,.48,-4,144,326],
    [.98,-4,-8,1,1,-208,222,.48,-4,144,326],
    [1.08,-6,-9,2,2,-214,232,.62,6,137,327],
    [1.22,-2,-8,1,1,-173,174,.67,2,126,299],
    [1.42,0,-8,0,0,-101,92,.84,-1,95,253],
    [1.60,0,-7,0,-1,-64,28,1,-1,69,219]
   ]){
    body(anim,t,hx,hy,roll,lean,-.5*(roll+lean)); target(anim,'hand_far',t,[farX,farY]);
    armPose(anim,'near',t,upper,elbow,wrist); key(anim,'upperarm_near','scaleX',t,projected);
   }
   setKey(anim.slotTimelineMut(slots.string).attachment,1,'released','stepped');
   // Align the nocked arrow through the bow grip at the authored drawing poses.
   for(const time of [0,.12,.20,.30,.38,.45,.52,.59,.66,.73,.80,.98]) {
    const pose=new Pose(doc);pose.apply(doc,anim,time,1);pose.updateWorld(doc);
    const nock=pose.world[ids.mount_near], grip=pose.world[ids.mount_far];
    key(anim,'arrow_aim','rotate',time,Math.atan2(grip.ty-nock.ty,grip.tx-nock.tx)*180/Math.PI);
   }
   visible(anim,'arrow',false,1.0);
  }
  if(name==='cast'){
   visible(anim,'staff',true);setKey(anim.slotTimelineMut(slots.hand_far).attachment,0,'hand_far','stepped');
   stance(anim,-33,44); directArm(anim,'near'); directArm(anim,'far');
   for(const [t,x,y,roll,lean,staffUpper,staffElbow,staffAngle,freeUpper,freeElbow,wrist] of [
    [0,0,-6,0,-1,-101,57,15,-93,25,-2],
    [.24,-2,-9,1,3,-111,69,19,-102,48,3],
    [.49,-7,-14,3,6,-114,90,25,-91,96,6],
    [.79,-9,-16,3,8,-117,95,27,-71,112,9],
    [.96,0,-13,0,1,-111,85,21,-48,90,1],
    [1.10,12,-11,-3,-8,-100,66,12,-8,23,9],
    [1.22,15,-13,-4,-8,-98,61,9,-7,19,14],
    [1.42,7,-10,-2,-4,-101,59,12,-40,42,6],
    [1.64,1,-7,0,-1,-102,58,14,-78,34,-1],
    [1.8,0,-6,0,-1,-101,57,15,-93,25,-2]
   ]){
    body(anim,t,x,y,roll,lean,-.55*(roll+lean)); armPose(anim,'near',t,staffUpper,staffElbow,0);
    armPose(anim,'far',t,freeUpper,freeElbow,wrist); key(anim,'weapon_staff','rotate',t,staffAngle);
   }
   setKey(anim.slotTimelineMut(slots.hand_far).attachment,.35,'hand_open','stepped');setKey(anim.slotTimelineMut(slots.hand_far).attachment,1.6,'hand_far','stepped');
  }
 }
 return doc;
}
