
import { PlayerObject } from "skin3d";


const HANG_Y = -2;
const HANG_Z = -2;

const TORSO_REST: readonly [number, number, number] = [0, -6, 0];


function torsoLean(q: Quaternion): number {
  const down = new Vector3(0, -1, 0).applyQuaternion(q);
  return Math.atan2(-down.z, -down.y);
}


export type CosmeticAnchorName =
  | "root"
  | "head"
  | "body"
  | "cape"
  | "rightArm"
  | "leftArm"
  | "rightLeg"
  | "leftLeg";
import {
  inferModelType,
  isTextureSource,
  loadCapeToCanvas,
} from "skinview-utils";
import { canvasClassicArmsMissing, loadSkinCanvas } from "./skin-legacy";
import { loadSkinImage } from "./skin-image";
import {
  AxesHelper,
  BoxHelper,
  CameraHelper,
  CanvasTexture,
  Clock,
  ColorManagement,
  DirectionalLightHelper,
  GridHelper,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  type Quaternion,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { MOUSE } from "three";
import { configureSkinCanvasTexture, sanitizeSkinCanvas } from "./skin-texture";
import {
  fitObjectToFrame,
  measureObjectFrame,
  type FrameFitOptions,
  type FrameFitResult,
  type FrameMeasure,
  type NdcBox,
} from "./camera-framing";
import {
  applySkinUVInsets,
  SKIN_OUTER_UV_INSET_TEXELS,
  SKIN_UV_INSET_TEXELS,
} from "./skin-uv-inset";
import { applyStockLegPose } from "./skin-leg-stock";
import { OuterVoxelLayers } from "./skin-outer-voxel";
import { CapeRig } from "./cape-rig";
import {
  animationControlsLegs,
  applyPose,
  blendPoses,
  BustPoseAnimation,
  capeSwing,
  capturePose,
  CoolPoseAnimation,
  easeOutCubic,
  HeroIdleAnimation,
  resetLimbPose,
  type PoseSnapshot,
  type ShotPresetId,
  type SkinAnimation,
} from "./skin-animations";
import { bodyWorldPosition, feetWorldPosition, PixelParticles } from "./pixel-particles";
import {
  configureProductRenderer,
  createFloorAndContactShadow,
  enableShadows,
  logShadowDiagnostics,
  normalizeSkinDepthBias,
  ProductLighting,
  setupProductLighting,
  setupSceneEnvironment,
  tuneSkinMaterials,
} from "./product-visuals";
import { StudioAtmosphere, STUDIO_CLEAR_COLOR } from "./studio-atmosphere";
import { StudioPostFx } from "./studio-postfx";
import { currentDeviceTier, currentSceneFpsCap, maxCanvasPixelRatio, noteWebviewGpu } from "../../../lib/deviceTier";
import {
  DEFAULT_SKIN_DEBUG_OPTIONS,
  SkinModelType,
  type CameraSettings,
  type EngineOptions,
  type LightSettings,
  type PresentationMode,
  type SkinDebugOptions,
  type SkinDebugStats,
  type SkinSource,
} from "../types";

export type { EngineOptions, SkinSource, CameraSettings, LightSettings, PresentationMode, SkinDebugStats, SkinDebugOptions };
export type { ShotPresetId };
export { DEFAULT_SKIN_DEBUG_OPTIONS };


export const ENGINE_DISPLAY_NAME = "Mine3D Embedded";

export const ENGINE_VERSION = "0.3.4";

const MAX_PIXEL_RATIO = 2;

const SUPERSAMPLE_FACTOR = 2;
const SUPERSAMPLE_MAX_PIXEL_RATIO = 3;
const SUPERSAMPLE_LONG_SIDE_BUDGET = 1100;

const LOOK_YAW_LIMIT = 1.22;
const LOOK_YAW_SPEED = 4;
const LOOK_YAW_RATE = 9;
const LOOK_AIM_RATE = 12;
const LOOK_WEIGHT_RATE = 5;

const QUALITY_TARGET_FPS = 45;
const QUALITY_WINDOW_SEC = 2.5;

const FRAME_SLACK_MS = 1.5;
const QUALITY_LOW_PIXEL_RATIO = 1.5;
const QUALITY_LOW_SHADOW_MAP = 1024;


const CAMERA_NEAR = 1;
const CAMERA_FAR = 500;


export const DEFAULT_CAMERA_SETTINGS: CameraSettings = {
  fov: 20,
  zoom: 1.16,
  lookTargetY: 0.5,
  distance: 110,
  autoRotate: false,
  minPolarAngleDeg: 39,
  maxPolarAngleDeg: 96,
};


function toSkin3dModelType(type: SkinModelType): "default" | "slim" {
  return type === SkinModelType.Slim ? "slim" : "default";
}


export interface StageSpot {
  x: number;
  z: number;
  yaw: number;
}


export interface PartnerFigure {
  skin: SkinSource;
  slim: boolean;
  animation: SkinAnimation;
  stage: () => { main: StageSpot; partner: StageSpot };
}

interface PartnerState {
  object: PlayerObject;
  spot: Group;
  texture: CanvasTexture;
  animation: SkinAnimation;
  freeLegs: boolean;
  stage: PartnerFigure["stage"];
}



export interface ExtraFigure {
  skin: SkinSource;
  slim: boolean;
  animation: SkinAnimation;
  at: { x: number; y: number; z: number; yaw: number };
}

interface ExtraState {
  object: PlayerObject;
  spot: Group;
  texture: CanvasTexture;
  animation: SkinAnimation;
}

export interface PoseHookContext {
  head: Object3D;
  camera: PerspectiveCamera;
  canvas: HTMLCanvasElement;
  
  dt: number;
  
  facing: number;
  
  idle: boolean;
}


export class SkinViewEngine {
  readonly canvas: HTMLCanvasElement;
  readonly controls: OrbitControls;
  
  readonly idleAnimation: HeroIdleAnimation;
  
  readonly lighting: ProductLighting;

  private readonly scene: Scene;
  private readonly camera: PerspectiveCamera;
  private readonly renderer: WebGLRenderer;
  private readonly playerObject: PlayerObject;
  private readonly capeRig: CapeRig;
  private _cosmetics: { part: Object3D; object: Object3D }[] = [];
  

  private _cosmeticCape = false;
  
  private _swaying: Object3D[] = [];
  
  private _fastened: Object3D[] = [];
  private readonly playerWrapper: Group;
  
  private readonly _mainSpot = new Group();
  private _partner: PartnerState | null = null;
  private _extras: ExtraState[] = [];
  private _extrasTicket = 0;
  private _soloFrame = false;
  private readonly _props: Object3D[] = [];
  private _partnerTicket = 0;
  private readonly skinCanvas: HTMLCanvasElement;
  private readonly capeCanvas: HTMLCanvasElement;
  private readonly clock: Clock;
  private readonly lookTarget: Vector3;
  private readonly _floor: Mesh;
  private readonly _ground: Mesh;
  private readonly _contactShadow: Mesh;
  private readonly _atmosphere: StudioAtmosphere;
  
  private _postFx: StudioPostFx | null = null;
  
  private readonly _outerVoxels = new OuterVoxelLayers();

  private skinTexture: CanvasTexture | null = null;
  private capeTexture: CanvasTexture | null = null;
  private _envMap: Texture | null = null;
  private _animation: SkinAnimation | null;
  private _freeLegs = false;
  private _transparent = false;
  private _presentation: PresentationMode = "full";
  
  private _blendFrom: PoseSnapshot | null = null;
  private _blendElapsed = 0;
  
  private readonly _blendDuration = 0.12;
  
  private _cursorFollow = false;
  private _cursorAimX = 0;
  private _cursorAimY = 0;
  private _smoothAimX = 0;
  private _smoothAimY = 0;
  private _autoDetectModel: boolean;
  private _modelType: SkinModelType;
  
  private _requestedModelType: SkinModelType;
  private _skinLoaded = false;
  
  private _debugEnabled = false;
  private _debugOpts: SkinDebugOptions = { ...DEFAULT_SKIN_DEBUG_OPTIONS };
  private _hitboxHelper: BoxHelper | null = null;
  private _partHitboxHelpers: BoxHelper[] = [];
  private _axesHelper: AxesHelper | null = null;
  private _gridHelper: GridHelper | null = null;
  private _lightHelper: DirectionalLightHelper | null = null;
  private _shadowCameraHelper: CameraHelper | null = null;
  private _lookTargetHelper: Mesh | null = null;
  private _savedAutoRotate: boolean | null = null;
  private _gpuRenderer = "";
  private _gpuVendor = "";
  private _webglApi = "";
  private _fps = 0;
  private _fpsMin = 0;
  private _fpsAvg = 0;
  private _fpsMax = 0;
  private _frameMs = 0;
  private _fpsFrames = 0;
  private _fpsElapsed = 0;
  private readonly _fpsSamples: number[] = [];
  private _running = false;
  private _rafId = 0;
  
  private _minFrameMs = 0;
  private _nextFrameAt = 0;
  private _shadersStale = true;
  private _compiling = false;
  private _frameOwed = false;
  private _resizeObserver: ResizeObserver | null = null;
  private _zoom: number;
  private _fov: number;
  private _disposed = false;
  private readonly _uvInsetTexels: number;
  private readonly _outerUvInsetTexels: number;
  private readonly _raycaster = new Raycaster();
  private readonly _pointerNdc = new Vector2();
  private readonly _feetWorld = new Vector3();
  private readonly _particles = new PixelParticles();
  private _particlesEnabled = true;
  private _lookWeight = 0;
  private _lookYaw = 0;
  
  private _poseHook: ((ctx: PoseHookContext) => void) | null = null;
  private _qualityLevel = 0;
  private _qualityElapsed = 0;
  
  private _nudgePointerId: number | null = null;
  private _nudgePointerHit = false;
  private _nudgePointerX = 0;
  private _nudgePointerY = 0;
  private _nudgeUnbind: (() => void) | null = null;
  private _dressElapsed = -1;
  private _dressBaseYaw = 0;
  private static readonly DRESS_DURATION = 1.15;
  private _shotPreset: ShotPresetId | null = null;
  
  private readonly _enableEffects: boolean;
  
  private _basePixelRatio = 1;

  constructor(canvas: HTMLCanvasElement, options: EngineOptions = {}) {
    this.canvas = canvas;
    this._autoDetectModel = options.autoDetectModel ?? true;
    this._modelType = options.modelType ?? SkinModelType.Classic;
    this._requestedModelType = this._modelType;
    this._zoom = options.zoom ?? DEFAULT_CAMERA_SETTINGS.zoom;
    this._fov = options.fov ?? DEFAULT_CAMERA_SETTINGS.fov;
    this._uvInsetTexels = options.uvInsetTexels ?? SKIN_UV_INSET_TEXELS;
    this._outerUvInsetTexels = options.outerUvInsetTexels ?? SKIN_OUTER_UV_INSET_TEXELS;
    this._enableEffects = options.enableEffects !== false;
    this.lookTarget = new Vector3(0, DEFAULT_CAMERA_SETTINGS.lookTargetY, 0);

    this.skinCanvas = document.createElement("canvas");
    this.capeCanvas = document.createElement("canvas");
    this.clock = new Clock();

    this.idleAnimation = new HeroIdleAnimation();
    if (options.idleAnimation === false) {
      this._animation = null;
    } else if (options.idleAnimation && typeof options.idleAnimation === "object") {
      this._animation = options.idleAnimation;
    } else {
      this._animation = this.idleAnimation;
    }
    this._freeLegs = animationControlsLegs(this._animation);

    
    ColorManagement.enabled = true;
    this.scene = new Scene();
    this._atmosphere = new StudioAtmosphere();
    this.scene.background = this._atmosphere.backgroundTexture;
    this.scene.add(this._atmosphere.group);
    this.lighting = setupProductLighting(this.scene);
    const floorParts = createFloorAndContactShadow(this.scene);
    this._floor = floorParts.floor;
    this._ground = floorParts.ground;
    this._contactShadow = floorParts.contactShadow;

    
    
    this.camera = new PerspectiveCamera(this._fov, 1, CAMERA_NEAR, CAMERA_FAR);

    
    this.renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: options.antialias ?? true,
      preserveDrawingBuffer: options.preserveDrawingBuffer === true,
      alpha: true,
      premultipliedAlpha: options.premultipliedAlpha === true,
      powerPreference: "high-performance",
    });
    
    
    this._readGpuInfo();
    noteWebviewGpu(this._gpuRenderer);
    this.setMaxFps(currentSceneFpsCap());
    this._basePixelRatio = this._targetPixelRatio(options.transparent === true);
    this.renderer.setPixelRatio(this._basePixelRatio);
    this.renderer.setClearColor(0x222222, 1);
    this.renderer.sortObjects = true;
    configureProductRenderer(this.renderer);

    this._envMap = setupSceneEnvironment(this.scene, this.renderer);

    
    if (this._enableEffects && !options.transparent) {
      this._postFx = new StudioPostFx(this.renderer, this.scene, this.camera);
      this._postFx.setPixelRatio(this.renderer.getPixelRatio());
    }

    
    this.playerObject = new PlayerObject();
    this.capeRig = new CapeRig(this.playerObject.cape);
    this.playerObject.name = "player";
    this.playerObject.skin.visible = false;
    this.playerObject.cape.visible = false;
    this.playerObject.elytra.visible = false;
    this.playerObject.ears.visible = false;
    this.playerObject.skin.modelType = toSkin3dModelType(this._modelType);
    this._applyLegPoseCorrection();
    this._configureSkinMeshRendering();
    this._applySkinUVInsets();
    tuneSkinMaterials(this.playerObject.skin, this._envMap);
    enableShadows(this.playerObject.skin);
    if (options.debugShadows) {
      logShadowDiagnostics(this.playerObject, this.lighting.key);
    }

    this.playerWrapper = new Group();
    this._mainSpot.add(this.playerObject);
    this.playerWrapper.add(this._mainSpot);
    this.scene.add(this.playerWrapper);
    this.scene.add(this._particles.group);

    
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = true;
    this.controls.panSpeed = 0.6;
    this.controls.rotateSpeed = 0.85;
    this.controls.zoomSpeed = 1.1;
    this.controls.minDistance = 18;
    this.controls.maxDistance = DEFAULT_CAMERA_SETTINGS.distance;
    this.controls.minPolarAngle = (DEFAULT_CAMERA_SETTINGS.minPolarAngleDeg * Math.PI) / 180;
    this.controls.maxPolarAngle = (DEFAULT_CAMERA_SETTINGS.maxPolarAngleDeg * Math.PI) / 180;
    this.controls.mouseButtons = {
      LEFT: MOUSE.ROTATE,
      MIDDLE: MOUSE.DOLLY,
      RIGHT: MOUSE.PAN,
    };
    this.controls.enabled = options.enableControls !== false;
    if (this.controls.enabled) {
      this._setupAltPan(canvas);
    }
    this._setupPlayerNudge(canvas);
    this.controls.target.copy(this.lookTarget);

    this.resetCameraPose();

    if (options.autoResize !== false) {
      this._setupAutoResize(canvas);
    } else {
      this.setSize(canvas.clientWidth || 300, canvas.clientHeight || 400);
    }

    if (options.transparent) this.setTransparentBackground(true);
    if (options.presentation === "bust") this.setPresentationMode("bust");
  }

  
  get animation(): SkinAnimation | null {
    return this._animation;
  }

  
  setAnimation(animation: SkinAnimation | null): void {
    
    
    
    const skin = this.playerObject.skin as unknown as Record<string, { userData?: Record<string, unknown>; position?: { set(x: number, y: number, z: number): void }; visible?: boolean } | undefined>;
    for (const name of ["head", "body", "leftArm", "rightArm", "leftLeg", "rightLeg"]) {
      const part = skin[name];
      const rest = part?.userData?.["epochRest"] as [number, number, number] | undefined;
      if (rest && part?.position) part.position.set(rest[0], rest[1], rest[2]);
      if (part?.userData?.["epochGone"]) {
        part.userData["epochGone"] = false;
        part.visible = true;
      }
    }
    
    const capeRest = this.playerObject.cape.userData?.["epochRest"] as [number, number, number] | undefined;
    if (capeRest) this.playerObject.cape.position.set(capeRest[0], capeRest[1], capeRest[2]);
    if (this.playerObject.cape.userData["epochGone"]) {
      this.playerObject.cape.userData["epochGone"] = false;
      this.playerObject.cape.visible = !this._cosmeticCape;
    }
    
    this._blendFrom = capturePose(this.playerObject);
    this._blendElapsed = 0;
    this._animation = animation;
    this._freeLegs = animationControlsLegs(animation);
    if (animation) animation.progress = 0;
    this._syncIdleModelSlim();
    this._syncIdleLookSuppression();
    
    if (!(animation instanceof HeroIdleAnimation)) {
      this._cursorAimX = 0;
      this._cursorAimY = 0;
    }
  }

  
  setCursorFollow(enabled: boolean): void {
    this._cursorFollow = enabled;
    if (!enabled) {
      this._cursorAimX = 0;
      this._cursorAimY = 0;
    }
    this._syncIdleLookSuppression();
  }

  
  setPoseHook(fn: ((ctx: PoseHookContext) => void) | null): void {
    this._poseHook = fn;
  }

  private _runPoseHook(dt: number): void {
    const fn = this._poseHook;
    if (!fn) return;
    const viewYaw = Math.atan2(
      this.camera.position.x - this.playerWrapper.position.x,
      this.camera.position.z - this.playerWrapper.position.z,
    );
    const d = viewYaw - (this.playerWrapper.rotation.y + this.playerObject.rotation.y);
    const idleAnim = this._animation instanceof HeroIdleAnimation ? this._animation : null;
    fn({
      head: this.playerObject.skin.head,
      camera: this.camera,
      canvas: this.canvas,
      dt,
      facing: Math.atan2(Math.sin(d), Math.cos(d)),
      idle: !!idleAnim && !idleAnim.blocksCursorLook,
    });
  }

  
  private _syncIdleLookSuppression(): void {
    if (this._animation instanceof HeroIdleAnimation) {
      this._animation.suppressAutoLook = this._cursorFollow;
    }
  }

  private _syncIdleModelSlim(): void {
    if (this._animation instanceof HeroIdleAnimation) {
      this._animation.modelSlim = this._modelType === SkinModelType.Slim;
    }
  }

  get cursorFollow(): boolean {
    return this._cursorFollow;
  }

  
  setCursorAim(x: number, y: number): void {
    this._cursorAimX = Math.max(-1.4, Math.min(1.4, x));
    this._cursorAimY = Math.max(-1.25, Math.min(1.25, y));
  }

  
  nudge(): boolean {
    if (!(this._animation instanceof HeroIdleAnimation)) return false;
    return this._animation.nudge();
  }

  get shotPreset(): ShotPresetId | null {
    return this._shotPreset;
  }

  
  applyShotPreset(id: ShotPresetId): void {
    this._shotPreset = id;
    this.setCursorFollow(false);
    this.setCursorAim(0, 0);
    const bustLike = id === "bust" || id === "discord";
    this.playerObject.skin.leftLeg.visible = !bustLike;
    this.playerObject.skin.rightLeg.visible = !bustLike;
    this.setPlayerYaw(id === "back" ? Math.PI : 0);

    if (id === "hero") this.setAnimation(new CoolPoseAnimation());
    else if (id === "bust") this.setAnimation(new BustPoseAnimation(0));
    else if (id === "discord") this.setAnimation(new BustPoseAnimation(1));
    else this.setAnimation(new HeroIdleAnimation());

    this.resetCameraPose();
  }

  
  clearShotPreset(): void {
    this._shotPreset = null;
    this.playerWrapper.rotation.y = 0;
    if (this._presentation === "full") {
      this.playerObject.skin.leftLeg.visible = true;
      this.playerObject.skin.rightLeg.visible = true;
    }
    this.setPlayerYaw(0);
  }

  get transparentBackground(): boolean {
    return this._transparent;
  }

  
  setTransparentBackground(enabled: boolean): void {
    this._transparent = enabled;
    
    
    if (this._qualityLevel === 0) this._applyPixelRatio(this._targetPixelRatio(enabled));
    if (enabled) {
      this.scene.background = null;
      this.renderer.setClearColor(0x000000, 0);
      this._floor.visible = false;
      this._ground.visible = false;
      this._contactShadow.visible = false;
      this._atmosphere.setVisible(false);
      this._postFx?.setBloomBoost(0);
    } else {
      this.scene.background = this._atmosphere.backgroundTexture;
      this.renderer.setClearColor(STUDIO_CLEAR_COLOR, 1);
      if (this._debugEnabled) this._applySceneVisibility();
      else {
        this._floor.visible = true;
        this._ground.visible = true;
        this._contactShadow.visible = true;
        this._atmosphere.setVisible(true);
      }
    }
  }

  setContactShadowVisible(visible: boolean): void {
    this._contactShadow.visible = visible;
  }

  setBodyPartsVisible(visible: boolean): void {
    const skin = this.playerObject.skin;
    skin.body.visible = visible;
    skin.leftArm.visible = visible;
    skin.rightArm.visible = visible;
    skin.leftLeg.visible = visible;
    skin.rightLeg.visible = visible;
  }

  get presentationMode(): PresentationMode {
    return this._presentation;
  }

  
  setPresentationMode(mode: PresentationMode): void {
    this._presentation = mode;
    if (this._debugEnabled) this._applySkinPartVisibility();
    else this._applyPresentationVisibility();

    if (mode === "bust") {
      this.setTransparentBackground(true);
      this.setAnimation(new BustPoseAnimation());
    }
  }

  
  async setSkin(source: SkinSource): Promise<void> {
    const hadSkin = this.playerObject.skin.visible;
    const resolved = isTextureSource(source)
      ? source
      : await loadSkinImage(source as string);

    loadSkinCanvas(this.skinCanvas, resolved);
    sanitizeSkinCanvas(this.skinCanvas);
    this._skinLoaded = true;
    this.recreateSkinTexture();
    this._syncModelAndUVsAfterSkinLoad();
    tuneSkinMaterials(this.playerObject.skin, this._envMap, this.skinTexture);
    
    this._configureSkinMeshRendering();
    enableShadows(this.playerObject.skin);

    this.playerObject.skin.visible = true;
    this._shadersStale = true;
    
    if (this._debugEnabled) this._syncDebugOverlays();
    else this._applyPresentationVisibility();
    this._syncIdleModelSlim();

    
    if (hadSkin && this._enableEffects) this._playDressEffect();
  }

  
  private _syncModelAndUVsAfterSkinLoad(): void {
    if (this._autoDetectModel) {
      const inferred = inferModelType(this.skinCanvas);
      this.setModelType(
        inferred === "slim" ? SkinModelType.Slim : SkinModelType.Classic,
      );
    } else {
      const fitted = this._modelTypeForSkin(this._requestedModelType);
      if (fitted !== this._modelType) this._applyModelType(fitted);
      else this._applySkinUVInsets();
    }
  }

  
  async loadSkin(source: string): Promise<void> {
    await this.setSkin(source);
  }

  
  async setCape(source: SkinSource | null): Promise<void> {
    if (source === null) {
      this.clearCape();
      return;
    }

    const resolved = isTextureSource(source)
      ? source
      : await loadSkinImage(source as string);

    loadCapeToCanvas(this.capeCanvas, resolved);
    this.recreateCapeTexture();
    this.playerObject.backEquipment = "cape";
    if (this._cosmeticCape) this.playerObject.cape.visible = false;
    this._shadersStale = true;
  }

  
  clearCape(): void {
    this.playerObject.backEquipment = null;
    this.playerObject.cape.map = null;
    this.playerObject.elytra.map = null;
    this.capeTexture?.dispose();
    this.capeTexture = null;
  }

  
  async loadCape(source: SkinSource | null): Promise<void> {
    await this.setCape(source);
  }

  
  setModelType(type: SkinModelType): void {
    this._requestedModelType = type;
    this._applyModelType(this._modelTypeForSkin(type));
  }

  
  private _modelTypeForSkin(type: SkinModelType): SkinModelType {
    if (type !== SkinModelType.Classic || !this._skinLoaded) return type;
    return canvasClassicArmsMissing(this.skinCanvas) ? SkinModelType.Slim : type;
  }

  private _applyModelType(type: SkinModelType): void {
    this._modelType = type;
    this.playerObject.skin.modelType = toSkin3dModelType(type);
    this._applySkinUVInsets();
    
    this._rebuildOuterVoxels();
    this._syncIdleModelSlim();
    this._shadersStale = true;
  }

  get modelType(): SkinModelType {
    return this._modelType;
  }

  
  setDebugEnabled(enabled: boolean): void {
    this._debugEnabled = !!enabled;
    this._syncDebugOverlays();
  }

  getDebugEnabled(): boolean {
    return this._debugEnabled;
  }

  
  setDebugOptions(partial: Partial<SkinDebugOptions>): void {
    this._debugOpts = { ...this._debugOpts, ...partial };
    this._syncDebugOverlays();
  }

  getDebugOptions(): SkinDebugOptions {
    return { ...this._debugOpts };
  }

  
  getDebugStats(): SkinDebugStats {
    const render = this.renderer.info.render;
    const memory = this.renderer.info.memory;
    const programs = this.renderer.info.programs?.length ?? 0;
    const budgetMs = 1000 / 60;
    const gpuLoad = Math.min(999, Math.round((this._frameMs / budgetMs) * 100));
    const el = this.renderer.domElement;
    const animName = this._animation
      ? (this._animation.constructor?.name || "SkinAnimation")
      : "none";
    return {
      engine: ENGINE_DISPLAY_NAME,
      engineVersion: ENGINE_VERSION,
      fps: this._fps,
      fpsMin: this._fpsMin,
      fpsAvg: this._fpsAvg,
      fpsMax: this._fpsMax,
      frameMs: Math.round(this._frameMs * 10) / 10,
      gpu: this._gpuRenderer || "Unknown GPU",
      gpuVendor: this._gpuVendor || "Unknown",
      webgl: this._webglApi || "WebGL",
      gpuLoad,
      width: el.clientWidth || 0,
      height: el.clientHeight || 0,
      bufferWidth: el.width || 0,
      bufferHeight: el.height || 0,
      pixelRatio: Math.round(this.renderer.getPixelRatio() * 100) / 100,
      drawCalls: render.calls,
      triangles: render.triangles,
      geometries: memory.geometries,
      textures: memory.textures,
      programs,
      postFx:
        this._postFx && !this._transparent && this._debugOpts.postFx
          ? "bloom+SMAA"
          : "direct",
      skinType: this._modelType,
      hasCape: !!(this.capeTexture && this.playerObject.cape.visible),
      hasElytra: !!this.playerObject.elytra.visible,
      presentation: this._presentation,
      animation: animName,
      shotPreset: this._shotPreset ?? "none",
      cameraFov: Math.round(this._fov * 10) / 10,
      cameraDistance: Math.round(this.getCameraDistance() * 10) / 10,
      cameraZoom: Math.round(this._zoom * 100) / 100,
      cameraYaw: Math.round(this.playerObject.rotation.y * 100) / 100,
      autoRotate: this.controls.autoRotate,
      cursorFollow: this._cursorFollow,
      options: this.getDebugOptions(),
    };
  }

  
  attachCosmetic(anchor: CosmeticAnchorName, object: Object3D): void {
    this._shadersStale = true;
    const part = this.cosmeticAnchor(anchor);
    if (anchor === "cape") {
      
      
      
      this._cosmeticCape = true;
      this.playerObject.cape.visible = false;
      this.playerObject.elytra.visible = false;
    }
    if (anchor === "cape") {
      part.add(this._hanging(object));
      this._cosmetics.push({ part, object });
      return;
    }
    part.add(object);
    this._cosmetics.push({ part, object });
  }

  
  private _hanging(object: Object3D): Object3D {
    const pivot = new Group();
    pivot.position.set(0, HANG_Y, HANG_Z);
    const back = new Group();
    back.position.set(0, -HANG_Y, -HANG_Z);
    back.add(object);
    pivot.add(back);
    this._swaying.push(pivot);
    
    
    
    const mount = new Group();
    const rest = new Group();
    rest.position.set(-TORSO_REST[0], -TORSO_REST[1], -TORSO_REST[2]);
    rest.add(pivot);
    mount.add(rest);
    this._fastened.push(mount);
    return mount;
  }

  
  private _swayCosmetics(): void {
    if (this._swaying.length === 0) return;
    const body = this.playerObject.skin.body;
    for (const mount of this._fastened) {
      mount.position.copy(body.position);
      mount.quaternion.copy(body.quaternion);
    }
    
    
    const swing = capeSwing(this.playerObject.cape) - torsoLean(body.quaternion);
    for (const pivot of this._swaying) {
      pivot.rotation.x = swing;
    }
  }

  
  clearCosmetics(): void {
    
    
    this._cosmeticCape = false;
    this.playerObject.cape.visible = Boolean(this.capeTexture);
    this._swaying = [];
    this._fastened = [];
    for (const worn of this._cosmetics) {
      let top: Object3D = worn.object;
      while (top.parent && top.parent !== worn.part) top = top.parent;
      worn.part.remove(top);
      worn.object.traverse((node) => {
        const mesh = node as Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
      });
    }
    this._cosmetics = [];
  }

  private cosmeticAnchor(anchor: CosmeticAnchorName): Object3D {
    const skin = this.playerObject.skin;
    switch (anchor) {
      
      
      case "root":
        return skin;
      case "cape":
        
        
        return skin;
      case "head":
        return skin.head;
      case "rightArm":
        return skin.rightArm;
      case "leftArm":
        return skin.leftArm;
      case "rightLeg":
        return skin.rightLeg;
      case "leftLeg":
        return skin.leftLeg;
      default:
        return skin.body;
    }
  }

  
  async setPartner(partner: PartnerFigure | null): Promise<void> {
    const ticket = ++this._partnerTicket;
    this._dropPartner();
    if (!partner || this._disposed) return;
    const resolved = isTextureSource(partner.skin)
      ? partner.skin
      : await loadSkinImage(partner.skin as string);
    if (ticket !== this._partnerTicket || this._disposed) return;
    const object = new PlayerObject();
    object.name = "partner";
    object.cape.visible = false;
    object.elytra.visible = false;
    object.ears.visible = false;
    const canvas = document.createElement("canvas");
    loadSkinCanvas(canvas, resolved);
    sanitizeSkinCanvas(canvas);
    object.skin.modelType = partner.slim || canvasClassicArmsMissing(canvas) ? "slim" : "default";
    const texture = new CanvasTexture(canvas);
    configureSkinCanvasTexture(texture);
    object.skin.map = texture;
    applySkinUVInsets(object.skin, {
      insetTexels: this._uvInsetTexels,
      outerInsetTexels: this._outerUvInsetTexels,
    });
    tuneSkinMaterials(object.skin, this._envMap, texture);
    normalizeSkinDepthBias(object.skin);
    enableShadows(object.skin);
    const spot = new Group();
    spot.add(object);
    this.playerWrapper.add(spot);
    partner.animation.progress = this._animation?.progress ?? 0;
    this._partner = {
      object,
      spot,
      texture,
      animation: partner.animation,
      freeLegs: animationControlsLegs(partner.animation),
      stage: partner.stage,
    };
    this._posePartner(0);
  }

  get hasPartner(): boolean {
    return this._partner !== null;
  }

  private _dropPartner(): void {
    this._mainSpot.position.set(0, 0, 0);
    this._mainSpot.rotation.set(0, 0, 0);
    const partner = this._partner;
    if (!partner) return;
    this._partner = null;
    this.playerWrapper.remove(partner.spot);
    partner.object.traverse((node) => {
      const mesh = node as Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as Material | Material[] | undefined;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose();
    });
    partner.texture.dispose();
  }

  
  private _posePartner(deltaTime: number): void {
    const partner = this._partner;
    if (!partner) return;
    resetLimbPose(partner.object);
    partner.animation.update(partner.object, deltaTime);
    if (!partner.freeLegs) applyStockLegPose(partner.object.skin);
    const yaw = this.playerObject.rotation.y;
    const { main, partner: other } = partner.stage();
    const place = (group: Group, at: StageSpot) => {
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      group.position.set(at.x * cos + at.z * sin, 0, at.z * cos - at.x * sin);
      group.rotation.set(0, at.yaw, 0);
    };
    place(this._mainSpot, main);
    place(partner.spot, other);
    partner.object.rotation.y = yaw;
  }

  
  setMainSpot(at: { x: number; y: number; z: number; yaw: number }): void {
    this._mainSpot.position.set(at.x, at.y, at.z);
    this._mainSpot.rotation.set(0, at.yaw, 0);
  }

  
  setStageYaw(yaw: number): void {
    this.playerWrapper.rotation.y = yaw;
  }

  
  setSoloFrame(solo: boolean): void {
    this._soloFrame = solo;
  }

  
  addStageProp(object: Object3D): void {
    enableShadows(object);
    this._props.push(object);
    this.playerWrapper.add(object);
  }

  
  async setExtras(figures: ExtraFigure[]): Promise<void> {
    const ticket = ++this._extrasTicket;
    this._dropExtras();
    for (const figure of figures) {
      const resolved = isTextureSource(figure.skin)
        ? figure.skin
        : await loadSkinImage(figure.skin as string).catch(() => null);
      if (ticket !== this._extrasTicket || this._disposed) return;
      if (!resolved) continue;
      const object = new PlayerObject();
      object.cape.visible = false;
      object.elytra.visible = false;
      object.ears.visible = false;
      const canvas = document.createElement("canvas");
      loadSkinCanvas(canvas, resolved);
      sanitizeSkinCanvas(canvas);
      object.skin.modelType = figure.slim || canvasClassicArmsMissing(canvas) ? "slim" : "default";
      const texture = new CanvasTexture(canvas);
      configureSkinCanvasTexture(texture);
      object.skin.map = texture;
      applySkinUVInsets(object.skin, {
        insetTexels: this._uvInsetTexels,
        outerInsetTexels: this._outerUvInsetTexels,
      });
      tuneSkinMaterials(object.skin, this._envMap, texture);
      normalizeSkinDepthBias(object.skin);
      enableShadows(object.skin);
      const spot = new Group();
      spot.add(object);
      spot.position.set(figure.at.x, figure.at.y, figure.at.z);
      spot.rotation.set(0, figure.at.yaw, 0);
      this.playerWrapper.add(spot);
      this._extras.push({ object, spot, texture, animation: figure.animation });
      this._poseExtra(this._extras[this._extras.length - 1]!, 0);
    }
  }

  
  setExtraAnimation(index: number, animation: SkinAnimation): void {
    const extra = this._extras[index];
    if (extra) extra.animation = animation;
  }

  
  figureHead(index: number): Object3D | null {
    if (index === 0) return this.playerObject.skin.head;
    return this._extras[index - 1]?.object.skin.head ?? null;
  }

  get stageCamera(): PerspectiveCamera {
    return this.camera;
  }

  private _poseExtra(extra: ExtraState, deltaTime: number): void {
    resetLimbPose(extra.object);
    extra.animation.update(extra.object, deltaTime);
    if (!animationControlsLegs(extra.animation)) applyStockLegPose(extra.object.skin);
  }

  private _dropExtras(): void {
    for (const extra of this._extras) {
      this.playerWrapper.remove(extra.spot);
      extra.object.traverse((node) => {
        const mesh = node as Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = mesh.material as Material | Material[] | undefined;
        if (Array.isArray(material)) material.forEach((m) => m.dispose());
        else material?.dispose();
      });
      extra.texture.dispose();
    }
    this._extras = [];
  }

  private _dropProps(): void {
    for (const prop of this._props) {
      this.playerWrapper.remove(prop);
      prop.traverse((node) => {
        const mesh = node as Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = mesh.material as (Material & { map?: Texture | null }) | Material[] | undefined;
        if (Array.isArray(material)) material.forEach((m) => m.dispose());
        else {
          material?.map?.dispose();
          material?.dispose();
        }
      });
    }
    this._props.length = 0;
  }

  
  setPlayerYaw(yaw: number): void {
    this.playerObject.rotation.y = yaw;
  }

  get playerYaw(): number {
    return this.playerObject.rotation.y;
  }

  get running(): boolean {
    return this._running;
  }

  get disposed(): boolean {
    return this._disposed;
  }

  

  
  getCameraFov(): number {
    return this._fov;
  }

  
  setCameraFov(fov: number): void {
    this._fov = Math.max(10, Math.min(120, fov));
    this.camera.fov = this._fov;
    this.camera.updateProjectionMatrix();
  }

  
  getZoom(): number {
    return this._zoom;
  }

  setZoom(zoom: number): void {
    this._zoom = Math.max(0.1, Math.min(4, zoom));
  }

  
  getLookTargetY(): number {
    return this.lookTarget.y;
  }

  setLookTargetY(y: number): void {
    this.lookTarget.y = y;
    this.controls.target.y = y;
    this.camera.lookAt(this.lookTarget);
  }

  
  getCameraDistance(): number {
    return this.camera.position.distanceTo(this.controls.target);
  }

  
  setCameraDistance(distance: number): void {
    const clamped = Math.max(this.controls.minDistance, Math.min(this.controls.maxDistance, distance));
    this.applyCameraDistance(clamped);
  }

  
  getAutoRotate(): boolean {
    return this.controls.autoRotate;
  }

  setAutoRotate(enabled: boolean): void {
    this.controls.autoRotate = enabled;
    this.controls.autoRotateSpeed = 1.2;
  }

  
  getPolarLimitsDeg(): { min: number; max: number } {
    return {
      min: (this.controls.minPolarAngle * 180) / Math.PI,
      max: (this.controls.maxPolarAngle * 180) / Math.PI,
    };
  }

  setPolarLimitsDeg(minDeg: number, maxDeg: number): void {
    const min = Math.max(0, Math.min(minDeg, maxDeg - 1));
    const max = Math.min(180, Math.max(maxDeg, min + 1));
    this.controls.minPolarAngle = (min * Math.PI) / 180;
    this.controls.maxPolarAngle = (max * Math.PI) / 180;
  }

  
  getCameraSettings(): CameraSettings {
    const polar = this.getPolarLimitsDeg();
    return {
      fov: this.getCameraFov(),
      zoom: this.getZoom(),
      lookTargetY: this.getLookTargetY(),
      distance: this.getCameraDistance(),
      autoRotate: this.getAutoRotate(),
      minPolarAngleDeg: polar.min,
      maxPolarAngleDeg: polar.max,
    };
  }

  
  applyCameraSettings(partial: Partial<CameraSettings>): void {
    if (partial.fov !== undefined) this.setCameraFov(partial.fov);
    if (partial.zoom !== undefined) this.setZoom(partial.zoom);
    if (partial.lookTargetY !== undefined) this.setLookTargetY(partial.lookTargetY);
    if (partial.distance !== undefined) this.setCameraDistance(partial.distance);
    if (partial.autoRotate !== undefined) this.setAutoRotate(partial.autoRotate);
    if (partial.minPolarAngleDeg !== undefined || partial.maxPolarAngleDeg !== undefined) {
      const polar = this.getPolarLimitsDeg();
      this.setPolarLimitsDeg(
        partial.minPolarAngleDeg ?? polar.min,
        partial.maxPolarAngleDeg ?? polar.max,
      );
    }
  }

  
  resetCamera(): void {
    this._fov = DEFAULT_CAMERA_SETTINGS.fov;
    this._zoom = DEFAULT_CAMERA_SETTINGS.zoom;
    this.lookTarget.y = DEFAULT_CAMERA_SETTINGS.lookTargetY;
    this.setPolarLimitsDeg(
      DEFAULT_CAMERA_SETTINGS.minPolarAngleDeg,
      DEFAULT_CAMERA_SETTINGS.maxPolarAngleDeg,
    );
    this.controls.autoRotate = DEFAULT_CAMERA_SETTINGS.autoRotate;
    this.resetCameraPose();
  }

  

  
  measurePlayerFrame(options: { withCosmetics?: boolean } = {}): FrameMeasure | null {
    if (options.withCosmetics) return measureObjectFrame(this.playerWrapper, this.camera);
    return this._bodyOnly(() => measureObjectFrame(this.playerWrapper, this.camera));
  }

  
  private _bodyOnly<T>(measure: () => T): T {
    const hidden: Object3D[] = [];
    const hide = (node: Object3D | null | undefined): void => {
      if (!node || !node.visible) return;
      node.visible = false;
      hidden.push(node);
    };
    for (const worn of this._cosmetics) {
      
      const pivot = worn.object.parent?.parent;
      hide(pivot && this._swaying.includes(pivot) ? pivot : worn.object);
    }
    hide(this.playerObject.cape);
    hide(this.playerObject.elytra);
    hide(this.playerObject.ears);
    if (this._soloFrame) {
      for (const extra of this._extras) hide(extra.spot);
      for (const prop of this._props) hide(prop);
    }
    try {
      return measure();
    } finally {
      for (const node of hidden) node.visible = true;
    }
  }

  
  fitPlayerToFrame(options: FrameFitOptions = {}): (FrameFitResult & { outfit: NdcBox }) | null {
    const savedPose = capturePose(this.playerObject);
    const savedProgress = this._animation?.progress ?? 0;
    const savedBlend = this._blendFrom;
    const savedBlendElapsed = this._blendElapsed;

    
    this._blendFrom = null;
    resetLimbPose(this.playerObject);
    if (this._presentation === "bust") {
      const bust = new BustPoseAnimation(0);
      bust.progress = 0.8;
      bust.update(this.playerObject, 0);
    } else {
      applyStockLegPose(this.playerObject.skin);
    }
    this._applyPresentationVisibility();

    const result = this._bodyOnly(() =>
      fitObjectToFrame(this.playerWrapper, this.camera, this.lookTarget, {
        ...options,
        centerX: true,
        
        offsetY: options.offsetY ?? 0,
      }),
    );
    
    
    const outfit = result ? measureObjectFrame(this.playerWrapper, this.camera) : null;

    applyPose(this.playerObject, savedPose);
    if (this._animation) this._animation.progress = savedProgress;
    this._blendFrom = savedBlend;
    this._blendElapsed = savedBlendElapsed;
    this._applyPresentationVisibility();

    if (!result) return null;

    
    
    if (result.distance > this.controls.maxDistance) this.controls.maxDistance = result.distance;
    if (result.distance < this.controls.minDistance) this.controls.minDistance = result.distance;
    this.controls.target.copy(this.lookTarget);
    this.controls.update();
    return { ...result, outfit: outfit ? outfit.ndc : result.ndc };
  }

  

  
  getLightSettings(): LightSettings {
    return this.lighting.getSettings();
  }

  
  applyLightSettings(partial: Partial<LightSettings>): void {
    this.lighting.applySettings(partial);
  }

  
  resetLighting(): void {
    this.lighting.resetToDefaults();
  }

  
  start(): void {
    if (this._running || this._disposed) return;
    this._running = true;
    this.clock.start();
    
    
    this._nextFrameAt = 0;
    this._tick();
  }

  
  setMaxFps(fps: number): void {
    this._minFrameMs = fps > 0 ? 1000 / fps : 0;
    this._nextFrameAt = 0;
  }

  get maxFps(): number {
    return this._minFrameMs > 0 ? Math.round(1000 / this._minFrameMs) : 0;
  }

  
  stop(): void {
    this._running = false;
    cancelAnimationFrame(this._rafId);
    this.clock.stop();
  }

  get qualityLevel(): number {
    return this._qualityLevel;
  }

  private _adaptQuality(deltaTime: number): void {
    if (this._qualityLevel >= 2) return;
    this._qualityElapsed += deltaTime;
    if (this._qualityElapsed < QUALITY_WINDOW_SEC) return;
    this._qualityElapsed = 0;
    
    
    const target = this._minFrameMs > 0 ? Math.min(QUALITY_TARGET_FPS, (1000 / this._minFrameMs) * 0.75) : QUALITY_TARGET_FPS;
    if (this._fpsSamples.length < 3 || this._fpsAvg <= 0 || this._fpsAvg >= target) return;

    this._qualityLevel += 1;
    if (this._qualityLevel === 1) {
      
      
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      this._applyPixelRatio(
        Math.min(
          this._basePixelRatio,
          Math.max(QUALITY_LOW_PIXEL_RATIO, dpr, this._basePixelRatio / SUPERSAMPLE_FACTOR),
        ),
      );
      this.lighting.setShadowMapSize(QUALITY_LOW_SHADOW_MAP);
      this._particlesEnabled = false;
      this._particles.group.visible = false;
    } else {
      this.lighting.setCastShadows(false);
      this._contactShadow.visible = true;
    }
    this._fpsSamples.length = 0;
  }

  
  async compileAsync(): Promise<void> {
    if (this._disposed) return;
    await this._compileSceneAsync();
  }

  private _compileSceneAsync(): Promise<void> {
    if (this._disposed) return Promise.resolve();
    const materials = this.renderer.compile(this.scene, this.camera);
    return new Promise((resolve) => {
      const check = (): void => {
        if (this._disposed) {
          resolve();
          return;
        }
        materials.forEach((material) => {
          const props = this.renderer.properties.get(material) as
            | { currentProgram?: { isReady?: () => boolean } | null }
            | undefined;
          const program = props?.currentProgram;
          // Материал мог быть удалён или заменён, пока шла асинхронная компиляция:
          // в этом случае Three.js падает на program.isReady(), считаем его готовым.
          if (!program || typeof program.isReady !== "function" || program.isReady()) {
            materials.delete(material);
          }
        });
        if (materials.size === 0) {
          resolve();
          return;
        }
        setTimeout(check, 10);
      };
      if (this.renderer.extensions.get("KHR_parallel_shader_compile") !== null) check();
      else setTimeout(check, 10);
    });
  }

  private _compileInBackground(): void {
    this._shadersStale = false;
    this._compiling = true;
    this._compileSceneAsync()
      .catch(() => undefined)
      .finally(() => {
        this._compiling = false;
        this.clock.getDelta();
        if (!this._frameOwed || this._running || this._disposed) return;
        this.start();
        this.stop();
      });
  }

  
  renderFrame(): void {
    if (this._disposed) return;
    
    this._blendFrom = null;
    this._sampleAnimationPose(0);
    this._posePartner(0);
    this.controls.update();
    this._renderFrame();
  }

  
  private _sampleAnimationPose(deltaTime: number): void {
    resetLimbPose(this.playerObject);
    this._animation?.update(this.playerObject, deltaTime);
    if (!this._freeLegs) this._applyLegPoseCorrection();

    if (this._blendFrom) {
      const target = capturePose(this.playerObject);
      this._blendElapsed += Math.max(deltaTime, 0);
      const t = this._blendDuration <= 0 ? 1 : this._blendElapsed / this._blendDuration;
      blendPoses(this.playerObject, this._blendFrom, target, t);
      if (t >= 1) {
        this._blendFrom = null;
        applyPose(this.playerObject, target);
      }
    }
  }

  
  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    this.stop();
    this._releaseSharedLut();
    this._nudgeUnbind?.();
    this._nudgeUnbind = null;
    this._disposeDebugOverlays();
    this._particles.dispose();
    this._atmosphere.dispose();
    this._postFx?.dispose();
    this._postFx = null;
    this._resizeObserver?.disconnect();
    this._partnerTicket++;
    this._dropPartner();
    this._extrasTicket++;
    this._dropExtras();
    this._dropProps();
    this._outerVoxels.dispose(this.playerObject.skin);
    this._releaseControlsDocumentListeners();
    this.controls.dispose();
    this.skinTexture?.dispose();
    this.capeTexture?.dispose();
    this._envMap?.dispose();
    this.renderer.dispose();
  }

  
  private _releaseSharedLut(): void {
    const luts = new Set<Texture>();
    try {
      this.scene.traverse((node) => {
        const material = (node as Mesh).material as Material | Material[] | undefined;
        if (!material) return;
        for (const m of Array.isArray(material) ? material : [material]) {
          const props = this.renderer.properties.get(m) as { uniforms?: Record<string, { value?: unknown }> };
          const lut = props?.uniforms?.dfgLUT?.value as Texture | undefined;
          if (lut && typeof lut.dispose === "function") luts.add(lut);
        }
      });
    } catch {
      
    }
    for (const lut of luts) lut.dispose();
  }

  
  private _releaseControlsDocumentListeners(): void {
    const doc = this.canvas.ownerDocument;
    const c = this.controls as unknown as {
      _interceptControlDown?: EventListener;
      _interceptControlUp?: EventListener;
      _onPointerMove?: EventListener;
      _onPointerUp?: EventListener;
    };
    if (!doc) return;
    if (c._interceptControlDown) doc.removeEventListener("keydown", c._interceptControlDown, { capture: true });
    if (c._interceptControlUp) doc.removeEventListener("keyup", c._interceptControlUp, { capture: true });
    if (c._onPointerMove) doc.removeEventListener("pointermove", c._onPointerMove);
    if (c._onPointerUp) doc.removeEventListener("pointerup", c._onPointerUp);
  }

  
  private _applyLegPoseCorrection(): void {
    applyStockLegPose(this.playerObject.skin);
  }

  
  private _applyPresentationVisibility(): void {
    const showLegs = this._presentation === "full";
    this.playerObject.skin.leftLeg.visible = showLegs;
    this.playerObject.skin.rightLeg.visible = showLegs;
  }

  
  private _configureSkinMeshRendering(): void {
    const skin = this.playerObject.skin;

    skin.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      obj.renderOrder = obj.name === "outer" ? 1 : 0;
    });

    
    
    const limbs = [skin.rightArm, skin.leftArm, skin.rightLeg, skin.leftLeg];
    limbs.forEach((part, index) => {
      (part.outerLayer as Mesh).renderOrder = 2 + index;
    });

    normalizeSkinDepthBias(skin);
    
    this._rebuildOuterVoxels();
  }

  
  private _rebuildOuterVoxels(): void {
    this._outerVoxels.rebuild(
      this.playerObject.skin,
      this.skinCanvas,
      this._modelType === SkinModelType.Slim,
      this.skinTexture,
      this._envMap,
    );
  }

  
  private _applySkinUVInsets(): void {
    applySkinUVInsets(this.playerObject.skin, {
      insetTexels: this._uvInsetTexels,
      outerInsetTexels: this._outerUvInsetTexels,
    });
  }

  
  private recreateSkinTexture(): void {
    this.skinTexture?.dispose();
    this.skinTexture = new CanvasTexture(this.skinCanvas);
    configureSkinCanvasTexture(this.skinTexture);
    this.playerObject.skin.map = this.skinTexture;
  }

  
  private recreateCapeTexture(): void {
    this.capeTexture?.dispose();
    this.capeTexture = new CanvasTexture(this.capeCanvas);
    configureSkinCanvasTexture(this.capeTexture);
    this.playerObject.cape.map = this.capeTexture;
    this.playerObject.elytra.map = this.capeTexture;
  }

  
  private _applyCursorLook(deltaTime: number): void {
    const idle = this._animation instanceof HeroIdleAnimation ? this._animation : null;
    const wantLook = this._cursorFollow && idle !== null;
    const targetWeight = wantLook && !idle.blocksCursorLook ? 1 : 0;
    const weightK = 1 - Math.exp(-LOOK_WEIGHT_RATE * Math.max(0, deltaTime));
    this._lookWeight += (targetWeight - this._lookWeight) * weightK;

    if (this._lookWeight < 0.002) {
      this._lookWeight = 0;
      if (targetWeight === 0) {
        this._smoothAimX = 0;
        this._smoothAimY = 0;
        this._lookYaw = 0;
        return;
      }
    }

    const aimK = 1 - Math.exp(-LOOK_AIM_RATE * Math.max(0, deltaTime));
    this._smoothAimX += ((wantLook ? this._cursorAimX : 0) - this._smoothAimX) * aimK;
    this._smoothAimY += ((wantLook ? this._cursorAimY : 0) - this._smoothAimY) * aimK;

    const viewYaw = Math.atan2(
      this.camera.position.x - this.playerWrapper.position.x,
      this.camera.position.z - this.playerWrapper.position.z,
    );
    const modelYaw = this.playerWrapper.rotation.y + this.playerObject.rotation.y;
    const desired = viewYaw - modelYaw + this._smoothAimX * 0.62;
    const wrapped = Math.atan2(Math.sin(desired), Math.cos(desired));
    const targetYaw = Math.max(-LOOK_YAW_LIMIT, Math.min(LOOK_YAW_LIMIT, wrapped));

    const eased =
      this._lookYaw +
      (targetYaw - this._lookYaw) * (1 - Math.exp(-LOOK_YAW_RATE * Math.max(0, deltaTime)));
    const step = LOOK_YAW_SPEED * Math.max(0, deltaTime);
    const diff = eased - this._lookYaw;
    this._lookYaw += Math.abs(diff) <= step ? diff : Math.sign(diff) * step;

    const head = this.playerObject.skin.head;
    const body = this.playerObject.skin.body;
    const w = this._lookWeight;
    
    head.rotation.y += (this._lookYaw - head.rotation.y) * w;
    head.rotation.x += (-0.04 - this._smoothAimY * 0.4 - head.rotation.x) * w;
    head.rotation.z += (this._lookYaw * 0.07 - head.rotation.z) * w;
    body.rotation.y += (-0.08 + this._lookYaw * 0.2 - body.rotation.y) * w;
  }


  private _tick = (frameTime?: number): void => {
    if (!this._running || this._disposed) return;

    if (this._shadersStale && !this._compiling) this._compileInBackground();
    if (this._compiling) {
      this._frameOwed = true;
      this._rafId = requestAnimationFrame(this._tick);
      return;
    }
    this._frameOwed = false;

    if (this._minFrameMs > 0) {
      
      
      
      const now = typeof frameTime === "number" ? frameTime : performance.now();
      const due = this._nextFrameAt;
      if (now < due - FRAME_SLACK_MS) {
        
        this._rafId = requestAnimationFrame(this._tick);
        return;
      }
      
      this._nextFrameAt = (due > 0 && now - due < this._minFrameMs ? due : now) + this._minFrameMs;
    }

    const deltaTime = this.clock.getDelta();
    this._frameMs = deltaTime * 1000;
    this._fpsFrames += 1;
    this._fpsElapsed += deltaTime;
    if (this._fpsElapsed >= 0.5) {
      this._fps = Math.round(this._fpsFrames / this._fpsElapsed);
      this._fpsFrames = 0;
      this._fpsElapsed = 0;
      this._fpsSamples.push(this._fps);
      while (this._fpsSamples.length > 8) this._fpsSamples.shift();
      this._fpsMin = Math.min(...this._fpsSamples);
      this._fpsMax = Math.max(...this._fpsSamples);
      this._fpsAvg = Math.round(
        this._fpsSamples.reduce((a, b) => a + b, 0) / this._fpsSamples.length,
      );
    }
    const animDt = this._debugEnabled && this._debugOpts.pauseAnimation ? 0 : deltaTime;
    this._sampleAnimationPose(animDt);
    this._posePartner(animDt);
    for (const extra of this._extras) this._poseExtra(extra, animDt);
    if (!(this._debugEnabled && this._debugOpts.pauseAnimation)) {
      this._applyCursorLook(deltaTime);
      this._runPoseHook(deltaTime);
      this._updateDressEffect(deltaTime);
    }
    this._swayCosmetics();
    this.capeRig.update(animDt, this.clock.elapsedTime, this.playerObject);
    this._syncIdleFx(deltaTime);
    this._atmosphere.update(deltaTime);
    if (this._particlesEnabled && (!this._debugEnabled || this._debugOpts.particles)) {
      this._particles.update(deltaTime);
    }
    this._adaptQuality(deltaTime);
    this.controls.update();
    if (this._hitboxHelper) this._hitboxHelper.update();
    for (const h of this._partHitboxHelpers) h.update();
    if (this._lightHelper) this._lightHelper.update();
    if (this._shadowCameraHelper) this._shadowCameraHelper.update();
    if (this._lookTargetHelper) this._lookTargetHelper.position.copy(this.lookTarget);
    this._renderFrame();

    this._rafId = requestAnimationFrame(this._tick);
  };

  private _readGpuInfo(): void {
    try {
      const gl = this.renderer.getContext() as WebGLRenderingContext;
      this._webglApi = this.renderer.capabilities.isWebGL2 ? "WebGL 2" : "WebGL 1";
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      if (!dbg) return;
      this._gpuRenderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "")
        .replace(/\s+/g, " ")
        .trim();
      this._gpuVendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || "")
        .replace(/\s+/g, " ")
        .trim();
    } catch {
      this._gpuRenderer = "";
      this._gpuVendor = "";
    }
  }

  private _syncDebugOverlays(): void {
    if (!this._debugEnabled) {
      this._restoreProductVisuals();
      return;
    }
    const o = this._debugOpts;
    if (o.hitbox) this._ensureHitbox();
    else this._disposeHitbox();
    if (o.partHitboxes) this._ensurePartHitboxes();
    else this._disposePartHitboxes();
    if (o.axes) this._ensureAxes();
    else this._disposeAxes();
    if (o.grid) this._ensureGrid();
    else this._disposeGrid();
    if (o.lightHelper) this._ensureLightHelper();
    else this._disposeLightHelper();
    if (o.shadowCamera) this._ensureShadowCameraHelper();
    else this._disposeShadowCameraHelper();
    if (o.lookTarget) this._ensureLookTargetHelper();
    else this._disposeLookTargetHelper();

    this._applyWireframe(o.wireframe);
    this._applyFlatShading(o.flatShading);
    this._applyEnvMap(o.envMap);
    this._applySkinPartVisibility();
    this._applySceneVisibility();
    this.lighting.setCastShadows(o.shadows);
    this.renderer.shadowMap.enabled = o.shadows;
    this.controls.enabled = !o.freezeCamera;

    if (o.forceAutoRotate) {
      if (this._savedAutoRotate === null) this._savedAutoRotate = this.controls.autoRotate;
      this.controls.autoRotate = true;
      this.controls.autoRotateSpeed = 1.2;
    } else if (this._savedAutoRotate !== null) {
      this.controls.autoRotate = this._savedAutoRotate;
      this._savedAutoRotate = null;
    }
  }

  
  private _restoreProductVisuals(): void {
    this._disposeDebugOverlays();
    this._applyWireframe(false);
    this._applyFlatShading(false);
    this._applyEnvMap(true);
    this.playerObject.skin.head.visible = true;
    this.playerObject.skin.body.visible = true;
    this.playerObject.skin.leftArm.visible = true;
    this.playerObject.skin.rightArm.visible = true;
    this._applyPresentationVisibility();
    
    this.playerObject.skin.setOuterLayerVisible(true);
    this._outerVoxels.restoreProductVisibility();
    if (this.capeTexture && !this._cosmeticCape) this.playerObject.cape.visible = true;
    
    if (!this._transparent) {
      this._floor.visible = true;
      this._ground.visible = true;
      this._contactShadow.visible = true;
      this._atmosphere.setVisible(true);
    }
    this.lighting.setCastShadows(true);
    this.renderer.shadowMap.enabled = true;
    this.controls.enabled = true;
    if (this._savedAutoRotate !== null) {
      this.controls.autoRotate = this._savedAutoRotate;
      this._savedAutoRotate = null;
    }
  }

  private _applySceneVisibility(): void {
    if (this._transparent) return;
    const o = this._debugOpts;
    this._floor.visible = o.floor;
    this._ground.visible = o.ground;
    this._contactShadow.visible = o.contactShadow;
    this._atmosphere.setVisible(o.atmosphere);
  }

  private _applySkinPartVisibility(): void {
    const o = this._debugOpts;
    const skin = this.playerObject.skin;
    skin.head.visible = o.head;
    skin.body.visible = o.body;
    skin.leftArm.visible = o.arms;
    skin.rightArm.visible = o.arms;
    const showLegs = o.legs && this._presentation === "full";
    skin.leftLeg.visible = showLegs;
    skin.rightLeg.visible = showLegs;
    
    skin.setOuterLayerVisible(o.outerLayer);
    this._outerVoxels.syncVisibility(o.outerLayer, o.outerVoxels);
    if (this.capeTexture && !this._cosmeticCape) this.playerObject.cape.visible = o.cape;
    if (!o.elytra) this.playerObject.elytra.visible = false;
  }

  private _disposeDebugOverlays(): void {
    this._disposeHitbox();
    this._disposePartHitboxes();
    this._disposeAxes();
    this._disposeGrid();
    this._disposeLightHelper();
    this._disposeShadowCameraHelper();
    this._disposeLookTargetHelper();
  }

  private _ensureHitbox(): void {
    if (this._hitboxHelper) {
      this._hitboxHelper.update();
      return;
    }
    
    this._hitboxHelper = new BoxHelper(this.playerObject as unknown as Object3D, 0xb0b0b4);
    this._hitboxHelper.name = "skin-debug-hitbox";
    this.scene.add(this._hitboxHelper);
  }

  private _disposeHitbox(): void {
    if (!this._hitboxHelper) return;
    this.scene.remove(this._hitboxHelper);
    this._hitboxHelper.dispose();
    this._hitboxHelper = null;
  }

  private _ensurePartHitboxes(): void {
    if (this._partHitboxHelpers.length) {
      for (const h of this._partHitboxHelpers) h.update();
      return;
    }
    const skin = this.playerObject.skin;
    const parts: Object3D[] = [
      skin.head as unknown as Object3D,
      skin.body as unknown as Object3D,
      skin.leftArm as unknown as Object3D,
      skin.rightArm as unknown as Object3D,
      skin.leftLeg as unknown as Object3D,
      skin.rightLeg as unknown as Object3D,
    ];
    const colors = [0xe06c75, 0x61afef, 0xe5c07b, 0xe5c07b, 0x98c379, 0x98c379];
    parts.forEach((part, i) => {
      const helper = new BoxHelper(part, colors[i]);
      helper.name = `skin-debug-part-hitbox-${i}`;
      this.scene.add(helper);
      this._partHitboxHelpers.push(helper);
    });
  }

  private _disposePartHitboxes(): void {
    for (const h of this._partHitboxHelpers) {
      this.scene.remove(h);
      h.dispose();
    }
    this._partHitboxHelpers = [];
  }

  private _ensureAxes(): void {
    if (this._axesHelper) return;
    this._axesHelper = new AxesHelper(28);
    this._axesHelper.name = "skin-debug-axes";
    this.playerWrapper.add(this._axesHelper);
  }

  private _disposeAxes(): void {
    if (!this._axesHelper) return;
    this.playerWrapper.remove(this._axesHelper);
    this._axesHelper.dispose();
    this._axesHelper = null;
  }

  private _ensureGrid(): void {
    if (this._gridHelper) return;
    this._gridHelper = new GridHelper(80, 16, 0x888888, 0x555555);
    this._gridHelper.name = "skin-debug-grid";
    this._gridHelper.position.y = -15.99;
    this.scene.add(this._gridHelper);
  }

  private _disposeGrid(): void {
    if (!this._gridHelper) return;
    this.scene.remove(this._gridHelper);
    this._gridHelper.dispose();
    this._gridHelper = null;
  }

  private _ensureLightHelper(): void {
    if (this._lightHelper) return;
    this._lightHelper = new DirectionalLightHelper(this.lighting.key, 12, 0xffcc66);
    this._lightHelper.name = "skin-debug-light";
    this.scene.add(this._lightHelper);
  }

  private _disposeLightHelper(): void {
    if (!this._lightHelper) return;
    this.scene.remove(this._lightHelper);
    this._lightHelper.dispose();
    this._lightHelper = null;
  }

  private _ensureShadowCameraHelper(): void {
    if (this._shadowCameraHelper) return;
    this._shadowCameraHelper = new CameraHelper(this.lighting.key.shadow.camera);
    this._shadowCameraHelper.name = "skin-debug-shadow-cam";
    this.scene.add(this._shadowCameraHelper);
  }

  private _disposeShadowCameraHelper(): void {
    if (!this._shadowCameraHelper) return;
    this.scene.remove(this._shadowCameraHelper);
    this._shadowCameraHelper.dispose();
    this._shadowCameraHelper = null;
  }

  private _ensureLookTargetHelper(): void {
    if (this._lookTargetHelper) return;
    this._lookTargetHelper = new Mesh(
      new SphereGeometry(1.2, 12, 12),
      new MeshBasicMaterial({ color: 0xff6b6b, depthTest: false }),
    );
    this._lookTargetHelper.name = "skin-debug-look-target";
    this._lookTargetHelper.renderOrder = 999;
    this._lookTargetHelper.position.copy(this.lookTarget);
    this.scene.add(this._lookTargetHelper);
  }

  private _disposeLookTargetHelper(): void {
    if (!this._lookTargetHelper) return;
    this.scene.remove(this._lookTargetHelper);
    this._lookTargetHelper.geometry.dispose();
    (this._lookTargetHelper.material as Material).dispose();
    this._lookTargetHelper = null;
  }

  private _applyWireframe(enabled: boolean): void {
    this._forEachSkinMaterial((m) => {
      if (typeof m.wireframe === "boolean") m.wireframe = enabled;
    });
  }

  private _applyFlatShading(enabled: boolean): void {
    this._forEachSkinMaterial((m) => {
      const std = m as MeshStandardMaterial;
      if ("flatShading" in std) {
        std.flatShading = enabled;
        std.needsUpdate = true;
      }
    });
  }

  private _applyEnvMap(enabled: boolean): void {
    if (enabled) {
      tuneSkinMaterials(this.playerObject.skin, this._envMap, this.skinTexture);
      return;
    }
    this._forEachSkinMaterial((m) => {
      const std = m as MeshStandardMaterial;
      if ("envMapIntensity" in std) std.envMapIntensity = 0;
    });
  }

  private _forEachSkinMaterial(fn: (m: Material & { wireframe?: boolean }) => void): void {
    this.playerObject.skin.traverse((obj) => {
      const mesh = obj as unknown as Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat) fn(mat as Material & { wireframe?: boolean });
      }
    });
  }

  
  private _renderFrame(): void {
    
    
    const usePost =
      !!this._postFx && !this._transparent && !!this._debugOpts.postFx;
    if (usePost) {
      this._postFx!.render();
      return;
    }
    this.renderer.render(this.scene, this.camera);
  }

  
  private _syncIdleFx(_deltaTime: number): void {
    if (!this._enableEffects) return;
    if (this._debugEnabled && !this._debugOpts.particles) return;
    if (!(this._animation instanceof HeroIdleAnimation)) return;
    if (this._animation.consumeNudgeImpact()) {
      feetWorldPosition(this.playerObject, this._feetWorld);
      this._particles.spawnDust(this._feetWorld, 22);
    }
  }

  private _playDressEffect(): void {
    if (!this._enableEffects) return;
    if (this._debugEnabled && !this._debugOpts.particles) return;
    this._dressElapsed = 0;
    
    
    this._dressBaseYaw = this._mainSpot.rotation.y;
    bodyWorldPosition(this.playerObject, this._feetWorld);
    
    this._particles.spawnSparkles(this._feetWorld, 24);
  }

  private _updateDressEffect(deltaTime: number): void {
    if (this._dressElapsed < 0) return;
    this._dressElapsed += deltaTime;
    const u = this._dressElapsed / SkinViewEngine.DRESS_DURATION;
    if (u >= 1) {
      this._dressElapsed = -1;
      this._mainSpot.rotation.y = this._dressBaseYaw;
      this._setSkinEmissive(0);
      this._postFx?.setBloomBoost(0);
      return;
    }

    
    this._mainSpot.rotation.y = this._dressBaseYaw + easeOutCubic(Math.min(1, u / 0.85)) * Math.PI * 2;
    const flash = u < 0.35 ? Math.sin((u / 0.35) * Math.PI) : 0;
    this._setSkinEmissive(flash * 2.8);
    this._postFx?.setBloomBoost(flash);
  }

  private _setSkinEmissive(intensity: number): void {
    this.playerObject.skin.traverse((obj: Object3D) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat instanceof MeshStandardMaterial) {
          mat.emissive.setRGB(intensity, intensity * 0.95, intensity * 0.8);
          mat.emissiveIntensity = intensity > 0 ? 1 : 0;
        }
      }
    });
  }

  
  private _targetPixelRatio(transparent: boolean): number {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    
    
    const cap = maxCanvasPixelRatio(currentDeviceTier());
    const antialiasedByPostFx = this._enableEffects && !transparent;
    if (antialiasedByPostFx) return Math.min(dpr, MAX_PIXEL_RATIO, cap);
    const supersample = cap <= 1 ? 1 : SUPERSAMPLE_FACTOR;
    return Math.min(dpr * supersample, SUPERSAMPLE_MAX_PIXEL_RATIO, cap);
  }

  
  private _resolvePixelRatio(width: number, height: number): number {
    const longest = Math.max(1, width, height);
    const budget = Math.max(1, SUPERSAMPLE_LONG_SIDE_BUDGET / longest);
    
    
    
    
    const native = Math.min(this._basePixelRatio, Math.max(1, window.devicePixelRatio || 1));
    const wanted = Math.min(this._basePixelRatio, budget);
    if (wanted <= native) return Math.max(1, native);
    return Math.max(native, Math.floor(wanted));
  }

  private _applyPixelRatio(ratio: number): void {
    this._basePixelRatio = ratio;
    const size = this.renderer.getSize(new Vector2());
    this.setSize(size.x, size.y);
  }

  
  overridePixelRatio(ratio: number): number {
    const prev = this._basePixelRatio;
    this._applyPixelRatio(Math.max(0.5, ratio));
    return prev;
  }

  
  setSize(width: number, height: number): void {
    const safeWidth = Math.max(1, Math.floor(width));
    const safeHeight = Math.max(1, Math.floor(height));

    const ratio = this._resolvePixelRatio(safeWidth, safeHeight);
    if (Math.abs(this.renderer.getPixelRatio() - ratio) >= 0.001) {
      this.renderer.setPixelRatio(ratio);
      this._postFx?.setPixelRatio(ratio);
    }
    this.camera.aspect = safeWidth / safeHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(safeWidth, safeHeight, false);
    this._postFx?.setSize(safeWidth, safeHeight);
  }

  
  private computeCameraDistance(): number {
    let distance =
      4.5 +
      16.5 / Math.tan(((this._fov / 180) * Math.PI) / 2) / this._zoom;
    return Math.max(10, Math.min(distance, 256));
  }

  
  private getDefaultCameraDistance(): number {
    if (DEFAULT_CAMERA_SETTINGS.distance > 0) {
      return DEFAULT_CAMERA_SETTINGS.distance;
    }
    return this.computeCameraDistance();
  }

  
  resetCameraPose(): void {
    this.applyCameraDistance(this.getDefaultCameraDistance(), true);
  }

  
  private applyCameraDistance(distance: number, useDefaultDirection = false): void {
    if (useDefaultDirection) {
      const direction = new Vector3(-0.58, 0.26, 0.78).normalize();
      this.camera.position.copy(this.lookTarget).addScaledVector(direction, distance);
    } else {
      const offset = this.camera.position.clone().sub(this.controls.target);
      if (offset.lengthSq() < 1e-6) {
        offset.set(-0.58, 0.26, 0.78).normalize();
      } else {
        offset.normalize();
      }
      this.camera.position.copy(this.controls.target).addScaledVector(offset, distance);
    }
    this.camera.lookAt(this.lookTarget);
    this.controls.target.copy(this.lookTarget);
    this.controls.update();
  }

  private _setupAltPan(canvas: HTMLCanvasElement): void {
    const restoreRotate = (): void => {
      this.controls.mouseButtons.LEFT = MOUSE.ROTATE;
    };
    canvas.addEventListener("pointerdown", (e) => {
      if (e.altKey) this.controls.mouseButtons.LEFT = MOUSE.PAN;
    });
    canvas.addEventListener("pointerup", restoreRotate);
    canvas.addEventListener("pointerleave", restoreRotate);
  }

  
  private _setupPlayerNudge(canvas: HTMLCanvasElement): void {
    const CLICK_PX = 8;

    const onDown = (e: PointerEvent): void => {
      if (e.button !== 0 || this._disposed) return;
      if (!(this._animation instanceof HeroIdleAnimation)) return;
      this._nudgePointerId = e.pointerId;
      this._nudgePointerX = e.clientX;
      this._nudgePointerY = e.clientY;
      this._nudgePointerHit = this._hitPlayerAt(e.clientX, e.clientY);
    };

    const onUp = (e: PointerEvent): void => {
      if (this._nudgePointerId !== e.pointerId) return;
      const hit = this._nudgePointerHit;
      const dx = e.clientX - this._nudgePointerX;
      const dy = e.clientY - this._nudgePointerY;
      this._nudgePointerId = null;
      this._nudgePointerHit = false;
      if (!hit || this._disposed) return;
      if (dx * dx + dy * dy > CLICK_PX * CLICK_PX) return;
      this.nudge();
    };

    const onCancel = (e: PointerEvent): void => {
      if (this._nudgePointerId === e.pointerId) {
        this._nudgePointerId = null;
        this._nudgePointerHit = false;
      }
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onCancel);
    this._nudgeUnbind = () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onCancel);
    };
  }

  
  private _hitPlayerAt(clientX: number, clientY: number): boolean {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    this._pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._pointerNdc.y = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this._raycaster.setFromCamera(this._pointerNdc, this.camera);
    return this._raycaster.intersectObject(this.playerWrapper, true).length > 0;
  }

  private _setupAutoResize(canvas: HTMLCanvasElement): void {
    const applySize = (): void => {
      const width = canvas.clientWidth || 300;
      const height = canvas.clientHeight || 400;
      this.setSize(width, height);
    };

    applySize();
    this._resizeObserver = new ResizeObserver(applySize);
    this._resizeObserver.observe(canvas);
  }
}
