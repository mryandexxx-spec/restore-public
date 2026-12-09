/** Page side of the candidate's checkpoint vote. State and persistence stay in
 * the host; worker messages cannot manufacture a checkpoint acknowledgement. */
export interface UpdateHost {
  /** Only the isolated, save-free reference entry may set this. Worker checks URL. */
  statelessReference?: boolean;
  canPrepare(): boolean;
  prepare(): Promise<boolean>;
  release(): void;
  status?(status:'waiting'|'saving'|'updating'|'blocked'): void;
}
export function watchUpdates(registration:ServiceWorkerRegistration, host:UpdateHost, reload:(id:string)=>void, unexpected:()=>void) {
  let destroyed=false,flight=false,token:string|null=null,target='',armed=false,approved=false;
  let lease:ReturnType<typeof setTimeout>|undefined;
  const observed=new Set<ServiceWorker>();
  const release=()=>{clearTimeout(lease);token=null;target='';armed=false;approved=false;host.release();};
  const message=(event:MessageEvent)=>{
    const d=event.data,worker=event.source;
    if(!d || typeof d.token!=='string' || typeof d.buildId!=='string')return;
    if(worker!==registration.waiting && worker!==registration.active)return;
    if(d.type==='RESTORE_UPDATE_PROBE' && worker===registration.waiting && event.ports[0]){event.ports[0].postMessage({type:'RESTORE_UPDATE_READY',token:d.token,buildId:d.buildId,ready:!destroyed&&host.canPrepare()});event.ports[0].close();return;}
    if(d.type==='RESTORE_UPDATE_CANCEL' && d.token===token){release();host.status?.('blocked');return;}
    if(d.type==='RESTORE_UPDATE_COMMIT' && d.token===token && d.buildId===target){armed=true;host.status?.('updating');return;}
    if(d.type!=='RESTORE_PREPARE_UPDATE' || worker!==registration.waiting || !event.ports[0])return;
    if(token && token!==d.token){event.ports[0].postMessage({type:'RESTORE_UPDATE_READY',token:d.token,buildId:d.buildId,ready:false});event.ports[0].close();return;}
    token=d.token;target=d.buildId;const mine=token,port=event.ports[0];host.status?.('saving');
    clearTimeout(lease);lease=setTimeout(()=>{if(armed||approved)reload(target);else release();},15000);
    void host.prepare().then(ready=>{
      const valid=!destroyed && mine===token;
      if(valid)approved=ready;
      port.postMessage({type:'RESTORE_UPDATE_READY',token:mine,buildId:d.buildId,ready:valid&&ready});port.close();
      if(valid&&!ready){release();host.status?.('waiting');}
    }).catch(()=>{port.postMessage({type:'RESTORE_UPDATE_READY',token:mine,buildId:d.buildId,ready:false});port.close();if(mine===token)release();});
  };
  const controller=()=>{if((armed||approved)&&target)reload(target);else unexpected();};
  async function apply():Promise<void>{
    if(destroyed||flight||document.hidden||!registration.waiting)return;
    flight=true;
    const candidate=registration.waiting;
    try{
      const channel=new MessageChannel();
      const id=await new Promise<string>((resolve,reject)=>{
        const timer=setTimeout(()=>{channel.port1.close();reject(new Error('identity timeout'));},4000);
        channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();typeof event.data?.buildId==='string'?resolve(event.data.buildId):reject(new Error('identity response'));};
        candidate.postMessage({type:'RESTORE_GAME_BUILD'},[channel.port2]);
      });
      if(destroyed||registration.waiting!==candidate)return;
      const reply=new MessageChannel();
      await new Promise<void>(resolve=>{
        const timer=setTimeout(()=>{reply.port1.close();resolve();},12000);
        reply.port1.onmessage=()=>{clearTimeout(timer);reply.port1.close();resolve();};
        candidate.postMessage({type:'RESTORE_REQUEST_UPDATE',buildId:id,...(host.statelessReference?{statelessReference:true}:{})},[reply.port2]);
      });
    }catch{if(!destroyed)host.status?.('blocked');}finally{flight=false;}
  }
  const inspect=()=>{
    if(registration.waiting){host.status?.('waiting');void apply();}
    const installing=registration.installing;
    if(installing&&!observed.has(installing)){observed.add(installing);installing.addEventListener('statechange',inspect);}
  };
  const check=()=>{
    if(destroyed||document.hidden)return;
    if(navigator.onLine)void registration.update().catch(()=>{});
    inspect();
  };
  navigator.serviceWorker.addEventListener('message',message);
  navigator.serviceWorker.addEventListener('controllerchange',controller);
  registration.addEventListener('updatefound',inspect);
  document.addEventListener('visibilitychange',check);window.addEventListener('online',check);window.addEventListener('focus',check);
  const retry=setInterval(()=>{if(registration.waiting)inspect();},4000);
  inspect();
  return {check,destroy(){destroyed=true;clearInterval(retry);release();navigator.serviceWorker.removeEventListener('message',message);navigator.serviceWorker.removeEventListener('controllerchange',controller);registration.removeEventListener('updatefound',inspect);document.removeEventListener('visibilitychange',check);window.removeEventListener('online',check);window.removeEventListener('focus',check);for(const worker of observed)worker.removeEventListener('statechange',inspect);}};
}
