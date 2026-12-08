
import { hasTauri } from '../ipc/tauri'
import {
  createProfile,
  fpsBoostState,
  gfxPresetState,
  epochModInstall,
  epochModState,
  setFpsBoost,
  setProfileLoader,
  toggleContent,
} from '../ipc/commands'
import { hardwareVideo } from './perfTier'
import { GRAPHICS_PRESETS_PUBLIC } from './graphicsRelease'
import type { Profile } from '../ipc/commands'
import { useProfiles } from '../state/profiles'
import { MODRINTH_API, api, mirrorAsset, sharedFetch } from './api'




export const versionBuildName = (version: string) => 'Minecraft ' + version

const FPS_KEY = 'm-ver-fps:'


export function versionFps(version: string): boolean {
  try {
    return localStorage.getItem(FPS_KEY + version) !== '0'
  } catch {
    return true
  }
}

export function setVersionFps(version: string, on: boolean): void {
  try {
    localStorage.setItem(FPS_KEY + version, on ? '1' : '0')
  } catch {}
}


export function versionLoader(version: string): 'fabric' | 'forge' {
  const [major = 0, minor = 0] = version.split('.').map((x) => Number(x) || 0)
  return major === 1 && minor < 14 ? 'forge' : 'fabric'
}

export const loaderTitle = (version: string) => (versionLoader(version) === 'forge' ? 'Forge' : 'Fabric')


export const FPS_MODS: Record<'fabric' | 'forge', string[]> = {
  fabric: ['sodium', 'lithium', 'ferrite-core', 'entityculling', 'immediatelyfast', 'modernfix', 'dynamic-fps', 'moreculling', 'fast-ip-ping'],
  forge: ['embeddium', 'ferrite-core', 'entityculling', 'immediatelyfast', 'modernfix', 'dynamic-fps', 'fast-ip-ping'],
}


export function stableFile<T extends { version_type?: string }>(files: T[]): T | null {
  return files.find((f) => f.version_type === 'release') || files.find((f) => f.version_type === 'beta') || null
}


export interface FpsMod {
  slug: string
  title: string
  icon: string | null
  summary: string
  
  file: string
}

const modsCache = new Map<string, Promise<FpsMod[] | null>>()

const MODRINTH_WAIT_MS = 8000

export function fpsMods(version: string): Promise<FpsMod[] | null> {
  const hit = modsCache.get(version)
  if (hit) return hit
  const loader = versionLoader(version)
  const get = <T,>(path: string): Promise<T> => {
    
    const stop = typeof AbortController === 'function' ? new AbortController() : null
    const timer = setTimeout(() => stop?.abort(), MODRINTH_WAIT_MS)
    return sharedFetch(MODRINTH_API + path, stop ? { signal: stop.signal } : undefined)
      .then((r) => (r.ok ? (r.json() as Promise<T>) : Promise.reject(r.status)))
      .finally(() => clearTimeout(timer))
  }
  const one = async (slug: string): Promise<FpsMod | null> => {
    const files = await get<{ version_number: string; version_type?: string }[]>(
      '/v2/project/' +
        slug +
        '/version?loaders=' +
        encodeURIComponent(JSON.stringify([loader])) +
        '&game_versions=' +
        encodeURIComponent(JSON.stringify([version])),
    )
    const file = Array.isArray(files) ? stableFile(files) : null
    if (!file) return null
    const p = await get<{ title: string; icon_url?: string | null; description?: string }>('/v2/project/' + slug).catch(
      () => ({ title: slug, icon_url: null, description: '' }),
    )
    return { slug, title: p.title, icon: mirrorAsset(p.icon_url) || null, summary: p.description || '', file: file.version_number }
  }
  const asked = Promise.all(FPS_MODS[loader].map((m) => one(m).then((x) => ({ x }), () => null))).then((all) =>
    all.every((r) => r === null) ? null : all.flatMap((r) => (r && r.x ? [r.x] : [])),
  )
  modsCache.set(version, asked)
  
  void asked.then((l) => l === null && modsCache.get(version) === asked && modsCache.delete(version))
  return asked
}


export function fpsAvailable(version: string): Promise<boolean> {
  return fpsMods(version).then((l) => l === null || l.length > 0)
}

const loaderOf = (p: Profile) => p.loader || (p.fabric ? 'fabric' : 'vanilla')


async function fabricBuild(version: string, name: string): Promise<string | null> {
  const loader = versionLoader(version)
  let profiles = useProfiles.getState().profiles
  if (!profiles.length) {
    await useProfiles.getState().refresh()
    profiles = useProfiles.getState().profiles
  }
  const same = profiles.filter((p) => p.version === version && p.name.startsWith(name))
  const fab = same.find((p) => p.name === name && loaderOf(p) === loader) || same.find((p) => loaderOf(p) === loader)
  if (fab) return fab.name
  const exact = same.find((p) => p.name === name && loaderOf(p) === 'vanilla') || same.find((p) => loaderOf(p) === 'vanilla')
  if (exact) {
    
    
    await setProfileLoader(exact.name, version, loader, null)
    await useProfiles.getState().refresh()
    return exact.name
  }
  
  const p = await createProfile(name, version, loader === 'fabric', loader, null, null)
  await useProfiles.getState().refresh()
  return p.name
}


export function fpsTopUpAllowed(st: { stale: boolean }, gfx: { fresh: boolean } | null): boolean {
  return st.stale && gfx?.fresh === true
}


async function applyFps(profile: string, on: boolean): Promise<void> {
  const st = await fpsBoostState(profile)
  if (on && !st.enabled) {
    await setFpsBoost(profile, true, true, await hardwareVideo())
    return
  }
  if (on && st.stale && (!GRAPHICS_PRESETS_PUBLIC || fpsTopUpAllowed(st, await gfxPresetState(profile).catch(() => null))))
    await setFpsBoost(profile, true, true, await hardwareVideo())
  
  for (const file of st.mods) await toggleContent(profile, 'mod', file, on).catch(() => {})
}


async function ensureCosmetics(profile: string): Promise<void> {
  const st = await epochModState(profile)
  if (st.enabled && st.available && !st.installed) await epochModInstall(profile)
}


export function ensureVersionBuild(version: string, opts: { fps: boolean; name?: string }): Promise<string | null> {
  if (!hasTauri()) return Promise.resolve(null)
  const build = opts.name ?? versionBuildName(version)
  return sharedPreparation(build, () => prepareVersionBuild(version, build, opts.fps))
}

const preparing = new Map<string, Promise<string | null>>()


export function sharedPreparation(build: string, work: () => Promise<string | null>): Promise<string | null> {
  const running = preparing.get(build)
  if (running) return running
  const run = work().finally(() => preparing.delete(build))
  preparing.set(build, run)
  return run
}

async function prepareVersionBuild(version: string, build: string, wantFps: boolean): Promise<string | null> {
  let name: string | null
  try {
    name = await fabricBuild(version, build)
  } catch (e) {
    console.error('[version-build] create', version, e)
    return null
  }
  if (!name) return null
  const fps = wantFps && (await fpsAvailable(version))
  await applyFps(name, fps).catch((e) => console.error('[version-build] fps', e))
  await ensureCosmetics(name).catch((e) => console.error('[version-build] cosmetics', e))
  return name
}

export const pvpBuildName = (version: string) => 'Epoch PvP ' + version

export const PVP_VERSIONS = ['1.8.9', '1.12.2', '1.20.1', '1.21.11'] as const

export function ensurePvpBuild(version: string): Promise<string | null> {
  return ensureVersionBuild(version, { fps: true, name: pvpBuildName(version) })
}


export interface PopularVersion {
  mc: string
  loader: 'vanilla' | 'fabric' | 'forge' | 'neoforge' | 'quilt'
}

export const POPULAR_FALLBACK: PopularVersion[] = [
  { mc: '1.20.1', loader: 'forge' },
  { mc: '26.2', loader: 'fabric' },
  { mc: '1.21.11', loader: 'fabric' },
]

const LOADER_OK = new Set(['vanilla', 'fabric', 'forge', 'neoforge', 'quilt'])
let popularCache: Promise<PopularVersion[]> | null = null
export function loadPopularVersions(): Promise<PopularVersion[]> {
  if (!popularCache)
    popularCache = api<{ versions?: { mc?: unknown; loader?: unknown }[] }>('/launcher/popular-versions')
      .then((r) => {
        const list = (Array.isArray(r && r.versions) ? r.versions! : [])
          .filter((v) => typeof v.mc === 'string' && /^\d+(\.\d+)+$/.test(v.mc) && LOADER_OK.has(String(v.loader)))
          .map((v) => ({ mc: v.mc as string, loader: v.loader as PopularVersion['loader'] }))
          .slice(0, 3)
        return list.length ? list : POPULAR_FALLBACK
      })
      .catch(() => POPULAR_FALLBACK)
  return popularCache
}


export const presetName = (v: PopularVersion) =>
  versionBuildName(v.mc) + (v.loader === 'fabric' ? '' : ' ' + ({ vanilla: 'Vanilla', forge: 'Forge', neoforge: 'NeoForge', quilt: 'Quilt' } as const)[v.loader])


export async function ensurePresetBuild(v: PopularVersion, icon: string | null): Promise<string | null> {
  if (!hasTauri()) return null
  const name = presetName(v)
  let profiles = useProfiles.getState().profiles
  if (!profiles.length) {
    await useProfiles.getState().refresh()
    profiles = useProfiles.getState().profiles
  }
  const have = profiles.find((p) => p.name === name && p.version === v.mc && loaderOf(p) === v.loader)
  let built = have ? have.name : null
  if (!built) {
    try {
      const p = await createProfile(name, v.mc, v.loader === 'fabric', v.loader, icon, null)
      built = p.name
      await useProfiles.getState().refresh()
    } catch (e) {
      console.error('[preset-build] create', v, e)
      return null
    }
  }
  if (v.loader !== 'vanilla') {
    const fps = await fpsAvailable(v.mc)
    if (fps) await applyFps(built, true).catch((e) => console.error('[preset-build] fps', e))
  }
  await ensureCosmetics(built).catch((e) => console.error('[preset-build] cosmetics', e))
  return built
}
