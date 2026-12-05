import { PersistenceError, type FixtureStore } from './persistence.js';
import type { CommercePort, PurchaseRequest } from './commerce.js';

/** Qualification-only adapter. The fixture build also rejects commercial mode.
 * Keep this module out of a future commercial entry point and dependency graph. */
export function createMockCommerce(store: FixtureStore, mode: 'qualification' | 'commercial'): CommercePort {
  if (mode !== 'qualification') throw new PersistenceError('mock-disabled', 'Mock commerce cannot be created for a commercial application');
  return {
    kind: 'mock',
    purchase(request: PurchaseRequest) {
      return store.execute({ id: request.operationId, expectedRevision: request.expectedRevision, action: { type: 'mock-purchase', offerId: request.offerId } });
    }
  };
}
