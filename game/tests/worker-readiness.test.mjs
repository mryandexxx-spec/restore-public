import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { waitForActivated, WorkerReadinessError } from '../test-build/worker-readiness.js';

// Node-only lifecycle fixtures. Real installation and control remain covered by pwa-smoke.mjs.
class Worker extends EventTarget {
  constructor(state) { super(); this.state = state; }
  transition(state) { this.state = state; this.dispatchEvent(new Event('statechange')); }
}

class Registration extends EventTarget {
  constructor(workers = {}) {
    super();
    this.installing = null; this.waiting = null; this.active = null;
    Object.assign(this, workers);
  }
  updateFound() { this.dispatchEvent(new Event('updatefound')); }
}

function clock(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const schedule = globalThis.setTimeout, callbacks = [];
  t.mock.method(globalThis, 'setTimeout', (callback, delay, ...args) => {
    const tracked = t.mock.fn(callback); callbacks.push(tracked);
    return schedule(tracked, delay, ...args);
  });
  const calls = () => callbacks.reduce((total, callback) => total + callback.mock.callCount(), 0);
  return {
    tick: ms => t.mock.timers.tick(ms),
    assertCleared() {
      const before = calls(); t.mock.timers.runAll();
      assert.equal(calls(), before, 'a settled wait must not leave a timeout callback scheduled');
    }
  };
}

function observe(promise) {
  const result = { status: 'pending' };
  result.done = promise.then(
    value => { result.status = 'fulfilled'; result.value = value; },
    error => { result.status = 'rejected'; result.error = error; }
  );
  return result;
}

async function assertPending(result) {
  await Promise.resolve();
  assert.equal(result.status, 'pending');
}

function assertFailure(result, reason, phase) {
  assert.equal(result.status, 'rejected');
  assert.ok(result.error instanceof WorkerReadinessError);
  assert.equal(result.error.reason, reason); assert.equal(result.error.phase, phase);
}

function assertClean(registration, ...workers) {
  assert.equal(getEventListeners(registration, 'updatefound').length, 0, 'registration listener removed');
  for (const worker of workers) {
    assert.equal(getEventListeners(worker, 'statechange').length, 0, 'worker listener removed');
  }
}

test('activated installed worker is ready immediately even while updates are installing or waiting', async t => {
  const timer = clock(t), active = new Worker('activated');
  const installing = new Worker('installing'), waiting = new Worker('installed');
  const registration = new Registration({ active, installing, waiting });

  assert.equal(await waitForActivated(registration), active);
  assertClean(registration, active, installing, waiting); timer.assertCleared();
});

test('first installation can exceed twenty seconds and resolves only after activation completes', async t => {
  const timer = clock(t), worker = new Worker('installing');
  const registration = new Registration({ installing: worker }), phases = [];
  const result = observe(waitForActivated(registration, { onPhase: phase => phases.push(phase) }));

  timer.tick(25_000); await assertPending(result);
  assert.equal(phases.at(-1), 'installing');
  registration.installing = null; registration.waiting = worker; worker.transition('installed');
  await assertPending(result);
  registration.waiting = null; registration.active = worker; worker.transition('activating');
  await assertPending(result); assert.equal(phases.at(-1), 'activating');
  worker.transition('activated'); await result.done;

  assert.equal(result.status, 'fulfilled'); assert.equal(result.value, worker);
  assertClean(registration, worker); timer.assertCleared();
});

test('an already activating worker is observed until it reaches activated', async t => {
  const timer = clock(t), worker = new Worker('activating');
  const registration = new Registration({ active: worker }), phases = [];
  const result = observe(waitForActivated(registration, { onPhase: phase => phases.push(phase) }));

  await assertPending(result); assert.equal(phases.at(-1), 'activating');
  worker.transition('activated'); await result.done;

  assert.equal(result.status, 'fulfilled'); assert.equal(result.value, worker);
  assertClean(registration, worker); timer.assertCleared();
});

test('a worker already waiting at subscription is followed through native activation', async t => {
  const timer = clock(t), worker = new Worker('installed');
  const registration = new Registration({ waiting: worker });
  const result = observe(waitForActivated(registration));

  await assertPending(result);
  registration.waiting = null; registration.active = worker; worker.transition('activating');
  await assertPending(result);
  worker.transition('activated'); await result.done;

  assert.equal(result.status, 'fulfilled'); assert.equal(result.value, worker);
  assertClean(registration, worker); timer.assertCleared();
});

test('a failed installation rejects promptly and removes its listeners and timeout', async t => {
  const timer = clock(t), worker = new Worker('installing');
  const registration = new Registration({ installing: worker });
  const result = observe(waitForActivated(registration));

  registration.installing = null; worker.transition('redundant'); await result.done;

  assertFailure(result, 'failed', 'installing');
  assertClean(registration, worker); timer.assertCleared();
});

test('a redundant activating worker reports an activation failure', async t => {
  const timer = clock(t), worker = new Worker('activating');
  const registration = new Registration({ active: worker });
  const result = observe(waitForActivated(registration));

  registration.active = null; worker.transition('redundant'); await result.done;

  assertFailure(result, 'failed', 'activating');
  assertClean(registration, worker); timer.assertCleared();
});

test('a redundant superseded candidate does not defeat a viable replacement', async t => {
  const timer = clock(t), previous = new Worker('installing'), replacement = new Worker('installing');
  const registration = new Registration({ installing: previous });
  const result = observe(waitForActivated(registration));

  registration.installing = replacement; registration.updateFound();
  previous.transition('redundant'); await assertPending(result);
  registration.installing = null; registration.active = replacement; replacement.transition('activating');
  await assertPending(result);
  replacement.transition('activated'); await result.done;

  assert.equal(result.status, 'fulfilled'); assert.equal(result.value, replacement);
  assertClean(registration, previous, replacement); timer.assertCleared();
});

test('updatefound attaches the new candidate when the registration initially has no workers', async t => {
  const timer = clock(t), registration = new Registration(), worker = new Worker('installing');
  const result = observe(waitForActivated(registration));

  await assertPending(result);
  registration.installing = worker; registration.updateFound();
  registration.installing = null; registration.active = worker; worker.transition('activating');
  await assertPending(result);
  worker.transition('activated'); await result.done;

  assert.equal(result.status, 'fulfilled'); assert.equal(result.value, worker);
  assertClean(registration, worker); timer.assertCleared();
});

test('readiness is checked after subscribing so activation during subscription is not missed', async t => {
  const timer = clock(t), worker = new Worker('activating');
  const registration = new Registration({ active: worker });
  const add = registration.addEventListener.bind(registration);
  t.mock.method(registration, 'addEventListener', (type, listener, options) => {
    add(type, listener, options);
    if (type === 'updatefound') worker.state = 'activated';
  });

  assert.equal(await waitForActivated(registration), worker);
  assertClean(registration, worker); timer.assertCleared();
});

test('the default preparation deadline is 120 seconds and preserves the installation phase', async t => {
  const timer = clock(t), worker = new Worker('installing');
  const registration = new Registration({ installing: worker });
  const result = observe(waitForActivated(registration));

  timer.tick(119_999); await assertPending(result);
  timer.tick(1); await result.done;

  assertFailure(result, 'timeout', 'installing');
  assertClean(registration, worker); timer.assertCleared();
});

test('a configured deadline reports activation timeout and releases every listener', async t => {
  const timer = clock(t), worker = new Worker('activating');
  const registration = new Registration({ active: worker });
  const result = observe(waitForActivated(registration, { timeoutMs: 2_000 }));

  timer.tick(1_999); await assertPending(result);
  timer.tick(1); await result.done;

  assertFailure(result, 'timeout', 'activating');
  assertClean(registration, worker); timer.assertCleared();
});

test('the deadline rechecks the worker before rejecting if its activation event was delayed', async t => {
  const timer = clock(t), worker = new Worker('activating');
  const registration = new Registration({ active: worker });
  const result = observe(waitForActivated(registration, { timeoutMs: 2_000 }));

  timer.tick(1_999); await assertPending(result);
  // Model foreground resumption: state has changed, but statechange has not reached the page.
  worker.state = 'activated'; timer.tick(1); await result.done;

  assert.equal(result.status, 'fulfilled'); assert.equal(result.value, worker);
  assertClean(registration, worker); timer.assertCleared();
});
