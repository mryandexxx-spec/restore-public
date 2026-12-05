import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { DEFAULT_CONTENT, canStand, createState, type Content, type GameState, type Vec2 } from './core.js';

export const DATABASE_NAME = 'restore-qualification';
export const DATABASE_VERSION = 2;
export const SAVE_SCHEMA = 2;
export type PersistenceErrorCode = 'invalid' | 'corrupt' | 'future-schema' | 'content-mismatch' | 'conflict' | 'mismatch' | 'balance' | 'reservation' | 'closed' | 'storage' | 'update-pending' | 'stale-build' | 'mock-disabled';
export class PersistenceError extends Error {
  constructor(public readonly code: PersistenceErrorCode, message: string, cause?: unknown) {
    super(message, { cause }); this.name = 'PersistenceError';
  }
}
export interface Checkpoint { point: Vec2; activeHeroId: string; heroWeapons: Record<string, string> }
export interface Settings { fps: 30 | 60; sound: boolean }
export interface Reservation { resourceId: string; amount: number; status: 'reserved' | 'committed' | 'refunded' }
export interface SaveSnapshot {
  schema: 2; configId: string; revision: number; generation: number; savedAt: number;
  checkpoint: Checkpoint; restoredIds: string[]; rewardedIds: string[]; rewardCount: number;
  settings: Settings; balances: Record<string, number>; reservations: Record<string, Reservation>;
}
export interface LedgerConfig {
  id: string;
  resources: { id: string; initialAmount: number }[];
  firstClear: { resourceId: string; amount: number };
  mockOffers: { id: string; resourceId: string; amount: number }[];
}
export const FIXTURE_LEDGER: LedgerConfig = {
  id: 'fixture-v1',
  resources: [{ id: 'test-credits', initialAmount: 20 }],
  firstClear: { resourceId: 'test-credits', amount: 5 },
  mockOffers: [{ id: 'test-supply', resourceId: 'test-credits', amount: 7 }]
};
export type SaveAction =
  | { type: 'checkpoint'; checkpoint: Checkpoint }
  | { type: 'victory'; encounterId: string; checkpoint: Checkpoint }
  | { type: 'settings'; settings: Settings }
  | { type: 'reserve'; reservationId: string; resourceId: string; amount: number }
  | { type: 'settle'; reservationId: string; outcome: 'commit' | 'refund' }
  | { type: 'mock-purchase'; offerId: string }
  | { type: 'reset' };
export interface Operation { id: string; expectedRevision: number; action: SaveAction }
export interface Receipt { id: string; payload: string; revision: number; generation: number; outcome: string; committedAt: number }
export interface CommitResult { save: SaveSnapshot; receipt: Receipt; duplicate: boolean }
export interface UpdateBarrier {
  token: string; fromBuildId: string; toBuildId: string; phase: 'preparing' | 'activating';
}
export interface UpdateControl { activeBuildId: string; barrier: UpdateBarrier | null }
export interface StoreOptions {
  buildId: string; dbName?: string; content?: Content; config?: LedgerConfig; allowMockCommerce?: boolean;
  onBlocked?: () => void; onVersionChange?: (reason: 'versionchange' | 'terminated') => void;
}
interface FixtureDatabase extends DBSchema {
  state: { key: string; value: unknown };
  receipts: { key: string; value: Receipt };
  control: { key: string; value: UpdateControl };
}
type ObjectData = Record<string, unknown>;
const own = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const record = (value: unknown): value is ObjectData => value !== null && typeof value === 'object' && !Array.isArray(value);
const idOK = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9:_.\/-]{0,159}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
function fail(code: PersistenceErrorCode, message: string): never { throw new PersistenceError(code, message); }
function checkId(value: unknown): asserts value is string { if (!idOK(value)) fail('invalid', 'Invalid stable ID'); }
function timestamp(now: number): number { if (!integer(now)) fail('invalid', 'Invalid wall-clock timestamp'); return now; }
function wrap(error: unknown): PersistenceError {
  if (error instanceof PersistenceError) return error;
  const name = error instanceof Error ? error.name : 'UnknownError';
  return new PersistenceError(name === 'VersionError' ? 'future-schema' : 'storage', 'Storage operation failed: ' + name, error);
}
function canonical(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)!;
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (record(value)) return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return fail('invalid', 'Operation payload must contain finite JSON values');
}
function validateConfig(config: LedgerConfig): void {
  checkId(config.id);
  if (!Array.isArray(config.resources) || !config.resources.length) fail('invalid', 'Resource definitions required');
  const ids = new Set<string>();
  for (const resource of config.resources) {
    checkId(resource.id);
    if (ids.has(resource.id) || !integer(resource.initialAmount)) fail('invalid', 'Invalid resource definition');
    ids.add(resource.id);
  }
  if (!ids.has(config.firstClear.resourceId) || !integer(config.firstClear.amount)) fail('invalid', 'Invalid reward definition');
  const offers = new Set<string>();
  for (const offer of config.mockOffers) {
    checkId(offer.id);
    if (offers.has(offer.id) || !ids.has(offer.resourceId) || !integer(offer.amount) || offer.amount === 0) fail('invalid', 'Invalid mock offer');
    offers.add(offer.id);
  }
}
function validateCheckpoint(value: unknown, content: Content): asserts value is Checkpoint {
  if (!record(value) || !record(value.point) || typeof value.point.x !== 'number' || typeof value.point.y !== 'number' ||
      !Number.isFinite(value.point.x) || !Number.isFinite(value.point.y) || !record(value.heroWeapons)) fail('corrupt', 'Malformed checkpoint');
  if (!content.heroes.some(hero => hero.id === value.activeHeroId)) fail('content-mismatch', 'Saved active hero is unavailable');
  if (!canStand({ x: value.point.x, y: value.point.y }, 18, content.world.walls, content.world.bounds)) fail('content-mismatch', 'Saved world point is unavailable');
  for (const [heroId, weaponId] of Object.entries(value.heroWeapons)) {
    if (!content.heroes.some(hero => hero.id === heroId) || !content.weapons.some(weapon => weapon.id === weaponId)) fail('content-mismatch', 'Saved equipment ID is unavailable');
  }
  if (!own(value.heroWeapons, value.activeHeroId as string)) fail('corrupt', 'Active hero equipment is missing');
}
function validateIds(value: unknown, content: Content): asserts value is string[] {
  if (!Array.isArray(value) || value.some(id => typeof id !== 'string') || new Set(value).size !== value.length) fail('corrupt', 'Malformed progression IDs');
  if (value.some(id => !content.encounters.some(encounter => encounter.id === id))) fail('content-mismatch', 'Saved encounter ID is unavailable');
}
function validateSettings(value: unknown): asserts value is Settings {
  if (!record(value) || (value.fps !== 30 && value.fps !== 60) || typeof value.sound !== 'boolean') fail('corrupt', 'Malformed settings');
}
function validateSave(value: unknown, content: Content, config: LedgerConfig): asserts value is SaveSnapshot {
  if (!record(value)) fail('corrupt', 'Save record is missing or malformed');
  if (integer(value.schema) && value.schema > SAVE_SCHEMA) fail('future-schema', 'Save was written by a newer application');
  if (value.schema !== SAVE_SCHEMA) fail('corrupt', 'Unsupported save schema');
  if (value.configId !== config.id) fail('content-mismatch', 'Save requires a different configuration');
  if (!integer(value.revision) || !integer(value.generation) || !integer(value.savedAt) || !integer(value.rewardCount)) fail('corrupt', 'Invalid save counters');
  validateCheckpoint(value.checkpoint, content); validateSettings(value.settings);
  validateIds(value.restoredIds, content); validateIds(value.rewardedIds, content);
  const restored = value.restoredIds, rewarded = value.rewardedIds;
  if (value.rewardCount !== rewarded.length || restored.length !== rewarded.length ||
      restored.some(id => !rewarded.includes(id))) fail('corrupt', 'Progress and reward counters disagree');
  if (!record(value.balances) || !record(value.reservations)) fail('corrupt', 'Ledger is missing');
  const resources = config.resources.map(resource => resource.id), balances = value.balances;
  if (Object.keys(balances).length !== resources.length || resources.some(id => !integer(balances[id]))) fail('corrupt', 'Invalid resource balances');
  for (const [id, reservation] of Object.entries(value.reservations)) {
    if (!idOK(id) || !record(reservation) || typeof reservation.resourceId !== 'string' || !resources.includes(reservation.resourceId) ||
        !integer(reservation.amount) || reservation.amount === 0 || !['reserved', 'committed', 'refunded'].includes(String(reservation.status))) fail('corrupt', 'Invalid reservation');
  }
}
function validateControl(value: unknown): asserts value is UpdateControl {
  if (!record(value) || !idOK(value.activeBuildId)) fail('corrupt', 'Update control is missing or malformed');
  if (value.barrier === null) return;
  const gate = value.barrier;
  if (!record(gate) || !idOK(gate.token) || !idOK(gate.fromBuildId) || !idOK(gate.toBuildId) ||
      gate.fromBuildId !== value.activeBuildId || gate.fromBuildId === gate.toBuildId ||
      (gate.phase !== 'preparing' && gate.phase !== 'activating')) fail('corrupt', 'Update barrier is malformed');
}
function writable(control: UpdateControl, buildId: string): void {
  validateControl(control);
  if (control.activeBuildId !== buildId) fail('stale-build', 'A different application build owns this save; reload');
  if (control.barrier) fail('update-pending', 'An application update has paused writes');
}
function initialSave(content: Content, config: LedgerConfig, now: number): SaveSnapshot {
  return {
    schema: 2, configId: config.id, revision: 0, generation: 0, savedAt: now,
    checkpoint: checkpointFromState(createState(content)), restoredIds: [], rewardedIds: [], rewardCount: 0,
    settings: { fps: 60, sound: true },
    balances: Object.fromEntries(config.resources.map(resource => [resource.id, resource.initialAmount])),
    reservations: {}
  };
}
function migrate(value: unknown, content: Content, config: LedgerConfig): SaveSnapshot {
  if (!record(value) || value.schema !== 1) { validateSave(value, content, config); return value; }
  // Schema 1 is a documented synthetic predecessor used to qualify migration.
  // The earlier in-memory application never wrote this database.
  if (!integer(value.balance) || config.resources.length !== 1 || !integer(value.revision) || value.revision === Number.MAX_SAFE_INTEGER) fail('corrupt', 'Invalid legacy ledger');
  const migrated: unknown = {
    schema: 2, configId: value.configId, revision: value.revision + 1, generation: 0, savedAt: value.savedAt,
    checkpoint: value.checkpoint, restoredIds: value.restoredIds, rewardedIds: value.rewardedIds,
    rewardCount: Array.isArray(value.rewardedIds) ? value.rewardedIds.length : -1,
    settings: value.settings ?? { fps: 60, sound: true },
    balances: { [config.resources[0]!.id]: value.balance }, reservations: {}
  };
  validateSave(migrated, content, config); return migrated;
}
export function checkpointFromState(state: GameState): Checkpoint {
  const point = state.phase === 'arena' || state.phase === 'result' ? state.returnPoint : state.player;
  if (!point) fail('invalid', 'Arena checkpoint needs its world return point');
  const checkpoint = { point: { x: point.x, y: point.y }, activeHeroId: state.activeHeroId, heroWeapons: { ...state.heroWeapons } };
  validateCheckpoint(checkpoint, state.content); return checkpoint;
}
export function applySaveProgress(state: GameState, save: SaveSnapshot): void {
  state.restoredIds = [...save.restoredIds]; state.rewardedIds = [...save.rewardedIds]; state.rewardCount = save.rewardCount;
}
export function stateFromSave(save: SaveSnapshot, content: Content = DEFAULT_CONTENT): GameState {
  validateCheckpoint(save.checkpoint, content);
  const state = createState(content);
  Object.assign(state.heroWeapons, save.checkpoint.heroWeapons);
  const hero = content.heroes.find(item => item.id === save.checkpoint.activeHeroId)!;
  state.activeHeroId = hero.id; state.selectedWeaponId = state.heroWeapons[hero.id]!;
  Object.assign(state.player, save.checkpoint.point, { heroId: hero.id, weaponId: state.selectedWeaponId, hp: hero.maxHp, maxHp: hero.maxHp });
  applySaveProgress(state, save);
  state.message = 'Сохранение загружено. Незавершённый бой не продолжается в фоне.';
  return state;
}
export function elapsedSince(savedAt: number, now = Date.now(), maxMs = 86_400_000) {
  timestamp(savedAt); timestamp(now);
  if (!integer(maxMs)) fail('invalid', 'Invalid elapsed-time bound');
  const rawMs = now - savedAt;
  return { rawMs, elapsedMs: Math.max(0, Math.min(maxMs, rawMs)), reason: rawMs < 0 ? 'clock-backward' as const : rawMs > maxMs ? 'clamped' as const : 'normal' as const };
}
function credit(save: SaveSnapshot, resourceId: string, amount: number): void {
  const next = save.balances[resourceId] + amount;
  if (!integer(next)) fail('balance', 'Resource arithmetic overflow');
  save.balances[resourceId] = next;
}
function applyAction(save: SaveSnapshot, action: SaveAction, content: Content, config: LedgerConfig, mockAllowed: boolean): string {
  if (!record(action) || typeof action.type !== 'string') fail('invalid', 'Unknown operation');
  switch (action.type) {
    case 'checkpoint':
      validateCheckpoint(action.checkpoint, content); save.checkpoint = structuredClone(action.checkpoint); return 'checkpoint';
    case 'victory': {
      checkId(action.encounterId);
      if (!content.encounters.some(encounter => encounter.id === action.encounterId)) fail('content-mismatch', 'Unknown victory encounter');
      validateCheckpoint(action.checkpoint, content); save.checkpoint = structuredClone(action.checkpoint);
      if (save.rewardedIds.includes(action.encounterId)) return 'already-claimed';
      credit(save, config.firstClear.resourceId, config.firstClear.amount);
      save.restoredIds.push(action.encounterId); save.rewardedIds.push(action.encounterId); save.rewardCount = save.rewardedIds.length;
      return 'first-clear';
    }
    case 'settings':
      validateSettings(action.settings); save.settings = structuredClone(action.settings); return 'settings';
    case 'reserve': {
      checkId(action.reservationId); checkId(action.resourceId);
      if (!own(save.balances, action.resourceId) || !integer(action.amount) || action.amount === 0) fail('invalid', 'Invalid reservation amount or resource');
      const previous = own(save.reservations, action.reservationId) ? save.reservations[action.reservationId] : undefined;
      if (previous) {
        if (previous.resourceId !== action.resourceId || previous.amount !== action.amount) fail('mismatch', 'Reservation ID already has a different payload');
        return 'reservation-' + previous.status;
      }
      if (save.balances[action.resourceId] < action.amount) fail('balance', 'Insufficient available balance');
      save.balances[action.resourceId] -= action.amount;
      save.reservations[action.reservationId] = { resourceId: action.resourceId, amount: action.amount, status: 'reserved' };
      return 'reservation-reserved';
    }
    case 'settle': {
      checkId(action.reservationId);
      if (action.outcome !== 'commit' && action.outcome !== 'refund') fail('invalid', 'Invalid settlement');
      const previous = own(save.reservations, action.reservationId) ? save.reservations[action.reservationId] : undefined;
      if (!previous) fail('reservation', 'Reservation not found');
      const target = action.outcome === 'commit' ? 'committed' : 'refunded';
      if (previous.status === target) return 'reservation-' + target;
      if (previous.status !== 'reserved') fail('reservation', 'Reservation already has the opposite final outcome');
      if (target === 'refunded') credit(save, previous.resourceId, previous.amount);
      previous.status = target; return 'reservation-' + target;
    }
    case 'mock-purchase': {
      if (!mockAllowed) fail('mock-disabled', 'Mock commerce is disabled in this application');
      const offer = config.mockOffers.find(item => item.id === action.offerId);
      if (!offer) fail('invalid', 'Unknown mock offer');
      credit(save, offer.resourceId, offer.amount); return 'mock-granted';
    }
    case 'reset': {
      const replacement = initialSave(content, config, save.savedAt);
      if (save.generation === Number.MAX_SAFE_INTEGER) fail('invalid', 'Save generation overflow');
      replacement.revision = save.revision; replacement.generation = save.generation + 1;
      Object.assign(save, replacement); return 'reset';
    }
    default: return fail('invalid', 'Unknown operation');
  }
}

export class FixtureStore {
  private closed = false;
  private durability: 'strict' | 'default' = 'strict';
  constructor(private readonly db: IDBPDatabase<FixtureDatabase>, private readonly options: StoreOptions, private readonly content: Content, private readonly config: LedgerConfig) {}
  close(): void { this.closed = true; this.db.close(); }
  diagnostics() { return { dbName: this.db.name, dbVersion: this.db.version, buildId: this.options.buildId, closed: this.closed, durability: this.durability }; }
  private ensureOpen(): void { if (this.closed) fail('closed', 'Storage connection is closed; reload'); }
  private transaction() {
    this.ensureOpen();
    try { return this.db.transaction(['state', 'receipts', 'control'], 'readwrite', { durability: 'strict' }); }
    catch (error) {
      if (!(error instanceof TypeError)) throw error;
      this.durability = 'default';
      return this.db.transaction(['state', 'receipts', 'control'], 'readwrite');
    }
  }
  async load(now = Date.now()): Promise<SaveSnapshot> {
    timestamp(now); this.ensureOpen();
    const tx = this.transaction();
    try {
      const stateStore = tx.objectStore('state'), controlStore = tx.objectStore('control');
      const raw = await stateStore.get('current'), control = await controlStore.get('current');
      if (control !== undefined) validateControl(control);
      let save: SaveSnapshot;
      if (raw === undefined) {
        if (control !== undefined || await tx.objectStore('receipts').count()) fail('corrupt', 'Save is missing while its journal exists');
        save = initialSave(this.content, this.config, now);
        await stateStore.put(save, 'current');
      } else {
        if (control === undefined && (!record(raw) || raw.schema !== 1)) fail('corrupt', 'Existing save has no update control');
        save = migrate(raw, this.content, this.config);
        if (record(raw) && raw.schema === 1) {
          if (control !== undefined) writable(control, this.options.buildId);
          await stateStore.put(save, 'current');
        }
      }
      if (control === undefined) await controlStore.put({ activeBuildId: this.options.buildId, barrier: null }, 'current');
      await tx.done; return save;
    } catch (error) { try { tx.abort(); } catch {} await tx.done.catch(() => {}); throw wrap(error); }
  }
  async execute(operation: Operation, now = Date.now()): Promise<CommitResult> {
    timestamp(now);
    if (!record(operation)) fail('invalid', 'Invalid operation envelope');
    checkId(operation.id);
    if (!integer(operation.expectedRevision)) fail('invalid', 'Invalid expected revision');
    const payload = canonical(operation.action);
    const tx = this.transaction();
    try {
      const stateStore = tx.objectStore('state'), receiptStore = tx.objectStore('receipts');
      const control = await tx.objectStore('control').get('current'); validateControl(control); writable(control, this.options.buildId);
      const save = await stateStore.get('current'); validateSave(save, this.content, this.config);
      const previous = await receiptStore.get(operation.id);
      if (previous) {
        if (previous.id !== operation.id || typeof previous.payload !== 'string' || typeof previous.outcome !== 'string' ||
            !integer(previous.revision) || previous.revision === 0 || previous.revision > save.revision ||
            !integer(previous.generation) || previous.generation > save.generation || !integer(previous.committedAt) || previous.committedAt > save.savedAt) fail('corrupt', 'Operation receipt is malformed');
        if (previous.payload !== payload) fail('mismatch', 'Operation ID already has a different payload');
        await tx.done; return { save, receipt: previous, duplicate: true };
      }
      if (save.revision !== operation.expectedRevision) fail('conflict', 'Save changed in another context; reload its latest revision');
      if (save.revision === Number.MAX_SAFE_INTEGER) fail('invalid', 'Save revision overflow');
      const outcome = applyAction(save, operation.action, this.content, this.config, this.options.allowMockCommerce === true);
      save.revision += 1; save.savedAt = Math.max(save.savedAt, now);
      validateSave(save, this.content, this.config);
      const receipt: Receipt = { id: operation.id, payload, revision: save.revision, generation: save.generation, outcome, committedAt: save.savedAt };
      await stateStore.put(save, 'current');
      await receiptStore.add(receipt, operation.id);
      await tx.done;
      return { save, receipt, duplicate: false };
    } catch (error) { try { tx.abort(); } catch {} await tx.done.catch(() => {}); throw wrap(error); }
  }
  async readControl(): Promise<UpdateControl> {
    this.ensureOpen();
    try { const control = await this.db.get('control', 'current'); validateControl(control); return control; }
    catch (error) { throw wrap(error); }
  }
  private async changeControl(change: (control: UpdateControl) => void): Promise<UpdateControl> {
    const tx = this.transaction();
    try {
      const store = tx.objectStore('control'), control = await store.get('current'); validateControl(control);
      change(control); validateControl(control);
      await store.put(control, 'current'); await tx.done; return control;
    } catch (error) { try { tx.abort(); } catch {} await tx.done.catch(() => {}); throw wrap(error); }
  }
  beginUpdate(token: string, toBuildId: string): Promise<UpdateControl> {
    checkId(token); checkId(toBuildId);
    return this.changeControl(control => {
      if (control.activeBuildId !== this.options.buildId) fail('stale-build', 'Only the current build may prepare an update');
      if (control.barrier) {
        if (control.barrier.token === token && control.barrier.toBuildId === toBuildId) return;
        fail('update-pending', 'Another update is already pending');
      }
      if (toBuildId === this.options.buildId) fail('invalid', 'Update build must differ');
      control.barrier = { token, fromBuildId: this.options.buildId, toBuildId, phase: 'preparing' };
    });
  }
  markUpdateActivating(token: string): Promise<UpdateControl> {
    checkId(token);
    return this.changeControl(control => {
      if (control.activeBuildId !== this.options.buildId) fail('stale-build', 'A different build owns the save');
      if (!control.barrier || control.barrier.token !== token) fail('update-pending', 'Update token does not match');
      control.barrier.phase = 'activating';
    });
  }
  cancelUpdate(token: string): Promise<UpdateControl> {
    checkId(token);
    return this.changeControl(control => {
      if (control.activeBuildId !== this.options.buildId) fail('stale-build', 'A different build owns the save');
      if (!control.barrier) return;
      if (control.barrier.token !== token || control.barrier.phase !== 'preparing') fail('update-pending', 'An activating or different update cannot be cancelled');
      control.barrier = null;
    });
  }
  /** Call ONLY after the PWA adapter verifies that the active/controller worker
   * reports this exact bundle buildId. An uncached new page is not that proof. */
  adoptActivatedBuild(expectedActiveBuildId: string): Promise<UpdateControl> {
    checkId(expectedActiveBuildId);
    return this.changeControl(control => {
      if (control.activeBuildId !== expectedActiveBuildId) fail('stale-build', 'Build ownership changed during worker verification');
      if (control.activeBuildId === this.options.buildId) return;
      if (control.barrier && control.barrier.toBuildId !== this.options.buildId) fail('stale-build', 'Active worker does not match the prepared update');
      control.activeBuildId = this.options.buildId; control.barrier = null;
    });
  }
  /** Recovery for an obsolete barrier after a later worker supplanted its target.
   * The PWA adapter must verify the actual active/controller worker is this
   * bundle and that no installing/waiting worker exists before AND after its
   * handshake. This does not authorize or initiate worker activation.
   * Full control CAS prevents stale worker observations from clearing a gate. */
  reconcileActivatedBuild(expectedControl: UpdateControl): Promise<UpdateControl> {
    validateControl(expectedControl);
    // Capture the complete proof before the first async transaction request.
    const expected = canonical(structuredClone(expectedControl));
    return this.changeControl(control => {
      if (canonical(control) !== expected) fail('stale-build', 'Update control changed during worker verification');
      if (!control.barrier || control.activeBuildId === this.options.buildId || control.barrier.toBuildId === this.options.buildId) {
        fail('invalid', 'Recovery requires an obsolete barrier for a different build');
      }
      control.activeBuildId = this.options.buildId; control.barrier = null;
    });
  }
}
export async function openPersistence(options: StoreOptions): Promise<FixtureStore> {
  checkId(options.buildId);
  const content = structuredClone(options.content ?? DEFAULT_CONTENT), config = structuredClone(options.config ?? FIXTURE_LEDGER);
  // Reuse domain validation, then reject keys unsafe for record-based maps.
  createState(content); validateConfig(config);
  for (const list of [content.heroes, content.weapons, content.encounters]) for (const item of list) checkId(item.id);
  let store: FixtureStore | undefined, connection: IDBPDatabase<FixtureDatabase> | undefined;
  try {
    connection = await openDB<FixtureDatabase>(options.dbName ?? DATABASE_NAME, DATABASE_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('state')) db.createObjectStore('state');
        if (!db.objectStoreNames.contains('receipts')) db.createObjectStore('receipts');
        if (!db.objectStoreNames.contains('control')) db.createObjectStore('control');
      },
      blocked() { options.onBlocked?.(); },
      blocking() { if (store) store.close(); else connection?.close(); options.onVersionChange?.('versionchange'); },
      terminated() { if (store) store.close(); options.onVersionChange?.('terminated'); }
    });
    store = new FixtureStore(connection, { ...options }, content, config);
    return store;
  } catch (error) { connection?.close(); throw wrap(error); }
}
