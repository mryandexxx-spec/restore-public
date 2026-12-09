import type { Input, Vec2, AimSkill } from './core.js';
import { screenToWorldInput } from './assets.js';
export type ActionKey = 'ability1' | 'ability2' | 'ultimate' | 'dodge';
type AimKey = AimSkill;
export class Controls {
  private pointer: number | null = null;
  private x = 0; private y = 0;
  private keys = new Set<string>();
  private pending: Partial<Record<ActionKey, boolean>> = {};
  private pendingAim: Vec2 | undefined;
  private pendingAimKey: AimKey | undefined;
  private pendingAimFraction: number | undefined;
  private aiming: { pointer: number; key: AimKey; origin: Vec2; direction?: Vec2; fraction?: number; button: HTMLElement } | null = null;
  private cleanups: Array<() => void> = [];
  private destroyed = false;
  constructor(private joystick: HTMLElement, private thumb: HTMLElement, private enabled: () => boolean, private preview: (key: AimKey | null, direction?: Vec2, fraction?: number) => void, private secondAim:()=>boolean=()=>false) {
    this.listen(joystick, 'pointerdown', event => {
      const e = event as PointerEvent;
      if (!this.enabled() || this.pointer !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault(); this.pointer = e.pointerId;
      try { joystick.setPointerCapture(e.pointerId); } catch { /* Synthetic event has no native pointer. */ }
      this.move(e);
    });
    this.listen(joystick, 'pointermove', event => this.move(event as PointerEvent));
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) this.listen(joystick, name, event => { if ((event as PointerEvent).pointerId === this.pointer) this.clearPointer(); });
    this.listen(window, 'keydown', event => {
      const e = event as KeyboardEvent, key = e.key.toLowerCase();
      if (!this.enabled() || (e.target instanceof Element && e.target.closest('input,select,textarea'))) return;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', ' ', '1', '2', '3'].includes(key)) e.preventDefault();
      this.keys.add(key);
      if (!e.repeat) { if (key === '1') this.queue('ability1'); if (key === '2') this.queue('ability2'); if (key === '3') this.queue('ultimate'); if (key === ' ') this.queue('dodge'); if (key === 'escape') this.cancelAim(); }
    });
    this.listen(window, 'keyup', event => this.keys.delete((event as KeyboardEvent).key.toLowerCase()));
    this.listen(window, 'blur', () => this.clear());
    this.listen(document, 'visibilitychange', () => { if (document.hidden) this.clear(); });
  }
  private listen(target: EventTarget, name: string, listener: EventListener): void {
    target.addEventListener(name, listener, { passive: false }); this.cleanups.push(() => target.removeEventListener(name, listener));
  }
  bindAction(button: HTMLButtonElement, key: ActionKey): void {
    this.listen(button, 'pointerdown', event => {
      const directional=key==='ability1'||key==='ultimate'||key==='ability2'&&this.secondAim();
      if (!this.enabled() || button.disabled) return;
      const e = event as PointerEvent; if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      if (!directional) { this.queue(key); return; }
      this.cancelAim(); this.aiming = { pointer: e.pointerId, key: key as AimKey, origin: { x: e.clientX, y: e.clientY }, button };
      try { button.setPointerCapture(e.pointerId); } catch { /* Synthetic event. */ }
    });
    this.listen(button, 'pointermove', event => {
      const e = event as PointerEvent, aim = this.aiming; if (!aim || aim.pointer !== e.pointerId || !this.enabled()) return;
      const dx = e.clientX - aim.origin.x, dy = e.clientY - aim.origin.y;
      if (Math.hypot(dx, dy) >= 14) { aim.direction=screenToWorldInput(dx,dy);aim.fraction=aim.key==='ability2'?Math.min(1,Math.hypot(dx,dy)/110):undefined;this.preview(aim.key,aim.direction,aim.fraction); }
      e.preventDefault();
    });
    this.listen(button, 'pointerup', event => {
      const e = event as PointerEvent, aim = this.aiming; if (!aim || aim.pointer !== e.pointerId) return;
      this.aiming = null;
      if (this.enabled() && !button.disabled && Math.hypot(e.clientX - aim.origin.x, e.clientY - aim.origin.y) < 180) { this.pending[key]=true;this.pendingAim=aim.direction;this.pendingAimKey=aim.key;this.pendingAimFraction=aim.fraction; }
      else this.preview(null);
      try { if (button.hasPointerCapture(e.pointerId)) button.releasePointerCapture(e.pointerId); } catch {}
      e.preventDefault();
    });
    for (const name of ['pointercancel', 'lostpointercapture']) this.listen(button, name, event => { if (this.aiming?.pointer === (event as PointerEvent).pointerId) this.cancelAim(); });
    this.listen(button, 'keydown', event => { const e = event as KeyboardEvent; if (!e.repeat && (e.key === 'Enter' || e.key === ' ') && !button.disabled) { e.preventDefault(); e.stopPropagation(); this.queue(key); } });
  }
  queue(key: ActionKey): void { if (this.enabled()) this.pending[key] = true; }
  cancelAim(): void {
    const aim = this.aiming; if(this.pendingAimKey)delete this.pending[this.pendingAimKey];this.aiming=null;this.pendingAim=undefined;this.pendingAimKey=undefined;this.pendingAimFraction=undefined;this.preview(null);
    if (aim) try { if (aim.button.hasPointerCapture(aim.pointer)) aim.button.releasePointerCapture(aim.pointer); } catch {}
  }
  private move(e: PointerEvent): void {
    if (e.pointerId !== this.pointer) return;
    if (!this.enabled()) { this.clear(); return; }
    const r = this.joystick.getBoundingClientRect(), radius = r.width * 0.4;
    const dx = (e.clientX - r.left - r.width / 2) / radius, dy = (e.clientY - r.top - r.height / 2) / radius, length = Math.max(1, Math.hypot(dx, dy));
    this.x = dx / length; this.y = dy / length; this.thumb.style.transform = `translate(${this.x * radius * 0.58}px,${this.y * radius * 0.58}px)`; e.preventDefault();
  }
  private clearPointer(): void {
    const old = this.pointer; this.pointer = null; this.x = this.y = 0; this.thumb.style.transform = '';
    if (old !== null) try { if (this.joystick.hasPointerCapture(old)) this.joystick.releasePointerCapture(old); } catch {}
  }
  clear(): void { this.clearPointer(); this.keys.clear(); this.pending = {}; this.cancelAim(); }
  consume(): Input {
    if (!this.enabled()) { this.clear(); return { x: 0, y: 0 }; }
    const x = this.x + (this.keys.has('d') || this.keys.has('arrowright') ? 1 : 0) - (this.keys.has('a') || this.keys.has('arrowleft') ? 1 : 0);
    const y = this.y + (this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0) - (this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0);
    const move = screenToWorldInput(x, y), sample: Input = { ...move, ...this.pending };
    if(this.pendingAim){sample.aim=this.pendingAim;sample.aimSkill=this.pendingAimKey;sample.aimFraction=this.pendingAimFraction;}
    this.pending={};this.pendingAim=undefined;this.pendingAimKey=undefined;this.pendingAimFraction=undefined;return sample;
  }
  diagnostics() { return { pointerActive: this.pointer !== null, keys: this.keys.size, pending: Object.keys(this.pending).length, aiming: !!this.aiming, listeners: this.cleanups.length, destroyed: this.destroyed }; }
  destroy(): void { if (this.destroyed) return; this.clear(); this.cleanups.forEach(cleanup => cleanup()); this.cleanups = []; this.destroyed = true; }
}
