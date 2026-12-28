# How to build Epoch Launcher yourself

Russian version: [BUILDING.ru.md](BUILDING.ru.md)

The main platforms are Windows 10/11 and macOS 11+ (Apple Silicon and Intel). The first Rust build takes a few minutes; later builds rebuild only what changed.

## 1. Install the tools

- **Node.js 20+** with npm (the repository has `package-lock.json`).
- **Rust stable** from [rustup.rs](https://rustup.rs) with the `clippy` component.
- **Bun** — needed for `npm test`, `npm run build:web` and `npm run build:mac`; the Windows launcher itself builds without it.

For Windows:

- **Visual Studio Build Tools** with the "Desktop development with C++" workload (the MSVC linker).
- **WebView2 Runtime** — included in Windows 11, install it separately on Windows 10.

For macOS:

- **Xcode Command Line Tools**: `xcode-select --install`.
- Rust targets for the required processors: `rustup target add aarch64-apple-darwin x86_64-apple-darwin`.
- **rcodesign** from the `apple-codesign` crate (`cargo install apple-codesign`) — signs the `.app`, including ad-hoc signing without an Apple certificate.
- `hdiutil`, `tar` and `ditto` ship with macOS. Building the `.app` and DMG on a Mac needs nothing else.

When building the macOS version from Linux (cross-build), you also need `rsvg-convert`, ImageMagick (`magick`), `xorrisofs`, the `dmg` tool and the Python packages `ds_store` and `mac_alias` — they build and style the DMG.

```powershell
npm install
```

## 2. Run and build

```powershell
npm run dev            # Vite on http://127.0.0.1:5173, browser only, no core commands
npm run tauri dev      # the launcher window with the Rust core
```

**Windows.** Build the frontend and installer:

```powershell
npm run build:epoch     # tsc + Vite → dist/
npm run build:release   # Tauri NSIS installer
```

**macOS.** Build the `.app`, DMG and auto-update archive:

```bash
npm run build:mac         # the architecture of this Mac
npm run build:mac:arm64   # Apple Silicon (aarch64-apple-darwin)
npm run build:mac:x64     # Intel (x86_64-apple-darwin)
```

`build:mac` runs `scripts/build-macos.mjs`: it builds the frontend (`build:epoch`), then `cargo build --release --target <triple> --features tauri/custom-protocol`, then `scripts/macos-bundle.mjs`. The script assembles `Epoch Launcher.app` with `Info.plist` and `Entitlements.plist`, signs it with `rcodesign`, packs `Epoch Launcher_<version>_<aarch64|x64>.app.tar.gz` and signs it with the update key (`TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`), then creates the `.dmg` with the system `hdiutil`.

Without `TAURI_SIGNING_PRIVATE_KEY` the macOS build stops at update signing. For a local check without a key, pass the flag directly: `bun scripts/build-macos.mjs --skip-update-sign` — such an update archive is not usable for auto-updates.

`build:web` additionally runs the frontend and startup-budget gates; it needs Bun. The release configuration lives in `src-tauri/tauri.release.conf.json`, the main one in `src-tauri/tauri.conf.json`, and the macOS window configuration in `src-tauri/tauri.macos.conf.json`.

The GitHub Actions workflow [.github/workflows/macos.yml](.github/workflows/macos.yml) builds DMGs for Apple Silicon and Intel on macOS runners and attaches them to the release when a release is published or the workflow is started manually. When the repository secret `TAURI_SIGNING_PRIVATE_KEY` is set, the signed `.app.tar.gz` and `.sig` auto-update artifacts are attached too.

## 3. Get the result

| What | Where |
| --- | --- |
| Frontend | `dist/` |
| Launcher (debug) | `npm run tauri dev` |
| Tauri installer (Windows) | `src-tauri\target\release\bundle\nsis\Epoch Launcher_<version>_x64-setup.exe` and `.sig` |
| Bootstrap installer (Windows) | `installer\target\release\EpochLauncherSetup.exe` (`cargo build --release --manifest-path installer/Cargo.toml`) |
| macOS application | `src-tauri/target/<triple>/release/bundle/macos/Epoch Launcher.app` |
| macOS auto-update archive | `src-tauri/target/<triple>/release/bundle/macos/Epoch Launcher_<version>_<aarch64\|x64>.app.tar.gz` and `.sig` |
| macOS DMG | `src-tauri/target/<triple>/release/bundle/dmg/Epoch Launcher_<version>_<aarch64\|x64>.dmg` |

`<triple>` is `aarch64-apple-darwin` for Apple Silicon or `x86_64-apple-darwin` for Intel.

## Checks

```powershell
npm run typecheck
npm test
cd src-tauri
cargo check
cargo clippy
```

For macOS-specific code it also helps to check the Mac target (on a Mac or with a cross toolchain installed):

```bash
cd src-tauri
cargo check --target aarch64-apple-darwin
```

`npm test` runs `scripts/test.mjs` through Bun. Translations are checked by `scripts/i18n-extract.mjs`: every `t('...')` key must exist in `src/i18n/locales/en.json` and `uk.json`.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `EPOCH_DATA_DIR` | launcher data folder instead of `%APPDATA%\Epoch Launcher` (Windows) or `~/.epoch-launcher` (macOS) |
| `EPOCH_GAME_DIR` | game folder instead of `data_dir/game` or `.minecraft` |
| `EPOCH_COSMETICS_DIR` | local cosmetics folder |
| `EPOCH_JAVA` | explicit Java executable |
| `JAVA_HOME` | standard JDK/JRE lookup |
| `EPOCH_MS_CLIENT_ID` | custom Microsoft client id |
| `EPOCH_API_BASE` | custom API base instead of `https://api.cheesestd.xyz/v2` |
| `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | release update signature, see [CODE_SIGNING.md](CODE_SIGNING.md) |
| `APPLE_CERTIFICATE` / `APPLE_CERTIFICATE_PASSWORD` | optional Apple Developer ID certificate for signing the `.app` (base64 `.p12`); without it the macOS build is ad-hoc signed with `rcodesign` |
| `CDN_ADMIN_TOKEN` or `CDN_ADMIN_EMAIL` / `CDN_ADMIN_PASSWORD` | optional repository secrets for `scripts/launcher-manifest.mjs --publish-cdn`: upload the merged `latest.json` to `cdn.cheesestd.xyz/launcher/latest.json` from the macOS workflow |

## Release checklist

1. Bump the version in `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, `installer/Cargo.toml` and `installer/Cargo.lock`.
2. Build the Windows Tauri installer with the updater signing key: `npm run build:release`.
3. Build the macOS versions on a Mac with the same updater signing key: `npm run build:mac:arm64` and `npm run build:mac:x64`. This produces two `.dmg` files, two `Epoch Launcher_<version>_<aarch64|x64>.app.tar.gz` archives and two `.sig` files.
4. Build `EpochLauncherSetup.exe` and update its SHA-256 in `installer/site-files.json`.
5. Create the GitHub release `Epoch Launcher vX.Y.Z` and upload: `Epoch.Launcher_X.Y.Z_x64-setup.exe`, `EpochLauncherSetup.exe`. For macOS, the `.github/workflows/macos.yml` workflow builds and attaches `Epoch.Launcher_X.Y.Z_aarch64.dmg` and `Epoch.Launcher_X.Y.Z_x64.dmg`; with the `TAURI_SIGNING_PRIVATE_KEY` secret configured it also attaches `Epoch.Launcher_X.Y.Z_<arch>.app.tar.gz` and `.sig`. The workflow's final `manifest` job then merges `darwin-aarch64` and `darwin-x86_64` into the release `latest.json` and updates `SHA256SUMS`.
6. Publish `https://cdn.cheesestd.xyz/launcher/latest.json`. If the repository secrets `CDN_ADMIN_TOKEN` (or `CDN_ADMIN_EMAIL` and `CDN_ADMIN_PASSWORD`) are configured, the same workflow job uploads the merged manifest to the CDN automatically. Without the secrets, upload the generated `latest.json` from the `manifest` job or run `node scripts/launcher-manifest.mjs --tag vX.Y.Z --upload-release --publish-cdn`. Never publish a manifest that lacks `darwin-aarch64` or `darwin-x86_64` while macOS releases are active: macOS clients will not see updates. If macOS releases are intentionally paused, publish a Windows-only manifest and state the pause in the release notes until macOS builds resume.

## If the build fails

| Problem | What to do |
| --- | --- |
| `linker 'link.exe' not found` | Install Visual Studio Build Tools with the C++ workload |
| `npm` or `cargo` is not recognized | Restart the terminal after installing the tools |
| Port 5173 is busy | Stop the previous dev server and start again |
| In the browser accounts and the game do not work | This is expected: use `npm run tauri dev` |
| Tests do not start | Install Bun |
| macOS: `can't find crate for core` / `target may not be installed` | `rustup target add aarch64-apple-darwin x86_64-apple-darwin` |
| macOS: `rcodesign: command not found` | `cargo install apple-codesign` and restart the terminal |
| macOS: the build asks for an update key | Set `TAURI_SIGNING_PRIVATE_KEY` or run with `--skip-update-sign` for a local build |

Want to send a fix? See [CONTRIBUTING.md](CONTRIBUTING.md). Want a fork under your own name? See [TRADEMARK.md](TRADEMARK.md).
