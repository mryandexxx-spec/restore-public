export type WorkerPreparationPhase = 'installing' | 'activating';

export class WorkerReadinessError extends Error {
  constructor(public readonly reason: 'failed' | 'timeout', public readonly phase: WorkerPreparationPhase) {
    super(`Worker preparation ${reason} during ${phase}`);
    this.name = 'WorkerReadinessError';
  }
}

/** Wait for this registration, including activation; container.ready can resolve earlier. */
export function waitForActivated(registration: ServiceWorkerRegistration, options: {
  timeoutMs?: number;
  onPhase?: (phase: WorkerPreparationPhase) => void;
} = {}): Promise<ServiceWorker> {
  return new Promise((resolve, reject) => {
    const observed = new Set<ServiceWorker>();
    let settled = false, phase: WorkerPreparationPhase = 'installing';
    let reportedPhase: WorkerPreparationPhase | undefined;
    const cleanup = () => {
      clearTimeout(timer);
      registration.removeEventListener('updatefound', inspect);
      for (const worker of observed) worker.removeEventListener('statechange', inspect);
    };
    const fail = (reason: 'failed' | 'timeout') => {
      settled = true; cleanup(); reject(new WorkerReadinessError(reason, phase));
    };
    function inspect(): void {
      if (settled) return;
      const candidates = [registration.active, registration.installing, registration.waiting];
      for (const worker of candidates) {
        if (worker && !observed.has(worker)) {
          observed.add(worker);
          worker.addEventListener('statechange', inspect);
        }
      }
      const active = registration.active;
      // An installed game remains usable while a different worker installs or waits.
      if (active?.state === 'activated') {
        settled = true; cleanup(); resolve(active); return;
      }
      const pending = candidates.some(worker => worker && worker.state !== 'redundant');
      if (!pending && [...observed].some(worker => worker.state === 'redundant')) {
        fail('failed'); return;
      }
      if (pending) phase = active?.state === 'activating' ? 'activating' : 'installing';
      if (phase !== reportedPhase) {
        reportedPhase = phase;
        options.onPhase?.(phase);
      }
    }
    const timer = setTimeout(() => {
      // A suspended page can receive this timer after activation but before statechange.
      inspect();
      if (!settled) fail('timeout');
    }, options.timeoutMs ?? 120000);
    registration.addEventListener('updatefound', inspect);
    inspect();
  });
}
