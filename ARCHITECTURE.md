# How Epoch Launcher is built

Russian version: [ARCHITECTURE.ru.md](ARCHITECTURE.ru.md)

This document is for people who are going to change the code. It describes the actual state of the repository: the layers, the borders between them, the security rules, the way the game starts, and the steps to add a new IPC command.

## Two layers and the border

```
src/**                  React 19 + TypeScript. Display, input, local UI state.
   |  invoke(cmd, args) ^  events (game-log, launch-progress, window-visibility…)
   v                    |
src-tauri/src/lib.rs    Tauri app, tray, commands, settings, launch, API proxy
src-tauri/src/*.rs      files, install, pack, content_icons, auth, cosmetics, secrets
```

The rule of the border: the webview does not know secrets and does not work with file system paths directly. Anything that needs the disk, processes or tokens is a core command. The frontend works with profile names, account IDs and settings keys.

Top-level files of the core:

- [src-tauri/src/main.rs](src-tauri/src/main.rs): the entry point, calls `run()` and hides the console in release builds.
- [src-tauri/src/lib.rs](src-tauri/src/lib.rs): builds the Tauri app: the updater and process plugins, the tray, `AppState`-free commands in `generate_handler!`, launch pipeline, profile settings, pack update commands, content listing, logs, screenshots and `epoch_api`.
- [src-tauri/src/files.rs](src-tauri/src/files.rs): game folders, disk usage, cache, Java lookup/download (Temurin, Zulu, Semeru; zip and tar.gz for macOS, system JDKs via `java_home`), logs, dedupe, backups, game folder moving.
- [src-tauri/src/install.rs](src-tauri/src/install.rs): Minecraft 1.21.1 client, libraries, assets, Java 21 and NeoForge 21.1.268 installation; picks native libraries for the current OS and architecture (including `natives-macos` and `natives-macos-arm64`).
- [src-tauri/src/pack.rs](src-tauri/src/pack.rs): synchronization of the managed `evolution` build from `cdn.cheesestd.xyz/packs` (plus removal of the previous `brasshorizon` build folder), SHA-256 verification, resume, pause/cancel, verify and reinstall; protected top-level user files such as `options.txt` are kept when already present.
- [src-tauri/src/content_icons.rs](src-tauri/src/content_icons.rs): icons from local jars/zips, Modrinth by sha1/sha512 and CurseForge by fingerprint, disk cache.
- [src-tauri/src/auth.rs](src-tauri/src/auth.rs): Epoch device login, Microsoft device flow (on macOS and Linux), Xbox Live/XSTS/Minecraft session chain.
- [src-tauri/src/cosmetics.rs](src-tauri/src/cosmetics.rs): cosmetics asset envelope and token helpers.
- [src-tauri/src/secrets.rs](src-tauri/src/secrets.rs): local secret storage in `secrets.json`, encrypted with Windows DPAPI on Windows, file mode 0600 on macOS and Linux.
- [src-tauri/src/oauth_window.rs](src-tauri/src/oauth_window.rs): separate OAuth window on Windows; macOS and Linux use the device code flow.
- [src-tauri/src/app_icon.rs](src-tauri/src/app_icon.rs): app icon switching: Dock and `.app` on macOS, shortcuts on Windows, `.desktop` on Linux.

## Services and network

| Address | Purpose |
| --- | --- |
| `https://api.cheesestd.xyz/v2` | Epoch API: auth, telemetry, logs, content icons proxy, CurseForge proxy |
| `https://auth.cheesestd.xyz` | Epoch sign-in page |
| `https://cdn.cheesestd.xyz/packs/evolution` | build manifest and files |
| `https://cdn.cheesestd.xyz/launcher/latest.json` | launcher update manifest |
| `https://k7.cheesestd.xyz` | admin console (telemetry, packs, cosmetics, MariaDB) |

`epoch_api` in Rust adds the Epoch token and locale headers before calling the API; the webview never sees the token. Direct requests to Modrinth/CurseForge CDNs are used where possible; `sharedFetch` and `mirrorAsset` route Modrinth/CurseForge API and CDN requests through the Epoch API when needed.

## Frontend

- There is no router. A screen is switched with the class `on` on `<section class="screen">`. The active screen is stored in `useUi().screen` ([src/state/ui.ts](src/state/ui.ts), `ScreenId`). Screen components are lazy-loaded in [src/screens/registry.ts](src/screens/registry.ts).
- State is zustand, one store per area: accounts, profiles, pack install, game, wallpapers, UI, and others under [src/state](src/state).
- CSS is plain files without preprocessors or CSS frameworks. The import order in [src/main.tsx](src/main.tsx) matters: `01-base` → `13-lite` → `epoch-theme`, then screen styles in their own components. Do not reorder them without checking the cascade.
- [src/ipc/tauri.ts](src/ipc/tauri.ts) is the bridge to Tauri. The global is turned off (`withGlobalTauri: false`), so XSS cannot reach IPC. `hasTauri()` tells the app from a browser; without the core screens show placeholders.
- [src/ipc/commands.ts](src/ipc/commands.ts): typed wrappers over `invoke`. [src/ipc/events.ts](src/ipc/events.ts): subscriptions to core events (`game-log`, `launch-progress`, `game-exit`, `game-crash`, `launch-warning`, `game-window`, `launcher-log`, `tray-exit`, `window-visibility`).
- [src/lib](src/lib): helpers such as `api.ts`, `launch.ts`, `telemetry.ts`, `secure.ts`, `window.ts`, `renderGate.ts`, `clipboard.ts`, `ramPref.ts`, `telemetryPrivacy.ts`, `errorReport.ts`.
- The build page lives in [src/modals/BuildPage.tsx](src/modals/BuildPage.tsx) with [FilesTab](src/components/build/FilesTab.tsx), [OptionsTab](src/components/build/OptionsTab.tsx) and [LaunchHooksBlock](src/components/build/LaunchHooksBlock.tsx).

## Build page and options

- Content tab lists mods, resource packs and shaders for the managed profile (`list_content`) and allows toggling only files explicitly allowed by `allowed.json` from the CDN; files from the pack manifest are locked.
- Icons come from `list_content`: local jar/zip icon first is kept in metadata, then Modrinth by file sha1 (fallback sha512), then CurseForge fingerprints through the server proxy; otherwise the local data URI or the category icon in the UI. The cache is `data_dir/cache/content_icons.json`.
- Files tab uses `list_build_files`, `delete_build_file` and `reveal_build_file`; the path is checked against `..` and service files are protected.
- Logs tab has live `game-log` output and log files with copy/share (`share_log` uploads through the Epoch API; the result is a CDN URL).
- Options tab edits profile settings stored in `data_dir/settings/<profile>.json`: name/icon/group/note, memory, GPU preference, Java version/vendor/path, JVM args, window size/fullscreen, launch hooks, verify/reinstall and telemetry switch. `set_profile_*` and `launch_hooks`/`set_launch_hooks` commands own those values; hooks are stored outside the pack folder and changes are confirmed in a native dialog.

## Security as an architecture principle

1. **Secrets only in Rust.** Tokens live in `secrets.json`: encrypted with Windows DPAPI by `secrets.rs` on Windows, and protected by file mode `0600` on macOS and Linux (not the OS keychain). The frontend only learns whether a session exists (`session_status`). Tokens from old versions that lived in `localStorage` are dropped.
2. **The webview does not see tokens.** Commands that need the token (API proxy, Microsoft/Epoch sessions, profiles) resolve it in the core. `epoch_api` returns the API response only.
3. **Paths from external data.** File names and paths are validated before use: `build_file_path` rejects absolute paths and `..`, `safe_name` checks file names in files, `pack.rs` keeps the state in the pack folder, and `install.rs` uses fixed official URLs.
4. **Downloads are verified.** Pack files are checked by SHA-256 from `manifest.json` before rename, Java client/libraries by Mojang hashes, Java archives by the vendor response, the launcher update by the minisign signature from `tauri.conf.json`.
5. **Webview permissions are cut down.** [src-tauri/capabilities/default.json](src-tauri/capabilities/default.json) allows only core defaults, window controls, zoom, updater and process restart. No filesystem or shell permissions.
6. **CSP.** In [tauri.conf.json](src-tauri/tauri.conf.json), `default-src` is `'self'`, `script-src` is `'self'` and `blob:`, `object-src` is `'none'`, `frame-ancestors` is `'none'`. External image/media hosts are limited to HTTPS data/blob; `connect-src` additionally allows `https://cdn.cheesestd.xyz` for chest reel audio.
7. **No console flash.** Internal console utilities (`reg`, `where`, Java version/installer) are spawned through `hidden_command` with `CREATE_NO_WINDOW` on Windows. User-configured launch hooks are the only place where an external command is started on purpose, after confirmation.

## How the game starts

`launch_managed` in [lib.rs](src-tauri/src/lib.rs) handles the single managed build:

1. **Install**: `install::ensure` makes sure Java 21 is available, then installs Minecraft 1.21.1 client, libraries, assets and NeoForge 21.1.268 (`--installClient`). Progress goes through `launch-progress`.
2. **Pack sync**: `pack::sync` reads `latest.json` and `manifest.json`, downloads only changed files into `*.part`, checks SHA-256, renames them and removes stale files (keeping `config`, `saves`, `screenshots`, `logs`, `crash-reports`, `backups` and personal files).
3. **Profile settings**: `launch_version` reads `data_dir/settings/<profile>.json`: custom JVM args, window size/fullscreen, Java path/major/vendor, GPU preference, CDS and launch hooks.
4. **Arguments and JVM**: builds the classpath and Minecraft arguments from the version JSON (classpath separator `;` on Windows and `:` on macOS/Linux), honours OS rules (`windows`, `osx`, `linux`) and architecture, picks native libraries for the platform, adds `-Xmx`, `-XstartOnFirstThread` on macOS, optional CDS flags (`-XX:+AutoCreateSharedArchive`, `-XX:SharedArchiveFile`), Java quick-start, GPU preference (`reg add` on Windows, env on Linux; macOS uses the system default), wrapper/pre-launch hooks and environment variables.
5. **Process**: JVM starts in the pack folder with stdout/stderr streamed to the UI as `game-log`; the window is hidden to tray during the game if configured. An instant exit counts as a crash and emits `game-crash`; post-exit hooks run after the process ends.

## How to add an IPC command

1. **Logic in the core.** Add a function in a fitting module (`lib.rs`, `files.rs`, `pack.rs`) returning `Result<T, String>`. Errors are shown to the user; keep them clear and short.
2. **Command wrapper.** Add `#[tauri::command]` in `lib.rs` (or `files.rs`). Mark `async fn` for long work and move blocking work to `tauri::async_runtime::spawn_blocking`.
3. **Register** the command in `tauri::generate_handler![...]` in [lib.rs](src-tauri/src/lib.rs). Without this, `invoke` returns an unknown-command error.
4. **Frontend wrapper.** Add a typed `invoke` wrapper in [src/ipc/commands.ts](src/ipc/commands.ts). Argument names are camelCase on the JS side.
5. **Events** if needed go into [src/ipc/events.ts](src/ipc/events.ts) and return `null` outside Tauri.
6. **Check**: `npm run typecheck`, `npm test`, and in `src-tauri`: `cargo check` and `cargo test`.

## Tests and checks

- **Frontend tests**: `npm test` runs `scripts/test.mjs` through Bun. Tests live next to modules as `*.test.ts`; translation coverage is checked by `src/i18n/coverage.test.ts`.
- **Rust checks**: `cargo check` in `src-tauri`, plus unit tests in `installer/src`.
- **Build gate**: `npm run build:web` adds `scripts/check-frontend-gate.mjs` and `scripts/check-startup-budget.mjs`.

## macOS build

- [src-tauri/tauri.macos.conf.json](src-tauri/tauri.macos.conf.json) enables the native window with an Overlay title bar and `trafficLightPosition`; on macOS the frontend (`Titlebar.tsx`) hides its own window buttons and leaves space for the traffic lights.
- [src-tauri/Info.plist](src-tauri/Info.plist) adds `NSMicrophoneUsageDescription`; [src-tauri/Entitlements.plist](src-tauri/Entitlements.plist) adds `com.apple.security.device.audio-input` and JIT permissions for the hardened runtime.
- [scripts/build-macos.mjs](scripts/build-macos.mjs) builds the frontend, runs `cargo build --release --target <triple> --features tauri/custom-protocol` and calls [scripts/macos-bundle.mjs](scripts/macos-bundle.mjs). That script builds the `.app`, signs it with `rcodesign` (ad-hoc with a stable designated requirement or with the certificate from `APPLE_CERTIFICATE`), packs and signs the `.app.tar.gz` update archive with the Tauri key, then builds the `.dmg` with `hdiutil` (on Linux via `xorrisofs` and `dmg`).
- macOS updates are verified by the same minisign key (`plugins.updater`); the `latest.json` platform keys are `darwin-aarch64` and `darwin-x86_64`.

## Data on disk

- Launcher data is `data_dir()`: `EPOCH_DATA_DIR`, otherwise `%APPDATA%\Epoch Launcher` on Windows (`~/.epoch-launcher` on macOS and Linux). It contains `secrets.json` (mode `0600` on macOS/Linux), `ui-prefs.json`, `settings/<profile>.json`, `cache/`, `java/`, `logs/`, `tmp/`, `launch-hooks.json` and `game/`.
- Game files are in `game_root()`: `EPOCH_GAME_DIR`, then `config.json` `gameDir`, then `data_dir/game`, then an installed `.minecraft`. The build is in `game/packs/evolution/` with `.epoch-pack.json` state; the previous `game/packs/brasshorizon/` folder is offered for removal in the startup banner. `versions/`, `libraries/`, `assets/` are shared.
- The game folder can be moved by the user (`set_game_dir`); the path is stored in `config.json`.
