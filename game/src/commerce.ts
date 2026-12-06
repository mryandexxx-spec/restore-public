import type { CommitResult } from './progression.js';
export interface PurchaseRequest { operationId: string; expectedRevision: number; offerId: string }
/** Future platform adapters must reconcile validated receipts before granting entitlements. */
export interface CommercePort { readonly kind: 'mock' | 'production'; purchase(request: PurchaseRequest): Promise<CommitResult> }

/** Commercial entry contract has no dependency on the demo grant implementation. */
export function createCommercialCommerce(): CommercePort {
  return { kind: 'production', async purchase() { throw new Error('Commercial commerce is not connected in this foundation'); } };
}
