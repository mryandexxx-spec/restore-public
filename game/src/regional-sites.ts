import type {Vec2} from './content.js';
import {pathGate,pathPoints,type PlayableMap} from './graybox-layout.js';

// Pixels measured in the delivery atlas. Preserve the two different rooflines
// and register the foot of the wall, not the centre of the foundation flowers.
export const siteFrames = {
  abandoned: [2,3,231,222,.51,.88],
  home: [234,2,236,223,.50,.88],
  bath: [476,0,224,225,.52,.9],
  oak: [0,227,234,224,.53,.88],
  briar: [235,236,234,207,.5,.92],
  arch: [474,230,226,217,.5,.91],
  logs: [14,452,210,247,.51,.70],
  weaver: [230,453,105,234,.54,.97],
  farmer: [356,448,91,236,.50,.96],
  market: [465,448,234,240,.49,.9]
} as const;
export type SiteFrame = keyof typeof siteFrames;
// Common scale relative to the 112px standing guardian. Never inherit
// a structure's display width when its replacement is a person.
export const residentWidth=(id:'farmer'|'weaver')=>{
  const [,,width,height]=siteFrames[id];
  return width*(id==='farmer'?98:94)/height;
};
export type Landmark = Vec2 & {
  place:string; width:number; frame:SiteFrame|'rock'|'forge-ready'|'forge-ruined'; restorationId?:string;
  after?:SiteFrame|'forge-ready'; returning?:boolean;
};
export function landmarks(map:PlayableMap):Landmark[] {
  const sites:Landmark[]=[];
  function at(place:string,dx:number,dy:number,width:number,frame:Landmark['frame'],
    restorationId?:string,after?:Landmark['after'],returning=false) {
    const center=map.places.find(p=>p.id===place);
    if(!center&&place==='secret')return; // Concealed on the field atlas until discovery.
    if(!center)throw new Error('Missing landmark '+place);
    sites.push({place,x:center.x+dx,y:center.y+dy,width,frame,restorationId,after,returning});
  }
  if(map.id==='q11-adventure'){
    at('entry',-225,0,234,'arch');
    at('fork',-132,-202,244,'oak');
    at('wolf',-235,104,144,'logs');
    at('wolf',-218,-105,85,'rock');
    at('ridge',0,-262,187,'rock');
    at('ridge',-165,-204,110,'rock');
    at('ridge',-332,-181,163,'logs');
    at('hut',-210,-196,236,'abandoned');
    at('hut',241,-201,111,'briar');
    at('secret',-134,-246,306,'oak');
    at('marsh',-227,-175,156,'rock');
    at('marsh',-256,39,89,'rock');
    at('glade',-165,-242,230,'oak');
    at('ruins',-246,13,203,'arch');
    at('ruins',30,-237,115,'rock');
    at('ruins',155,-208,93,'briar');
    at('junction',-215,-218,187,'logs');
    at('threshold',-44,-222,221,'arch');
    at('threshold',109,-202,105,'rock');
    at('source',65,-218,194,'briar');
    at('source',-120,-219,130,'rock');
    at('source',239,82,147,'briar');
    return sites;
  }
  at('village',-262,18,202,'abandoned','q11-r1','home');
  at('village',166,-246,155,'market','q11-r1',undefined,true);
  at('village',-245,114,40,'weaver','q11-r1',undefined,true);
  at('village',244,-163,38,'farmer','q11-r1',undefined,true);
  at('outskirts',-60,-256,41,'farmer');
  at('outskirts',-192,-254,176,'abandoned','q11-r1','home');
  at('outskirts',95,-280,174,'logs','q11-r1','market');
  at('outskirts',245,-169,40,'weaver','q11-r1',undefined,true);
  at('bath',40,-280,240,'bath','q11-r2');
  at('bath',88,-245,38,'farmer','q11-r2',undefined,true);
  at('barricade',-280,80,222,'logs','q11-r3','oak');
  at('barricade',-248,181,38,'farmer','q11-r3',undefined,true);
  at('ford',-170,255,42,'farmer');
  at('crossroads',117,-260,239,'oak');
  at('thicket',268,-60,232,'briar','q11-r4','arch');
  at('thicket',260,-206,175,'oak','q11-r4',undefined,true);
  at('yard',165,-249,248,'forge-ruined','q11-r5','forge-ready');
  at('yard',250,-131,42,'farmer','q11-r5',undefined,true);
  at('hill',-324,180,164,'rock');
  at('hill',-291,269,113,'rock');
  at('hill',-250,207,96,'rock');
  at('lair',270,-45,260,'briar','q11-r6','arch');
  at('lair',-56,246,121,'briar','q11-r6','farmer');
  at('lair',-165,245,40,'weaver','q11-r6',undefined,true);
  at('lair',262,-192,112,'rock');
  at('lair',270,112,89,'rock');
  return sites;
}

export function visibleLandmarks(sites:readonly Landmark[],restored:readonly string[]) {
  return sites.filter(s=>!s.returning||restored.includes(s.restorationId!)).map(site=>{
    const ready=!!site.restorationId&&restored.includes(site.restorationId);
    const frame=ready&&site.after?site.after:site.frame;
    const width=frame==='farmer'||frame==='weaver'?residentWidth(frame):site.width;
    return {...site,ready,frame,width};
  });
}
export function barriers(map:PlayableMap,restored:readonly string[]) {
  return map.paths.filter(p=>p.requires&&!restored.includes(p.requires)).map(path=>{
    const r=pathGate(map,path);
    return {id:path.id,x:r.x+r.width/2,y:r.y+r.height/2,flip:r.height>r.width,
      curse:path.requires==='q11-r4', label:path.requires==='q11-r4'?'Чаща':path.requires==='q11-r2'?'Баня':'Засека'};
  });
}

// A few staggered tracks at the start of the actual spur. Leave the far
// end unmarked and keep discovery tied to the player's position.
export function secretTracks(map:PlayableMap):Vec2[]{
  const path=map.paths.find(p=>p.id==='secret-path'&&p.to==='secret');
  if(!path)return [];
  const [a,b]=pathPoints(map,path);
  return [0.19,0.27,0.35,0.43,0.51].map((t,i)=>({
    x:a!.x+(b!.x-a!.x)*t+(i%2?10:-10),y:a!.y+(b!.y-a!.y)*t
  }));
}

export function clipCaption(map:PlayableMap,view:{left:number;top:number;width:number;height:number},
  label:Vec2&{width:number;height:number}){
  const portrait=view.height>view.width,arena=map.id==='q11-adventure';
  const top=arena ? .29 : portrait ? .22 : 0, bottom=arena||portrait ? .26 : 0;
  return label.x-label.width/2<view.left||label.x+label.width/2>view.left+view.width||
    label.y-label.height/2<view.top+view.height*top||label.y+label.height/2>view.top+view.height*(1-bottom);
}
