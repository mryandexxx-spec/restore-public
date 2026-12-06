/** The only simulation accumulator. Rendering is scheduled by the host. */
export interface ClockOptions { hz?: number; maxSteps?: number }
export interface ClockResult { steps: number; alpha: number; droppedMs: number; elapsedMs: number }
export class FixedClock {
  readonly hz: number;
  readonly maxSteps: number;
  readonly stepMs: number;
  totalSteps = 0;
  totalDroppedMs = 0;
  private lastMs: number | null = null;
  private accumulatorMs = 0;

  constructor(options: ClockOptions = {}) {
    this.hz = options.hz ?? 60;
    this.maxSteps = options.maxSteps ?? 5;
    if (!Number.isFinite(this.hz) || this.hz <= 0 || !Number.isInteger(this.maxSteps) || this.maxSteps < 1) throw new Error('Invalid fixed-clock configuration');
    this.stepMs = 1000 / this.hz;
  }
  /** Pause/resume resets elapsed time; it does not simulate time spent hidden. */
  reset(timestampMs?: number): void {
    if (timestampMs !== undefined && !Number.isFinite(timestampMs)) throw new Error('Invalid clock timestamp');
    this.lastMs = timestampMs ?? null;
    this.accumulatorMs = 0;
  }
  advance(timestampMs: number, stepFn: (dt: number) => void): ClockResult {
    if (!Number.isFinite(timestampMs)) throw new Error('Invalid clock timestamp');
    if (this.lastMs === null) { this.lastMs = timestampMs; return { steps: 0, alpha: 0, droppedMs: 0, elapsedMs: 0 }; }
    const elapsedMs = Math.max(0, timestampMs - this.lastMs);
    if (timestampMs < this.lastMs) this.accumulatorMs = 0;
    this.lastMs = timestampMs;
    this.accumulatorMs += elapsedMs;
    const available = Math.floor((this.accumulatorMs + 1e-7) / this.stepMs);
    const steps = Math.min(available, this.maxSteps);
    const droppedMs = Math.max(0, available - steps) * this.stepMs;
    this.accumulatorMs = Math.max(0, this.accumulatorMs - available * this.stepMs);
    this.totalDroppedMs += droppedMs;
    for (let i = 0; i < steps; i++) { stepFn(1 / this.hz); this.totalSteps++; }
    return { steps, alpha: Math.min(1, this.accumulatorMs / this.stepMs), droppedMs, elapsedMs };
  }
}

