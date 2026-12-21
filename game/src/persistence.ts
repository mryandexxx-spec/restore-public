import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { DEFAULT_CONTENT, validateContent, type Content } from './content.js';
import { BATTLE_RESUME_VERSION, initialBattle, restoreBattle } from './battle-resume.js';
import { toProgressView } from './progression.js';
import { DEMO_LEDGER, ProgressionError, applyAction, canonical, checkId, fail, initialSave, integer, migrateSave, record, timestamp, validateConfig, validateSave, type CommitResult, type LedgerConfig, type Operation, type Receipt, type SaveSnapshot } from './progression.js';

export { ProgressionError as PersistenceError } from './progression.js';
export type { CommitResult, Operation, Receipt, SaveSnapshot } from './progression.js';
export const DATABASE_NAME = 'restore-game';
export const DATABASE_VERSION = 2;
export interface BuildControl { activeBuildId: string }
/** Host obtains both identities by MessageChannel from the actual controller and registration.active.
 * It must also verify they are the same active worker. These fields are cooperating-client proof,
 * not a security token against a hostile script or an edited database. */
export interface WorkerBuildProof { controllerBuildId: string; activeBuildId: string }
export interface StoreOptions {
  buildId: string; workerProof: WorkerBuildProof; dbName?: string; content?: Content; config?: LedgerConfig; allowMockCommerce?: boolean;
  onBlocked?: () => void; onVersionChange?: (reason: 'versionchange' | 'terminated') => void;
}
interface GameDatabase extends DBSchema {
  state: { key: string; value: unknown };
  receipts: { key: string; value: Receipt };
  control: { key: string; value: BuildControl };
}
function wrapped(error: unknown): ProgressionError {
  if (error instanceof ProgressionError) return error;
  const name = error instanceof Error ? error.name : 'UnknownError';
  return new ProgressionError(name === 'VersionError' ? 'future-schema' : 'storage', 'Storage operation failed: ' + name, error);
}
export function validateBuildProof(buildId: string, proof: WorkerBuildProof): void {
  checkId(buildId);
  if (!record(proof) || proof.controllerBuildId !== buildId || proof.activeBuildId !== buildId) fail('stale-build', 'Wait for the matching active application worker before accessing progression');
}
function validateControl(value: unknown): asserts value is BuildControl {
  if (!record(value) || typeof value.activeBuildId !== 'string') fail('corrupt', 'Build ownership is missing');
  try { checkId(value.activeBuildId); } catch { fail('corrupt', 'Build ownership is malformed'); }
}
function writable(control: BuildControl, buildId: string): void {
  validateControl(control);
  if (control.activeBuildId !== buildId) fail('stale-build', 'A different application build owns this save; reopen the game');
}
function validateReceipt(receipt: unknown, operationId: string, save: SaveSnapshot): asserts receipt is Receipt {
  if (!record(receipt) || receipt.id !== operationId || typeof receipt.payload !== 'string' || typeof receipt.outcome !== 'string' || !integer(receipt.revision) || receipt.revision < 1 || receipt.revision > save.revision || !integer(receipt.committedAt) || receipt.committedAt > save.savedAt) fail('corrupt', 'Operation receipt is malformed');
}

/** Local-demo fault diagnosis, never a caller assertion or a commercial anti-cheat proof.
 * Future/unknown formats and any damage outside the temporary battle fail closed.
 * The original snapshot is archived in the SAME state/receipt transaction. */
function invalidBattleRecovery(raw: unknown, content: Content, config: LedgerConfig, now: number): {save:SaveSnapshot; receipt:Receipt; sessionId:string} | null {
  if (!config.attempts || !record(raw) || raw.schema !== 2 || raw.contentVersion !== content.configVersion || raw.configVersion !== config.version || !record(raw.session) || !record(raw.session.attempt)) return null;
  const resume = raw.session.attempt.resume;
  if (!record(resume) || resume.version !== BATTLE_RESUME_VERSION || resume.outcome !== null) return null;
  if(resume.edition!==undefined&&resume.edition!==3)return null;
  if(!record(raw.attemptLedger)||typeof raw.session.id!=='string')return null;
  const lock=raw.attemptLedger[raw.session.id];
  if(!record(lock)||lock.edition!==resume.edition)return null;
  let save: SaveSnapshot;
  try {
    if (canonical(resume).length > 131072) return null;
    save = structuredClone(raw) as unknown as SaveSnapshot;
    // Substitute solely for validation, never persist or play a reset attempt.
    save.session!.attempt!.resume = initialBattle(content, toProgressView(save), save.session!.encounterId);
    validateSave(save, content, config);
  } catch { return null; }
  try { restoreBattle(content, toProgressView(save), resume); return null; } catch { /* confirmed known-format battle damage */ }
  if (save.revision === Number.MAX_SAFE_INTEGER) return null;
  const sessionId = save.session!.id, reservation = save.attemptLedger![sessionId]!;
  if (reservation.status !== 'reserved') return null;
  save.balances[config.attempts.resourceId]! += reservation.cost;
  reservation.status = 'released'; reservation.spent = 0; reservation.fault = 'invalid-battle-checkpoint';
  save.session = null; save.revision++; save.savedAt = Math.max(save.savedAt, now);
  // No income/rewards during repair. Preserve earned recovery time below cap;
  // the next ordinary quote/action applies it under the usual monotone policy.
  if(save.balances[config.attempts.resourceId]===config.attempts.capacity)save.energyAt=Math.max(save.energyAt!,save.savedAt);
  validateSave(save, content, config);
  const receipt: Receipt = { id:'attempt-fault:' + raw.revision, payload:canonical({type:'invalid-battle-checkpoint',sessionId}), revision:save.revision, outcome:'attempt-reserve-released', committedAt:save.savedAt };
  return {save, receipt, sessionId};
}

export class GameStore {
  private closed = false;
  private recoveredAttemptId: string | null = null;
  private durability: 'strict' | 'default' = 'strict';
  constructor(private readonly db: IDBPDatabase<GameDatabase>, private readonly options: StoreOptions, private readonly content: Content, private readonly config: LedgerConfig) {}
  close(): void { this.closed = true; this.db.close(); }
  diagnostics() { return { dbName: this.db.name, dbVersion: this.db.version, buildId: this.options.buildId, closed: this.closed, durability: this.durability, recoveredAttemptId: this.recoveredAttemptId }; }
  private ensureOpen(): void { if (this.closed) fail('closed', 'Storage connection is closed; reopen the game'); }
  private transaction() {
    this.ensureOpen();
    try { return this.db.transaction(['state', 'receipts', 'control'], 'readwrite', { durability: 'strict' }); }
    catch (error) {
      if (!(error instanceof TypeError)) throw wrapped(error);
      this.durability = 'default';
      try { return this.db.transaction(['state', 'receipts', 'control'], 'readwrite'); } catch (fallbackError) { throw wrapped(fallbackError); }
    }
  }
  /** Existing reads do not adopt a build, grant rewards, clear a battle or advance offline time.
   * Root host explicitly finishes an interrupted session before restoring its world projection. */
  async load(now = Date.now()): Promise<SaveSnapshot> {
    timestamp(now);
    const tx = this.transaction();
    try {
      const stateStore = tx.objectStore('state'), controlStore = tx.objectStore('control');
      const raw = await stateStore.get('current'), control = await controlStore.get('current');
      if (control !== undefined) validateControl(control);
      let save: SaveSnapshot;
      if (raw === undefined) {
        if (control !== undefined || await tx.objectStore('receipts').count()) fail('corrupt', 'Save is missing while its journal or ownership exists');
        validateBuildProof(this.options.buildId, this.options.workerProof);
        save = initialSave(this.content, this.config, now);
        await stateStore.put(save, 'current');
        await controlStore.put({ activeBuildId: this.options.buildId }, 'current');
      } else {
        if (control === undefined && (!record(raw) || raw.schema !== 1)) fail('corrupt', 'Existing save has no build ownership');
        let migration;
        try { migration = migrateSave(raw, this.content, this.config); }
        catch (cause) {
          // A close, failed download, graphics loss, incompatible build or generic
          // storage error is NOT proof. Only this known-format durable snapshot
          // can be diagnosed, after validating every other owned/ledger field.
          const recovery = invalidBattleRecovery(raw, this.content, this.config, now);
          if (!recovery) throw cause;
          validateControl(control); writable(control, this.options.buildId);
          const receiptStore = tx.objectStore('receipts');
          if (await receiptStore.get(recovery.receipt.id) !== undefined) fail('corrupt', 'Attempt recovery identity already exists');
          await stateStore.put({ raw, reason: recovery.receipt.payload }, 'failed-' + recovery.receipt.id);
          await stateStore.put(recovery.save, 'current');
          await receiptStore.add(recovery.receipt, recovery.receipt.id);
          await tx.done;
          this.recoveredAttemptId = recovery.sessionId;
          return recovery.save;
        }
        save = migration.save;
        if (migration.migrated) {
          if (control !== undefined) writable(control, this.options.buildId);
          else validateBuildProof(this.options.buildId, this.options.workerProof);
          await stateStore.put(save, 'current');
          if (control === undefined) await controlStore.put({ activeBuildId: this.options.buildId }, 'current');
        }
      }
      await tx.done; return save;
    } catch (error) { try { tx.abort(); } catch {} await tx.done.catch(() => {}); throw wrapped(error); }
  }
  async execute(operation: Operation, now = Date.now()): Promise<CommitResult> {
    timestamp(now);
    if (!record(operation)) fail('invalid', 'Invalid operation envelope');
    checkId(operation.id);
    if (!integer(operation.expectedRevision)) fail('invalid', 'Invalid expected revision');
    const rawPayload=canonical(operation.action);
    // Combat snapshots can be large. Keep a cryptographic identity, not a second full copy in the journal.
    const compact=operation.action.type==='checkpoint-battle'||operation.action.type==='finish-encounter'&&operation.action.proof!==undefined;
    const payload=compact?'sha256:'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(rawPayload))),b=>b.toString(16).padStart(2,'0')).join(''):rawPayload;
    const tx=this.transaction();
    try {
      const stateStore = tx.objectStore('state'), receiptStore = tx.objectStore('receipts');
      const control = await tx.objectStore('control').get('current'); validateControl(control); writable(control, this.options.buildId);
      const current = await stateStore.get('current'); validateSave(current, this.content, this.config);
      const previous = await receiptStore.get(operation.id);
      if (previous !== undefined) {
        validateReceipt(previous, operation.id, current);
        if (previous.payload !== payload) fail('mismatch', 'Operation ID already has a different payload');
        await tx.done; return { save: current, receipt: previous, duplicate: true };
      }
      if (current.revision !== operation.expectedRevision) fail('conflict', 'Progress changed in another window; reload the latest revision');
      if (current.revision === Number.MAX_SAFE_INTEGER) fail('invalid', 'Save revision overflow');
      const { save, outcome } = applyAction(current, operation.action, this.content, this.config, this.options.allowMockCommerce === true,now);
      save.revision += 1; save.savedAt = Math.max(current.savedAt, now); validateSave(save, this.content, this.config);
      const receipt: Receipt = { id: operation.id, payload, revision: save.revision, outcome, committedAt: save.savedAt };
      await stateStore.put(save, 'current'); await receiptStore.add(receipt, operation.id);
      await tx.done;
      return { save, receipt, duplicate: false };
    } catch (error) { try { tx.abort(); } catch {} await tx.done.catch(() => {}); throw wrapped(error); }
  }
  async readControl(): Promise<BuildControl> {
    this.ensureOpen();
    try { const control = await this.db.get('control', 'current'); validateControl(control); return control; }
    catch (error) { throw wrapped(error); }
  }
  /** Natural or cooperatively activated workers; never an unverified waiting candidate.
   * Caller first reads control, THEN obtains fresh matching worker identities, THEN calls this CAS.
   * A delayed proof cannot overwrite ownership changed after that read. Save and journal stay intact. */
  async adoptActivatedBuild(expectedActiveBuildId: string, proof: WorkerBuildProof): Promise<BuildControl> {
    checkId(expectedActiveBuildId); validateBuildProof(this.options.buildId, proof);
    const tx = this.transaction();
    try {
      const store = tx.objectStore('control'), control = await store.get('current'); validateControl(control);
      if (control.activeBuildId !== expectedActiveBuildId) fail('stale-build', 'Build ownership changed during worker verification');
      control.activeBuildId = this.options.buildId;
      await store.put(control, 'current'); await tx.done; return control;
    } catch (error) { try { tx.abort(); } catch {} await tx.done.catch(() => {}); throw wrapped(error); }
  }
}
export async function openPersistence(options: StoreOptions): Promise<GameStore> {
  validateBuildProof(options.buildId, options.workerProof);
  const content = structuredClone(options.content ?? DEFAULT_CONTENT), config = structuredClone(options.config ?? DEMO_LEDGER);
  validateContent(content); validateConfig(config, content);
  let connection: IDBPDatabase<GameDatabase> | undefined, store: GameStore | undefined;
  try {
    connection = await openDB<GameDatabase>(options.dbName ?? DATABASE_NAME, DATABASE_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('state')) db.createObjectStore('state');
        if (!db.objectStoreNames.contains('receipts')) db.createObjectStore('receipts');
        if (!db.objectStoreNames.contains('control')) db.createObjectStore('control');
      },
      blocked() { options.onBlocked?.(); },
      blocking() { if (store) store.close(); else connection?.close(); options.onVersionChange?.('versionchange'); },
      terminated() { if (store) store.close(); options.onVersionChange?.('terminated'); }
    });
    store = new GameStore(connection, { ...options, workerProof: { ...options.workerProof } }, content, config); return store;
  } catch (error) { connection?.close(); throw wrapped(error); }
}
