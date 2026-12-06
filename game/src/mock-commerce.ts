import type { CommercePort } from './commerce.js';
import type { GameStore } from './persistence.js';
import { ProgressionError } from './progression.js';

/** Demo-only adapter; the store independently requires allowMockCommerce:true. */
export function createMockCommerce(store: Pick<GameStore, 'execute'>, mode: 'demo' | 'commercial'): CommercePort {
  if (mode !== 'demo') throw new ProgressionError('mock-disabled', 'Mock commerce cannot run in commercial mode');
  return { kind: 'mock', purchase(request) {
    return store.execute({ id: request.operationId, expectedRevision: request.expectedRevision, action: { type: 'mock-purchase', offerId: request.offerId } });
  } };
}
