# How to build Epoch Launcher yourself

Russian version: [BUILDING.ru.md](BUILDING.ru.md)

The main platform is Windows 10/11. The first Rust build takes a few minutes; later builds rebuild only what changed.

## 1. Install the tools

- **Node.js 20+** with npm (the repository has `package-lock.json`).
- **Rust stable** from [rustup.rs](https://rustup.rs) with the `clippy` component.
- **Visual Studio Build Tools** with the "Desktop development with C++" workload (the MSVC linker).
- **WebView2 Runtime** — included in Windows 11, install it separately on Windows 10.
- **Bun** — needed only for `npm test` and the `build:web` gates; the launcher itself builds without it.

```powershell
npm install
```

## 2. Run and build

```powershell
npm run dev            # Vite on http://127.0.0.1:5173, browser only, no core commands
npm run tauri dev      # the launcher window with the Rust core
```

Build the frontend and installer:

```powershell
npm run build:epoch     # tsc + Vite → dist/
npm run build:release   # Tauri NSIS installer
```

`build:web` additionally runs the frontend and startup-budget gates; it needs Bun. The release configuration lives in `src-tauri/tauri.release.conf.json`, the main one in `src-tauri/tauri.conf.json`.

## 3. Get the result

| What | Where |
| --- | --- |
| Frontend | `dist/` |
| Launcher (debug) | `npm run tauri dev` |
| Tauri installer | `src-tauri\target\release\bundle\nsis\Epoch Launcher_<version>_x64-setup.exe` and its `.sig` |
| Bootstrap installer | `installer\target\release\EpochLauncherSetup.exe` (`cargo build --release --manifest-path installer/Cargo.toml`) |

## Checks

```powershell
npm run typecheck
npm test
cd src-tauri
cargo check
cargo clippy
```

`npm test` runs `scripts/test.mjs` through Bun. Translations are checked by `scripts/i18n-extract.mjs`: every `t('...')` key must exist in `src/i18n/locales/en.json` and `uk.json`.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `EPOCH_DATA_DIR` | launcher data folder instead of `%APPDATA%\Epoch Launcher` |
| `EPOCH_GAME_DIR` | game folder instead of `data_dir/game` or `.minecraft` |
| `EPOCH_COSMETICS_DIR` | local cosmetics folder |
| `EPOCH_JAVA` | explicit Java executable |
| `JAVA_HOME` | standard JDK/JRE lookup |
| `EPOCH_MS_CLIENT_ID` | custom Microsoft client id |
| `EPOCH_API_BASE` | custom API base instead of `https://api.cheesestd.xyz/v2` |
| `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | release update signature, see [CODE_SIGNING.md](CODE_SIGNING.md) |

## Release checklist

1. Bump the version in `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, `installer/Cargo.toml` and `installer/Cargo.lock`.
2. Build the Tauri installer with the updater signing key: `npm run build:release`.
3. Build `EpochLauncherSetup.exe` and update its SHA-256 in `installer/site-files.json`.
4. Create the GitHub release `Epoch Launcher vX.Y.Z` and upload `Epoch.Launcher_X.Y.Z_x64-setup.exe` and `EpochLauncherSetup.exe`.
5. Update `https://cdn.cheesestd.xyz/launcher/latest.json` with the version, URL, signature and SHA-256.

## If the build fails

| Problem | What to do |
| --- | --- |
| `linker 'link.exe' not found` | Install Visual Studio Build Tools with the C++ workload |
| `npm` or `cargo` is not recognized | Restart the terminal after installing the tools |
| Port 5173 is busy | Stop the previous dev server and start again |
| In the browser accounts and the game do not work | This is expected: use `npm run tauri dev` |
| Tests do not start | Install Bun |

Want to send a fix? See [CONTRIBUTING.md](CONTRIBUTING.md). Want a fork under your own name? See [TRADEMARK.md](TRADEMARK.md).
