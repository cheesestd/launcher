# How to build Epoch Launcher yourself

Russian version: [BUILDING.ru.md](BUILDING.ru.md)

The main platforms are Windows 10/11, macOS 11+ (Apple Silicon and Intel) and Linux (x86_64 and ARM64). The first Rust build takes a few minutes; later builds rebuild only what changed.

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

For Linux (Ubuntu 22.04 LTS is the release base, the same as the CI image):

- Tauri dependencies: `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf libxdo-dev libasound2-dev libssl-dev build-essential file wget xdg-utils desktop-file-utils binutils rpm2cpio cpio zstd` and the GStreamer runtime packages (`libgstreamer1.0-0 libgstreamer-plugins-base1.0-0 gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-libav gstreamer1.0-gl gstreamer1.0-pulseaudio gstreamer1.0-alsa`).
- For the AppImage also install FUSE or set `APPIMAGE_EXTRACT_AND_RUN=1` while bundling; `linuxdeploy-plugin-appimage` is downloaded by Tauri on first run.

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

`build:web` additionally runs the frontend and startup-budget gates; it needs Bun. The release configuration lives in `src-tauri/tauri.release.conf.json`, the main one in `src-tauri/tauri.conf.json`, the macOS window configuration in `src-tauri/tauri.macos.conf.json`, and the Linux bundle targets (`appimage`, `deb`, `rpm`) in `src-tauri/tauri.linux.conf.json`.

**Linux.** Build the AppImage, deb and rpm on a Linux machine (or on Ubuntu 22.04):

```bash
npm ci
npm run build:linux     # tauri build: AppImage, deb, rpm
```

The release workflow [.github/workflows/linux.yml](.github/workflows/linux.yml) builds both `x86_64` and `aarch64` on Ubuntu 22.04 containers, repacks the AppImage without the bundled `libwayland` and `libsoup2` libraries, checks that the deb and AppImage contain a runnable ELF, builds the Linux installer stub (`epoch-launcher-setup-linux-<arch>`), signs the raw AppImage with the minisign Tauri key (`TAURI_SIGNING_PRIVATE_KEY`) and attaches the assets to the selected release tag. It is started manually with the release tag (for example `v2.4.2`) or from GitHub Actions. The manifest generator (`scripts/launcher-manifest.mjs`) merges the Linux `AppImage` entries into `platforms` (the updater needs a signature on every `platforms` entry) and lists `deb`/`rpm` packages separately under `downloads`.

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
| Linux packages | `src-tauri/target/release/bundle/`: `appimage/`, `deb/`, `rpm/` (`Epoch Launcher_<version>_amd64.AppImage`, `..._amd64.deb`, `..._x86_64.rpm`; `aarch64`/`arm64` on ARM64) |
| Linux installer stub | `installer/target/release/EpochLauncherSetup` (`epoch-launcher-setup-linux-<x86_64\|aarch64>`) |

`<triple>` is `aarch64-apple-darwin` for Apple Silicon or `x86_64-apple-darwin` for Intel. On Linux, `npm run build:linux` uses `src-tauri/tauri.linux.conf.json`; releases rename the files to `Epoch.Launcher_<version>_<arch>.AppImage`, `.deb` and `.rpm` and publish `linux-x86_64` / `linux-aarch64` entries in `latest.json` (the raw AppImage is the update payload and is signed with the Tauri minisign key).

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
| `EPOCH_DATA_DIR` | launcher data folder instead of `%APPDATA%\Epoch Launcher` (Windows) or `~/.epoch-launcher` (macOS/Linux) |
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
4. Build Linux packages from the release tag: `npm run build:linux` or run the `.github/workflows/linux.yml` workflow with the release tag. It produces `Epoch.Launcher_X.Y.Z_amd64.AppImage` (+ `.sig`), `.deb`, `.rpm`, and the `epoch-launcher-setup-linux-x86_64` stub (and `aarch64` variants).
5. Build `EpochLauncherSetup.exe` and update its SHA-256 in `installer/site-files.json`.
6. Create the GitHub release `Epoch Launcher vX.Y.Z` and upload: `Epoch.Launcher_X.Y.Z_x64-setup.exe`, `EpochLauncherSetup.exe`. For macOS, the `.github/workflows/macos.yml` workflow builds and attaches `Epoch.Launcher_X.Y.Z_aarch64.dmg` and `Epoch.Launcher_X.Y.Z_x64.dmg`; with the `TAURI_SIGNING_PRIVATE_KEY` secret configured it also attaches `Epoch.Launcher_X.Y.Z_<arch>.app.tar.gz` and `.sig`. For Linux, `linux.yml` attaches the Linux packages and installer stubs the same way (with the signed raw AppImage). Then run `node scripts/launcher-manifest.mjs --tag vX.Y.Z --upload-release --publish-cdn` (or let the macOS workflow's `manifest` job do it) so `latest.json` and `SHA256SUMS` include the available platforms.
7. Publish `https://cdn.cheesestd.xyz/launcher/latest.json`. If the repository secrets `CDN_ADMIN_TOKEN` (or `CDN_ADMIN_EMAIL` and `CDN_ADMIN_PASSWORD`) are configured, the workflow's `manifest` job can upload the merged manifest to the CDN automatically. Without the secrets, upload the generated `latest.json` from the `manifest` job or run `node scripts/launcher-manifest.mjs --tag vX.Y.Z --upload-release --publish-cdn`. Never publish a manifest that lacks `darwin-aarch64` or `darwin-x86_64` while macOS releases are active: macOS clients will not see updates. If macOS releases are intentionally paused, publish a manifest with Windows and Linux (and both macOS entries once they return) and state the pause in the release notes until macOS builds resume.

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
| Linux: `webkit2gtk-4.1 not found` | Install the Linux packages from section 1 |
| Linux: AppImage fails on `linuxdeploy` | Set `APPIMAGE_EXTRACT_AND_RUN=1` or build only the deb/rpm packages |

Want to send a fix? See [CONTRIBUTING.md](CONTRIBUTING.md). Want a fork under your own name? See [TRADEMARK.md](TRADEMARK.md).
