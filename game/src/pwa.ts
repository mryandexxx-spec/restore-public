import { watchUpdates, type UpdateHost } from './pwa-updates.js';
import type { WorkerBuildProof } from './persistence.js';
import { waitForActivated, WorkerReadinessError, type WorkerPreparationPhase } from './worker-readiness.js';

export class PlatformError extends Error {
  constructor(public readonly code: 'unavailable' | 'worker' | 'build-mismatch', message: string) { super(message); this.name = 'PlatformError'; }
}
const base = import.meta.env.BASE_URL;
export type PlatformPreparationPhase = 'registration' | WorkerPreparationPhase | 'checking-version' | 'taking-control';
function bounded<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new PlatformError('worker', message)), ms);
    promise.then(value => { clearTimeout(timer); resolve(value); }, error => {
      clearTimeout(timer); reject(error instanceof PlatformError ? error : new PlatformError('worker', message));
    });
  });
}
export async function workerIdentity(worker: ServiceWorker): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const channel = new MessageChannel();
    const cleanup = () => { clearTimeout(timer); channel.port1.close(); channel.port2.close(); };
    const timer = setTimeout(() => { cleanup(); reject(new PlatformError('worker', 'Не удалось проверить версию игры. Откройте её снова.')); }, 15000);
    channel.port1.onmessage = event => {
      cleanup();
      if (event.data?.type !== 'RESTORE_GAME_BUILD' || typeof event.data?.buildId !== 'string') reject(new PlatformError('worker', 'Неверный ответ оболочки игры.'));
      else resolve(event.data.buildId);
    };
    channel.port1.onmessageerror = () => { cleanup(); reject(new PlatformError('worker', 'Не удалось прочитать версию игры. Откройте её снова.')); };
    try { worker.postMessage({ type: 'RESTORE_GAME_BUILD' }, [channel.port2]); }
    catch { cleanup(); reject(new PlatformError('worker', 'Не удалось связаться с подготовленной игрой. Откройте её снова.')); }
  });
}
export async function proveActiveBuild(registration: ServiceWorkerRegistration): Promise<WorkerBuildProof> {
  const controller = navigator.serviceWorker.controller, active = registration.active;
  if (!controller || !active || controller !== active || active.state !== 'activated' || registration.scope !== new URL(base, location.href).href) {
    throw new PlatformError('build-mismatch', 'Чтобы продолжить, закройте все окна игры и откройте её снова.');
  }
  const buildId = await workerIdentity(active);
  if (navigator.serviceWorker.controller !== controller || registration.active !== active || active.state !== 'activated' ||
      registration.scope !== new URL(base, location.href).href || buildId !== __PWA_BUILD_ID__) {
    throw new PlatformError('build-mismatch', 'Доступна другая версия. Закройте все окна игры и откройте её снова: сохранение останется на устройстве.');
  }
  return { controllerBuildId: buildId, activeBuildId: buildId };
}
export interface PlatformHandle {
  registration: ServiceWorkerRegistration;
  proof: WorkerBuildProof;
  destroy(): void;
}
function reloadBuild(id:string):void {
  const key='restore-game-update-reload';
  if(sessionStorage.getItem(key)===id)throw new PlatformError('build-mismatch','Не удалось завершить обновление. Попробуйте открыть игру снова; прогресс сохранён.');
  sessionStorage.setItem(key,id);location.reload();
}
/** Installed candidate activation is coordinated; storage proof remains mandatory. */
export async function preparePlatform(onWaiting: () => void, onControllerChange: () => void, onPreparing: (phase: PlatformPreparationPhase) => void = () => {}, updateHost:UpdateHost={canPrepare:()=>false,prepare:async()=>false,release:()=>{}}): Promise<PlatformHandle> {
  if (!('serviceWorker' in navigator) || !isSecureContext) throw new PlatformError('unavailable', 'Откройте игру в Safari по защищённой ссылке.');
  const expectedScope = new URL(base, location.href).href;
  onPreparing('registration');
  const existing = await bounded(navigator.serviceWorker.getRegistration(expectedScope), 15000, 'Не удалось проверить готовность игры. Откройте её снова.');
  // Recover an empty failed registration once, without an online dependency for installed games.
  const reusable = existing?.scope === expectedScope && [existing.active, existing.installing, existing.waiting].some(worker => worker && worker.state !== 'redundant');
  const registration = reusable ? existing : await bounded(navigator.serviceWorker.register(base + 'sw.js', { scope: base, updateViaCache: 'none' }), 30000, 'Не удалось начать загрузку игры. Проверьте соединение и откройте её снова.');
  // Discovery precedes a possibly stale bundle/controller proof. An offline
  // update failure never invalidates a prepared installed shell.
  // register() already fetches a first install. Starting another update in
  // the uncontrolled document races the one required control reload and can
  // cancel its sw.js request in WebKit. Prepared controlled launches still
  // discover updates before the version proof.
  if(navigator.onLine&&navigator.serviceWorker.controller&&registration.active?.state==='activated')void registration.update().catch(()=>{});
  let activated: ServiceWorker;
  try { activated = await waitForActivated(registration, { onPhase: onPreparing }); }
  catch (error) {
    if (!(error instanceof WorkerReadinessError)) throw error;
    const message = error.phase === 'activating' ? 'Не удалось завершить подготовку игры. Закройте это окно и откройте игру снова.'
      : error.reason === 'failed' ? 'Не удалось загрузить все файлы игры. Проверьте соединение и откройте её снова.'
      : 'Первая загрузка ещё не завершена. Проверьте соединение и откройте игру снова.';
    throw new PlatformError('worker', message);
  }
  onPreparing('checking-version');
  if (!navigator.serviceWorker.controller) {
    const buildId = await workerIdentity(activated);
    if (registration.active !== activated || activated.state !== 'activated' || registration.scope !== expectedScope || buildId !== __PWA_BUILD_ID__) {
      throw new PlatformError('build-mismatch', 'Закройте все окна игры и откройте её снова для завершения обновления.');
    }
    const key = 'restore-game-initial-control';
    if (sessionStorage.getItem(key) === __PWA_BUILD_ID__) throw new PlatformError('worker', 'Safari ещё не передал управление оболочке игры. Закройте это окно и откройте игру снова.');
    sessionStorage.setItem(key, __PWA_BUILD_ID__);
    onPreparing('taking-control');
    location.reload();
    return new Promise<PlatformHandle>(() => {});
  }
  sessionStorage.removeItem('restore-game-initial-control');
  let proof:WorkerBuildProof;
  try { proof=await proveActiveBuild(registration); }
  catch(error) {
    if(error instanceof PlatformError && error.code==='build-mismatch' && registration.active===navigator.serviceWorker.controller && registration.active?.state==='activated') {
      const activeId=await workerIdentity(registration.active);
      if(activeId!==__PWA_BUILD_ID__){onPreparing('taking-control');reloadBuild(activeId);return new Promise<PlatformHandle>(()=>{});}
    }
    throw error;
  }
  const updates=watchUpdates(registration,{...updateHost,status:status=>{onWaiting();updateHost.status?.(status);}},reloadBuild,onControllerChange);
  return {registration,proof,destroy(){updates.destroy();}};
}
