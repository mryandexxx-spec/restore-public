import type { CommitResult } from './persistence.js';

/** The UI depends on this boundary, never on a payment SDK.
 * A production adapter must validate server/store receipts and reconcile refunds.
 * A local mock result cannot serve as a commercial payment receipt. */
export interface PurchaseRequest { operationId: string; expectedRevision: number; offerId: string }
export interface CommercePort {
  readonly kind: 'mock' | 'production';
  purchase(request: PurchaseRequest): Promise<CommitResult>;
}
