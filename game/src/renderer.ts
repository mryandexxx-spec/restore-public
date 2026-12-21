import {arrivalPoints} from './core.js';
import {life} from "./life.js";
import {scenes} from './story.js';
import {drawSigns} from './battle-display.js';
import {paintPage,celebration,lightSweep} from './homecoming.js';
import {SectionLandscape,stateMap} from './graybox-art.js';
import {CreaturePacks} from './creature-packs.js';
import {dragonHeroDepth} from './encounter-art-model.js';
import {dragonArt} from './dragon-art.js';
import {headPose,mount} from './gorynych.js';
import {creatureData} from './creature-data.js';
import { bestiaryAssets,bestiaryFrame,BEAST_SCALE } from './bestiary.js';
import {obscuresHero,wolfFrame,wolfMirror,WOLF_SCALE,WOLF_ORIGIN_Y,WOLF_HEALTH_Y,SOURCE_BODY} from './encounter-art-model.js';
import { CameraImpulse } from './combat-cues.js';
import { isFactoryHero } from './factory-content.js';
import { FOREST_FLOOR_COLOR } from './landscape-edge.js';
import {drawSeal} from './arena-scenery.js';
import Phaser from 'phaser';
import { getZone, getWeapon, getView, isWardAbsorption, skillPreview, getSkillRange, charmPlacement, zoneRadius, aimSector, type Actor, type Enemy, type GameState, type MovementPort, type Rect, type Vec2 } from './core.js';
import { getDefinition } from './content.js';
import { BODY_ATLAS, BODY_SCALE, BODY_HANDS, BODY_FOOT_Y, BODY_FRAME_HEIGHT, ISO_X, ISO_Y, preloadActors, project, screenToWorldInput, bodyFrame } from './assets.js';
import { WORLD_ASSETS, preloadWorldAssets, worldAssetsReady } from './world-assets.js';
import { buildWorldArt, type WorldArtLayer } from './world-art.js';
import { buildArenaArt, type ArenaArtLayer } from './arena-art.js';
import { registerGrassFrames } from './grass-assets.js';
import type { MeadowDiagnostics } from './meadow-art.js';
import { FeedbackTimeline } from './feedback.js';
import { applyAccent } from './actor-accent.js';
import { drawFeedback, drawWarnings } from './combat-feedback.js';
import { drawCombatArt } from './combat-art.js';
import { ACTOR_TEXTURE_ASSETS, preloadActorArt, registerActorFrames, actorArtReady } from './actor-assets.js';
import { FactoryActor, type FactoryDiagnostics } from './factory-actor.js';
import { FactoryResidency } from './factory-residency.js';
import type { ProgressView } from './content.js';
import { DirectActor, type DirectActorDiagnostics } from './direct-actor.js';
import { directAssets, heldBowFrames, preloadDirectArt, registerDirectFrames } from './direct-art.js';
import { ProjectileFeel, preloadProjectileFeel } from './projectile-feel.js';
import { PaintedActor, type PaintedActorDiagnostics } from './painted-actor.js';
export { screenToWorldInput } from './assets.js';

export interface RendererOptions {
  isPaused?(): boolean; getState(): GameState; onFrame(time: number): void; onReady(): void; onError(error: Error): void;
  onContextLost(): void; onContextRestored(): void; onTarget(id?: string): void; fps: 30 | 60; directClips?: boolean; factoryMode?: boolean; unified?: boolean;
}
export interface RendererHandle {
  mapTextures(): Phaser.Textures.TextureManager;
  illustrate(canvas:HTMLCanvasElement,id:string):void;
  welcome(id:string):void;
  prepareAssets(progress: ProgressView): Promise<void>; releasePreparedAssets(): void;
  prepareEncounter(encounterId:string,content?:GameState['content']):Promise<void>; cancelEncounterPreparation():void; releaseEncounterPreparation():void;
  moveActors: MovementPort; setFps(fps: 30 | 60): void; pause(): void; resume(): void; destroy(): void;
  diagnostics(): { ready: boolean; contextLost: boolean; fpsLimit: number; activeScene: string; canvasCount: number; actorViews: number; dynamicBodies: number; staticBodies: number; physicsSteps: number; renderFrames: number; textureCount: number; cameraZoom: number; displayObjects: number; art: ArtDiagnostics };
}
export interface ArtDiagnostics {
  mapSurfaceKeys:string[];
  sections: ReturnType<SectionLandscape['diagnostics']> | null;
  residency: ReturnType<FactoryResidency['diagnostics']> | null;
  creatureResidency: ReturnType<CreaturePacks['diagnostics']> | null;
  mode: 'pilot' | 'baseline'; ready: boolean; loaded: string[]; missing: string[];
  bridge: 'ruined' | 'restored' | null; workshop: 'ruined' | 'restored' | null;
  camera: { scrollX: number; scrollY: number; zoom: number; impulse?: ReturnType<CameraImpulse['diagnostics']> };
  projectiles: ReturnType<ProjectileFeel['diagnostics']> | null;
  feedback: (ReturnType<FeedbackTimeline['diagnostics']> & {heroFoot:Vec2|null;occluders:string[]}) | null;
  arena: string | null;
  meadow: MeadowDiagnostics | null;
  terrain: import('./terrain-art.js').TerrainDiagnostics | null;
  landscapeSurfaceCount: number; arenaSurfaceCount:number;
  softShadowKeys:string[]; atmosphereTextureCount:number;
  atmosphere: import('./scene-atmosphere.js').AtmosphereDiagnostics | null;
  actors: { ready: boolean; loaded: string[]; missing: string[]; views: (PaintedActorDiagnostics | DirectActorDiagnostics | FactoryDiagnostics)[]; observed: (PaintedActorDiagnostics | DirectActorDiagnostics | FactoryDiagnostics)[]; directLoaded: string[]; directMissing: string[] };
}
type Location = 'world' | 'arena';
type ActorView = { container: Phaser.GameObjects.Container; body: Phaser.GameObjects.Image; weapon: Phaser.GameObjects.Image; health: Phaser.GameObjects.Graphics };
const locationFor = (s: GameState): Location => s.phase === 'world' || s.phase === 'scout' ? 'world' : 'arena';
const corners = (r: Rect) => [project(r.x, r.y), project(r.x + r.width, r.y), project(r.x + r.width, r.y + r.height), project(r.x, r.y + r.height)];
function polygon(g: Phaser.GameObjects.Graphics, points: Vec2[], color: number, alpha = 1): void {
  g.fillStyle(color, alpha).beginPath().moveTo(points[0]!.x, points[0]!.y);
  for (const p of points.slice(1)) g.lineTo(p.x, p.y);
  g.closePath().fillPath();
}

/** Two presentation scenes; rules and the single simulation clock remain outside Phaser. */
export function createRenderer(host: HTMLElement, options: RendererOptions): RendererHandle {
  // Reversible visual review; both URLs use the same commands and durable progress.
  const artPilot = options.unified === true || options.factoryMode === true || new URLSearchParams(window.location.search).get('art') === 'pilot' || options.directClips === true;
  // Bounded observations of genuine rendered poses; never commands or state seeding.
  const directMode = new URLSearchParams(window.location.search).get('combat') === 'direct' || options.directClips === true;
  const requiredActorTextures = options.factoryMode ? ACTOR_TEXTURE_ASSETS.filter(asset => asset.id === 'shadow-guardian' || asset.id === 'equipment') : ACTOR_TEXTURE_ASSETS;
  const requiredDirectAssets = options.factoryMode ? [] : directAssets;
  const sensoryBaseline = new URLSearchParams(window.location.search).get('sensory') === 'before';
  const feedbackBaseline = new URLSearchParams(window.location.search).get('feedback') === 'before';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const projectileBaseline = new URLSearchParams(window.location.search).get('feel') === 'before';
  let welcome:ReturnType<typeof celebration>|null=null;
  const observedActors = new Map<string, PaintedActorDiagnostics | DirectActorDiagnostics | FactoryDiagnostics>();
  let game: Phaser.Game, active: PlayScene | null = null, ready = false, destroyed = false, contextLost = false;
  const factoryResidency = (options.factoryMode || options.unified) ? new FactoryResidency(() => active, import.meta.env.BASE_URL) : null;
  let creatures:CreaturePacks|null=null,encounterPinned=false;
  const wolfAssets=creatureData.assets.filter(a=>creatureData.wolfAssets.includes(a.key));
  let fpsLimit = options.fps, physicsSteps = 0, renderFrames = 0;
  let canvas: HTMLCanvasElement | null = null;
  const fail = (error: unknown) => options.onError(error instanceof Error ? error : new Error(String(error)));
  class BootScene extends Phaser.Scene {
    constructor() { super('game-boot'); }
    preload(): void {
      preloadActors(this);
      preloadProjectileFeel(this, import.meta.env.BASE_URL);
      factoryResidency?.preload(this, options.getState().progress);
      if (!artPilot) this.load.image('direct-held-bows', import.meta.env.BASE_URL + 'actors/direct-held-bows.webp');
      if (artPilot) { if (!options.factoryMode) preloadDirectArt(this, import.meta.env.BASE_URL); preloadWorldAssets(this, import.meta.env.BASE_URL); preloadActorArt(this, import.meta.env.BASE_URL, requiredActorTextures); }
      this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, () => fail(new Error('Не удалось загрузить игровые изображения.')));
    }
    create(): void {
      if (!this.textures.exists(BODY_ATLAS) || (artPilot && (!worldAssetsReady(this) || !actorArtReady(this, requiredActorTextures) || requiredDirectAssets.some(asset => !this.textures.exists(asset.key))))) { fail(new Error('Игровые изображения ещё не готовы.')); return; }
      if (artPilot) { try { factoryResidency?.register(this); registerActorFrames(this, requiredActorTextures); registerGrassFrames(this); if (!options.factoryMode) registerDirectFrames(this); } catch (error) { fail(error); return; } }
      if (!artPilot) for (const [i, held] of heldBowFrames.entries()) { const [x,y,w,h] = held.rect; this.textures.get('direct-held-bows').add(String(i),0,x,y,w,h); }
      this.scene.start('game-' + locationFor(options.getState()));
    }
  }
  class PlayScene extends Phaser.Scene {
    private views = new Map<string, ActorView>();
    private paintedViews = new Map<string, PaintedActor | DirectActor | FactoryActor>();
    private dragon?:ReturnType<typeof dragonArt>;
    private wolfViews=new Map<string,{body:Phaser.GameObjects.Image;health:Phaser.GameObjects.Graphics;deathAge:number}>();
    private sourceViews=new Map<string,{body:Phaser.GameObjects.Graphics;health:Phaser.GameObjects.Graphics}>();
    private bodies = new Map<string, Phaser.Physics.Arcade.Body>();
    private wallBodies: Phaser.Physics.Arcade.StaticBody[] = [];
    private wallsSignature = '';
    private layoutSignature = '';
    private scenery: Phaser.GameObjects.GameObject[] = [];
    private ground!: Phaser.GameObjects.Graphics;
    private effects!: Phaser.GameObjects.Graphics;
    private occluders:string[]=[];
    private heroFoot:Vec2|null=null;
    private feedbackInk!: Phaser.GameObjects.Graphics;
    private nature!: Phaser.GameObjects.Graphics;
    private warningInk!: Phaser.GameObjects.Graphics;
    private projectileFeel!: ProjectileFeel;
    private feedback = new FeedbackTimeline(feedbackBaseline);
    private sections: SectionLandscape | null = null;
    private worldArt: WorldArtLayer | null = null;
    private arenaArt: ArenaArtLayer | null = null;
    private focus: Vec2 | null = null;
    private impulse = new CameraImpulse();
    private lastPractice?:GameState["practice"];
    private resizing = () => this.fitCamera();
    constructor(readonly location: Location) { super('game-' + location); }
    create(): void {
      this.lastPractice=options.getState().practice;
      active = this; this.views.clear(); this.paintedViews.clear(); this.dragon=undefined;this.wolfViews.clear();this.sourceViews.clear();this.bodies.clear(); this.wallBodies = [];
      this.wallsSignature = this.layoutSignature = ''; this.scenery = []; this.focus = null; this.impulse.reset(options.getState()); this.worldArt = null; this.arenaArt = null;
      this.physics.disableUpdate(); this.physics.world.setFPS(60);
      this.nature=this.add.graphics().setDepth(-200);
      this.ground = this.add.graphics().setDepth(-10000);
      this.effects = this.add.graphics().setDepth(10000);
      this.feedbackInk = this.add.graphics().setDepth(10002);
      this.warningInk = this.add.graphics().setDepth(9999);
      this.projectileFeel = new ProjectileFeel(this, projectileBaseline);
      this.feedback = new FeedbackTimeline(feedbackBaseline);
      this.cameras.main.setBackgroundColor(artPilot ? FOREST_FLOOR_COLOR : this.location === 'world' ? '#1a3832' : '#1c3038');
      this.scale.on(Phaser.Scale.Events.RESIZE, this.resizing);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        this.scale.off(Phaser.Scale.Events.RESIZE, this.resizing);this.sections?.destroy();this.sections=null;
        this.views.clear(); this.paintedViews.clear(); this.dragon=undefined;this.wolfViews.clear();this.sourceViews.clear();this.bodies.clear(); this.wallBodies = []; this.scenery = []; this.worldArt = null; this.arenaArt = null; if (active === this) active = null;
      });
      this.rebuild(options.getState()); this.fitCamera(); this.drawActors(options.getState(), 0);
      if (!ready) { ready = true; queueMicrotask(() => { if (!destroyed) options.onReady(); }); }
    }
    update(time: number, delta: number): void {
      if (destroyed || contextLost) return;
      try {
        const training=options.getState().practice;
        if(training&&this.lastPractice!==training){this.lastPractice=training;this.clearFeedback();this.focus=null;}
        options.onFrame(time);
        const state = options.getState();
        if (locationFor(state) !== this.location) { this.scene.start('game-' + locationFor(state)); return; }
        this.rebuild(state); this.drawActors(state, delta); factoryResidency?.retain(state.progress);
        if(this.location==='world'&&!encounterPinned&&creatures?.diagnostics().resident.length)creatures.release();
      } catch (error) { game.pause(); fail(error); }
    }
    move: MovementPort = (requests, walls, bounds, dt) => {
      const signature = JSON.stringify([bounds, walls]);
      if (signature !== this.wallsSignature) {
        this.wallBodies.forEach(body => body.destroy());
        this.wallBodies = walls.map(wall => this.physics.add.staticBody(wall.x, wall.y, wall.width, wall.height));
        this.physics.world.setBounds(bounds.x, bounds.y, bounds.width, bounds.height, true, true, true, true);
        this.wallsSignature = signature;
      }
      const present = new Set(requests.map(request => request.id));
      for (const [id, body] of this.bodies) if (!present.has(id)) { body.destroy(); this.bodies.delete(id); }
      for (const request of requests) {
        let body = this.bodies.get(request.id);
        if (!body) {
          body = this.physics.add.body(0, 0, request.radius * 2, request.radius * 2);
          body.setAllowGravity(false).setAllowDrag(false).setCollideWorldBounds(true); this.bodies.set(request.id, body);
        }
        body.setCircle(request.radius); body.reset(request.x - request.radius, request.y - request.radius); body.setVelocity(request.vx, request.vy);
      }
      this.physics.world.step(dt); physicsSteps++;
      if (this.wallBodies.length && this.bodies.size) this.physics.world.collide([...this.bodies.values()], this.wallBodies);
      const result: Record<string, Vec2> = {};
      for (const request of requests) { const body = this.bodies.get(request.id)!; result[request.id] = { x: body.center.x, y: body.center.y }; }
      return result;
    };
    private fitCamera(): void {
      if (active !== this || destroyed) return;
      const points = corners(getZone(options.getState()).bounds);
      const left = Math.min(...points.map(p => p.x)) - 90, top = Math.min(...points.map(p => p.y)) - 155;
      const width = Math.max(...points.map(p => p.x)) - left + 90, height = Math.max(...points.map(p => p.y)) - top + 90;
      const fit = Math.min(this.scale.width / width, this.scale.height / height);
      // Preserve the accepted actor scale in both layouts. The dressed scenic
      // envelope and focus target handle edges, independently of collision bounds.
      this.cameras.main.setZoom(stateMap(options.getState())?Math.max(.65,this.scale.width/1472,this.scale.height/1472,Math.sqrt(this.scale.width*this.scale.height/(1472*900))):Math.max(0.65, Math.min(1.05, fit))).removeBounds();
      if(this.focus){this.focus=this.safeCameraFocus(options.getState(),this.focus);this.cameras.main.centerOn(this.focus.x,this.focus.y);}
    }
    private cameraTarget(s: GameState): Vec2 {
      const p=project(s.player.x,s.player.y);
      if(!artPilot)return{x:p.x,y:p.y-60};
      let at:Vec2;
      if(this.location==='world'||stateMap(s)) {
        const bounds=getZone(s).bounds;
        const insetX=Math.min(180,bounds.width*.25),insetY=Math.min(180,bounds.height*.25);
        // The camera gently gives more of the frame to the clearing at a limit;
        // player movement and the visible environmental boundary are unchanged.
        at=project(Math.max(bounds.x+insetX,Math.min(bounds.x+bounds.width-insetX,s.player.x)),
          Math.max(bounds.y+insetY,Math.min(bounds.y+bounds.height-insetY,s.player.y)));
        at.y-=60;
        if(this.location==='arena'){
          const danger=s.enemies.find(e=>e.telegraph)??s.enemies.find(e=>e.hp>0&&e.watch?.mode==='chase');
          const look=danger??{x:s.player.x+105*s.player.facing.x,y:s.player.y+105*s.player.facing.y};
          const q=project(look.x,look.y);
          at.x+=Math.max(-124,Math.min(124,(q.x-p.x)*.46));
          at.y+=Math.max(-38,Math.min(58,(q.y-p.y)*.42+25));
        }
        // Reserve room for the second action in the restored courtyard.
        // Frame the same approach on both sides of the restoration.
        if(this.location==='world'&&this.sections?.map.id==='lesorechye'){
          const yard=this.sections.map.places.find(place=>place.id==='yard')!;
          const near=Math.max(0,Math.min(1,(370-Math.hypot(s.player.x-yard.x,s.player.y-yard.y))/200));
          if(this.scale.height<=500)at.y+=62*near;
          if(this.scale.width<500)at.x+=78*near;
        }
      } else {
        if(s.tactics?.dragon){
          const left=mount.x-170,right=mount.x+96;
          return this.safeCameraFocus(s,{x:(Math.min(left,p.x)+Math.max(right,p.x))/2,y:(p.y+mount.y)*.5-46});
        }
        const target=s.enemies.filter(e=>e.hp>0).sort((a,b)=>Math.hypot(a.x-s.player.x,a.y-s.player.y)-Math.hypot(b.x-s.player.x,b.y-s.player.y))[0];
        const focus=s.waveArrival??target;
        const enemy=focus?project(focus.x,focus.y):p;
        // Share the fighting frame between hero and nearest threat, including
        // portrait entry where the old player-only focus cropped the opponent.
        at={x:(p.x+enemy.x)*.5,y:(p.y+enemy.y)*.5-30};
        // Include the seal and support on entry, even when the nearest
        // attacker approaches from the opposite side. Keep the hero in reach.
        if(this.arenaArt?.arenaId==='bath-springs'||this.arenaArt?.arenaId==='smith-yard'){
          const span=s.enemies.filter(e=>e.hp>0).map(e=>project(e.x,e.y).x);
          at.x=(Math.min(p.x,...span)+Math.max(p.x,...span))/2;
          if(this.scale.height<=500)at.x+=36;
        }
      }
      if(this.location==='arena'&&this.scale.height<=500&&!s.tactics?.dragon)at.y+=22;
      return this.safeCameraFocus(s,at);
    }
    private safeCameraFocus(s: GameState, at: Vec2): Vec2 {
      if(!artPilot)return at;
      const p=project(s.player.x,s.player.y),width=this.scale.width,height=this.scale.height,zoom=this.cameras.main.zoom;
      // Apply to the actual interpolated camera too, including a layout change.
      // Insets reserve space for the current responsive header and controls.
      const shortFight=this.location==='arena'&&height<=500;
      const side=Math.min(84,width*.19),top=Math.min(height*.43,shortFight?158:height<=500?180:215);
      const bottom=Math.max(top+24,height-(shortFight?134:height<=500?122:235));
      return{x:Math.max(p.x-(width-side-width/2)/zoom,Math.min(p.x-(side-width/2)/zoom,at.x)),
        y:Math.max(p.y-(bottom-height/2)/zoom,Math.min(p.y-(top-height/2)/zoom,at.y))};
    }
    private wall(rect: Rect, color: number, height = 50): void {
      const g = this.add.graphics(), feet = corners(rect), roof = feet.map(p => ({ x: p.x, y: p.y - height }));
      polygon(g, [feet[1]!, feet[2]!, roof[2]!, roof[1]!], color);
      polygon(g, [feet[2]!, feet[3]!, roof[3]!, roof[2]!], Phaser.Display.Color.ValueToColor(color).darken(18).color);
      polygon(g, roof, Phaser.Display.Color.ValueToColor(color).lighten(15).color);
      g.lineStyle(1.5, 0xccdac0, 0.3); roof.forEach((p, i) => { const next = roof[(i + 1) % 4]!; g.lineBetween(p.x, p.y, next.x, next.y); });
      g.setDepth(feet[2]!.y); this.scenery.push(g);
    }
    private marker(id: string, name: string, point: Vec2, restored: boolean, workshop = false): void {
      const p = project(point.x, point.y), g = this.add.graphics(), color = restored ? 0x94d7ae : 0xe7be79;
      g.fillStyle(color, 0.1).fillEllipse(p.x, p.y, 135, 57).lineStyle(2, color, 0.85).strokeEllipse(p.x, p.y, 100, 43);
      g.lineStyle(10, restored ? 0x769886 : 0x66796f).lineBetween(p.x - 27, p.y - 5, p.x - 27, p.y - 62).lineBetween(p.x + 27, p.y - 5, p.x + 27, p.y - 62);
      g.lineStyle(12, restored ? 0xb6b999 : 0x829084).lineBetween(p.x - 33, p.y - 62, p.x + 33, p.y - 62);
      if (workshop) polygon(g, [{x:p.x - 45,y:p.y - 66},{x:p.x,y:p.y - 104},{x:p.x + 45,y:p.y - 66}], restored ? 0x8b8064 : 0x475f5a);
      g.fillStyle(color, restored ? 1 : 0.35).fillCircle(p.x, p.y - 42, restored ? 7 : 12);
      g.setDepth(p.y - 3).setName('place-' + id);
      const label = this.add.text(p.x, p.y + 25, name + (restored ? '  ✓' : ''), { fontFamily: 'Georgia, serif', fontSize: '17px', color: restored ? '#d0ebc9' : '#f3d9aa', stroke: '#1b3631', strokeThickness: 4, align: 'center' }).setOrigin(0.5, 0).setDepth(p.y + 25);
      this.scenery.push(g, label);
    }
    private rebuild(s: GameState): void {
      // A latch changes physics walls in move(), not the painted map. Keep
      // the same foreground, section cache and counters throughout the attempt.
      const map=stateMap(s);
      if(this.location==='arena'&&map&&this.sections?.map===map)return;
      const zone = getZone(s), signature = JSON.stringify([this.location, s.regionId, s.encounterId, s.progress.restoredIds, zone]);
      if (signature === this.layoutSignature) return;
      this.sections?.destroy();this.sections=null;
      this.layoutSignature = signature; this.scenery.forEach(object => object.destroy()); this.scenery = []; this.worldArt = null; this.arenaArt = null; this.ground.clear();
      if(map){this.sections=new SectionLandscape(this,map);this.fitCamera();return;}
      if (this.location === 'world' && artPilot) {
        this.worldArt = buildWorldArt(this, this.ground, s);
        this.scenery = this.worldArt.objects;
        this.fitCamera();
        return;
      }
      if (this.location === 'arena' && artPilot) {
        this.arenaArt = buildArenaArt(this, this.ground, s);
        this.scenery = this.arenaArt.objects;
        this.fitCamera();
        return;
      }
      polygon(this.ground, corners(zone.bounds), this.location === 'world' ? 0x355d49 : 0x3d5553);
      this.ground.lineStyle(1, this.location === 'world' ? 0x86ab79 : 0xa2b4a1, 0.12);
      for (let x = zone.bounds.x; x <= zone.bounds.x + zone.bounds.width; x += 80) { const a=project(x,zone.bounds.y),b=project(x,zone.bounds.y+zone.bounds.height); this.ground.lineBetween(a.x,a.y,b.x,b.y); }
      for (let y = zone.bounds.y; y <= zone.bounds.y + zone.bounds.height; y += 80) { const a=project(zone.bounds.x,y),b=project(zone.bounds.x+zone.bounds.width,y); this.ground.lineBetween(a.x,a.y,b.x,b.y); }
      if (this.location === 'world') {
        const region = getDefinition(s.content.regions, s.regionId);
        const spawn = project(region.zone.spawn.x, region.zone.spawn.y);
        for (const encounter of s.content.encounters.filter(e => !e.activity && e.regionId === s.regionId)) {
          const p = project(encounter.x, encounter.y);
          this.ground.lineStyle(30, 0xabaf7c, 0.18).lineBetween(spawn.x, spawn.y, p.x, p.y);
          this.marker(encounter.id, encounter.name, encounter, s.progress.restoredIds.includes(encounter.restorationId), getDefinition(s.content.restorations, encounter.restorationId).kind === 'workshop');
        }
        for (const gate of region.gates) if (s.progress.restoredIds.includes(gate.restorationId)) {
          polygon(this.ground, corners(gate.wall), 0xc3b08a, 0.8);
          const a=project(gate.wall.x,gate.wall.y),b=project(gate.wall.x+gate.wall.width,gate.wall.y);
          this.ground.lineStyle(4,0xd3dcc0).lineBetween(a.x,a.y,b.x,b.y);
        }
        const bounds=zone.bounds;
        for(let i=0;i<16;i++) {
          const x=bounds.x+35+(i%8)*(bounds.width-70)/7,y=i<8?bounds.y+25:bounds.y+bounds.height-25,p=project(x,y),g=this.add.graphics();
          g.lineStyle(8,0x6e684a).lineBetween(p.x,p.y,p.x,p.y-45);
          g.fillStyle(i%2?0x47775b:0x5c8860).fillEllipse(p.x,p.y-62,55,76).fillStyle(0x9ab883,0.3).fillEllipse(p.x-8,p.y-76,32,28);
          g.setDepth(p.y);this.scenery.push(g);
        }
      } else {
        const p=project(zone.bounds.x+zone.bounds.width/2,zone.bounds.y+zone.bounds.height/2);
        this.ground.lineStyle(9,0xc5c2a0,0.4).strokeEllipse(p.x,p.y,680,325).lineStyle(2,0xd9bf82,0.6).strokeEllipse(p.x,p.y,635,300);
      }
      zone.walls.forEach(wall => this.wall(wall, this.location === 'world' ? 0x6a8072 : 0x7d8c87));
      this.fitCamera();
    }
    private specialActor(enemy:Enemy,delta:number):boolean {
      if(!enemy.art)return false;
      const p=project(enemy.x,enemy.y),accent=this.feedback.accent(enemy,reducedMotion.matches);
      const health=(g:Phaser.GameObjects.Graphics)=>{const width=enemy.art==='wolf'?96:68,y=enemy.art==='wolf'?WOLF_HEALTH_Y:enemy.art==='bestiary'?(enemy.cycle?.memory?-193:-176):-136;g.clear();if(enemy.hp>0)g.fillStyle(0x152b2a,.9).fillRoundedRect(p.x-width/2,p.y+y,width,9,4).fillStyle(enemy.color).fillRoundedRect(p.x-width/2+3,p.y+y+3,(width-6)*enemy.hp/enemy.maxHp,3,1).setDepth(p.y+2);};
      if(enemy.art==='wolf'||enemy.art==='bestiary'){
        let v=this.wolfViews.get(enemy.id);
        const deathAge=enemy.hp<=0?Math.min(1,(v?.deathAge??0)+Math.max(0,delta)/1000):0;
        const sample=enemy.hp<=0?{...enemy,poseTime:Math.max(enemy.poseTime,deathAge)}:enemy;
        const wolf=enemy.art==='wolf',scale=wolf?WOLF_SCALE:BEAST_SCALE;
        const id=wolf?wolfFrame(sample):bestiaryFrame(sample);
        const f=wolf?creatureData.frames[id]!: {key:'creature-'+enemy.definitionId};
        if(!this.textures.exists(f.key))throw Error('Creature pack not prepared');
        if(!v){v={body:this.add.image(p.x,p.y,f.key,String(id)).setOrigin(.5,WOLF_ORIGIN_Y/256),health:this.add.graphics(),deathAge};this.wolfViews.set(enemy.id,v);}
        v.deathAge=deathAge;
        // A foreground elite can mask an entire melee hero in projection.
        // Fade only the overlapping paint, never the health bar or warning.
        const overlap=obscuresHero(sample,options.getState().player);
        if(overlap)this.occluders.push(enemy.id);
        v.body.setAlpha(overlap?.36:1);
        v.body.setTexture(f.key,String(id)).setPosition(p.x+accent.x,p.y+accent.y).setScale(wolfMirror(enemy)*scale,scale).setDepth(p.y+.5).setTint(accent.warmth>.3?0xff8a8a:0xffffff);
        health(v.health);
      }else{
        let v=this.sourceViews.get(enemy.id);
        if(!v){v={body:this.add.graphics(),health:this.add.graphics()};this.sourceViews.set(enemy.id,v);}
        const g=v.body.clear().setDepth(p.y+.5),b=SOURCE_BODY;
        if(enemy.hp>0){
          const hero=options.getState().player,h=project(hero.x,hero.y);
          const overlap=p.y>=h.y&&p.y-h.y<100&&Math.abs(h.x-p.x)<48;
          if(overlap)this.occluders.push(enemy.id);
          g.setAlpha(overlap?.4:1);
          if(this.arenaArt?.arenaId==='bath-springs'||enemy.definitionId==='thicket-heart'||enemy.definitionId==='ruins-seal'){
            drawSeal(g,p.x,p.y,reducedMotion.matches?0:options.getState().time,accent.warmth>.3);
            if(enemy.definitionId==='thicket-heart'){
              const armed=options.getState().enemies.some(e=>e.definitionId==='ruins-seal'&&e.hp>0);
              const t=reducedMotion.matches?0:options.getState().time;
              // The second pair of purple shards fades with the remote seal.
              for(const side of [-1,1])for(let i=0;i<(armed?2:1);i++){
                const x=p.x+side*(35+i*12),y=p.y-49+Math.sin(t*2+i)*6-i*25;
                g.fillStyle(i?0xdba3f8:0xa590d9,.9).fillTriangle(x-6,y,x,y-14,x+6,y)
                  .fillStyle(0x594277,.95).fillTriangle(x-6,y,x,y+11,x+6,y);
              }
            }
            health(v.health);return true;
          }
          g.fillStyle(0x463b50).fillRect(p.x+b.x,p.y+b.y,b.width,b.height);
          g.lineStyle(3,0xb7a2dc,.95).strokeRect(p.x+b.x,p.y+b.y,b.width,b.height);
          g.fillStyle(accent.warmth>.3?0xff8383:0xcfbcff,.85).fillCircle(p.x,p.y-77,13);
          g.lineStyle(3,0xe4d3ff,.9).lineBetween(p.x-13,p.y-48,p.x+13,p.y-48).lineBetween(p.x,p.y-62,p.x,p.y-29);
        }else g.fillStyle(0x4e4656).fillRect(p.x-30,p.y-14,60,8);
        health(v.health);
      }
      return true;
    }
    private actor(actor: Actor, s: GameState, player: boolean,delta:number): void {
      if(!player&&(actor as Enemy).art==='dragon')return;
      if(!player&&this.specialActor(actor as Enemy,delta))return;
      if (artPilot) {
        let painted = this.paintedViews.get(actor.id);
        const direct = player && !!s.content.heroes.find(hero => hero.id === s.activeHeroId)?.costumes && (directMode || getWeapon(s).kind === 'bow' || s.progress.costumes?.[s.activeHeroId] === 'scarlet');
        const View = player && isFactoryHero(s.activeHeroId) ? FactoryActor : direct ? DirectActor : PaintedActor;
        if (painted && !(painted instanceof View)) { painted.destroy(); this.paintedViews.delete(actor.id); painted = undefined; }
        if (!painted) { painted = new View(this); this.paintedViews.set(actor.id, painted); }
        painted.update(actor, s, player);
        if(player&&s.tactics?.dragon)painted.root.setDepth(dragonHeroDepth(s.enemies,actor));
        painted.feedback(this.feedback.accent(actor, reducedMotion.matches));
        const sample = painted.diagnostics();
        const key = [sample.actorId, sample.bodyId, sample.pose, sample.weaponId, sample.mirrored, sample.weaponFront, 'direct' in sample ? sample.direct.clip + '-' + sample.direct.frame : ''].join(':');
        if (!observedActors.has(key) && observedActors.size < 256) observedActors.set(key, sample);
        return;
      }
      let view = this.views.get(actor.id);
      const scale = player ? BODY_SCALE : BODY_SCALE * 1.3;
      if (!view) {
        const shadow=this.add.image(0,0,BODY_ATLAS,'shadow').setScale(player?0.48:0.65);
        const body=this.add.image(0,0,BODY_ATLAS,'body-0').setOrigin(0.5,BODY_FOOT_Y/BODY_FRAME_HEIGHT).setScale(scale);
        const weapon=this.add.image(0,0,BODY_ATLAS,'weapon-blade').setOrigin(0.5,144/192).setScale(scale*0.76);
        view={container:this.add.container(0,0,[shadow,body,weapon]).setName('actor-'+actor.id),body,weapon,health:this.add.graphics()};this.views.set(actor.id,view);
      }
      const p=project(actor.x,actor.y),face=project(actor.facing.x,actor.facing.y),left=face.x<0,sign=left?-1:1;
      const weapon=player?getWeapon(s):s.content.weapons[0]!,windup=actor.pose==='skill'?0.12:weapon.windup,frame=bodyFrame(actor,windup),hand=BODY_HANDS[frame]!;
      view.container.setPosition(p.x,p.y).setDepth(p.y+0.5).setAlpha(actor.hp>0?1:0.38);
      const color=player?getDefinition(s.content.heroes,s.activeHeroId).color:s.enemies.find(e=>e.id===actor.id)!.color;
      const channel=(shift:number)=>Math.round(155+((color>>shift)&255)*0.38);
      view.body.setFrame('body-'+frame).setFlipX(left).setTint((channel(16)<<16)|(channel(8)<<8)|channel(0));
      if (weapon.kind === 'bow') { const variant = weapon.appearance === 'composite' ? 1 : 0, held = heldBowFrames[variant]; view.weapon.setTexture('direct-held-bows', String(variant)).setOrigin(held.grip[0]/96, held.grip[1]/256).setScale(.42); }
      else view.weapon.setTexture(BODY_ATLAS, 'weapon-'+weapon.kind).setOrigin(.5,144/192).setScale(scale*.76);
      view.weapon.setVisible(actor.hp>0).setFlipX(left).setPosition(sign*(hand[0]-64)*scale,(hand[1]-BODY_FOOT_Y)*scale);
      const angle=actor.pose==='attack'||actor.pose==='skill'?(actor.poseTime<windup?-0.8:1.15):-0.18;
      view.weapon.setRotation(sign*angle);
      if(face.y<0&&actor.pose!=='attack'&&actor.pose!=='skill')view.container.moveBelow(view.weapon,view.body);else view.container.moveAbove(view.weapon,view.body);
      applyAccent(view.container, [], this.feedback.accent(actor, reducedMotion.matches));
      view.health.clear();
      if(!player&&actor.hp>0){const ratio=Math.max(0,Math.min(1,actor.hp/actor.maxHp));view.health.fillStyle(0x152b2a,.9).fillRoundedRect(p.x-38,p.y-178,76,10,5).fillStyle(color).fillRoundedRect(p.x-35,p.y-175,70*ratio,4,2).setDepth(p.y+2);}
    }
    private drawActors(s: GameState, delta: number): void {
      this.feedback.update(s, delta);
      this.sections?.update(s);
      this.worldArt?.update(s);
      this.arenaArt?.update(s);
      const actors:Actor[]=[s.player,...(this.location==='arena'?s.enemies:[])],ids=new Set(actors.map(a=>a.id));
      this.occluders.length=0;
      if(this.location==='arena'&&s.tactics?.dragon)(this.dragon??=dragonArt(this))(s,this.occluders);
      actors.forEach(a=>this.actor(a,s,a===s.player,delta));
      for(const [id,view]of this.views)if(!ids.has(id)){view.container.destroy(true);view.health.destroy();this.views.delete(id);}
      for(const [id,view]of this.paintedViews)if(!ids.has(id)){view.destroy();this.paintedViews.delete(id);}
      for(const [id,v]of this.wolfViews)if(!ids.has(id)){v.body.destroy();v.health.destroy();this.wolfViews.delete(id);}
      for(const [id,v]of this.sourceViews)if(!ids.has(id)){v.body.destroy();v.health.destroy();this.sourceViews.delete(id);}
      this.effects.clear(); this.feedbackInk.clear(); this.warningInk.clear();
      life(this.nature.clear(),s,reducedMotion.matches?0:s.time,welcome);
      if (artPilot) drawCombatArt(this.effects, s, projectileBaseline, feedbackBaseline);
      else for(const effect of s.effects){if(effect.kind==='dodge-dust'||!feedbackBaseline&&(effect.kind==='telegraph'||effect.kind==='slash'||effect.kind==='hit'||effect.melee))continue;if(effect.kind==='projectile-expire'||effect.projectile&&!projectileBaseline)continue;const p=project(effect.x,effect.y),alpha=Math.min(1,Math.max(0,effect.ttl/effect.maxTtl)),w=effect.radius*2*ISO_X*Math.SQRT2,h=effect.radius*2*ISO_Y*Math.SQRT2;
        this.effects.fillStyle(effect.color,effect.kind==='telegraph'?.13+.2*(1-alpha):alpha*.18).fillEllipse(p.x,p.y,w,h).lineStyle(effect.kind==='slash'?5:2.5,effect.color,.85*alpha+.1).strokeEllipse(p.x,p.y,w,h);
      }
      if(s.phase==='arena'&&s.tactics){
        const ring=(x:number,y:number,r:number,color:number,alpha:number)=>{const p=project(x,y);this.effects.fillStyle(color,alpha*.2).fillEllipse(p.x,p.y,r*2*ISO_X*Math.SQRT2,r*2*ISO_Y*Math.SQRT2).lineStyle(2.5,color,alpha).strokeEllipse(p.x,p.y,r*2*ISO_X*Math.SQRT2,r*2*ISO_Y*Math.SQRT2);};
        for(const cue of s.effects)if(cue.healed){
          const p=project(cue.x,cue.y),u=1-cue.ttl/cue.maxTtl;
          for(let n=0;n<3;n++){
            const t=u*4+n*2.094;
            this.effects.fillStyle(0x9dffc1,1-u*.65).fillCircle(p.x+Math.cos(t)*28,p.y-42-u*61+Math.sin(t)*9,4-u);
          }
        }
        for(const cue of s.effects)if(cue.parried||isWardAbsorption(cue)){
          const {x,y}=project(cue.x,cue.y),alpha=.3+.7*cue.ttl/cue.maxTtl;
          const g=this.effects.lineStyle(5,cue.parried?0xffdc88:0x9bfff2,alpha);
          if(cue.parried)g.lineBetween(x-15,y-80,x+15,y-50).lineBetween(x-15,y-50,x+15,y-80);
          else g.beginPath().moveTo(x,y-48).lineTo(x-15,y-60).lineTo(x-15,y-78)
            .lineTo(x,y-83).lineTo(x+15,y-78).lineTo(x+15,y-60).closePath().strokePath();
        }
        for(const z of s.tactics.zones)ring(z.x,z.y,z.radius,0xc0a1f2,.8);
      }
      drawSigns(this.effects,s,this.cameras.main.zoom);
      this.projectileFeel.update(this.effects, s);
      if (!feedbackBaseline) { drawFeedback(this.feedbackInk, this.feedback, reducedMotion.matches, fpsLimit); drawWarnings(this.warningInk, s); }
      if(s.waveArrival)for(const lane of arrivalPoints(s)){
        const p=project(lane.x,lane.y);
        const size=90+45*(s.waveArrival.tick-s.tick)/90;
        this.warningInk.lineStyle(5,0x4c2634).strokeEllipse(p.x,p.y,size,size*.5)
          .lineStyle(2,0xffd69a).strokeEllipse(p.x,p.y,size,size*.5);
      }
      const targetId=getView(s).targetId,target=s.enemies.find(e=>e.id===targetId&&e.hp>0);
      if(target){const p=project(target.x,target.y);this.effects.lineStyle(3,0xffdb9c,.95).strokeEllipse(p.x,p.y,95,46);}
      const p=project(s.player.x,s.player.y);
      // A selected distant head is still tracked, even if auto targets a nearer one.
      const pinned=s.targetId && s.enemies.find(e=>e.id===s.targetId&&e.hp>0);
      if(pinned && pinned.id!==targetId){
        const q=project(pinned.x,pinned.y);
        this.effects.lineStyle(3,0xace8fb,.92).strokeEllipse(q.x,q.y,88,41);
      }
      if(s.activeHeroId==='warden'||s.activeHeroId==='vanguard'){
        const guard=s.activeHeroId==='vanguard';
        const ink=this.effects.lineStyle(3,guard?0x8bf6d7:0xd9c0ff,.9);
        if(guard)ink.lineBetween(p.x-13,p.y+9,p.x,p.y+15).lineBetween(p.x,p.y+15,p.x+13,p.y+9);
        else ink.strokeEllipse(p.x,p.y+12,14,7).lineBetween(p.x-20,p.y+10,p.x-10,p.y+12).lineBetween(p.x+10,p.y+12,p.x+20,p.y+10);
      }
      if(s.aim){
        const preview=skillPreview(s,s.aim.skill);
        const range=getSkillRange(s,s.aim.skill),charm=s.aim.skill==='ability2'&&s.activeHeroId==='yaga'&&!!s.tactics;
        const point=charm?charmPlacement(s,s.aim.direction,s.aim.fraction):{x:s.player.x+s.aim.direction.x*range,y:s.player.y+s.aim.direction.y*range};
        const end=project(point.x,point.y),color=preview.status==='ready'?0xb4ffda:preview.status==='blocked'?0xff896b:0xffca71;
        if(preview.status!=='support'&&preview.status!=='locked'){
          this.effects.lineStyle(5,color,.75).lineBetween(p.x,p.y,end.x,end.y).fillStyle(color,.9).fillCircle(end.x,end.y,6);
          const sector=aimSector(s,s.aim.skill);
          if(!charm&&sector!==null&&s.progress.growth){
            const angle=Math.atan2(s.aim.direction.y,s.aim.direction.x);
            const arc=Array.from({length:29},(_,i)=>{
              const a=angle-sector+i*sector/14;
              return project(s.player.x+Math.cos(a)*range,s.player.y+Math.sin(a)*range);
            });
            const line=this.effects.lineStyle(2,color,.63);let previous=p;
            for(const q of [...arc,p]){line.lineBetween(previous.x,previous.y,q.x,q.y);previous=q;}
          }
          if(charm)this.effects.lineStyle(3,color,.9).strokeEllipse(end.x,end.y,zoneRadius(s)*2*ISO_X*Math.SQRT2,zoneRadius(s)*2*ISO_Y*Math.SQRT2);
        }
      }
      this.heroFoot=s.phase==='arena'?p:null;
      if(this.heroFoot){
        // A small high-contrast contact point remains above spells and scenery.
        // Leave the telegraph and the hero's boots visible through the gaps.
        const g=this.feedbackInk;
        for(const [color,width,r] of [[0x102630,6,6],[0xccfff5,3,3]] as const){
          g.lineStyle(width,color,.96).lineBetween(p.x-21,p.y,p.x-11,p.y).lineBetween(p.x+11,p.y,p.x+21,p.y)
            .fillStyle(color,.96).fillCircle(p.x,p.y,r);
        }
      }
      let focus=this.cameraTarget(s);
      if(welcome&&this.location==='world'){
        const {origin,point,start,region}=welcome,age=s.time-start;
        const duration=scenes[s.content.encounters.find(e=>e.restorationId===welcome?.id)!.id]?.duration??2.2;
        if(age>duration||s.phase!=='world'||region!==s.regionId||reducedMotion.matches||
            Math.hypot(s.player.x-origin.x,s.player.y-origin.y)>14)welcome=null;
        else{
          lightSweep(this.effects,point,age*2.2/duration);
          const weight=.52*Math.sin(Math.PI*age/duration);
          focus=this.safeCameraFocus(s,{x:focus.x+(point.x-focus.x)*weight,y:focus.y+(point.y-50-focus.y)*weight});
        }
      }
      if(!this.focus)this.focus={...focus};
      const t=delta>0?1-Math.exp(-delta/160):1;this.focus.x+=(focus.x-this.focus.x)*t;this.focus.y+=(focus.y-this.focus.y)*t;
      this.focus=this.safeCameraFocus(s,this.focus);
      const kick=this.impulse.update(s,delta,reducedMotion.matches,!sensoryBaseline&&!options.isPaused?.());
      this.cameras.main.centerOn(this.focus.x+kick.x/this.cameras.main.zoom,this.focus.y+kick.y/this.cameras.main.zoom);
    }
    targetAt(clientX: number, clientY: number): string | undefined {
      if(!canvas)return;
      const rect=canvas.getBoundingClientRect(),at=this.cameras.main.getWorldPoint((clientX-rect.left)*this.scale.width/rect.width,(clientY-rect.top)*this.scale.height/rect.height);
      const s=options.getState();
      if(s.tactics?.dragon){
        const distance=(e:Enemy)=>{const p=headPose(e).point;return Math.hypot(p.x-at.x,p.y-at.y);};
        return s.enemies.filter(e=>e.hp>0&&distance(e)<61).sort((a,b)=>distance(a)-distance(b))[0]?.id;
      }
      return options.getState().enemies.filter(e=>e.hp>0).sort((a,b)=>{const pa=project(a.x,a.y),pb=project(b.x,b.y);return Math.hypot(pa.x-at.x,pa.y-50-at.y)-Math.hypot(pb.x-at.x,pb.y-50-at.y);}).find(e=>{const p=project(e.x,e.y);return Math.hypot(p.x-at.x,p.y-50-at.y)<85;})?.id;
    }
    clearFeedback(): void { this.occluders.length=0; this.heroFoot=null; this.impulse.reset(options.getState()); if(this.focus)this.cameras.main.centerOn(this.focus.x,this.focus.y); this.feedback.reset(options.getState()); this.effects.clear(); this.feedbackInk.clear(); this.warningInk.clear(); }
    counts(){return{actorViews:this.views.size+this.paintedViews.size+this.wolfViews.size+this.sourceViews.size,dynamicBodies:this.physics.world.bodies.size,staticBodies:this.physics.world.staticBodies.size,displayObjects:this.children.length,cameraZoom:this.cameras.main.zoom};}
    artState(){return{sections:this.sections?.diagnostics()??null,feedback:{...this.feedback.diagnostics(),heroFoot:this.heroFoot,occluders:[...this.occluders],warningDepth:this.warningInk.depth,warningCommands:this.warningInk.commandBuffer.length,commands:this.feedbackInk.commandBuffer.length,reducedMotion:reducedMotion.matches},projectiles:this.projectileFeel.diagnostics(options.getState()),terrain:this.worldArt?.terrainDiagnostics()??this.arenaArt?.terrainDiagnostics()??null,atmosphere:this.worldArt?.atmosphereDiagnostics()??this.arenaArt?.atmosphereDiagnostics()??null,bridge:this.worldArt?.bridge??null,workshop:this.worldArt?.workshop??null,arena:this.arenaArt?.arenaId??null,meadow:this.worldArt?.meadowDiagnostics()??this.arenaArt?.meadowDiagnostics()??null,actors:[...this.paintedViews.values()].map(view=>view.diagnostics()),camera:{scrollX:this.cameras.main.scrollX,scrollY:this.cameras.main.scrollY,zoom:this.cameras.main.zoom,impulse:this.impulse.diagnostics()}};}
  }
  const pointer=(event:PointerEvent)=>{if(options.getState().phase==='arena'&&active){event.preventDefault();options.onTarget(active.targetAt(event.clientX,event.clientY));}};
  const lost=(event:Event)=>{event.preventDefault();contextLost=true;game.pause();options.onContextLost();};
  const restored=()=>{contextLost=false;options.onContextRestored();};
  const rendered=()=>{renderFrames++;};
  game=new Phaser.Game({type:Phaser.WEBGL,parent:host,width:Math.max(1,host.clientWidth),height:Math.max(1,host.clientHeight),backgroundColor:'#1a3832',scale:{mode:Phaser.Scale.RESIZE,autoCenter:Phaser.Scale.CENTER_BOTH},render:{antialias:true,roundPixels:false},fps:{target:60,limit:fpsLimit,smoothStep:false},input:{keyboard:false,mouse:false,touch:false},audio:{noAudio:true},physics:{default:'arcade',arcade:{gravity:{x:0,y:0},debug:false,customUpdate:true}},scene:[new BootScene(),new PlayScene('world'),new PlayScene('arena')],callbacks:{postBoot:(booted:Phaser.Game)=>{canvas=booted.canvas;canvas.setAttribute('aria-label','Карта мира и арена');canvas.addEventListener('pointerdown',pointer);canvas.addEventListener('webglcontextlost',lost);canvas.addEventListener('webglcontextrestored',restored);booted.events.on(Phaser.Core.Events.POST_RENDER,rendered);}}});
  return {
    mapTextures:()=>game.textures,
    illustrate:(canvas,id)=>paintPage(game.textures,canvas,id),
    welcome:id=>{if(!reducedMotion.matches)welcome=celebration(options.getState(),id);},
    prepareAssets: async progress => { if (factoryResidency) await factoryResidency.prepare(progress); },
    releasePreparedAssets: () => factoryResidency?.releasePrepared(),
    async prepareEncounter(encounterId,content=options.getState().content){
      if(!active||destroyed||contextLost)throw Error('Scene unavailable');
      const encounter=getDefinition(content.encounters,encounterId);
      const defs=encounter.enemySpawns.map(spawn=>getDefinition(content.enemies,spawn.enemyId));
      const assets=[...(defs.some(d=>d.art==='dragon')?creatureData.assets.filter(a=>creatureData.dragonAssets.includes(a.key)):[]),...(defs.some(d=>d.art==='wolf')?wolfAssets:[]),...bestiaryAssets(defs.filter(d=>d.art==='bestiary').map(d=>d.id))];
      if(!assets.length)return;
      const bytes=assets.reduce((sum,a)=>sum+a.width*a.height*4,0)+(factoryResidency?.diagnostics().estimatedRgbaBytes??0);
      if(bytes>48*1024*1024)throw Error('Encounter image budget exceeded');
      creatures??=new CreaturePacks(active,import.meta.env.BASE_URL);encounterPinned=true;
      const commit=await creatures.prepare(assets);commit();
    },
    cancelEncounterPreparation(){creatures?.cancel();},
    releaseEncounterPreparation(){encounterPinned=false;},
    moveActors:(requests,walls,bounds,dt)=>{if(!active||destroyed||contextLost)throw new Error('Physics scene unavailable');return active.move(requests,walls,bounds,dt);},
    setFps(fps){fpsLimit=fps;game.loop.setFPSLimit(fps);},pause(){if(!destroyed){active?.clearFeedback();game.pause();}},resume(){if(!destroyed&&!contextLost&&!document.hidden)game.resume();},
    destroy(){if(destroyed)return;factoryResidency?.destroy();creatures?.destroy();destroyed=true;ready=false;canvas?.removeEventListener('pointerdown',pointer);canvas?.removeEventListener('webglcontextlost',lost);canvas?.removeEventListener('webglcontextrestored',restored);game.events.off(Phaser.Core.Events.POST_RENDER,rendered);game.destroy(true);},
    diagnostics(){
      const counts=active?.counts(),scenery=active?.artState();
      const loaded=artPilot&&!destroyed?WORLD_ASSETS.filter(asset=>game.textures.exists(asset.key)).map(asset=>asset.id):[];
      const missing=artPilot?WORLD_ASSETS.filter(asset=>!loaded.includes(asset.id)).map(asset=>asset.id):[];
      const actorsLoaded=artPilot&&!destroyed?requiredActorTextures.filter(asset=>game.textures.exists(asset.key)).map(asset=>asset.id):[];
      const actorsMissing=artPilot?requiredActorTextures.filter(asset=>!actorsLoaded.includes(asset.id)).map(asset=>asset.id):[];
      return{ready,contextLost,fpsLimit,activeScene:active?.scene.key??'boot',canvasCount:host.querySelectorAll('canvas').length,actorViews:counts?.actorViews??0,dynamicBodies:counts?.dynamicBodies??0,staticBodies:counts?.staticBodies??0,physicsSteps,renderFrames,textureCount:destroyed?0:Object.keys(game.textures.list).length,cameraZoom:counts?.cameraZoom??0,displayObjects:counts?.displayObjects??0,
        art:{mapSurfaceKeys:game.textures.getTextureKeys().filter(key=>key.startsWith('map-section-')),sections:scenery?.sections??null,residency:factoryResidency?.diagnostics()??null,creatureResidency:creatures?.diagnostics()??null,feedback:scenery?.feedback??null,projectiles:scenery?.projectiles??null,softShadowKeys:game.textures.getTextureKeys().filter(key=>key.startsWith('scenery-soft-')),atmosphereTextureCount:game.textures.getTextureKeys().filter(key=>key==='scene-atmosphere-soft').length,arenaSurfaceCount:game.textures.getTextureKeys().filter(key=>key==='arena-landscape-surface').length,atmosphere:scenery?.atmosphere??null,landscapeSurfaceCount:game.textures.getTextureKeys().filter(key=>key==='world-landscape-surface').length,mode:artPilot?'pilot':'baseline',ready:artPilot&&!destroyed&&missing.length===0&&actorsMissing.length===0,loaded,missing,bridge:scenery?.bridge??null,workshop:scenery?.workshop??null,arena:scenery?.arena??null,meadow:scenery?.meadow??null,terrain:scenery?.terrain??null,camera:scenery?.camera??{scrollX:0,scrollY:0,zoom:0},actors:{ready:artPilot&&!destroyed&&actorsMissing.length===0,loaded:actorsLoaded,missing:actorsMissing,views:scenery?.actors??[],observed:[...observedActors.values()],directLoaded:artPilot?requiredDirectAssets.filter(asset=>game.textures.exists(asset.key)).map(asset=>asset.id):[],directMissing:artPilot?requiredDirectAssets.filter(asset=>!game.textures.exists(asset.key)).map(asset=>asset.id):[]}}};
    }
  };
}


