<p align="center">
  <img src="screenshots/launcher-preview.png" alt="Epoch Launcher">
</p>

<p align="center">
  <a href="https://github.com/cheesestd/launcher/releases/latest"><img src="https://img.shields.io/github/v/release/cheesestd/launcher?label=version&color=9B6BFF" alt="Latest version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-555" alt="License GPL-3.0"></a>
</p>

*English | Russian version: [README.ru.md](README.ru.md)*

Epoch Launcher is a desktop Minecraft launcher for Windows 10/11, macOS 11+ and Linux (x86_64 and ARM64) built with Tauri 2 (Rust) and React. It installs, updates and launches a single managed build — Epoch: Evolution on Minecraft 1.21.1 with NeoForge — and keeps Java, game files and updates in one place.

## Install

**Windows**

1. Download [EpochLauncherSetup.exe](https://github.com/cheesestd/launcher/releases/latest/download/EpochLauncherSetup.exe) or the Windows installer from [Releases](https://github.com/cheesestd/launcher/releases/latest).
2. Run the installer. The launcher opens by itself.
3. Press Play: the launcher downloads the build, Java and game files on first start and launches Minecraft.

**macOS**

1. Download the disk image from [Releases](https://github.com/cheesestd/launcher/releases/latest): `Epoch.Launcher_<version>_aarch64.dmg` for Apple Silicon or `Epoch.Launcher_<version>_x64.dmg` for Intel.
2. Open the `.dmg` and drag "Epoch Launcher" into Applications.
3. Launch the launcher from Applications and press Play — the build, Java and game files are downloaded on first start.

macOS builds are not notarized by Apple yet. If the system blocks the app, allow it in System Settings → Privacy & Security → Open Anyway.

**Linux**

1. Download `Epoch.Launcher_<version>_amd64.AppImage` (or the `.deb` / `.rpm` package) from [Releases](https://github.com/cheesestd/launcher/releases/latest). ARM64 builds are named `aarch64`.
2. For the AppImage run `chmod +x Epoch.Launcher_<version>_amd64.AppImage` and start it (install `libfuse2` or use `--appimage-extract-and-run` if FUSE is missing). For deb/rpm install with your package manager.
3. Press Play — the build, Java and game files are downloaded on first start.

Linux builds are distributed without a distribution code signature (AppImage/deb/rpm); integrity is checked by the signed updater manifest and published SHA-256 checksums.

The launcher updates itself and the build automatically. You can also verify or reinstall the build from the build page.

## What it does

- One ready-to-play build: mods, resource packs, configs and updates are downloaded from our CDN and checked by SHA-256.
- Build page with five tabs: Content, Screenshots, Logs, Files and Options.
- Mod and shader icons are found by file hash in Modrinth and CurseForge, with icons from local jars and zips as fallback.
- Java 21 is downloaded automatically; the Java version, vendor (Temurin, Zulu, Semeru), path, memory and graphics card can be changed in Options.
- Launch hooks for advanced users: wrapper, pre-launch and post-exit commands, environment variables.
- Epoch account, Microsoft licence and offline nickname sign-in.

## FAQ

<details>
<summary><b>Is it free?</b></summary>

Yes. There are no ads and no extra software in the installer.
</details>

<details>
<summary><b>Do I need to install Java?</b></summary>

No. The launcher downloads the right Java itself. If you prefer a custom Java, choose it in the build page under Options.
</details>

<details>
<summary><b>Do I need a Microsoft account?</b></summary>

No. You can sign in with an Epoch account or play with a nickname. If you own Minecraft, you can use a Microsoft account; the password is entered only on Microsoft's site.
</details>

<details>
<summary><b>Something does not work</b></summary>

Write to [Telegram](https://t.me/siiam96) or open an issue. Attach the game log from the build page (Logs → Files) to your report.
</details>

<details>
<summary><b>How do I uninstall it?</b></summary>

Windows: "Settings" → "Apps" → "Epoch Launcher" → Uninstall. macOS: quit the launcher and drag "Epoch Launcher" from Applications to the Trash. Your worlds and screenshots stay in the launcher data folder (`%APPDATA%\Epoch Launcher` on Windows, `~/.epoch-launcher` on macOS) unless you delete it yourself.
</details>

## For developers

Rust core (Tauri 2) and a React 19 interface. Main platforms: Windows 10/11, macOS 11+ and Linux. License: [GPL-3.0-only](LICENSE).

[How to build it yourself](BUILDING.md) · [Architecture](ARCHITECTURE.md) · [How to send a fix](CONTRIBUTING.md) · [Vulnerabilities](SECURITY.md) · [Telemetry](TELEMETRY.md) · [Name and logo](TRADEMARK.md)

## Copyright / DMCA

Copyright and DMCA takedown notices: [dmca@cheesestd.xyz](mailto:dmca@cheesestd.xyz). What a notice must contain: [DMCA.md](DMCA.md).

<sub>NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT. Minecraft is a trademark of Mojang Synergies AB / Microsoft; all rights to the game belong to their owners.</sub>
