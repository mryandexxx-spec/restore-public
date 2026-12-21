export type GameErrorCode = 'invalid' | 'corrupt' | 'future-schema' | 'content-mismatch' | 'conflict' | 'mismatch' | 'balance' | 'reservation' | 'equipment' | 'busy' | 'session' | 'closed' | 'storage' | 'stale-build' | 'mock-disabled';
export class ProgressionError extends Error {
  constructor(public readonly code: GameErrorCode, message: string, cause?: unknown) { super(message, { cause }); this.name = 'ProgressionError'; }
}
type Data = Record<string, unknown>;
export const record = (value: unknown): value is Data => value !== null && typeof value === 'object' && !Array.isArray(value);
export const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
export const own = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key);
export function fail(code: GameErrorCode, message: string): never { throw new ProgressionError(code, message); }
