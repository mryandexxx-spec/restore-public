import type Phaser from 'phaser';
import {siteFrames, type SiteFrame, landmarks} from './regional-sites.js';
import {WORLD_MAP} from './graybox-layout.js';
import {getWorldAsset} from './world-assets.js';
import {project} from './projection.js';
import type {GameState} from './core.js';

type Picture=SiteFrame|'forge-ready'|'forge-ruined'|'bridge-ready'|'bridge-ruined';
type Page={effect:string;title:string; before:Picture; after:Picture; voice:string};
export const pages:Record<string,Page>={
  'old-bridge':{effect:'Мост соединит берега ущелья.',title:'Два берега снова вместе',before:'bridge-ruined',after:'bridge-ready',voice:'«Слышишь колёса? Первый воз уже на том берегу!» — ткачиха'},
  'old-forge':{effect:'Кузнец сможет улучшать оружие.',title:'Горн разгорелся',before:'forge-ruined',after:'forge-ready',voice:'«Заходи с припасами, поправим снаряжение». — Кузнец'},
  'q11-r1':{effect:'Жители вернутся на торг.',title:'На Околице снова торгуют',before:'logs',after:'market',voice:'«Завтра привезу полотна. Впервые за всю весну!» — ткачиха'},
  'q11-r2':{effect:'Откроется короткий путь домой.',title:'Над баней поднялся пар',before:'bath',after:'bath',voice:'«Теперь домой можно по южной тропе!» — путник'},
  'q11-r3':{effect:'Путь к холму станет короче.',title:'Засека разобрана',before:'logs',after:'oak',voice:'«Видишь холм? Больше в обход идти не придётся». — Путник'},
  'q11-r4':{effect:'Чары спадут. Для пути к логову нужна и свободная засека.',title:'Чаща отпустила путников',before:'briar',after:'arch',voice:'«Столько дней ходили кругами. А за аркой — наша тропа!» — путница'},
  'q11-r5':{effect:'Откроется местная мастерская.',title:'Двор наполнился звоном',before:'forge-ruined',after:'forge-ready',voice:'«Больше не надо идти в долину за починкой!» — кузнец'},
  'q11-r6':{effect:'Пленники вернутся домой.',title:'Лесоречье свободно',before:'briar',after:'arch',voice:'«Смотри, огни у перевала! Нас дома ждут». — Спасённая путница'}
};

// Compose from already resident textures. Both states remain visible on
// reduced motion and with slow input. No URL fetch or retained scene objects.
export function paintPage(textures:Phaser.Textures.TextureManager,canvas:HTMLCanvasElement,id:string){
  const page=pages[id],ctx=canvas.getContext('2d');
  if(!page||!ctx)return;
  const stamp=(key:Picture,x:number,base:number,width:number,height:number)=>{
    const cell=siteFrames[key as SiteFrame];
    const image=textures.get(getWorldAsset(cell?'lesorechye':key).key).getSourceImage() as HTMLImageElement;
    const [sx,sy,w,h]=cell??[0,0,image.width,image.height];
    const scale=Math.min(width/w,height/h);
    ctx.drawImage(image,sx,sy,w,h,x-w*scale/2,base-h*scale,w*scale,h*scale);
  };
  for(const [i,frame] of [page.before,page.after].entries()){
    ctx.save();
    const x=180+360*i;
    ctx.beginPath();ctx.rect(x-180,0,360,232);ctx.clip();
    const sky=ctx.createRadialGradient(x,112,8,x,134,215);
    sky.addColorStop(0,i?'#ffdd87':'#766b83');
    sky.addColorStop(1,i?'#304d34':'#172333');
    ctx.fillStyle=sky;ctx.fillRect(x-180,0,360,232);
    ctx.fillStyle=i?'#3c512c':'#242337';
    ctx.beginPath();ctx.ellipse(x,228,246,64,0,0,Math.PI*2);ctx.fill();
    // Ground the old and new buildings in the same patch of forest.
    const tree=textures.get(getWorldAsset('pine').key).getSourceImage() as HTMLImageElement;
    ctx.globalAlpha=.5;
    for(const dx of [-180,-145,118,167])ctx.drawImage(tree,x+dx-84,dx%2?-6:-42,166,224);
    ctx.globalAlpha=1;
    if(id==='old-bridge'){
      ctx.fillStyle=i?'#3c8080':'#3e4c61';
      ctx.beginPath();ctx.moveTo(x-180,92);ctx.lineTo(x-90,92);
      ctx.lineTo(x+180,202);ctx.lineTo(x+180,241);ctx.lineTo(x+50,241);
      ctx.lineTo(x-180,127);ctx.fill();
    }
    if(!i)ctx.filter='saturate(.58) brightness(.77)';
    // Distinguish shared scenery by the same landmarks as on the ground.
    // Keep the bath chimney cold in the before panel.
    if(id==='q11-r1')stamp(i?'home':'abandoned',x-78,188,183,181);
    if(id==='q11-r4')stamp('oak',x+69,161,182,155);
    if(id==='q11-r5')stamp(i?'home':'abandoned',x+108,180,144,141);
    if(id==='q11-r6'&&!i)stamp('briar',x-95,201,170,155);
    if(frame==='bath'&&!i){
      ctx.beginPath();ctx.rect(x-180,58,360,174);ctx.clip();
    }
    stamp(frame,x+(id==='q11-r1'?44:id==='q11-r5'?-40:0),221,320,214);
    if(i){
      stamp('weaver',x-115,218,58,101);
      if(id==='q11-r6'||frame==='market'||frame==='forge-ready')stamp('farmer',x+105,228,54,104);
    }
    ctx.restore();
  }
  ctx.fillStyle='#ffdd94';ctx.fillRect(358,0,4,232);
}

export function celebration(s:GameState,id:string){
  const stage=landmarks(WORLD_MAP).find(p=>p.restorationId===id && p.place!=='village' && !p.returning);
  const at=stage??s.content.restorations.find(r=>r.id===id)!.point;
  const point=project(at.x+(id==='old-forge'?89:0),at.y-(id==='old-forge'?115:0));
  return {point,id,start:s.time,region:s.regionId,origin:{x:s.player.x,y:s.player.y}};
}

// A travelling front leaves a few short-lived motes over the restored site.
// Uses the scene's existing ink buffer and simulation clock.
export function lightSweep(g:Phaser.GameObjects.Graphics,point:{x:number;y:number},age:number){
  const front=Math.min(1,age/1.35);
  for(let i=0;i<38;i++){
    const u=age-(i%13)*.062;
    if(u<0||u>1.3)continue;
    const x=point.x+(i%13-6)*20+Math.sin(i*12.4+u*3)*12;
    const y=point.y+Math.cos(i*8)*23-u*(55+i%5*21);
    const alpha=Math.sin(u*Math.PI/1.3);
    g.fillStyle(0xffcd56,.2*alpha).fillCircle(x,y,8)
      .fillStyle(0xfff1a9,.94*alpha).fillCircle(x,y,2+i%3);
  }
  if(front<1)g.lineStyle(3,0xffedb5,(1-front)*.65).strokeEllipse(point.x,point.y,front*400,front*194);
}
