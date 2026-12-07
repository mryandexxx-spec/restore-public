import type Phaser from 'phaser';
import type { ProgressView } from './content.js';
import { factoryAssetPlan, factoryImageIndex as catalogue } from './factory-plan.js';
import { registerFactory } from './factory-actor.js';

/** Catalogue metadata is cheap. Only the selected squad's images are decoded.
 * A speculative selection is pinned until the caller's durable operation ends.
 * Never remove an image before existing actors have switched away from it.
 */
export class FactoryResidency {
  private resident = new Set<string>();
  private prepared = new Set<string>();
  private cancel: (() => void) | null = null;
  private peakRgbaBytes = 0;
  private evictions = 0;
  private disposed = false;
  constructor(private readonly scene: () => Phaser.Scene | null, private readonly base: string) {}
  preload(scene: Phaser.Scene, progress: ProgressView): void {
    for (const key of factoryAssetPlan(progress)) {
      scene.load.image(key, this.base + catalogue.get(key)!.file);
      this.resident.add(key);
    }
  }
  register(scene: Phaser.Scene): void { registerFactory(scene, [...this.resident]); this.measure(); }
  async prepare(progress: ProgressView): Promise<void> {
    if (this.disposed || this.cancel) throw new Error('Factory loader unavailable');
    const scene = this.scene();
    if (!scene) throw new Error('Factory scene unavailable');
    this.prepared = new Set(factoryAssetPlan(progress));
    const missing = [...this.prepared].filter(key => !scene.textures.exists(key));
    if (!missing.length) return;
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let files: Phaser.Loader.File[] = [];
      const finish = (error?: Error) => {
        if (settled) return; settled = true;
        clearTimeout(timer);
        scene.load.off('complete', complete); scene.load.off('loaderror', failed);
        scene.events.off('shutdown', shutdown); this.cancel = null;
        if (error) {
          // Loader.reset() clears sets but does not abort these File objects.
          // Stop both XHR and image decoding before clearing the queue, or a
          // late completion can insert an unregistered, untracked texture.
          for (const file of files) {
            const xhr = file.xhrLoader;
            if (xhr) {
              xhr.onload = xhr.onerror = xhr.onprogress = xhr.ontimeout = xhr.onabort = null;
              xhr.abort();
            }
            const image = file.data;
            if (image instanceof HTMLImageElement) {
              image.onload = image.onerror = null;
              if (image.src.startsWith('blob:')) URL.revokeObjectURL(image.src);
              image.removeAttribute('src');
            }
          }
          scene.load.reset();
          // Partial successes cannot leak after a refused selection.
          for (const key of missing) if (scene.textures.exists(key)) scene.textures.remove(key);
          reject(error);
        } else {
          try {
            registerFactory(scene, missing);
            for (const key of missing) this.resident.add(key);
            this.measure(); resolve();
          } catch (cause) {
            for (const key of missing) if (scene.textures.exists(key)) scene.textures.remove(key);
            reject(cause);
          }
        }
      };
      const complete = () => finish(missing.every(key => scene.textures.exists(key)) ? undefined : new Error('Factory image unavailable'));
      const failed = () => finish(new Error('Factory image unavailable'));
      const shutdown = () => finish(new Error('Factory scene closed'));
      const timer = setTimeout(() => finish(new Error('Factory image timeout')), 20000);
      this.cancel = shutdown;
      scene.load.once('complete', complete); scene.load.once('loaderror', failed); scene.events.once('shutdown', shutdown);
      for (const key of missing) scene.load.image(key, this.base + catalogue.get(key)!.file);
      files = [...scene.load.list].filter(file => missing.includes(file.key));
      scene.load.start();
    });
  }
  releasePrepared(): void { this.prepared.clear(); }
  /** Called after drawActors, so no surviving sprite references an evicted image. */
  retain(progress: ProgressView): void {
    const scene = this.scene(); if (!scene || this.disposed) return;
    const selected = factoryAssetPlan(progress);
    const required = new Set([...selected, ...this.prepared]);
    for (const key of selected) if (!scene.textures.exists(key)) throw new Error('Factory image was not prepared: ' + key);
    for (const key of this.resident) if (!required.has(key)) { scene.textures.remove(key); this.resident.delete(key); this.evictions++; }
  }
  private measure(): number {
    const bytes = [...this.resident].reduce((sum, key) => { const asset = catalogue.get(key)!; return sum + asset.width * asset.height * 4; }, 0);
    this.peakRgbaBytes = Math.max(this.peakRgbaBytes, bytes); return bytes;
  }
  diagnostics() {
    return { resident: [...this.resident].sort(), prepared: [...this.prepared].sort(), loading: !!this.cancel,
      encodedBytes: [...this.resident].reduce((sum, key) => sum + catalogue.get(key)!.bytes, 0),
      estimatedRgbaBytes: this.measure(), peakEstimatedRgbaBytes: this.peakRgbaBytes, evictions: this.evictions };
  }
  destroy(): void { this.disposed = true; this.cancel?.(); this.prepared.clear(); this.resident.clear(); }
}
