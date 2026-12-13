

import { showToast } from '../state/ui'
import { tauri } from './tauri'
import { t, tx } from '../i18n'
import { stubAnswer } from '../lib/stubBackend'

export interface Profile {
  name: string
  version: string
  fabric: boolean
  loader?: string | null
  loader_version?: string | null
  icon?: string | null
}

export interface McVersion {
  id: string
  kind: string
}

export interface LoaderBuild {
  version: string
  stable: boolean
  recommended: boolean
}

export interface ModFile {
  name: string
  enabled: boolean
  project_id?: string
  version_number?: string
  title?: string
  icon_url?: string
  author?: string
  description?: string
  mc?: string
  loader?: string
  loaders?: string[]
  size: number
  scanned: boolean
  
  added?: number
  locked?: boolean
  tags?: string[]
  origin?: 'pack' | 'manual'
  pending?: 'on' | 'off' | 'delete'
}

export interface ScanResult {
  scanned: number
  identified: number
  
  modrinth: number
  curseforge: number
  items: ModFile[]
}

export interface UpdateInfo {
  file_name: string
  new_version_id: string
  new_version_number: string
  old_version_number?: string
  title?: string
  changelog?: string
}

export interface WorldEntry {
  name: string
  folder: string
  last_played: number
}

export interface WorldInstall {
  folder: string
  mismatch: string
}

export interface FoundInstance {
  name: string
  version: string
  loader: string
  path: string
  source: string
  
  movable?: boolean
}

export interface MoveCandidate {
  path: string
  name: string
  version: string
  loader: string
  launcher: string
  bytes: number
  files: number
  worlds: number
  mods: number
}

export interface MoveOutcome {
  profile: Profile
}

export interface JavaInfo {
  path: string
  version: string
}

export interface CfHit {
  id: number
  name: string
  summary: string
  logo: string
  downloads: number
  slug: string
  website: string
}

export interface ProfileSettings {
  jvmArgs?: string
  width?: number
  height?: number
  javaPath?: string
  javaMajor?: number
  gpu?: GpuPref
  ramMb?: number
  autoTune?: boolean
  
  cds?: boolean
  cdsBroken?: boolean
  catalogPackSlug?: string
  catalogPackVersion?: string
  
  catalogPackSha512?: string
  
  catalogPackReviewFile?: string
  modpackSlug?: string
  
  authorRamMb?: number
  authorJavaMajor?: number
  
  authorLocked?: boolean | null
  javaVendor?: JavaVendorId
  
  embeddedJars?: string[] | null
}

export type GpuPref = 'auto' | 'discrete' | 'integrated'

export interface ModpackInfo {
  slug: string
  versionId: string
}

export interface ModpackVersion {
  id: string
  name?: string
  version_number?: string
  date?: string
  changelog?: string
  type?: string
}

export interface DeviceStart {
  device_code: string
  user_code: string
  verification_uri?: string
  interval?: number
}

export interface DevicePoll {
  status: string
  nick: string
  uuid?: string
  xuid?: string
  expires_in?: number
}

export interface MsSessionResult {
  status: 'ok' | 'relogin' | 'unavailable' | 'none' | 'expired'
  nick?: string
  uuid?: string
  xuid?: string
  expires_in?: number
}

export interface McTextures {
  uuid: string
  nick: string
  skin: string | null
  cape: string | null
  slim: boolean
}

export type ProfileGroups = Record<string, string>

type CoreFailureReporter = (cmd: string, err: unknown, args?: Record<string, unknown>) => void | Promise<void>

let coreFailureReporter: CoreFailureReporter | null = null



export const onCoreFailure = (fn: CoreFailureReporter | null) => {
  coreFailureReporter = fn
}


export const invoke = <T>(cmd: string, args?: Record<string, unknown>): Promise<T> => {
  const T = tauri()
  if (!T) return Promise.reject(new Error('no tauri'))
  return T.core.invoke<T>(cmd, args).catch((err: unknown) => {
    const stub = stubAnswer(cmd, args)
    if (stub !== undefined) return stub as T
    const report = coreFailureReporter
    if (report) void Promise.resolve().then(() => report(cmd, err, args))
    throw err
  })
}

export const convertFileSrc = (path: string): string => {
  const T = tauri()
  return T && T.core.convertFileSrc ? T.core.convertFileSrc(path) : path
}

export interface InstallJob {
  key: string
  title: string
  pct: number
  msg: string
  paused: boolean
  pausable: boolean
}

export const activeInstalls = () => invoke<InstallJob[]>('active_installs', {})

export const cancelInstall = (key: string) => invoke<boolean>('cancel_install', { key })

export const pauseInstall = (key: string, paused: boolean) => invoke<boolean>('pause_install', { key, paused })

export interface BedrockState {
  installed: boolean
  supported: boolean
}

export type BedrockInstall = 'installed' | 'store'

export type BedrockOwnership = 'owned' | 'not_owned' | 'signed_out' | 'unavailable'

export const BEDROCK_INSTALL_JOB = 'bedrock'

export const bedrockState = () => invoke<BedrockState>('bedrock_state', {})
export const bedrockLaunch = () => invoke<void>('bedrock_launch', {})
export const bedrockJoin = (host: string, port: number) => invoke<void>('bedrock_join', { host, port })
export const bedrockInstall = () => invoke<BedrockInstall>('bedrock_install', {})
export const bedrockOwnership = (accountId: string) => invoke<BedrockOwnership>('bedrock_ownership', { accountId })

export const addLocalFile = (profile: string, kind: string, path: string) =>
  invoke<string>('add_local_file', { profile, kind, path })

export const pickContentFiles = (kind: string) => invoke<string[]>('pick_content_files', { kind })

export const backupWorld = (profile: string, folder: string) =>
  invoke<string>('backup_world', { profile, folder })

export const listBackups = (profile: string) => invoke<string[]>('list_backups', { profile })



export interface ContentInstall {
  file: string
  mismatch: string
  warning: string
}



export interface DepNode {
  source: 'modrinth' | 'curseforge' | 'epoch'
  project_id: string
  version_id: string
  title: string
  icon: string
  version_number: string
  file_name: string
  size: number
  relation: string
  required_by: string
  problem: string
}

export interface DepConflict {
  title: string
  file_name: string
  with: string
  reason: string
}

export interface DepPlan {
  title: string
  version_number: string
  mismatch: string
  required: DepNode[]
  optional: DepNode[]
  missing: DepNode[]
  conflicts: DepConflict[]
  truncated: boolean
}

export interface PlanItem {
  source: string
  project_id: string
  version_id?: string
}

export interface DepReport {
  installed: string[]
  failed: string[]
}

export interface AuditIssue {
  kind: 'missing' | 'conflict' | 'version' | 'loader'
  title: string
  detail: string
  file_name: string
  fix: DepNode | null
  dep?: string
  dep_kind?: 'mod' | 'resourcepack' | 'shader' | 'datapack'
}

export interface DepAudit {
  checked: number
  issues: AuditIssue[]
}

export const depPlan = (
  profile: string,
  kind: string,
  source: string,
  project: string,
  versionId?: string,
) => invoke<DepPlan>('dep_plan', { profile, kind, source, project, versionId: versionId || null })

export const installDepItems = (profile: string, kind: string, items: PlanItem[]) =>
  invoke<DepReport>('install_dep_items', { profile, kind, items })

export const auditDeps = (profile: string) => invoke<DepAudit>('audit_deps', { profile })

export const cfInstall = (
  modId: number,
  gameVersion: string,
  profile: string,
  kind: string,
  fileId?: number,
  allowMismatch = false,
) =>
  invoke<ContentInstall>('cf_install', {
    modId,
    gameVersion,
    profile,
    kind,
    fileId: fileId ?? null,
    allowMismatch,
  })

export const cfInstallModpack = (modId: number, fileId?: number) =>
  invoke<Profile>('cf_install_modpack', { modId, fileId: fileId ?? null })

export interface CfImage {
  url: string
  title: string
}

export interface CfProject {
  id: number
  name: string
  summary: string
  logo: string
  downloads: number
  authors: string
  categories: string[]
  game_versions: string[]
  website: string
  updated: string
  description: string
  gallery: CfImage[]
}

export interface CfFileInfo {
  id: number
  name: string
  file_name: string
  game_versions: string[]
  loaders: string[]
  size: number
  date: string
  release: number
  server_pack: boolean
}

export const cfProject = (modId: number) => invoke<CfProject>('cf_project', { modId })

export const cfFiles = (modId: number, gameVersion = '') =>
  invoke<CfFileInfo[]>('cf_files', { modId, gameVersion })

export const cfInstallWorld = (modId: number, profile: string, force = false) =>
  invoke<WorldInstall>('cf_install_world', { modId, profile, force })


export const installCatalogFile = (
  profile: string,
  kind: string,
  slug: string,
  fileId: string,
  title: string,
  sha1?: string | null,
) => invoke<ContentInstall>('install_catalog_file', { profile, kind, slug, fileId, title, sha1: sha1 || null })

export const cfSearch = (
  query: string,
  kind: string,
  gameVersion: string,
  loader: string,
  index = 0,
  category = 0,
  sort = 0,
) => invoke<CfHit[]>('cf_search', { query, kind, gameVersion, loader, index, category, sort })

export const checkUpdates = (profile: string, kind: string) =>
  invoke<UpdateInfo[]>('check_updates', { profile, kind })

export const countScreenshots = (profile: string) => invoke<number>('count_screenshots', { profile })

export const createProfile = (
  name: string,
  version: string,
  fabric: boolean,
  loader: string,
  icon: string | null,
  loaderVersion: string | null = null,
) => invoke<Profile>('create_profile', { name, version, fabric, loader, loaderVersion, icon })

export const deleteContent = (profile: string, kind: string, name: string) =>
  invoke<void>('delete_content', { profile, kind, name })

export const deleteProfile = (name: string) => invoke<Profile[]>('delete_profile', { name })

export const deleteWorld = (profile: string, folder: string) => invoke<void>('delete_world', { profile, folder })

export const renameProfile = (name: string, newName: string) =>
  invoke<Profile[]>('rename_profile', { name, newName })

export const setProfileLoader = (name: string, version: string, loader: string, loaderVersion: string | null = null) =>
  invoke<Profile[]>('set_profile_loader', { name, version, loader, loaderVersion })

export const detectJava = () => invoke<JavaInfo[]>('detect_java')

export interface JavaRuntime {
  major: number
  size: number
  path: string
  in_use: boolean
}

export const listJavaRuntimes = () => invoke<JavaRuntime[]>('list_java_runtimes')

export const defaultJava = () => invoke<JavaInfo | null>('default_java')

export const setDefaultJava = (path: string | null) => invoke<void>('set_default_java', { path })

export const javaMajors = () => invoke<number[]>('java_majors')

export const downloadJavaRuntime = (major: number) => invoke<string>('download_java_runtime', { major })

export const removeJavaRuntime = (major: number) => invoke<number>('remove_java_runtime', { major })

export interface DiscordStatus {
  connected: boolean
  app_id: string
  last_error: string
  last_activity: string
  
  userId: string
}

export const discordPresence = (
  details: string,
  state: string,
  playing: boolean,
  largeImage?: string,
  largeText?: string,
  joinUrl?: string,
  profileSlug?: string,
) => invoke<DiscordStatus>('discord_presence', { details, state, playing, largeImage, largeText, joinUrl, profileSlug })

export const discordStatus = () => invoke<DiscordStatus>('discord_status')

export const discordReconnect = () => invoke<DiscordStatus>('discord_reconnect')

export const discordClear = () => invoke<void>('discord_clear')

export const duplicateProfile = (name: string) => invoke<Profile[]>('duplicate_profile', { name })

export const exportMrpack = (profile: string, name: string, version: string, description: string) =>
  invoke<string>('export_mrpack', { profile, name, version, description })


export const hostingSendBuild = (profile: string, serverId: string) =>
  invoke<string>('hosting_send_build', { profile, serverId })

export const getPlaytime = (profile: string) => invoke<number>('get_playtime', { profile })

export interface PlayEntry {
  key: string
  label: string
  seconds: number
  last: number
  sessions: number
}

export interface PlayStats {
  total_seconds: number
  sessions: number
  builds: PlayEntry[]
  servers: PlayEntry[]
  last_build: string
  last_server: string
  last_server_name: string
  last_at: number
}

export const getPlayStats = () => invoke<PlayStats>('get_play_stats')

export const labelServer = (addr: string, name: string) => invoke<void>('label_server', { addr, name })

export const getProfileGroups = () => invoke<ProfileGroups>('get_profile_groups')

export interface ImportExtra {
  name: string
  bytes: number
  suggested: boolean
}

export interface ImportedInstance {
  profile: Profile
  left_behind: string[]
}

export const importExtras = (path: string) => invoke<ImportExtra[]>('import_extras', { path })

export const importInstance = (path: string, name: string, version: string, loader: string, extras?: string[]) =>
  invoke<ImportedInstance>('import_instance', { path, name, version, loader, extras: extras ?? null })

export const importPackFile = (path?: string) => invoke<Profile>('import_pack_file', { path: path || null })

export const importDroppedPack = (id: number) => invoke<Profile>('import_dropped_pack', { id })


export interface CatalogInstallReq {
  slug: string
  title: string
  icon?: string
  via: 'file' | 'curated'
  article?: string
  section?: string
  fileId: string
  profile?: string
  kind: string
  versionLabel?: string
  sha1?: string
  sha256?: string
  size?: number
  game?: string
  loader?: string
  loaderVersion?: string
}

export interface CatalogInstall {
  file: string
  profile: Profile | null
}

export const catalogInstall = (req: CatalogInstallReq) => invoke<CatalogInstall>('catalog_install', { req })


export interface CatalogPlanReq {
  slug: string
  title: string
  icon?: string
  profile: string
  kind: string
  
  optional?: string[]
}

export interface CatalogPlanDone {
  file: string
  installed: string[]
  skipped: string[]
  missing: string[]
}

export const catalogInstallPlan = (req: CatalogPlanReq) => invoke<CatalogPlanDone>('catalog_install_plan', { req })

export const installContent = (
  project: string,
  gameVersion: string,
  profile: string,
  kind: string,
  allowMismatch = false,
) => invoke<ContentInstall>('install_content', { project, gameVersion, profile, kind, allowMismatch })

export const installMod = (project: string, gameVersion: string, profile: string) =>
  invoke<ContentInstall>('install_mod', { project, gameVersion, profile })

export const installModpack = (slug: string) => invoke<Profile>('install_modpack', { slug })

export const installModpackVersion = (slug: string, versionId: string) =>
  invoke<Profile>('install_modpack_version', { slug, versionId })


export const installCatalogPack = (slug: string) => invoke<Profile>('install_catalog_pack', { slug })


export const updateCatalogPack = (profile: string) => invoke<Profile>('update_catalog_pack', { profile })

export const syncCatalogPack = (profile: string) => invoke<boolean>('sync_catalog_pack', { profile })
export const protectedBuilds = () => invoke<string[]>('protected_builds')

export interface PackAutoUpdate {
  catalog: boolean
  on: boolean
  modified: boolean
  chosen: boolean | null
  forced: boolean
  removedMods: string[]
  addedMods: string[]
}

export const packAutoUpdate = (profile: string) => invoke<PackAutoUpdate>('pack_auto_update', { profile })
export const setPackAutoUpdate = (profile: string, on: boolean) =>
  invoke<PackAutoUpdate>('set_pack_auto_update', { profile, on })

export interface PackCandidate {
  fileId: string
  version: string
  side: string
  size: number
  sha512: string | null
  report: unknown
  launchChecked: { ok: boolean; at: string } | null
}


export const packReviewCandidate = (slug: string) =>
  invoke<{ slug: string; title?: string; candidate: PackCandidate | null }>('pack_review_candidate', { slug })

export interface PackReviewItem {
  slug: string
  title: string
  fileId: string
  version: string
  size: number
  launchChecked: { ok: boolean; at: string } | null
}


export const packReviewQueue = () => invoke<PackReviewItem[]>('pack_review_queue')


export const installPackCandidate = (slug: string) =>
  invoke<Profile>('install_pack_candidate', { slug })


export const packBuyUrl = (slug: string) => invoke<string>('pack_buy_url', { slug })
export const redeemPackKey = (slug: string, code: string) =>
  invoke<{ ok: boolean; already: boolean }>('redeem_pack_key', { slug, code })


export const PACK_ACCESS_PREFIX = 'pack-access: '

export interface MigrateItem {
  file_name: string
  title: string
  project_id: string
  version_number: string
  ok: boolean
  note: string
}

export interface MigratePlan {
  items: MigrateItem[]
  ready: number
  missing: number
  unlinked: string[]
  suggested_name: string
}

export interface MigrateResult {
  profile: Profile
  moved: number
  failed: string[]
}

export const migratePlan = (profile: string, version: string, loader: string) =>
  invoke<MigratePlan>('migrate_plan', { profile, version, loader })

export const migrateProfile = (
  profile: string,
  version: string,
  loader: string,
  loaderVersion: string | null = null,
  name: string | null = null,
) => invoke<MigrateResult>('migrate_profile', { profile, version, loader, loaderVersion, name })

export const installVersion = (
  project: string,
  versionId: string,
  profile: string,
  kind: string,
  allowMismatch = false,
) => invoke<ContentInstall>('install_version', { project, versionId, profile, kind, allowMismatch })


export interface LaunchAuth {
  kind: 'offline' | 'microsoft' | 'epoch'
  accountId?: string
  uuid?: string
  xuid?: string
}




export type LaunchOutcome = 'started' | 'focused' | 'running' | 'starting'


export const launchGame = (version: string, nick: string, fabric: boolean, ramMb: number, auth: LaunchAuth, prepMs?: number) =>
  invoke<string>('launch_game', { version, nick, fabric, ramMb, auth, prepMs })



export const raiseRunning = (profile: string) => invoke<string | null>('raise_running', { profile })

export const launchProfile = (profile: string, nick: string, ramMb: number, auth: LaunchAuth, prepMs?: number) =>
  invoke<string>('launch_profile', { profile, nick, ramMb, auth, prepMs })



export interface WarmOutcome {
  state: 'ready' | 'cold' | 'skipped'
  why: string
  ms: number
  missingDeps: number
}


export const warmLaunch = (profile: string, auth?: LaunchAuth) => invoke<WarmOutcome>('warm_launch', { profile, auth })

export const listContent = (profile: string, kind: string) =>
  invoke<ModFile[]>('list_content', { profile, kind })

export const scanContentLocal = (profile: string, kind: string) =>
  invoke<ModFile[]>('scan_content_local', { profile, kind })

export const scanContent = (profile: string, kind: string) =>
  invoke<ScanResult>('scan_content', { profile, kind })

export const listLogs = (profile: string) => invoke<string[]>('list_logs', { profile })

export const listProfiles = () => invoke<Profile[]>('list_profiles')

export const listScreenshots = (profile: string) => invoke<string[]>('list_screenshots', { profile })

export const listVersions = () => invoke<string[]>('list_versions')

export const listVersionsTyped = () => invoke<McVersion[]>('list_versions_typed')

export const listLoaderVersions = (loader: string, mcVersion: string) =>
  invoke<LoaderBuild[]>('list_loader_versions', { loader, mcVersion })

export const listWorldInstalls = (profile: string) => invoke<string[]>('list_world_installs', { profile })

export const listWorlds = (profile: string) => invoke<WorldEntry[]>('list_worlds', { profile })


export const createBuildShortcut = (profile: string, world: string | null = null, server: string | null = null) =>
  invoke<string>('create_build_shortcut', { profile, world, server })

export const shortcutTrusted = (key: string, profile: string, quickplay: string | null) =>
  invoke<boolean>('shortcut_trusted', { key, profile, quickplay })

export const loadProfileSettings = (profile: string) =>
  invoke<ProfileSettings>('load_profile_settings', { profile })

export interface FpsBoostState {
  enabled: boolean
  mods: string[]
  skipped: string[]
  flags: string[]
  video: boolean
  vanilla: boolean
  stale: boolean
  
  applicable?: boolean
  
  vulkan?: boolean
  
  vulkanAvailable?: boolean
  
  vulkanBlocked?: boolean
}

export const fpsBoostState = (profile: string) => invoke<FpsBoostState>('fps_boost_state', { profile })


export const setFpsBoost = (profile: string, on: boolean, keepOptions = false, video?: [string, string][], vulkan?: boolean) =>
  invoke<FpsBoostState>('set_fps_boost', { profile, on, keepOptions, video: video ?? null, vulkan: vulkan ?? null })

export interface ShadersState {
  enabled: boolean
  
  supported: boolean
  
  applicable: boolean
  
  optifine: boolean
  pack: string
}

export const shadersState = (profile: string) => invoke<ShadersState>('shaders_state', { profile })

export interface PackContents {
  game: string
  loader: string
  loaderVersion: string
  mods: { name: string; size: number }[]
  resourcepacks: { name: string; size: number }[]
  shaderpacks: { name: string; size: number }[]
  
  bundled: number
  totalBytes: number
}


export const modpackContents = (slug: string, versionId: string | null = null) =>
  invoke<PackContents>('modpack_contents', { slug, versionId })

export const catalogPackContents = (slug: string) => invoke<PackContents>('catalog_pack_contents', { slug })


export const installServerPackFile = (serverId: string, sha512: string, size: number, name: string) =>
  invoke<Profile>('install_server_pack_file', { serverId, sha512, size, name })


export const installServerModFile = (profile: string, serverId: string, sha512: string, size: number, fileName: string, ticket: string) =>
  invoke<string>('install_server_mod_file', { profile, serverId, sha512, size, fileName, ticket })


export interface CommonShare {
  options: boolean
  servers: boolean
  resourcepacks: boolean
  shaderpacks: boolean
}

export const commonShareState = (profile: string) => invoke<CommonShare>('common_share_state', { profile })
export const setCommonShare = (profile: string, share: CommonShare) => invoke<CommonShare>('set_common_share', { profile, share })
export const setShaders = (profile: string, on: boolean) => invoke<ShadersState>('set_shaders', { profile, on })

export interface FpsRecord {
  
  avg: number
  
  low: number
  minutes: number
  preset: string | null
  
  at: number
}

export interface GfxPresetState {
  preset: string | null
  
  source: string | null
  
  want: string | null
  canRevert: boolean
  applicable: boolean
  
  fresh: boolean
  
  mods: boolean
  
  shadersOk: boolean
  lastFps: FpsRecord | null
  beforeFps: FpsRecord | null
  skipped: string[]
  
  driver: DriverIssue | null
  
  battery: boolean
  
  auto: boolean
  
  custom: boolean
}

export interface DriverIssue {
  card: string
  version: string
  url: string
}

export const gpuDriverIssue = () => invoke<DriverIssue | null>('gpu_driver_issue')

export const gfxPresetState = (profile: string) => invoke<GfxPresetState>('gfx_preset_state', { profile })



export const applyGfxPreset = (profile: string, preset: string, video?: [string, string][], source: 'own' | 'global' = 'own', battery = false, auto = false) =>
  invoke<GfxPresetState>('apply_gfx_preset', { profile, preset, video: video ?? null, source, battery, auto })

export const revertGfxPreset = (profile: string) => invoke<GfxPresetState>('revert_gfx_preset', { profile })


export const gfxUnchosenBuilds = () => invoke<string[]>('gfx_unchosen_builds')


export const chooseGfxPreset = (profile: string, preset: string | null) =>
  invoke<GfxPresetState>('choose_gfx_preset', { profile, preset })

export type ApiMarket = 'RU' | 'EN'

export const epochApi = <T = unknown>(path: string, method: string, body?: unknown, market?: ApiMarket, lang?: string, tz?: string) =>
  invoke<T>('epoch_api', { path, method, body: body === undefined ? null : body, market: market ?? null, lang: lang ?? null, tz: tz ?? null })

export interface CosmeticsAssetPayload {
  mime: string
  base64: string
}

export const cosmeticsAsset = (assetId: string) =>
  invoke<CosmeticsAssetPayload>('cosmetics_asset', { assetId })

export const cosmeticsStoreToken = (token: string, expiresAt: string | null) =>
  invoke<void>('cosmetics_store_token', { token, expiresAt })

export const cosmeticsClearToken = () => invoke<void>('cosmetics_clear_token')



export const epochUploadRaw = (path: string, method: string, id: string, bytes: Uint8Array) => {
  const T = tauri()
  if (!T) return Promise.reject(new Error('no tauri'))
  return T.core.invoke<unknown>('epoch_upload_raw', bytes, {
    headers: { 'x-path': path, 'x-method': method, 'x-upload-id': id },
  })
}

export interface EpochLoginPoll {
  status: 'pending' | 'ok' | 'denied' | 'expired'
  user?: { id: string; email: string; nickname: string | null } | null
  channel?: string
}


export const epochLoginPoll = (deviceCode: string) => invoke<EpochLoginPoll>('epoch_login_poll', { deviceCode })

export const epochLogout = () => invoke<void>('epoch_logout')

export const apiReachability = () => invoke<unknown>('api_reachability')

export interface SessionStatus {
  epoch: boolean
  accounts: Record<string, boolean>
}

export const sessionStatus = (accountIds: string[]) => invoke<SessionStatus>('session_status', { accountIds })

export const modpackInfo = (profile: string) => invoke<ModpackInfo>('modpack_info', { profile })

export const modpackVersions = (slug: string) => invoke<ModpackVersion[]>('modpack_versions', { slug })

export const msDevicePoll = (deviceCode: string) => invoke<DevicePoll>('ms_device_poll', { deviceCode })

export const msDeviceStart = () => invoke<DeviceStart>('ms_device_start')

export const mcTextures = (query: string) => invoke<McTextures>('mc_textures', { query })


export const msSessionCommit = (deviceCode: string, accountId: string) =>
  invoke<void>('ms_session_commit', { deviceCode, accountId })

export const msSessionRefresh = (accountId: string) => invoke<MsSessionResult>('ms_session_refresh', { accountId })

export const msSessionValidate = (accountId: string) => invoke<MsSessionResult>('ms_session_validate', { accountId })

export const msSessionForget = (accountId: string) => invoke<void>('ms_session_forget', { accountId })

export interface MsCape {
  id: string
  alias: string
  url: string | null
  active: boolean
}

export interface MsProfile {
  uuid: string
  nick: string
  skin: string | null
  slim: boolean
  capes: MsCape[]
}

export const msProfile = (accountId: string) => invoke<MsProfile>('ms_profile', { accountId })

export const msResetSkin = (accountId: string) => invoke<unknown>('ms_reset_skin', { accountId })

export const msSetCape = (accountId: string, capeId: string) => invoke<unknown>('ms_set_cape', { accountId, capeId })

export const msUploadSkin = (accountId: string, pngBase64: string, slim: boolean) =>
  invoke<{ skin: string | null }>('ms_upload_skin', { accountId, pngBase64, slim })

export const openProfileFolder = (name: string) => invoke<void>('open_profile_folder', { name })

export const openScreenshots = (profile: string) => invoke<void>('open_screenshots', { profile })

export const openUrl = (url: string) =>
  invoke<void>('open_url', { url }).catch((e) => showToast(t('Не удалось открыть ссылку: {error}', { error: tx(e) }), 'error'))

export const cancelLaunch = () => invoke<void>('cancel_launch')

export const stopGame = (profile?: string | null) => invoke<void>('stop_game', { profile: profile || null })

export const runningGames = () => invoke<string[]>('running_games')

export const setGameInvite = (slug: string, code: string) => invoke<boolean>('set_game_invite', { slug, code })

export const claimGameInvites = () => invoke<string[]>('claim_game_invites')

export const gameDir = () => invoke<string>('game_dir')

export const setGameDir = (path: string, moveData: boolean) => invoke<string>('set_game_dir', { path, moveData })

export const pickGameDir = () => invoke<string | null>('pick_game_dir')
export interface CustomWallpaperFile {
  kind: string
  path: string
  name: string
}
export const pickWallpaper = () => invoke<CustomWallpaperFile | null>('pick_wallpaper')
export interface PublishedWallpaper {
  id: string
  name: string
  status: 'PENDING' | 'ACTIVE' | 'REJECTED'
  moderationNote: string | null
}
export const publishWallpaper = (path: string, name: string) =>
  invoke<PublishedWallpaper>('publish_wallpaper', { path, name })
export const saveLibraryWallpaper = (id: string) => invoke<CustomWallpaperFile>('save_library_wallpaper', { id })
export interface PickedTextureFile {
  name: string
  data: string
}
export const pickTexture = () => invoke<PickedTextureFile | null>('pick_texture')

export const openGameFolder = () => invoke<void>('open_game_folder')
export const openAntivirusSettings = () => invoke<void>('open_antivirus_settings')

export interface CliAction {
  action: 'launch' | 'repair' | 'clean'
  build: string | null
}
export const takeCliAction = () => invoke<CliAction | null>('take_cli_action')

export interface LaunchHooks {
  wrapper: string
  preLaunch: string
  postExit: string
  env: Record<string, string>
}
export const launchHooks = (profile: string) => invoke<LaunchHooks>('launch_hooks', { profile })

export const setLaunchHooks = (profile: string, hooks: LaunchHooks) => invoke<boolean>('set_launch_hooks', { profile, hooks })

export const backupsRootDir = () => invoke<string | null>('backups_root_dir')

export const pickBackupsRoot = () => invoke<string | null>('pick_backups_root')
export const resetBackupsRoot = () => invoke<void>('reset_backups_root')

export interface McNews {
  id: string
  title: string
  text: string
  date: string
  image: string | null
  link: string | null
}
export const minecraftNews = () => invoke<McNews[]>('minecraft_news')

export interface MusicTrackFile {
  path: string
  file: string
  title: string
}

export interface MusicAdded {
  added: number
  too_big: string[]
}


export const mediaReady = () => invoke<Record<string, string>>('media_ready')


export const mediaFetch = (names: string[]) => invoke<Record<string, string>>('media_fetch', { names })

export const musicTracks = () => invoke<MusicTrackFile[]>('music_tracks')

export const openMusicFolder = () => invoke<void>('open_music_folder')

export const musicAdd = () => invoke<MusicAdded>('music_add')

export const musicRemove = (file: string) => invoke<void>('music_remove', { file })

export const downloadMcMusic = () => invoke<number>('download_mc_music')

export interface UiSoundFile {
  event: string
  path: string
}

export const uiSounds = () => invoke<UiSoundFile[]>('ui_sounds')

export const downloadUiSounds = () => invoke<UiSoundFile[]>('download_ui_sounds')


export const breakingStages = () => invoke<string[]>('breaking_stages')

export const quickPlay = (
  profile: string,
  nick: string,
  ramMb: number,
  world: string | null,
  server: string | null,
  auth?: LaunchAuth,
  prepMs?: number,
) => invoke<string>('quick_play', { profile, nick, ramMb, world, server, auth, prepMs })

export const readLog = (profile: string, name: string) => invoke<string>('read_log', { profile, name })

export const pinServerDat = (profile: string, name: string, ip: string) =>
  invoke<void>('pin_server_dat', { profile, name, ip })
export const unpinServerDat = (profile: string, ips: string[]) =>
  invoke<void>('unpin_server_dat', { profile, ips })

export const saveProfileSettings = (
  profile: string,
  jvmArgs: string,
  width: number,
  height: number,
  javaPath: string,
) => invoke<void>('save_profile_settings', { profile, jvmArgs, width, height, javaPath })

export interface MilliOptionsReport {
  written: string[]
  kept: string[]
  rejected: string[]
  shader: boolean
}


export const applyMilliOptions = (
  profile: string,
  options: Record<string, string>,
  shader: { loader: 'iris' | 'oculus'; file: string } | null,
) => invoke<MilliOptionsReport>('apply_milli_options', { profile, options, shader })

export const setProfileCds = (profile: string, on: boolean) => invoke<boolean>('set_profile_cds', { profile, on })
export const setProfileGpu = (profile: string, pref: GpuPref) =>
  invoke<GpuPref>('set_profile_gpu', { profile, pref })

export const gpuSwitchSupported = () => invoke<boolean>('gpu_switch_supported')

export interface SkinModState {
  on: boolean
  present: boolean
  conflict: string | null
  offReason: string | null
  quarantine: string | null
}

export const skinModState = (profile: string) => invoke<SkinModState>('skin_mod_state', { profile })

export const setSkinMod = (profile: string, on: boolean) =>
  invoke<SkinModState>('set_skin_mod', { profile, on })

export const liftEpochModQuarantine = (profile: string) =>
  invoke<SkinModState>('lift_epoch_mod_quarantine', { profile })

export const setProfileJavaMajor = (profile: string, major: number | null) =>
  invoke<string>('set_profile_java_major', { profile, major })

export const scanImports = () => invoke<FoundInstance[]>('scan_imports')

export const tlauncherNick = () => invoke<string | null>('tlauncher_nick')
export const planMoves = () => invoke<MoveCandidate[]>('plan_moves')
export const moveInstance = (path: string) => invoke<MoveOutcome>('move_instance', { path })

export interface MoveBlocker {
  label: string
  game: boolean
}
export const moveBlockers = (paths: string[]) => invoke<MoveBlocker[]>('move_blockers', { paths })

export const closeMoveSources = (paths: string[]) => invoke<string[]>('close_move_sources', { paths })

export const pickImportDir = () => invoke<FoundInstance[] | null>('pick_import_dir')

export const setProfileGroup = (name: string, group: string) =>
  invoke<void>('set_profile_group', { name, group })

export const setProfileIcon = (name: string, icon: string) =>
  invoke<Profile[]>('set_profile_icon', { name, icon })

export const pickProfileCover = (profile: string) =>
  invoke<Profile[] | null>('pick_profile_cover', { profile })


export const pickCoverImage = () => invoke<string | null>('pick_cover_image')


export const clearProfileCover = (profile: string) => invoke<Profile[]>('clear_profile_cover', { profile })

export const shareLog = (profile: string, name: string) => invoke<string>('share_log', { profile, name })

export const testJava = (path: string) => invoke<string>('test_java', { path })

export const pickJavaPath = () => invoke<JavaInfo | null>('pick_java_path')

export const toggleContent = (profile: string, kind: string, name: string, enable: boolean) =>
  invoke<void>('toggle_content', { profile, kind, name, enable })

export interface DependentMod {
  name: string
  title: string
}


export interface ModDependents {
  name: string
  title: string
  by: DependentMod[]
}



export interface BisectView {
  profile: string
  phase: 'test' | 'found' | 'stuck' | 'notMods'
  step: number
  suspects: number
  runsLeft: number
  
  off: number
  culprit: DependentMod | null
  
  verified: boolean
  
  left: DependentMod[]
}



export const updateAll = (profile: string, kind: string) => invoke<number>('update_all', { profile, kind })

export const updateContent = (profile: string, kind: string, name: string) =>
  invoke<string>('update_content', { profile, kind, name })

export interface VersionChoice {
  id: string
  number: string
  channel: string
  date: string
  current: boolean
}

export const contentVersions = (profile: string, kind: string, name: string) =>
  invoke<VersionChoice[]>('content_versions', { profile, kind, name })

export const setContentVersion = (profile: string, kind: string, name: string, versionId: string) =>
  invoke<string>('set_content_version', { profile, kind, name, versionId })

export const updateModpack = (profile: string, versionId: string) =>
  invoke<Profile>('update_modpack', { profile, versionId })

export interface CrashEntry {
  file: string
  message: string
  details: string
  
  kind?: 'freeze' | 'page' | 'panic'
}

export const appVersion = () => invoke<string>('app_version')
export const rememberInstallId = (id: string) => invoke<void>('remember_install_id', { id })

export const autostartState = () => invoke<boolean>('autostart_state')
export const autostartSet = (on: boolean) => invoke<boolean>('autostart_set', { on })

export const uiTextKeys = () => invoke<string[]>('ui_text_keys', {})

export const setUiTexts = (texts: Record<string, string>) => invoke<number>('set_ui_texts', { texts })

export interface DeviceSpecs {
  os: string
  os_version: string
  arch: string
  cpu: string
  cpu_cores: number
  cpu_threads: number
  ram_mb: number
  gpus?: string[]
}

export const deviceSpecs = () => invoke<DeviceSpecs>('device_specs')


export const diskKind = () => invoke<string>('disk_kind')



export interface WebviewFailure {
  kind: string
  reason: string
  freeMb: number
  totalMb: number
  reloaded: boolean
}

export const takeWebviewFailure = () => invoke<WebviewFailure | null>('take_webview_failure')

export const setWebviewLowMemory = (on: boolean) => invoke<void>('set_webview_low_memory', { on })


export const isFlatpak = () => invoke<boolean>('is_flatpak')




export interface FallbackUpdate {
  version: string
  notes: string
  url: string
  file: string
  signature: string
  source: string
  
  mirror?: string
  
  critical?: boolean
}

export interface FallbackInstall {
  version: string
  path: string
  started: boolean
}

export const updateFallbackCheck = () => invoke<FallbackUpdate | null>('update_fallback_check')

export const updateNotes = () => invoke<FallbackUpdate | null>('update_notes')

export const updateFallbackStage = (skipDelta = false) => invoke<FallbackInstall | null>('update_fallback_stage', { skipDelta })

export const updateStaged = () => invoke<FallbackInstall | null>('update_staged')

export interface DeltaStaged {
  version: string
  path: string
  patchBytes: number
  fullBytes: number
}


export const updateDeltaStage = () => invoke<DeltaStaged | null>('update_delta_stage')

export const updateFallbackRun = (path: string, restart = true) =>
  invoke<FallbackInstall>('update_fallback_run', { path, restart })

export const updateStableReturnStage = () => invoke<FallbackInstall | null>('update_stable_return_stage')

export const showAfterUpdate = () => invoke<void>('show_after_update')


export const uiPrefs = () => invoke<Record<string, string>>('ui_prefs')

export const setUiPref = (key: string, value: string) => invoke<void>('set_ui_pref', { key, value })




export interface PageMode {
  emergency: boolean
}
export const frontendReady = () => invoke<PageMode | null>('frontend_ready').catch(() => null)

export const readCrashes = () => invoke<CrashEntry[]>('read_crashes')

export const clearCrashes = () => invoke<void>('clear_crashes')

export const hostConsoleStart = (id: string) => invoke<void>('host_console_start', { id })
export const hostConsoleStop = () => invoke<void>('host_console_stop')


export const hostDownload = (id: string, path?: string) =>
  invoke<string | null>('host_download', { id, path: path ?? null })
export const hostUpload = (id: string, dir: string) => invoke<string | null>('host_upload', { id, dir })

export interface PingResult { online: number; max: number; motd: string; version: string; favicon: string | null; ms: number }
export const pingServer = (addr: string) => invoke<PingResult>('ping_server', { addr })
export interface RepairReport { checked: number; restored: number; broken: string[]; refused: string[] }
export const repairProfile = (profile: string) => invoke<RepairReport>('repair_profile', { profile })

export const setLocalSkin = (skin: string | null, cape: string | null, slim: boolean) =>
  invoke<void>('set_local_skin', { skin, cape, slim })

export interface SkinDiagBuild {
  build: string
  mc: string
  loader: string
  state: string
  text: string
  conflict: string | null
  offReason: string | null
  playedAt: number | null
  agentSeen: boolean | null
  ownMod: boolean
  modToken: string | null
  root: string | null
  rootStale: boolean
  problems: string[]
}
export interface SkinDiagServer {
  ok: boolean
  reason?: string
  profile?: boolean
  licensed?: boolean
  skin?: boolean
  cape?: boolean
  skinReadable?: boolean
  capeReadable?: boolean
}

export interface SkinDiagSession {
  ok: boolean
  agent: boolean
  profile: boolean
  signed?: boolean
  skin?: boolean
  cape?: boolean
  domainOk?: boolean
  textureOk?: boolean
}


export interface SkinDiagFix {
  action: 'enable_mod'
  build: string
}
export interface SkinDiag {
  nick: string
  verdict: string
  text: string
  fix: SkinDiagFix | null
  server: SkinDiagServer | null
  session: SkinDiagSession | null
  owned: number | null
  builds: SkinDiagBuild[]
}
export const skinDiagnose = (nick: string, online: boolean, kind: string) =>
  invoke<SkinDiag>('skin_diagnose', { nick, online, kind })


export interface TextureEntry {
  file: string
  name: string
  slim: boolean
  slimManual: boolean
  data: string
}

export type TextureKind = 'skins' | 'capes'

export const listTextures = (kind: TextureKind) => invoke<TextureEntry[]>('list_textures', { kind })

export const saveTexture = (kind: TextureKind, name: string, data: string, slim: boolean) =>
  invoke<TextureEntry[]>('save_texture', { kind, name, data, slim })


export const fetchTexture = (url: string) => invoke<string>('fetch_texture', { url })


export const exportPng = (name: string, data: string) => invoke<string | null>('export_png', { name, data })

export const deleteTexture = (kind: TextureKind, file: string) =>
  invoke<TextureEntry[]>('delete_texture', { kind, file })

export const setTextureSlim = (kind: TextureKind, file: string, slim: boolean, manual: boolean) =>
  invoke<TextureEntry[]>('set_texture_slim', { kind, file, slim, manual })


export const headAvatar = (nick: string, size?: number) => invoke<string>('head_avatar', { nick, size })

export const cacheSize = () => invoke<number>('cache_size')
export const clearCache = () => invoke<number>('clear_cache')

export const trayAvailable = () => invoke<boolean>('tray_available')
export const hideToTray = () => invoke<void>('hide_to_tray')
export const mainWindowVisible = () => invoke<boolean>('main_window_visible')
export const showFromTray = () => invoke<void>('show_from_tray')
export const setRestoreOnExitNative = (on: boolean) => invoke<void>('set_restore_on_exit', { on })

export const unloadMainWindow = (reason: 'tray' | 'game', hold: 'install' | 'call' | 'launch' | null, screen: string | null) =>
  invoke<void>('unload_main_window', { reason, hold, screen })
export interface WindowResume {
  reopened: boolean
  screen: string | null
  links: string[]
}

export const takeWindowResume = () => invoke<WindowResume>('take_window_resume')

export const rememberBeat = (path: '/friends/presence/heartbeat' | '/launcher/heartbeat', body: unknown) =>
  invoke<void>('remember_beat', { path, body })

export const realtimeBeat = (body: unknown) => invoke<'sent' | 'same' | 'http'>('realtime_beat', { body })
export const setTrayLastBuild = (build: string) => invoke<void>('set_tray_last_build', { build })

export interface OverlayState { enabled: boolean; toasts: boolean; cardMs: number }

export interface OverlayCard {
  uid: string
  nick: string
  text: string
  ts: number
  kind?: 'msg' | 'online' | 'play' | 'streak'
  nicks?: string[]
  
  open?: 'chat' | 'room' | 'friends' | 'call' | 'daily'
}
export const overlayState = () => invoke<OverlayState>('overlay_state')
export const overlaySetEnabled = (on: boolean) => invoke<void>('overlay_set_enabled', { on })
export const overlayNotify = (payload: OverlayCard) => invoke<void>('overlay_notify', { payload })
export const overlaySetToasts = (on: boolean) => invoke<void>('overlay_set_toasts', { on })
export const overlaySetCardMs = (ms: number) => invoke<void>('overlay_set_card_ms', { ms })
export const overlayToast = (payload: OverlayCard) => invoke<void>('overlay_toast', { payload })
export const overlayHide = () => invoke<void>('overlay_hide')
export const overlayReady = () => invoke<void>('overlay_ready')
export const overlayCleared = (seq: number) => invoke<void>('overlay_cleared', { seq })
export const overlayHitAreas = (rects: number[][]) => invoke<void>('overlay_hit_areas', { rects })
export const overlayOpen = (payload: OverlayCard) => invoke<void>('overlay_open', { payload })
export interface RealtimeRelayState {
  relay: boolean
  live: boolean
}
export const realtimeRelay = (payload: unknown) => invoke<void>('realtime_relay', { payload })
export const realtimeRelayState = () => invoke<RealtimeRelayState>('realtime_relay_state')




export interface DedupReport {
  files: number
  unique: number
  linked: number
  totalBytes: number
  savedBytes: number
  storeBytes: number
  note?: string
}


export interface BuildUsage {
  name: string
  total: number
  mods: number
  saves: number
  screenshots: number
  logs: number
  crashReports: number
  resourcepacks: number
  shaderpacks: number
  other: number
  shared: number
  
  oldLogs: number
}

export interface DiskUsage {
  
  builds: BuildUsage[]
  
  shared: number
  
  saved: number
  
  game: number
}


export const dedupeScan = () => invoke<DedupReport>('dedupe_scan')
export const dedupeRun = () => invoke<DedupReport>('dedupe_run')
export const dedupeGc = () => invoke<number>('dedupe_gc')



export interface Tuning {
  ramMb: number
  flags: string[]
  reasons: string[]
  totalRamMb: number
  mods: number
  shaders: boolean
  manualRamMb: number
}

export const tuneProfile = (profile: string) => invoke<Tuning>('tune_profile', { profile })
export const setAutoTune = (profile: string, on: boolean) => invoke<void>('set_auto_tune', { profile, on })

export const autoTuneGlobal = () => invoke<boolean>('auto_tune_global')
export const setAutoTuneGlobal = (on: boolean) => invoke<void>('set_auto_tune_global', { on })

export const setProfileRam = (profile: string, mb: number) => invoke<void>('set_profile_ram', { profile, mb })






export interface PictureRef {
  url?: string
  path?: string
}

export const copyPicture = (src: PictureRef) => invoke<void>('copy_picture', { src })
export const savePictureAs = (src: PictureRef) => invoke<string | null>('save_picture_as', { src })



export interface Screenshot {
  profile: string
  name: string
  path: string
  sizeBytes: number
  takenAt: number
  width: number
  height: number
  caption: string
  album: string
}


export const screenshotGallery = (profile: string) => invoke<Screenshot[]>('screenshot_gallery', { profile })
export const deleteScreenshot = (profile: string, name: string) =>
  invoke<void>('delete_screenshot', { profile, name })
export const saveScreenshotAs = (profile: string, name: string) =>
  invoke<string | null>('save_screenshot_as', { profile, name })
export const shareScreenshot = (profile: string, name: string) =>
  invoke<string>('share_screenshot', { profile, name })
export const setScreenshotNote = (profile: string, name: string, caption: string, album: string) =>
  invoke<{ caption: string; album: string }>('set_screenshot_note', { profile, name, caption, album })
export interface CropRect {
  x: number
  y: number
  width: number
  height: number
}

export const cropScreenshot = (profile: string, name: string, rect: CropRect) => invoke<string>('crop_screenshot', { profile, name, rect })



export interface ModVerdict {
  file: string
  title: string
  verdict: 'ok' | 'unknown' | 'suspicious' | 'blocked'
  reasons: string[]
  sha1: string
  source: string
  enabled: boolean
  size: number
}

export interface SafetyReport {
  profile: string
  checked: number
  ok: number
  unknown: number
  suspicious: number
  blocked: number
  items: ModVerdict[]
  checkedAt: number
  note?: string
}

export const scanModSafety = (profile: string) => invoke<SafetyReport>('scan_mod_safety', { profile })
export const scanPickedFiles = () => invoke<SafetyReport | null>('scan_picked_files')
export const quarantineMods = (profile: string, files: string[]) =>
  invoke<number>('quarantine_mods', { profile, files })



export const applyCrashFix = (profile: string, kind: string, arg: string) =>
  invoke<string>('apply_crash_fix', { profile, kind, arg })

export interface LiveLogSnapshot {
  profile: string
  seq: number
  lines: string[]
}


export const gameLogSnapshot = () => invoke<LiveLogSnapshot>('game_log_snapshot')


export const gameNotice = (profile: string, title: string, detail: string) => invoke<boolean>('game_notice', { profile, title, detail })

export interface RamCheck {
  heapMb: number
  needMb: number
  fitMb: number
  totalMb: number
  availableMb: number
  mods: number
  manual: boolean
  packOwned: boolean
  
  ownArgsMb: number
  
  packMinMb: number
  packMaxMb: number
}

export const ramCheck = (profile: string, requested: number) => invoke<RamCheck>('ram_check', { profile, requested })


export const seedVideoOptions = (profile: string, video?: [string, string][]) =>
  invoke<boolean>('seed_video_options', { profile, video: video ?? null })



export interface SharedPack {
  code: string
  url: string
  files: number
  skipped: string[]
  sizeBytes: number
}

export interface PackPreview {
  code: string
  name: string
  summary: string
  game: string
  loader: string
  files: number
  author: string
  installs: number
  updatedAt: string
  sizeBytes: number
  mods?: PackPreviewFile[]
  customMods?: PackPreviewOwnJar[]
  overrides?: string[]
  dropped?: string[]
}

export interface PackPreviewOwnJar {
  name: string
  size: number
  sha512: string
}

export interface PackPreviewFile {
  name: string
  kind: string
  source: 'modrinth' | 'curseforge' | 'epoch' | 'unknown'
  size: number
}

export const shareProfile = (profile: string, summary?: string) =>
  invoke<SharedPack>('share_profile', { profile, summary })
export const unshareProfile = (code: string) => invoke<void>('unshare_profile', { code })
export const packPreview = (code: string) => invoke<PackPreview>('pack_preview', { code })
export const installSharedPack = (code: string, approvedJars: string[] = []) =>
  invoke<Profile>('install_shared_pack', { code, approvedJars })


export interface SharedChanges {
  added: string[]
  removed: string[]
  game: [string, string] | null
  loader: [string, string] | null
  
  configs: string[]
  
  kept: string[]
  
  newJars: { name: string; sha512: string }[]
}

export interface SharedSync {
  
  status: 'none' | 'current' | 'stale' | 'updated' | 'gone'
  code: string
  changes: SharedChanges
}


export const sharedPackSync = (profile: string, apply: boolean, approved: string[] = []) =>
  invoke<SharedSync>('shared_pack_sync', { profile, apply, approved })

export interface EpochModState {
  installed: string
  available: string
  version: string
  loader: string
  game_version: string
  reason: string
  enabled: boolean
}

export const epochModState = (profile: string) => invoke<EpochModState>('epoch_mod_state', { profile })
export const epochModInstall = (profile: string) => invoke<EpochModState>('epoch_mod_install', { profile })
export const epochModEnabled = () => invoke<boolean>('epoch_mod_enabled')
export const setEpochModEnabled = (on: boolean) => invoke<void>('set_epoch_mod_enabled', { on })
export const setGameTelemetry = (on: boolean) => invoke<void>('set_game_telemetry', { on })
export const pvpHudDefault = () => invoke<boolean>('pvp_hud_default')
export const setPvpHudDefault = (on: boolean) => invoke<void>('set_pvp_hud_default', { on })

export const setContentLocked = (profile: string, kind: string, name: string, on: boolean) =>
  invoke<boolean>('set_content_locked', { profile, kind, name, on })

export const setContentTags = (profile: string, kind: string, name: string, tags: string[]) =>
  invoke<string[]>('set_content_tags', { profile, kind, name, tags })

export const contentTags = (profile: string, kind: string) => invoke<string[]>('content_tags', { profile, kind })

export interface BuildFile {
  name: string
  dir: boolean
  size: number
  modified: number
  service: boolean
}

export const listBuildFiles = (profile: string, rel: string) => invoke<BuildFile[]>('list_build_files', { profile, rel })
export const revealBuildFile = (profile: string, rel: string) => invoke<void>('reveal_build_file', { profile, rel })
export const deleteBuildFile = (profile: string, rel: string) => invoke<void>('delete_build_file', { profile, rel })

export type ExportFormat = 'mrpack' | 'curseforge' | 'multimc'
export const exportPack = (profile: string, format: ExportFormat, ramMb: number, lockContent: boolean) =>
  invoke<string>('export_pack', { profile, format, ramMb, lockContent })
export const dismissEmbeddedJars = (profile: string) => invoke<void>('dismiss_embedded_jars', { profile })

export interface WorldPack {
  name: string
  enabled: boolean
  size: number
  folder: boolean
}
export const worldDatapacks = (profile: string, world: string) => invoke<WorldPack[]>('world_datapacks', { profile, world })
export const setWorldDatapack = (profile: string, world: string, name: string, enable: boolean) =>
  invoke<void>('set_world_datapack', { profile, world, name, enable })
export const deleteWorldDatapack = (profile: string, world: string, name: string) => invoke<void>('delete_world_datapack', { profile, world, name })
export const addDatapackToWorld = (profile: string, world: string, name: string) => invoke<void>('add_datapack_to_world', { profile, world, name })

export type JavaVendorId = 'temurin' | 'zulu' | 'semeru'

export const setProfileJavaVendor = (profile: string, vendor: JavaVendorId) => invoke<string>('set_profile_java_vendor', { profile, vendor })

export interface LinuxTools {
  supported: boolean
  gamemodeInstalled: boolean
  gamescopeInstalled: boolean
  gamemode: boolean
  gamescope: boolean
}
export const linuxToolsState = (profile: string) => invoke<LinuxTools>('linux_tools_state', { profile })
export const setLinuxTools = (profile: string, gamemode: boolean, gamescope: boolean) =>
  invoke<LinuxTools>('set_linux_tools', { profile, gamemode, gamescope })


export interface HorizonState {
  available: boolean
  enabled: boolean
  reason: string | null
  release: string
}


export const HORIZON_FAIL_PREFIX = 'horizon: '

export const horizonState = (profile: string) => invoke<HorizonState>('horizon_state', { profile })
export const horizonStateFor = (version: string, loader: string) => invoke<HorizonState>('horizon_state_for', { version, loader })
export const setHorizon = (profile: string, on: boolean) => invoke<HorizonState>('set_horizon', { profile, on })
export const horizonJavaOnce = (profile: string) => invoke<void>('horizon_java_once', { profile })

export const scanPackSafety = (profile: string) => invoke<SafetyReport>('scan_pack_safety', { profile })
export const quarantinePacks = (profile: string, files: string[]) => invoke<number>('quarantine_packs', { profile, files })

export interface BuildTemplate {
  id: string
  name: string
  version: string
  loader: string
  loaderVersion?: string | null
  items: { kind: string; source: string; projectId: string; versionId: string }[]
  created: number
}
export const listBuildTemplates = () => invoke<BuildTemplate[]>('list_build_templates')
export const saveBuildTemplate = (profile: string, name: string) => invoke<BuildTemplate>('save_build_template', { profile, name })
export const deleteBuildTemplate = (id: string) => invoke<void>('delete_build_template', { id })
export const applyBuildTemplate = (id: string, profile: string) => invoke<DepReport>('apply_build_template', { id, profile })

export interface PackwizResult {
  profile: string
  added: number
  removed: number
  skipped: string[]
}
export interface PackwizCheck {
  linked: boolean
  url: string
  version: string
  newer: boolean
}
export const importPackwiz = (url: string) => invoke<PackwizResult>('import_packwiz', { url })
export const packwizCheck = (profile: string) => invoke<PackwizCheck>('packwiz_check', { profile })
export const packwizUpdate = (profile: string) => invoke<PackwizResult>('packwiz_update', { profile })

export interface FtbPack {
  id: number
  name: string
  synopsis: string
  icon: string
  installs: number
  version: string
  mc: string
  loader: string
}
export const ftbSearch = (term: string) => invoke<FtbPack[]>('ftb_search', { term })
export const ftbInstall = (id: number) => invoke<Profile>('ftb_install', { id })

export interface FtbUpdate {
  current: string
  version: string
  mc: string
}
export const ftbCheckUpdate = (profile: string) => invoke<FtbUpdate | null>('ftb_check_update', { profile })
export const ftbUpdate = (profile: string) => invoke<Profile>('ftb_update', { profile })

export type PackVisibility = 'link' | 'friends' | 'private'
export const setPackVisibility = (code: string, visibility: PackVisibility) => invoke<PackVisibility>('set_pack_visibility', { code, visibility })


export const restoreRemovedDeps = (profile: string) => invoke<boolean>('restore_removed_deps', { profile })

export const disableModsNamed = (profile: string, names: string[]) => invoke<number>('disable_mods_named', { profile, names })

export const freeDiskSpace = () => invoke<number | null>('free_disk_space')

export interface HorizonModsState {
  installed: { id: string; version: string; enabled: boolean }[]
}
export const horizonModsState = (profile: string) => invoke<HorizonModsState>('horizon_mods_state', { profile })
export const horizonModInstall = (profile: string, id: string) => invoke<HorizonModsState>('horizon_mod_install', { profile, id })
export const horizonModRemove = (profile: string, id: string) => invoke<HorizonModsState>('horizon_mod_remove', { profile, id })
