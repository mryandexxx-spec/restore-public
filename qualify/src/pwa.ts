export const PWA_BUILD_ID = __PWA_BUILD_ID__;
const PROTOCOL = 'restore-pwa-v1';
const BASE = '/restore-public/qualify/';

export interface UpdateControl {
  activeBuildId:string;
  barrier:null|{token:string;fromBuildId:string;toBuildId:string;phase:'preparing'|'activating'};
}
export interface UpdateGate {
  readControl():Promise<UpdateControl>;
  beginUpdate(token:string,toBuildId:string):Promise<unknown>;
  markUpdateActivating(token:string):Promise<unknown>;
  cancelUpdate(token:string):Promise<unknown>;
  adoptActivatedBuild(expectedActiveBuildId:string):Promise<unknown>;
  reconcileActivatedBuild(expectedControl:UpdateControl):Promise<unknown>;
}
export interface PwaSnapshot {
  buildId:string;
  status:'starting'|'ready'|'waiting'|'updating'|'blocked'|'unsupported'|'error';
  offlineReady:boolean;
  controlled:boolean;
  activeBuildId:string|null;
  waitingBuildId:string|null;
  updatePhase:'idle'|'preparing'|'activating';
  lastError:string|null;
}
export interface PwaOptions {
  gate:UpdateGate;
  /** Freeze synchronously, then flush a safe checkpoint. Refuse an arena/result/pending operation. */
  prepareUpdate(token:string):Promise<boolean>;
  releaseUpdate(token:string):void;
  onChange?(snapshot:PwaSnapshot):void;
}
type Hello = {protocol:string;buildId:string;scope:string};
type Preparation = {token:string;toBuildId:string;ready:Promise<boolean>};

export function createPwa(options:PwaOptions) {
  let registration:ServiceWorkerRegistration|null=null;
  let preparation:Preparation|null=null;
  let disposed=false,applying=false,reloading=false,started:Promise<void>|null=null,inspecting=0;
  let info:PwaSnapshot={
    buildId:PWA_BUILD_ID,status:'starting',offlineReady:false,controlled:false,
    activeBuildId:null,waitingBuildId:null,updatePhase:'idle',lastError:null,
  };
  const supported='serviceWorker' in navigator&&window.isSecureContext;
  const swURL=new URL(BASE+'sw.js',location.origin).href;
  const emit=(patch:Partial<PwaSnapshot>={})=>{
    if(disposed)return;
    info={...info,...patch,controlled:supported&&!!navigator.serviceWorker.controller};
    options.onChange?.({...info});
  };
  const errorText=(error:unknown)=>error instanceof Error?error.message:String(error);
  const knownWorker=(value:MessageEventSource|null):value is ServiceWorker=>
    !!value&&'scriptURL' in value&&(value as ServiceWorker).scriptURL===swURL;
  const hello=(worker:ServiceWorker|null):Promise<Hello>=>new Promise((resolve,reject)=>{
    if(!worker){reject(new Error('worker-not-active'));return;}
    const channel=new MessageChannel();
    const timeout=setTimeout(()=>finish(new Error('worker-did-not-answer')),2500);
    let complete=false;
    function finish(error:Error|null,value?:Hello){
      if(complete)return;complete=true;clearTimeout(timeout);channel.port1.close();
      if(error)reject(error);else resolve(value!);
    }
    channel.port1.onmessage=event=>{
      const value=event.data as Partial<Hello>;
      if(value?.protocol!==PROTOCOL||typeof value.buildId!=='string'||value.scope!==new URL(BASE,location.origin).href){
        finish(new Error('worker-identity-mismatch'));return;
      }
      finish(null,value as Hello);
    };
    try{worker.postMessage({protocol:PROTOCOL,type:'HELLO'},[channel.port2]);}
    catch(error){finish(new Error(errorText(error)));}
  });
  const activated=(worker:ServiceWorker):Promise<void>=>new Promise((resolve,reject)=>{
    let complete=false;
    const timeout=setTimeout(()=>finish(new Error('worker-activation-timeout')),8000);
    function finish(error?:Error){
      if(complete)return;complete=true;clearTimeout(timeout);worker.removeEventListener('statechange',changed);
      if(error)reject(error);else resolve();
    }
    function changed(){
      if(worker.state==='activated')finish();
      else if(worker.state==='redundant')finish(new Error('worker-installation-failed'));
    }
    worker.addEventListener('statechange',changed);changed();
  });

  async function activeIdentity():Promise<{matches:boolean;buildId:string|null}>{
    const active=registration?.active;
    if(!active)return {matches:false,buildId:null};
    if(active.state!=='activated')await activated(active);
    const answer=await hello(active);
    const controller=navigator.serviceWorker.controller;
    if(controller){
      const controlled=await hello(controller);
      if(controlled.buildId!==answer.buildId)return {matches:false,buildId:answer.buildId};
    }
    // Do not grant storage adoption from a worker which was replaced during the handshake.
    if(registration?.active!==active||navigator.serviceWorker.controller!==controller)return {matches:false,buildId:answer.buildId};
    return {matches:answer.buildId===PWA_BUILD_ID,buildId:answer.buildId};
  }
  async function verifyActiveBuild():Promise<boolean>{
    if(!supported||!registration)return false;
    try{return (await activeIdentity()).matches;}catch{return false;}
  }
  async function inspect(){
    if(!registration||disposed)return;
    const generation=++inspecting;
    try{
      const before=await options.gate.readControl();
      const workerBefore=registration.active,controllerBefore=navigator.serviceWorker.controller;
      const idleBefore=!registration.installing&&!registration.waiting;
      const active=await activeIdentity();
      const idleAfter=!registration.installing&&!registration.waiting;
      const waiting=registration.waiting;
      const waitingInfo=waiting?await hello(waiting):null;
      if(disposed||generation!==inspecting)return;
      if(active.matches){
        const obsolete=before.activeBuildId!==PWA_BUILD_ID&&!!before.barrier&&before.barrier.toBuildId!==PWA_BUILD_ID;
        if(obsolete){
          // Reconcile only an already-active superseding build, never a waiting proposal.
          // No installation/update may be pending before or after the identity handshake.
          if(idleBefore&&idleAfter&&!registration.installing&&!registration.waiting&&
             registration.active===workerBefore&&navigator.serviceWorker.controller===controllerBefore){
            await options.gate.reconcileActivatedBuild(before);
            info={...info,lastError:null};
          }else{
            emit({status:'blocked',lastError:'worker-update-not-settled'});
          }
        }else{
          await options.gate.adoptActivatedBuild(before.activeBuildId);
        }
      }
      if(disposed||generation!==inspecting)return;
      const control=await options.gate.readControl();
      const blocked=!!control.barrier||control.activeBuildId!==PWA_BUILD_ID;
      emit({
        offlineReady:!!active.buildId,
        activeBuildId:active.buildId,
        waitingBuildId:waitingInfo?.buildId||null,
        status:applying?'updating':blocked?'blocked':waitingInfo?'waiting':'ready',
      });
    }catch(error){
      if(generation===inspecting)emit({status:'error',lastError:errorText(error)});
    }
  }
  async function abortPreparation(token:string){
    if(preparation?.token!==token)return;
    try{
      let control=await options.gate.readControl();
      if(control.barrier?.token===token&&control.barrier.phase==='preparing'&&await verifyActiveBuild()){
        try{await options.gate.cancelUpdate(token);}catch{/* Another prepared client may have cancelled it. */}
        control=await options.gate.readControl();
      }
      if(control.barrier?.token===token){
        emit({status:'blocked',lastError:'update-recovery-required'});
        return;
      }
      preparation=null;
      options.releaseUpdate(token);
      emit({updatePhase:'idle'});
      await inspect();
    }catch(error){emit({status:'blocked',lastError:errorText(error)});}
  }
  async function reloadPrepared(token:string,toBuildId:string){
    if(reloading||disposed||preparation?.token!==token)return;
    const active=registration?.active;
    if(!active)return;
    try{
      await activated(active);
      const identity=await hello(active);
      // Three independent activation signals can reach this point after awaiting.
      // Recheck and claim the navigation in the same turn; only one may reload.
      if(!reloading&&!disposed&&identity.buildId===toBuildId&&preparation?.token===token&&registration?.active===active){
        reloading=true;
        location.reload();
      }
    }catch(error){emit({status:'blocked',lastError:errorText(error)});}
  }
  const receive=(event:MessageEvent)=>{
    const data=event.data;
    if(data?.protocol!==PROTOCOL||!knownWorker(event.source)||typeof data.token!=='string')return;
    if(data.type==='PREPARE'){
      const port=event.ports[0];
      if(!port)return;
      const reject=()=>{port.postMessage({protocol:PROTOCOL,token:data.token,ready:false});port.close();};
      if(data.fromBuildId!==PWA_BUILD_ID||typeof data.toBuildId!=='string'||(preparation&&preparation.token!==data.token)){
        reject();return;
      }
      if(!preparation){
        const token=data.token as string;
        // The callback freezes input before its first await.
        let ready:Promise<boolean>;
        try{ready=Promise.resolve(options.prepareUpdate(token));}catch{ready=Promise.resolve(false);}
        preparation={token,toBuildId:data.toBuildId,ready};
        emit({updatePhase:'preparing',lastError:null});
      }
      const current=preparation;
      void current.ready.then(ready=>{
        port.postMessage({protocol:PROTOCOL,token:data.token,ready:ready&&preparation===current});
        port.close();
      }).catch(()=>reject());
    }else if(data.type==='ABORT'){
      void abortPreparation(data.token);
    }else if(data.type==='ACTIVATING'&&preparation?.token===data.token){
      emit({status:'updating',updatePhase:'activating'});
      // A prepared, initially uncontrolled page may receive no controllerchange.
      const worker=event.source as ServiceWorker;
      void activated(worker).then(()=>reloadPrepared(data.token,data.toBuildId)).catch(error=>emit({status:'blocked',lastError:errorText(error)}));
    }
  };
  const controllerChanged=()=>{
    if(preparation)void reloadPrepared(preparation.token,preparation.toBuildId);
    else void inspect(); // Unexpected changes never reload an active battle automatically.
  };
  const watch=(worker:ServiceWorker|null)=>{
    if(!worker)return;
    const changed=()=>{
      if(worker.state==='installed'||worker.state==='activated'||worker.state==='redundant')void inspect();
    };
    worker.addEventListener('statechange',changed);
    changed();
  };
  const updateFound=()=>watch(registration?.installing||null);

  function start():Promise<void>{
    if(started)return started;
    started=(async()=>{
      if(!supported){emit({status:'unsupported',lastError:'service-worker-unavailable'});return;}
      navigator.serviceWorker.addEventListener('message',receive);
      navigator.serviceWorker.addEventListener('controllerchange',controllerChanged);
      const setup=(async()=>{
        registration=await navigator.serviceWorker.register(swURL,{scope:BASE,updateViaCache:'none'});
        registration.addEventListener('updatefound',updateFound);
        watch(registration.installing);
        if(!registration.active&&registration.installing){
          try{await activated(registration.installing);}catch(error){emit({lastError:errorText(error)});}
        }
        await inspect();
      })().catch(error=>{emit({status:'error',lastError:errorText(error)});});
      let timer:ReturnType<typeof setTimeout>|undefined;
      await Promise.race([setup,new Promise<void>(resolve=>{
        timer=setTimeout(()=>{emit({status:'error',lastError:'worker-start-pending'});resolve();},8000);
      })]);
      if(timer)clearTimeout(timer);
    })();
    return started;
  }
  async function check(){
    await start();
    if(!registration)return;
    try{await registration.update();await inspect();}
    catch(error){emit({lastError:errorText(error),status:info.offlineReady?'ready':'error'});}
  }
  async function applyUpdate():Promise<boolean>{
    await start();
    if(applying||!registration?.waiting)return false;
    const worker=registration.waiting;
    const target=await hello(worker);
    const control=await options.gate.readControl();
    if(control.activeBuildId!==PWA_BUILD_ID){
      emit({status:'blocked',lastError:'reload-current-version-required'});return false;
    }
    if(control.barrier&&(control.barrier.fromBuildId!==PWA_BUILD_ID||control.barrier.toBuildId!==target.buildId)){
      emit({status:'blocked',lastError:'different-update-pending'});return false;
    }
    const token=control.barrier?.token||'update-'+crypto.randomUUID();
    applying=true;
    emit({status:'updating',updatePhase:control.barrier?.phase||'preparing',lastError:null});
    return new Promise<boolean>(resolve=>{
      const channel=new MessageChannel();
      let settled=false,handling=Promise.resolve();
      const timeout=setTimeout(()=>finish(false,'update-recovery-required'),24000);
      function finish(ok:boolean,reason?:string){
        if(settled)return;settled=true;clearTimeout(timeout);channel.port1.close();applying=false;
        if(!ok)emit({status:'blocked',lastError:reason||'update-blocked'});
        resolve(ok);
      }
      const send=(step:string)=>channel.port1.postMessage({protocol:PROTOCOL,token,step});
      channel.port1.onmessage=event=>{
        const data=event.data;
        if(data?.protocol!==PROTOCOL||data.token!==token||settled)return;
        handling=handling.then(async()=>{
          if(settled)return;
          if(data.phase==='prepared'){
            const latest=await options.gate.readControl();
            if(!latest.barrier)await options.gate.beginUpdate(token,target.buildId);
            else if(latest.barrier.token!==token)throw new Error('different-update-pending');
            send('gate-ready');
          }else if(data.phase==='gate-checked'){
            const latest=await options.gate.readControl();
            if(latest.barrier?.token!==token)throw new Error('update-barrier-lost');
            if(latest.barrier.phase==='preparing')await options.gate.markUpdateActivating(token);
            send('activate');
          }else if(data.phase==='activated'){
            finish(true);
            await activated(worker);
            await reloadPrepared(token,target.buildId);
          }else if(data.phase==='aborted'){
            await abortPreparation(token);
            finish(false,data.reason);
          }else if(data.phase==='busy'){
            finish(false,data.reason);
          }
        }).catch(error=>{
          try{send('abort');}catch{/* The persisted gate remains recoverable. */}
          emit({status:'blocked',lastError:errorText(error)});
        });
      };
      try{worker.postMessage({protocol:PROTOCOL,type:'APPLY',token,fromBuildId:PWA_BUILD_ID,toBuildId:target.buildId},[channel.port2]);}
      catch(error){finish(false,errorText(error));}
    });
  }
  async function apply():Promise<boolean>{
    try{return await applyUpdate();}
    catch(error){emit({status:'blocked',lastError:errorText(error)});return false;}
  }
  function dispose(){
    disposed=true;
    if(supported){
      navigator.serviceWorker.removeEventListener('message',receive);
      navigator.serviceWorker.removeEventListener('controllerchange',controllerChanged);
    }
    registration?.removeEventListener('updatefound',updateFound);
  }
  return {start,check,apply,verifyActiveBuild,snapshot:()=>({...info}),dispose};
}
