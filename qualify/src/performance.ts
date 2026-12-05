export type RunStatus = 'idle' | 'warmup' | 'running' | 'completed' | 'invalid' | 'stopped';
export type Profile = { target: 30 | 60; preset: 'normal' | 'stress'; workloadId: string; warmupMs?: number; durationMs?: number };
type Sample = { at: number; ms: number };
const percentile = (sorted: number[], p: number) => sorted.length ? sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] : 0;
export function frameSummary(values: number[]) {
  const sorted = values.slice().sort((a,b) => a-b), total = values.reduce((a,b) => a+b, 0);
  return { samples: values.length, fps: total > 0 ? values.length * 1000 / total : 0,
    p95Ms: percentile(sorted,.95), p99Ms: percentile(sorted,.99), maxMs: sorted.at(-1) ?? 0,
    over100ms: values.filter(v => v > 100).length,
    over100Fraction: values.length ? values.filter(v => v > 100).length / values.length : 0 };
}
export class PerformanceRun {
  status: RunStatus = 'idle';
  profile: Required<Profile> = {target:60,preset:'normal',workloadId:'b1-arena-normal-v1',warmupMs:30000,durationMs:600000};
  reasons: string[] = [];
  private startAt = 0;
  private measurementAt = 0;
  private lastAt: number | null = null;
  private endAt = 0;
  private samples: Sample[] = [];
  private rafCallbacks = 0;
  private simulationTicks = 0;
  private droppedMs = 0;
  private warmupDroppedMs = 0;
  private frozen: ReturnType<PerformanceRun['buildReport']> | null = null;
  start(now: number, profile: Profile) {
    this.profile={warmupMs:30000,durationMs:600000,...profile};
    this.status='warmup'; this.startAt=now; this.measurementAt=0; this.lastAt=null; this.endAt=now;
    this.samples=[]; this.rafCallbacks=0; this.simulationTicks=0; this.droppedMs=0; this.warmupDroppedMs=0; this.reasons=[]; this.frozen=null;
  }
  get active() { return this.status==='warmup'||this.status==='running'; }
  observeRaf() { if(this.status==='running') this.rafCallbacks++; }
  observeSimulation(steps=1,droppedMs=0) {
    if(this.status==='warmup'){this.warmupDroppedMs+=droppedMs;return;}
    if(this.status==='running') {this.simulationTicks+=steps;this.droppedMs+=droppedMs;}
    if(this.active && droppedMs > .01) this.invalidate('simulation-catchup-dropped');
  }
  observeRender(now: number) {
    if(!this.active) return false;
    this.endAt=now;
    if(this.status==='warmup') {
      if(now-this.startAt >= this.profile.warmupMs) {
        this.status='running'; this.measurementAt=now; this.lastAt=now;
        this.samples=[]; this.rafCallbacks=0; this.simulationTicks=0; this.droppedMs=0;
      }
      return false;
    }
    if(this.lastAt!==null) {
      const ms=now-this.lastAt;
      if(ms<=0||!Number.isFinite(ms)) {this.invalidate('non-monotonic-render-clock');return true;}
      this.samples.push({at:now,ms});
    }
    this.lastAt=now;
    if(this.samples.length>150000) {this.invalidate('sample-capacity');return true;}
    if(now-this.measurementAt>=this.profile.durationMs) {this.status='completed';this.frozen=this.buildReport();return true;}
    return false;
  }
  invalidate(reason:string) {
    if(!this.active)return;
    if(!this.reasons.includes(reason))this.reasons.push(reason);
    this.status='invalid';this.frozen=this.buildReport();
  }
  stop() { if(this.active){this.status='stopped';this.frozen=this.buildReport();} }
  progress(now:number) {
    return {status:this.status,elapsedMs:this.status==='warmup'?Math.max(0,now-this.startAt):this.measurementAt?Math.max(0,(this.active?now:this.endAt)-this.measurementAt):0,
      goalMs:this.status==='warmup'?this.profile.warmupMs:this.profile.durationMs};
  }
  report() {return this.frozen ?? this.buildReport();}
  private buildReport() {
    const metrics=frameSummary(this.samples.map(s=>s.ms));
    const first=frameSummary(this.samples.filter(s=>s.at-this.measurementAt<=120000).map(s=>s.ms));
    const last=frameSummary(this.samples.filter(s=>this.endAt-s.at<=120000).map(s=>s.ms));
    const pacing=this.profile.target===60?{p95:20,p99:33.4}:{p95:40,p99:66.8};
    const complete=this.status==='completed' && !this.reasons.length && this.samples.length>0;
    const fullProtocol=this.profile.warmupMs===30000 && this.profile.durationMs===600000;
    const withinProposedBudgets=complete&&fullProtocol&&metrics.fps>=this.profile.target*.95&&metrics.p95Ms<=pacing.p95&&
      metrics.p99Ms<=pacing.p99&&metrics.over100Fraction<=.005&&last.p95Ms<=first.p95Ms*1.15&&this.droppedMs<.01;
    return {schema:1,protocol:'render-submissions-b1',status:this.status,valid:complete,fullProtocol,withinProposedBudgets,
      qualification:'observation-only; physical acceptance and broader workload qualification remain separate',
      metric:'Phaser POST_RENDER intervals; not GPU time or display scan-out',
      profile:{...this.profile},elapsedMs:this.measurementAt?Math.max(0,this.endAt-this.measurementAt):0,
      ...metrics,firstTwoMinutes:first,lastTwoMinutes:last,rafCallbacks:this.rafCallbacks,
      simulationTicks:this.simulationTicks,droppedMs:this.droppedMs,warmupDroppedMs:this.warmupDroppedMs,invalidReasons:[...this.reasons],
      thresholds:{status:'provisional engineering budget',minFps:this.profile.target*.95,p95Ms:pacing.p95,p99Ms:pacing.p99,maxOver100Fraction:.005,maxP95EndToStart:1.15},
      temperature:'not measured',batteryDrain:'not measured',processMemory:'not measured'};
  }
}
