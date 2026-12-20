/** Original procedural foley. No recordings, external samples, requests or RNG
 * shared with gameplay. Two reproducible variants per short cached recipe. */
export const SOUND_KINDS = ['bow-release','ice-release','fire-release','blade-swing','ward','blade-hit','arrow-hit','ice-hit','fire-hit','wall','hurt','kill','dodge','victory','brook'] as const;
export type SoundKind = typeof SOUND_KINDS[number];
export const duration = (kind: SoundKind): number => kind==='brook'?.1:kind==='victory'?.48:kind==='kill'?.28:kind==='ward'?.25:kind==='ice-release'||kind==='fire-release'?.22:kind==='hurt'?.19:.14;
export function soundSamples(kind: SoundKind, sampleRate: number, variant=0): Float32Array {
  const seconds=duration(kind),out=new Float32Array(Math.floor(sampleRate*seconds));
  let seed=kind.split('').reduce((n,c)=>Math.imul(n,31)+c.charCodeAt(0),variant+1729),low=0,previous=0;
  const pitch=variant?1.035:.985;
  for(let i=0;i<out.length;i++) {
    const t=i/sampleRate,u=t/seconds;
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    const noise=(seed>>>0)/2147483648-1;low+=.12*(noise-low);const high=noise-previous;previous=noise;
    const sine=(hz:number)=>Math.sin(2*Math.PI*hz*pitch*t);
    let value=0;
    switch(kind){
      case 'bow-release': value=sine(330)*Math.exp(-t*48)*.35+high*Math.exp(-t*95)*.12+low*Math.exp(-t*22)*.45;break;
      case 'blade-swing': value=(high*.35+low*.7)*Math.sin(Math.PI*u)**1.4*.5;break;
      case 'ice-release': value=(sine(1050+900*u)*.22+sine(1590)*.10+high*.06)*Math.sin(Math.PI*u)*.7;break;
      case 'fire-release': value=(low*.8+sine(120-55*u)*.28)*Math.sin(Math.PI*u)*.8;break;
      case 'arrow-hit': value=(low*.6+sine(170)*.32)*Math.exp(-t*44);break;
      case 'blade-hit': value=(high*.17+sine(760)*.18+sine(1217)*.12+low*.45)*Math.exp(-t*36);break;
      case 'ice-hit': value=(sine(1450)*.17+sine(2190)*.11+high*.18)*Math.exp(-t*28);break;
      case 'fire-hit': value=(low*.8+sine(87)*.3)*Math.exp(-t*28);break;
      case 'wall': value=(high*.25+low*.35)*Math.exp(-t*55);break;
      case 'hurt': value=(sine(95-45*u)*.45+low*.35)*Math.exp(-t*18);break;
      case 'kill': value=(sine(150-90*u)*.38+low*.55)*Math.exp(-t*14);break;
      case 'dodge': value=(high*.10+low*.55)*Math.sin(Math.PI*u)*.7;break;
      case 'ward': value=(sine(392)*.2+sine(587.33)*.15)*Math.sin(Math.PI*u)*.65;break;
      case 'brook': value=(low*.68+high*.04+sine(530+55*Math.sin(t*46))*.035)*Math.sin(Math.PI*u);break;
      case 'victory': value=(sine(u<.33?392:u<.66?493.88:587.33)*.3+sine(196)*.1)*Math.sin(Math.PI*u);break;
    }
    // Both endpoints ramp to zero; source stop also ramps its per-voice gain.
    out[i]=value*Math.min(1,t/.004,(seconds-t)/.012)*.4;
  }
  return out;
}
