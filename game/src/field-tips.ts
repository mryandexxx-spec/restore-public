import {getView, getWeapon, type GameState} from './core.js';
import {project} from './projection.js';

// No onboarding quest or save migration. Committed progress determines the
// lesson. Dismissing it only changes a local display preference.
export class FieldTips {
  private start=0;
  private seen=new Set<string>();
  private lastEvent=0;
  private selected=false;
  private skipped=false;
  constructor(){
    try{this.skipped=localStorage.getItem('restore-skip-tips')==='1';}catch{}
  }
  skip(){
    this.skipped=true;
    try{localStorage.setItem('restore-skip-tips','1');}catch{}
  }
  select(){this.selected=true;}
  read(s:GameState, view:ReturnType<typeof getView>){
    const done=s.progress.restoredIds;
    if(this.skipped||s.regionId!=='borderland'||done.some(id=>id.startsWith('q11-')))return '';
    if(s.phase==='world'){
      if(done.includes('old-forge'))return '';
      const dest=view.nextEncounter;
      if(!dest)return '';
      if(view.canScout && view.encounter===dest)return 'Нажмите «Разведать». Войти в бой можно позже.';
      // Follow the centre of the repaired bridge before turning to the forge.
      const via=dest.id==='workshop' && s.player.x<655?{x:s.player.x<445?452:665,y:380}:dest;
      const p=project(via.x-s.player.x,via.y-s.player.y);
      const arrow='→↘↓↙←↖↑↗'[(Math.round(Math.atan2(p.y,p.x)*4/Math.PI)+8)%8];
      return dest.id==='crossing'?arrow+' Ведите стик к флажку у переправы':arrow+' По мосту к мастерской';
    }
    if(s.phase!=='arena'||!['crossing','workshop'].includes(s.encounterId!))return '';
    for(const e of s.events){
      if(e.id<=this.lastEvent)continue;
      this.lastEvent=e.id;
      if(e.type==='enter'){this.seen.clear();this.start=e.tick;this.selected=false;}
      this.seen.add(e.type);
    }
    const age=s.tick-this.start;
    const hint=(key:string,until:number)=>age<until*60&&!this.seen.has(key);
    if(s.encounterId==='workshop'){
      if(done.includes('old-forge'))return '';
      if(!this.selected && age<210)return 'Коснитесь врага, чтобы выбрать цель';
      if(age<500)return getWeapon(s).kind==='blade'?'Обойдите камень и сблизьтесь после удара':'Выйдите из-за камня на линию выстрела';
      return '';
    }
    if(done.includes('old-bridge'))return '';
    if(s.enemies.some(e=>e.telegraph)&&hint('dodge',18))return 'Красный круг! Стик в сторону + «Уклонение»';
    if(hint('attack',5))return 'Сблизьтесь. Герой атакует сам';
    if(hint('skill',9))return 'Коснитесь навыка I или потяните для прицела';
    if(hint('swap',14)&&s.progress.squad.length>1)return 'Коснитесь другого портрета для смены героя';
    return hint('dodge',18)?'Уклоняйтесь в сторону от красного круга':'';
  }
}
