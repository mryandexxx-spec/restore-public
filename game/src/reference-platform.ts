import {preparePlatform,workerIdentity,PlatformError,type PlatformHandle} from './pwa.js';
import {watchUpdates,type UpdateHost} from './pwa-updates.js';

const base=import.meta.env.BASE_URL;
/** A new auxiliary HTML is not necessarily cached by an older installed worker.
 * Reloading that HTML cannot recover the old shell. Coordinate the real update
 * first, without opening/adopting/mutating the ordinary game profile. */
export async function prepareReferencePlatform(host:UpdateHost,status:(message:string)=>void):Promise<PlatformHandle>{
  const referenceHost={...host,statelessReference:true};
  if('serviceWorker' in navigator&&isSecureContext){
    const scope=new URL(base,location.href).href;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const registration=await Promise.race([
      navigator.serviceWorker.getRegistration(scope),
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new PlatformError('worker','Не удалось проверить обновление. Повторите запуск.')),15000);}),
    ]).finally(()=>clearTimeout(timer));
    const controller=navigator.serviceWorker.controller;
    if(registration?.scope===scope&&controller&&registration.active===controller&&controller.state==='activated'&&await workerIdentity(controller)!==__PWA_BUILD_ID__){
      status('Готовим обновление игры перед запуском образцов…');
      // The promise ends by a verified navigation, or a finite recoverable error.
      await new Promise<never>((_,reject)=>{
        let navigating=false,checking=false;
        const reload=async(requested?:string)=>{
          if(navigating||checking)return;checking=true;
          try{
            const active=registration.active;
            if(!active||active!==navigator.serviceWorker.controller||active.state!=='activated')return;
            const id=await workerIdentity(active);
            if(registration.active!==active||navigator.serviceWorker.controller!==active)return;
            // A lease callback for a candidate that has not activated cannot
            // send us back into the same stale-controller reload loop.
            if(requested?id!==requested:active===controller)return;
            navigating=true;location.reload();
          }finally{checking=false;}
        };
        const updates=watchUpdates(registration,{...referenceHost,status:phase=>{
          status(phase==='blocked'?'Обновление пока недоступно. Завершите действия в других окнах игры или откройте основную игру.':'Готовим безопасное обновление игры…');host.status?.(phase);
        }},id=>{void reload(id).catch(()=>{});},()=>{void reload().catch(()=>{});});
        // controllerchange may arrive while active is still settling. Recheck
        // the same strict proof instead of waiting for the prepared-page lease.
        const settled=setInterval(()=>{if(navigator.serviceWorker.controller!==controller)void reload().catch(()=>{});},200);
        const cleanup=()=>{clearTimeout(deadline);clearInterval(settled);updates.destroy();window.removeEventListener('pagehide',cleanup);};
        const deadline=setTimeout(()=>{cleanup();reject(new PlatformError('build-mismatch','Не удалось подготовить обновление. Нажмите «Повторить запуск» или откройте игру.'));},120000);
        window.addEventListener('pagehide',cleanup,{once:true});
        if(navigator.onLine)void registration.update().catch(()=>status('Для обновления нужно соединение с сетью. Подключитесь и повторите запуск.'));
      });
    }
  }
  return preparePlatform(()=>status('Проверяем обновление игры…'),()=>location.reload(),phase=>status(phase==='installing'?'Загружаем файлы игры…':'Проверяем готовность игры…'),referenceHost);
}
