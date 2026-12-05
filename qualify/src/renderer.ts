import Phaser from 'phaser';
import type { Actor, GameState, MovementPort, Rect } from './core';
import {
  BODY_ATLAS, BOSS_ATLAS, BODY_SCALE, BODY_HANDS, BODY_FOOT_Y, BODY_FRAME_HEIGHT, ISO_X, ISO_Y,
  preloadActors, project, screenToWorldInput, bodyFrame, bossFrame,
} from './assets';

export { screenToWorldInput } from './assets';

export interface RendererOptions {
  getState: () => Readonly<GameState>;
  onFrame: (time: number, delta: number) => void;
  onRender?: (time: number) => void;
  onReady?: () => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
  onError?: (error: Error) => void;
  onViewportChange?: (viewport: { width: number; height: number; zoom: number }) => void;
  fps: 30 | 60;
}

export interface RendererDiagnostics {
  ready: boolean;
  destroyed: boolean;
  destroyRequested: boolean;
  contextLost: boolean;
  fpsLimit: number;
  updates: number;
  renderFrames: number;
  transitions: number;
  activeScene: string;
  sceneCount: number;
  textureCount: number;
  actorViews: number;
  dynamicBodies: number;
  staticBodies: number;
  displayObjects: number;
  canvasCount: number;
  canvasWidth: number;
  canvasHeight: number;
  cameraZoom: number;
  physicsSteps: number;
  collisionContacts: number;
}
export interface RendererHandle {
  moveActors: MovementPort;
  screenToWorldInput: typeof screenToWorldInput;
  setFps: (fps: 30 | 60) => void;
  pause: () => void;
  resume: () => void;
  destroy: () => void;
  diagnostics: () => RendererDiagnostics;
}

type Point = { x: number; y: number };
type ActorView = {
  container: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Image;
  weapon: Phaser.GameObjects.Image | null;
  shadow: Phaser.GameObjects.Image;
  health: Phaser.GameObjects.Graphics;
  isPlayer: boolean;
};
type Location = 'world' | 'arena';
const sceneKey = (location: Location) => 'qualification-' + location;
const locationFor = (state: Readonly<GameState>): Location =>
  state.phase === 'world' || state.phase === 'scout' ? 'world' : 'arena';
const polygon = (graphics: Phaser.GameObjects.Graphics, points: Point[], color: number, alpha = 1): void => {
  graphics.fillStyle(color, alpha).beginPath().moveTo(points[0]!.x, points[0]!.y);
  for (let i = 1; i < points.length; i++) graphics.lineTo(points[i]!.x, points[i]!.y);
  graphics.closePath().fillPath();
};
const rectCorners = (rect: Rect): Point[] => [
  project(rect.x, rect.y), project(rect.x + rect.width, rect.y),
  project(rect.x + rect.width, rect.y + rect.height), project(rect.x, rect.y + rect.height),
];
const noise = (value: number): number => {
  const x = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * One Phaser Game, one active presentation scene, and one external simulation owner.
 * The physics port only integrates the batch supplied by that owner. It never advances game rules.
 * Both scenes share the same two texture sources; individual frames never become canvas textures.
 */
export function createRenderer(host: HTMLElement, options: RendererOptions): RendererHandle {
  let game: Phaser.Game;
  let active: PlayScene | null = null;
  let ready = false, destroyed = false, destroyRequested = false, contextLost = false, manuallyPaused = false;
  let frameLimit: 30 | 60 = options.fps;
  let updates = 0, renderFrames = 0, transitions = 0, physicsSteps = 0, collisionContacts = 0;
  let canvas: HTMLCanvasElement | null = null;

  const fail = (error: unknown): void => {
    const e = error instanceof Error ? error : new Error(String(error));
    options.onError?.(e);
  };

  class BootScene extends Phaser.Scene {
    constructor() { super('qualification-boot'); }
    preload(): void {
      this.cameras.main.setBackgroundColor('#193831');
      this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: { key: string }) =>
        fail(new Error('Unable to load actor resource: ' + file.key)));
      preloadActors(this);
    }
    create(): void {
      if (!this.textures.exists(BODY_ATLAS) || !this.textures.exists(BOSS_ATLAS)) {
        fail(new Error('Actor atlas load did not complete.'));
        return;
      }
      this.scene.start(sceneKey(locationFor(options.getState())));
    }
  }

  class PlayScene extends Phaser.Scene {
    readonly location: Location;
    private views = new Map<string, ActorView>();
    private bodies = new Map<string, Phaser.Physics.Arcade.Body>();
    private wallBodies: Phaser.Physics.Arcade.StaticBody[] = [];
    private wallsSignature = '';
    private layoutSignature = '';
    private scenery: Phaser.GameObjects.GameObject[] = [];
    private ground!: Phaser.GameObjects.Graphics;
    private effects!: Phaser.GameObjects.Graphics;
    private focus = { x: 0, y: 0 };
    private focusReady = false;
    private resizing = (): void => this.fitCamera();

    constructor(location: Location) {
      super(sceneKey(location));
      this.location = location;
    }

    create(): void {
      active = this;
      transitions++;
      this.views.clear();
      this.bodies.clear();
      this.wallBodies = [];
      this.wallsSignature = this.layoutSignature = '';
      this.scenery = [];
      this.focusReady = false;
      this.physics.disableUpdate();
      this.physics.world.setFPS(60);
      this.ground = this.add.graphics().setDepth(-10000);
      this.effects = this.add.graphics().setDepth(-100);
      this.cameras.main.setBackgroundColor(this.location === 'world' ? '#23483c' : '#203b3c');
      this.scale.on(Phaser.Scale.Events.RESIZE, this.resizing);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        this.scale.off(Phaser.Scale.Events.RESIZE, this.resizing);
        // Scene systems own display-list and physics destruction. Drop our references too.
        this.views.clear();
        this.bodies.clear();
        this.wallBodies = [];
        this.scenery = [];
        if (active === this) active = null;
      });
      this.rebuildScenery(options.getState());
      this.fitCamera();
      this.syncVisuals(options.getState(), 0);
      if (!ready) {
        ready = true;
        queueMicrotask(() => { if (!destroyRequested) options.onReady?.(); });
      }
    }

    update(time: number, delta: number): void {
      if (destroyed || destroyRequested || contextLost || manuallyPaused) return;
      try {
        updates++;
        options.onFrame(time, delta);
        const state = options.getState();
        const desired = locationFor(state);
        if (desired !== this.location) {
          this.scene.start(sceneKey(desired));
          return;
        }
        this.rebuildScenery(state);
        this.syncVisuals(state, delta);
      } catch (error) {
        game.pause();
        fail(error);
      }
    }

    move: MovementPort = (requests, walls, bounds, dt) => {
      const signature = JSON.stringify([bounds, walls]);
      if (signature !== this.wallsSignature) {
        for (const body of this.wallBodies) body.destroy();
        this.wallBodies = walls.map(wall =>
          this.physics.add.staticBody(wall.x, wall.y, wall.width, wall.height));
        this.physics.world.setBounds(bounds.x, bounds.y, bounds.width, bounds.height, true, true, true, true);
        this.wallsSignature = signature;
      }
      const present = new Set(requests.map(request => request.id));
      for (const [id, body] of this.bodies) {
        if (!present.has(id)) { body.destroy(); this.bodies.delete(id); }
      }
      for (const request of requests) {
        let body = this.bodies.get(request.id);
        if (!body) {
          body = this.physics.add.body(0, 0, request.radius * 2, request.radius * 2);
          body.setAllowGravity(false).setAllowDrag(false).setCollideWorldBounds(true);
          this.bodies.set(request.id, body);
        }
        body.setCircle(request.radius);
        // Bare physics body reset uses top-left; the domain stores the foot-circle center.
        body.reset(request.x - request.radius, request.y - request.radius);
        body.setVelocity(request.vx, request.vy);
      }
      // customUpdate=true + physics.disableUpdate(): no hidden second physics clock.
      this.physics.world.step(dt);
      physicsSteps++;
      if (this.wallBodies.length && this.bodies.size) {
        this.physics.world.collide([...this.bodies.values()], this.wallBodies, () => { collisionContacts++; });
      }
      const result: Record<string, Point> = {};
      for (const request of requests) {
        const body = this.bodies.get(request.id)!;
        result[request.id] = { x: body.center.x, y: body.center.y };
      }
      return result;
    };

    private fitCamera(): void {
      if (active !== this || destroyRequested) return;
      const state = options.getState();
      const bounds = state.content[this.location].bounds;
      const points = rectCorners(bounds);
      const left = Math.min(...points.map(p => p.x)) - 100;
      const right = Math.max(...points.map(p => p.x)) + 100;
      const top = Math.min(...points.map(p => p.y)) - 170;
      const bottom = Math.max(...points.map(p => p.y)) + 90;
      const width = this.scale.width, height = this.scale.height;
      // Portrait crops and follows rather than shrinking the actor into an unreadable dot.
      const fit = Math.min(width / (right - left), height / (bottom - top));
      const zoom = Math.max(0.60, Math.min(1.25, fit));
      this.cameras.main.setZoom(zoom).setBounds(left, top, right - left, bottom - top);
      options.onViewportChange?.({ width, height, zoom });
    }

    private wallGraphic(rect: Rect, height: number, color: number): void {
      const g = this.add.graphics();
      const feet = rectCorners(rect), roof = feet.map(p => ({ x: p.x, y: p.y - height }));
      polygon(g, [feet[1]!, feet[2]!, roof[2]!, roof[1]!], color);
      polygon(g, [feet[2]!, feet[3]!, roof[3]!, roof[2]!], Phaser.Display.Color.ValueToColor(color).darken(18).color);
      polygon(g, roof, Phaser.Display.Color.ValueToColor(color).lighten(18).color);
      g.lineStyle(2, 0xc3c6a6, 0.30);
      for (let i = 1; i <= 3; i++) {
        const t = i / 4;
        const a = { x: feet[3]!.x, y: feet[3]!.y - height * t };
        const b = { x: feet[2]!.x, y: feet[2]!.y - height * t };
        g.lineBetween(a.x, a.y, b.x, b.y);
      }
      g.setDepth(feet[2]!.y);
      this.scenery.push(g);
    }

    private tree(x: number, y: number, size: number, seed: number): void {
      const p = project(x, y), g = this.add.graphics();
      g.fillStyle(0x102e28, 0.20).fillEllipse(p.x + 10, p.y + 3, 92 * size, 24 * size);
      g.lineStyle(11 * size, 0x66573a).lineBetween(p.x, p.y, p.x - 3 * size, p.y - 66 * size);
      const color = this.location === 'world' ? (seed % 2 ? 0x42795b : 0x396c51) : 0x44615d;
      g.fillStyle(color).fillEllipse(p.x - 15 * size, p.y - 74 * size, 72 * size, 67 * size);
      g.fillStyle(0x589366).fillEllipse(p.x + 12 * size, p.y - 88 * size, 56 * size, 60 * size);
      g.fillStyle(0x7aa774, 0.45).fillEllipse(p.x + 2 * size, p.y - 101 * size, 46 * size, 27 * size);
      g.lineStyle(2, 0xb3c27f, 0.36).lineBetween(p.x - 15 * size, p.y - 99 * size, p.x + 5 * size, p.y - 107 * size);
      g.setDepth(p.y);
      this.scenery.push(g);
    }

    private encounterMarker(id: string, name: string, x: number, y: number, restored: boolean): void {
      const p = project(x, y), g = this.add.graphics();
      const color = restored ? 0x8dd3ab : 0xd7b16d;
      g.fillStyle(restored ? 0x78b78b : 0x9d754e, 0.19).fillEllipse(p.x, p.y, 136, 60);
      g.lineStyle(2, color, 0.8).strokeEllipse(p.x, p.y, 105, 46);
      g.lineStyle(12, 0x526557).lineBetween(p.x - 31, p.y - 9, p.x - 31, p.y - 80);
      g.lineBetween(p.x + 31, p.y - 9, p.x + 31, p.y - 80);
      g.lineStyle(14, 0x829484).lineBetween(p.x - 36, p.y - 80, p.x + 36, p.y - 80);
      g.lineStyle(3, color, 0.9).lineBetween(p.x - 29, p.y - 78, p.x + 29, p.y - 78);
      if (restored) {
        g.fillStyle(0x9fe0bb).fillCircle(p.x, p.y - 61, 8);
        g.lineStyle(2, 0xe7f7d9).lineBetween(p.x - 4, p.y - 61, p.x - 1, p.y - 57);
        g.lineBetween(p.x - 1, p.y - 57, p.x + 5, p.y - 65);
      } else {
        g.fillStyle(0x95c1ba, 0.25).fillEllipse(p.x, p.y - 42, 42, 63);
        g.lineStyle(2, color, 0.9).strokeEllipse(p.x, p.y - 42, 30, 50);
      }
      g.setDepth(p.y - 2).setName('encounter-' + id);
      const text = this.add.text(p.x, p.y + 24, name, {
        fontFamily: 'Georgia, serif', fontSize: '17px', color: '#f0e2bd',
        stroke: '#29483c', strokeThickness: 4, align: 'center',
      }).setOrigin(0.5, 0).setDepth(p.y + 25);
      this.scenery.push(g, text);
    }

    private rebuildScenery(state: Readonly<GameState>): void {
      const region = state.content[this.location];
      const signature = JSON.stringify([this.location, region, state.content.encounters, state.restoredIds]);
      if (signature === this.layoutSignature) return;
      this.layoutSignature = signature;
      for (const object of this.scenery) object.destroy();
      this.scenery = [];
      this.ground.clear();
      const bounds = region.bounds, corners = rectCorners(bounds);
      const raised = corners.map(p => ({ x: p.x, y: p.y + 24 }));
      polygon(this.ground, [corners[1]!, corners[2]!, raised[2]!, raised[1]!], 0x233d34);
      polygon(this.ground, [corners[2]!, corners[3]!, raised[3]!, raised[2]!], 0x18362f);
      polygon(this.ground, corners, this.location === 'world' ? 0x527a56 : 0x627570);
      const groundColors = this.location === 'world'
        ? [0x64885d, 0x456b4f, 0x71915f, 0x8a9b69]
        : [0x6f8177, 0x546d67, 0x849487, 0x758275];
      for (let i = 0; i < 95; i++) {
        const x = bounds.x + noise(i + 1) * bounds.width;
        const y = bounds.y + noise(i + 341) * bounds.height;
        const p = project(x, y), width = 25 + noise(i + 71) * 80;
        this.ground.fillStyle(groundColors[i % groundColors.length]!, 0.32)
          .fillEllipse(p.x, p.y, width, width * 0.45);
      }
      if (this.location === 'world') {
        // A readable path links the starting glade to the encounter stones.
        const start = project(region.spawn.x, region.spawn.y);
        for (const encounter of state.content.encounters) {
          const end = project(encounter.x, encounter.y);
          this.ground.lineStyle(34, 0xb7aa7a, 0.40).lineBetween(start.x, start.y, end.x, end.y);
          this.ground.lineStyle(2, 0xe3cd90, 0.22).lineBetween(start.x, start.y - 8, end.x, end.y - 8);
          this.encounterMarker(encounter.id, encounter.name, encounter.x, encounter.y,
            state.restoredIds.includes(encounter.id));
        }
        for (let i = 0; i < 10; i++) {
          const x = bounds.x + 45 + (i % 5) * (bounds.width - 90) / 4;
          const y = i < 5 ? bounds.y + 45 : bounds.y + bounds.height - 30;
          this.tree(x, y, 0.7 + noise(i) * 0.35, i);
        }
        // Restoration changes a visible stream and growth, without granting domain progress.
        if (state.restoredIds.length) {
          const a = project(bounds.x + 30, bounds.y + 100);
          const b = project(bounds.x + bounds.width - 40, bounds.y + 100);
          this.ground.lineStyle(26, 0x639f9a, 0.85).lineBetween(a.x, a.y, b.x, b.y);
          this.ground.lineStyle(4, 0xbce3c8, 0.6).lineBetween(a.x, a.y - 3, b.x, b.y - 3);
        }
      } else {
        const center = project(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
        this.ground.lineStyle(14, 0xa2ab8f, 0.65).strokeEllipse(center.x, center.y, 640, 310);
        this.ground.lineStyle(2, 0xe2c88b, 0.60).strokeEllipse(center.x, center.y, 598, 282);
        this.ground.lineStyle(2, 0x38564d, 0.50);
        for (let i = 0; i < 12; i++) {
          const angle = i * Math.PI / 6;
          this.ground.lineBetween(center.x + Math.cos(angle) * 220, center.y + Math.sin(angle) * 104,
            center.x + Math.cos(angle) * 320, center.y + Math.sin(angle) * 155);
        }
        for (const [x, y] of [[120,130],[950,130],[130,630],[950,630]]) {
          const p = project(x!,y!), g = this.add.graphics();
          g.fillStyle(0xd2a563,0.12).fillEllipse(p.x,p.y-25,100,65);
          g.lineStyle(13,0x405850).lineBetween(p.x,p.y,p.x,p.y-42);
          g.fillStyle(0x9fa789).fillEllipse(p.x,p.y-43,29,14);
          g.fillStyle(0xecc17b).fillEllipse(p.x,p.y-55,15,28);
          g.fillStyle(0xffe6a3).fillEllipse(p.x,p.y-59,7,17);
          g.setDepth(p.y);this.scenery.push(g);
        }
      }
      for (const wall of region.walls) this.wallGraphic(wall, this.location === 'world' ? 66 : 48,
        this.location === 'world' ? 0x687563 : 0x7a8980);
    }

    private createActor(actor: Actor, isPlayer: boolean): ActorView {
      const shadow = this.add.image(0, 0, BODY_ATLAS, 'shadow').setOrigin(0.5).setScale(isPlayer ? 0.46 : 0.66);
      const body = isPlayer
        ? this.add.image(0, 0, BODY_ATLAS, 'body-0').setOrigin(0.5, BODY_FOOT_Y / BODY_FRAME_HEIGHT).setScale(BODY_SCALE)
        : this.add.image(0, 0, BOSS_ATLAS, 0).setOrigin(0.5, 238 / 256).setScale(0.78);
      const weapon = isPlayer
        ? this.add.image(0, 0, BODY_ATLAS, 'weapon-blade').setOrigin(0.5, 144 / 192).setScale(BODY_SCALE * 0.76)
        : null;
      const container = this.add.container(0, 0, weapon ? [shadow, body, weapon] : [shadow, body]);
      const health = this.add.graphics();
      container.setName('actor-' + actor.id);
      const view = { container, body, weapon, shadow, health, isPlayer };
      this.views.set(actor.id, view);
      return view;
    }

    private syncActor(actor: Actor, state: Readonly<GameState>, isPlayer: boolean): void {
      const view = this.views.get(actor.id) ?? this.createActor(actor, isPlayer);
      const p = project(actor.x, actor.y), face = project(actor.facing.x, actor.facing.y);
      const left = face.x < -0.01;
      view.container.setPosition(p.x,p.y).setDepth(p.y + 0.5);
      view.body.setFlipX(left).setAlpha(actor.hp > 0 ? 1 : 0.65);
      view.shadow.setAlpha(actor.hp > 0 ? 1 : 0.5);
      if (isPlayer && view.weapon) {
        const weapon = state.content.weapons.find(item => item.id === actor.weaponId)
          ?? state.content.weapons[0]!;
        const windup = actor.pose === 'skill' ? 0.12 : weapon.windup;
        const frame = bodyFrame(actor, windup), hand = BODY_HANDS[frame]!;
        view.body.setFrame('body-' + frame);
        const heroColor = state.content.heroes.find(hero => hero.id === actor.heroId)?.color ?? 0xffffff;
        // A light palette tint distinguishes the technical roster without baking weapons into the body.
        const channel = (shift: number): number => Math.round(178 + ((heroColor >> shift) & 255) * 0.30);
        view.body.setTint((channel(16) << 16) | (channel(8) << 8) | channel(0));
        const sign = left ? -1 : 1;
        view.weapon.setFrame('weapon-' + weapon.kind).setVisible(actor.hp > 0);
        view.weapon.setFlipX(left);
        view.weapon.setPosition(sign * (hand[0] - 64) * BODY_SCALE,
          (hand[1] - BODY_FOOT_Y) * BODY_SCALE);
        let angle = -0.18;
        if (actor.pose === 'attack' || actor.pose === 'skill') {
          const t = actor.poseTime;
          angle = t < windup ? -0.80 : 1.15;
        } else if (actor.pose === 'walk') angle += Math.sin(actor.poseTime * 14) * 0.13;
        view.weapon.setRotation(angle * sign);
        // Container children are explicitly ordered; child.depth does not sort them.
        if (face.y < -0.04 && actor.pose !== 'attack' && actor.pose !== 'skill') {
          view.container.moveBelow(view.weapon, view.body);
        } else view.container.moveAbove(view.weapon, view.body);
      } else view.body.setFrame(bossFrame(actor));
      view.health.clear();
      if (!isPlayer && actor.hp > 0) {
        const width=72, ratio=Math.max(0,Math.min(1,actor.hp / actor.maxHp));
        view.health.fillStyle(0x173b34,0.8).fillRoundedRect(p.x-width/2-2,p.y-176,width+4,10,5);
        view.health.fillStyle(0xc8a86c).fillRoundedRect(p.x-width/2,p.y-174,width*ratio,6,3);
        view.health.setDepth(p.y+2);
      }
    }

    private syncVisuals(state: Readonly<GameState>, delta: number): void {
      const present = new Set<string>();
      present.add(state.player.id);
      this.syncActor(state.player,state,true);
      if (this.location === 'arena') for (const actor of state.enemies) {
        present.add(actor.id);
        this.syncActor(actor,state,false);
      }
      for (const [id,view] of this.views) if (!present.has(id)) {
        view.container.destroy(true);
        view.health.destroy();
        this.views.delete(id);
      }
      this.effects.clear();
      for (const effect of state.effects) {
        const p=project(effect.x,effect.y), alpha=Math.max(0,Math.min(1,effect.ttl/effect.maxTtl));
        // A world circle projects to an ellipse with sqrt(2)-scaled axes for this iso matrix.
        const width=effect.radius*2*ISO_X*Math.SQRT2, height=effect.radius*2*ISO_Y*Math.SQRT2;
        if (effect.kind==='telegraph') {
          const progress=1-alpha;
          this.effects.fillStyle(effect.color,0.12+0.20*progress).fillEllipse(p.x,p.y,width,height);
          this.effects.lineStyle(3,effect.color,0.9).strokeEllipse(p.x,p.y,width,height);
          this.effects.lineStyle(2,0xffe7b6,0.65).strokeEllipse(p.x,p.y,width*progress,height*progress);
        } else {
          this.effects.fillStyle(effect.color,alpha*0.22).fillEllipse(p.x,p.y,width,height);
          this.effects.lineStyle(effect.kind==='slash'?5:3,effect.color,alpha*0.9)
            .strokeEllipse(p.x,p.y,width*(1.15-alpha*.15),height*(1.15-alpha*.15));
        }
      }
      const p=project(state.player.x,state.player.y);
      if(!this.focusReady){this.focus={x:p.x,y:p.y-60};this.focusReady=true;}
      const blend=delta>0?1-Math.exp(-delta/180):1;
      this.focus.x+=(p.x-this.focus.x)*blend;
      this.focus.y+=(p.y-60-this.focus.y)*blend;
      this.cameras.main.centerOn(this.focus.x,this.focus.y);
    }

    counts(): { views:number; dynamic:number; walls:number; objects:number; zoom:number } {
      return {
        views:this.views.size, dynamic:this.physics.world.bodies.size,
        walls:this.physics.world.staticBodies.size, objects:this.children.length,
        zoom:this.cameras.main.zoom,
      };
    }
  }

  const afterRender = (): void => {
    if (!ready || destroyed || destroyRequested || contextLost) return;
    renderFrames++;
    options.onRender?.(performance.now());
  };
  const lost = (event: Event): void => {
    event.preventDefault();
    contextLost=true;
    game.pause();
    options.onContextLost?.();
  };
  const restored = (): void => {
    contextLost=false;
    // The host resets input/clock and explicitly resumes after acknowledging the interruption.
    options.onContextRestored?.();
  };

  game=new Phaser.Game({
    type:Phaser.WEBGL,
    parent:host,
    width:Math.max(1,host.clientWidth),
    height:Math.max(1,host.clientHeight),
    backgroundColor:'#23483c',
    scale:{mode:Phaser.Scale.RESIZE,autoCenter:Phaser.Scale.CENTER_BOTH},
    render:{antialias:true,roundPixels:false},
    fps:{target:60,limit:frameLimit,smoothStep:false},
    input:{keyboard:false,mouse:false,touch:false},
    audio:{noAudio:true},
    physics:{default:'arcade',arcade:{gravity:{x:0,y:0},debug:false,customUpdate:true}},
    scene:[new BootScene(),new PlayScene('world'),new PlayScene('arena')],
    callbacks:{postBoot:(bootedGame: Phaser.Game) => {
      canvas=bootedGame.canvas;
      canvas.setAttribute('aria-label','Игровая сцена');
      canvas.addEventListener('webglcontextlost',lost,false);
      canvas.addEventListener('webglcontextrestored',restored,false);
      bootedGame.events.on(Phaser.Core.Events.POST_RENDER,afterRender);
    }},
  });

  return {
    moveActors:(requests,walls,bounds,dt) => {
      if(!active || destroyed || destroyRequested || contextLost) throw new Error('Physics scene is not ready.');
      return active.move(requests,walls,bounds,dt);
    },
    screenToWorldInput,
    setFps:(fps) => {
      if(destroyRequested)return;
      frameLimit=fps;
      // Verified in Phaser 4.2.1 TimeStep: updates limit state and switches the internal RAF callback.
      game.loop.setFPSLimit(fps);
    },
    pause:() => { if(!destroyRequested){manuallyPaused=true;game.pause();} },
    resume:() => {
      if(destroyRequested)return;
      manuallyPaused=false;
      if(!contextLost && !document.hidden)game.resume();
    },
    destroy:() => {
      if(destroyRequested)return;
      destroyRequested=true;ready=false;
      canvas?.removeEventListener('webglcontextlost',lost);
      canvas?.removeEventListener('webglcontextrestored',restored);
      game.events.off(Phaser.Core.Events.POST_RENDER,afterRender);
      // Game.destroy is deferred to Phaser's next step; expose that distinction honestly.
      game.events.once(Phaser.Core.Events.DESTROY,()=>{destroyed=true;active=null;canvas=null;});
      game.destroy(true);
    },
    diagnostics:() => {
      const counts=active?.counts();
      return {
        ready,destroyed,destroyRequested,contextLost,fpsLimit:frameLimit,updates,renderFrames,transitions,
        activeScene:active?.scene.key??'boot',
        sceneCount:destroyed?0:game.scene.scenes.length,
        textureCount:destroyed?0:Object.keys(game.textures.list).length,
        actorViews:counts?.views??0,dynamicBodies:counts?.dynamic??0,staticBodies:counts?.walls??0,
        displayObjects:counts?.objects??0,canvasCount:host.querySelectorAll('canvas').length,
        canvasWidth:canvas?.width??0,canvasHeight:canvas?.height??0,
        cameraZoom:counts?.zoom??0,physicsSteps,collisionContacts,
      };
    },
  };
}
