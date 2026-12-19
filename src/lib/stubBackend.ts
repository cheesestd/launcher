type Args = Record<string, unknown> | undefined

const profiles = [
  { name: 'Выживание с друзьями', version: '1.21.1', fabric: true, loader: 'fabric', icon: '/build-icons/grass.png#bg=1f3b22' },
  { name: 'Техно 1.20.1', version: '1.20.1', fabric: false, loader: 'forge', icon: '/block-icons/Block30Epoch.png#bg=16304a' },
  { name: 'Minecraft 26.2', version: '26.2', fabric: true, loader: 'fabric', icon: null },
]

const answers: Record<string, (args?: Args) => unknown> = {
  app_version: () => '1.3.0',
  core_version: () => '1.3.0',
  frontend_ready: () => ({ emergency: false }),
  ui_prefs: () => ({}),
  list_profiles: () => profiles,
  get_profile_groups: () => ({}),
  protected_builds: () => [],
  list_content: () => [],
  get_play_stats: () => ({
    total_seconds: 0,
    sessions: 0,
    builds: [],
    servers: [],
    last_build: '',
    last_server: '',
    last_server_name: '',
    last_at: 0,
  }),
  get_playtime: () => 0,
  get_profile_settings: () => ({ ramMb: 4096, autoTune: true }),
  load_profile_settings: () => ({ ramMb: 4096, autoTune: true, cds: false }),
  active_installs: () => [],
  default_java: () => ({ path: '', version: 'Java 17' }),
  detect_java: () => [],
  java_majors: () => [8, 11, 17, 21],
  list_java_runtimes: () => [],
  fps_boost_state: () => ({ enabled: false, mods: [], skipped: [], flags: [], video: false, vanilla: true, stale: false }),
  tray_available: () => false,
  autostart_state: () => false,
  device_specs: () => ({
    os: 'Windows',
    os_version: '11',
    arch: 'x86_64',
    cpu: 'Demo CPU',
    cpu_cores: 8,
    cpu_threads: 16,
    ram_mb: 16384,
    gpus: ['Demo GPU'],
  }),
  disk_kind: () => 'ssd',
  take_webview_failure: () => null,
  read_crashes: () => [],
  clear_crashes: () => null,
  remember_install_id: () => null,
  minecraft_news: () => [],
  api_reachability: () => ({ ok: true, latency_ms: 1 }),
  modpack_info: () => null,
  modpack_versions: () => [],
  list_backups: () => [],
  count_screenshots: () => 0,
  mc_textures: () => ({ uuid: '', nick: 'siiam96', skin: null, cape: null, slim: false }),
  discord_presence: () => ({ connected: false, app_id: '1583892438982861063', last_error: '', last_activity: '', userId: '' }),
  discord_status: () => ({ connected: false, app_id: '1583892438982861063', last_error: '', last_activity: '', userId: '' }),
  discord_reconnect: () => ({ connected: false, app_id: '1583892438982861063', last_error: '', last_activity: '', userId: '' }),
  discord_clear: () => null,
  set_ui_texts: () => 0,
  session_status: () => ({ epoch: true, accounts: { 'epoch-player': true } }),
  epoch_logout: () => null,
  ms_session_forget: () => null,
}

export function stubAnswer(cmd: string, args?: Args): unknown {
  const make = answers[cmd]
  return make ? make(args) : undefined
}
