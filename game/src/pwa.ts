import type { WorkerBuildProof } from './persistence.js';

export class PlatformError extends Error {
  constructor(public readonly code: 'unavailable' | 'worker' | 'build-mismatch', message: string) { super(message); this.name = 'PlatformError'; }
}
const base = import.meta.env.BASE_URL;
function bounded<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new PlatformError('worker', message)), ms);
    promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}
export async function workerIdentity(worker: ServiceWorker): Promise<string> {
  return bounded(new Promise<string>((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => { channel.port1.close(); reject(new PlatformError('worker', 'Не удалось проверить версию игры.')); }, 5000);
    channel.port1.onmessage = event => {
      clearTimeout(timer); channel.port1.close();
      if (event.data?.type !== 'RESTORE_GAME_BUILD' || typeof event.data?.buildId !== 'string') reject(new PlatformError('worker', 'Неверный ответ оболочки игры.'));
      else resolve(event.data.buildId);
    };
    try { worker.postMessage({ type: 'RESTORE_GAME_BUILD' }, [channel.port2]); }
    catch (error) { clearTimeout(timer); channel.port1.close(); reject(error); }
  }), 6500, 'Оболочка игры не отвечает.');
}
export async function proveActiveBuild(registration: ServiceWorkerRegistration): Promise<WorkerBuildProof> {
  const controller = navigator.serviceWorker.controller, active = registration.active;
  if (!controller || !active || controller !== active || active.state !== 'activated' || registration.scope !== new URL(base, location.href).href) {
    throw new PlatformError('build-mismatch', 'Чтобы продолжить, закройте все окна игры и откройте её снова.');
  }
  const [controllerBuildId, activeBuildId] = await Promise.all([workerIdentity(controller), workerIdentity(active)]);
  if (navigator.serviceWorker.controller !== controller || registration.active !== active || controllerBuildId !== __PWA_BUILD_ID__ || activeBuildId !== __PWA_BUILD_ID__) {
    throw new PlatformError('build-mismatch', 'Доступна другая версия. Закройте все окна игры и откройте её снова: сохранение останется на устройстве.');
  }
  return { controllerBuildId, activeBuildId };
}
export interface PlatformHandle {
  registration: ServiceWorkerRegistration;
  proof: WorkerBuildProof;
  destroy(): void;
}
/** Native waiting only. No skipWaiting, claim, replacement of caches or save deletion. */
export async function preparePlatform(onWaiting: () => void, onControllerChange: () => void): Promise<PlatformHandle> {
  if (!('serviceWorker' in navigator) || !isSecureContext) throw new PlatformError('unavailable', 'Откройте игру в Safari по защищённой ссылке.');
  const expectedScope = new URL(base, location.href).href;
  const existing = await bounded(navigator.serviceWorker.getRegistration(expectedScope), 5000, 'Не удалось найти оболочку игры.');
  const registration = existing?.scope === expectedScope ? existing : await bounded(navigator.serviceWorker.register(base + 'sw.js', { scope: base, updateViaCache: 'none' }), 20000, 'Не удалось подготовить игру. Проверьте соединение и откройте её снова.');
  await bounded(navigator.serviceWorker.ready, 20000, 'Первая загрузка ещё не завершена. Откройте игру при доступном интернете.');
  if (!navigator.serviceWorker.controller) {
    const active = registration.active;
    if (!active || await workerIdentity(active) !== __PWA_BUILD_ID__) throw new PlatformError('build-mismatch', 'Закройте все окна игры и откройте её снова для завершения обновления.');
    const key = 'restore-game-initial-control';
    if (sessionStorage.getItem(key) === __PWA_BUILD_ID__) throw new PlatformError('worker', 'Safari ещё не передал управление оболочке игры. Закройте это окно и откройте игру снова.');
    sessionStorage.setItem(key, __PWA_BUILD_ID__);
    location.reload();
    return new Promise<PlatformHandle>(() => {});
  }
  sessionStorage.removeItem('restore-game-initial-control');
  const proof = await proveActiveBuild(registration);
  const observed = new Set<ServiceWorker>();
  const checkWaiting = () => { if (registration.waiting) onWaiting(); };
  const observe = () => {
    checkWaiting();
    const installing = registration.installing;
    if (installing && !observed.has(installing)) { observed.add(installing); installing.addEventListener('statechange', checkWaiting); }
  };
  registration.addEventListener('updatefound', observe);
  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
  observe();
  // An offline check failure is expected; the installed controlled shell remains usable.
  if (navigator.onLine) void registration.update().catch(() => {});
  return { registration, proof, destroy() {
    registration.removeEventListener('updatefound', observe);
    navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    for (const worker of observed) worker.removeEventListener('statechange', checkWaiting);
  } };
}
