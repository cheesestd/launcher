
import type { SkinAnimation } from "./core/skin-animations";


export enum SkinModelType {
  Classic = "classic",
  Slim = "slim",
}


export type SkinSource = string | HTMLImageElement | ImageBitmap | HTMLCanvasElement;


export type PresentationMode = "full" | "bust";

export interface EngineOptions {
  modelType?: SkinModelType;
  
  autoDetectModel?: boolean;
  autoResize?: boolean;
  
  zoom?: number;
  
  fov?: number;
  
  idleAnimation?: boolean | SkinAnimation;
  
  transparent?: boolean;
  
  presentation?: PresentationMode;
  
  enableControls?: boolean;
  
  antialias?: boolean;
  
  uvInsetTexels?: number;
  
  outerUvInsetTexels?: number;
  
  debugShadows?: boolean;
  preserveDrawingBuffer?: boolean;
  
  premultipliedAlpha?: boolean;
  
  enableEffects?: boolean;
}


export interface CameraSettings {
  fov: number;
  zoom: number;
  lookTargetY: number;
  distance: number;
  autoRotate: boolean;
  minPolarAngleDeg: number;
  maxPolarAngleDeg: number;
}


export interface LightSettings {
  keyAzimuthDeg: number;
  keyElevationDeg: number;
  keyIntensity: number;
  ambientIntensity: number;
  fillIntensity: number;
  shadowRadius: number;
  shadowIntensity: number;
  castShadows: boolean;
}


export interface SkinDebugOptions {
  
  hitbox: boolean;
  partHitboxes: boolean;
  axes: boolean;
  grid: boolean;
  lightHelper: boolean;
  shadowCamera: boolean;
  lookTarget: boolean;
  wireframe: boolean;
  
  floor: boolean;
  ground: boolean;
  contactShadow: boolean;
  atmosphere: boolean;
  particles: boolean;
  postFx: boolean;
  shadows: boolean;
  envMap: boolean;
  
  head: boolean;
  body: boolean;
  arms: boolean;
  legs: boolean;
  outerLayer: boolean;
  cape: boolean;
  elytra: boolean;
  outerVoxels: boolean;
  
  pauseAnimation: boolean;
  freezeCamera: boolean;
  forceAutoRotate: boolean;
  flatShading: boolean;
}


export const DEFAULT_SKIN_DEBUG_OPTIONS: SkinDebugOptions = {
  hitbox: true,
  partHitboxes: false,
  axes: false,
  grid: false,
  lightHelper: false,
  shadowCamera: false,
  lookTarget: false,
  wireframe: false,
  floor: true,
  ground: true,
  contactShadow: true,
  atmosphere: true,
  particles: true,
  postFx: true,
  shadows: true,
  envMap: true,
  head: true,
  body: true,
  arms: true,
  legs: true,
  outerLayer: true,
  cape: true,
  elytra: true,
  outerVoxels: true,
  pauseAnimation: false,
  freezeCamera: false,
  forceAutoRotate: false,
  flatShading: false,
};


export interface SkinDebugStats {
  
  engine: string;
  engineVersion: string;
  fps: number;
  fpsMin: number;
  fpsAvg: number;
  fpsMax: number;
  
  frameMs: number;
  
  gpu: string;
  gpuVendor: string;
  webgl: string;
  
  gpuLoad: number;
  
  width: number;
  height: number;
  
  bufferWidth: number;
  bufferHeight: number;
  pixelRatio: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  postFx: string;
  skinType: SkinModelType;
  hasCape: boolean;
  hasElytra: boolean;
  presentation: PresentationMode;
  animation: string;
  shotPreset: string;
  cameraFov: number;
  cameraDistance: number;
  cameraZoom: number;
  cameraYaw: number;
  autoRotate: boolean;
  cursorFollow: boolean;
  options: SkinDebugOptions;
}
