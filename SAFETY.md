# Where Epoch Launcher comes from and how to check it

Russian version: [SAFETY.ru.md](SAFETY.ru.md)

## In short

```
source in this repository ──► local build ──► GitHub Releases ──► installer and auto-update
```

1. The code you see here is the code of the launcher itself. The server API, telemetry intake and
   the k7 admin panel are not part of this public repository; they run on Cheese Studio servers.
   What the launcher downloads from them is described in the table below.
2. Builds are made from this repository's source; release files are published in
   [Releases](https://github.com/cheesestd/launcher/releases). Windows builds are not signed with an
   Authenticode certificate yet and macOS builds are not notarized by Apple (the `.app` is ad-hoc or
   Developer ID signed), so the system may warn about an unidentified developer on first launch. The
   integrity checks are the update signature and the published checksums.
3. The launcher learns the latest version from `https://cdn.cheesestd.xyz/launcher/latest.json`
   (the Windows bootstrap installer also falls back to
   `https://github.com/cheesestd/launcher/releases/latest/download/latest.json`). The installer
   only accepts release URLs on `cdn.cheesestd.xyz/launcher/` or `github.com/cheesestd/launcher/releases/...`
   and only stable versions without a suffix. The downloaded installer is checked against the
   embedded minisign public key ([tauri.conf.json](src-tauri/tauri.conf.json),
   [installer/src/manifest.rs](installer/src/manifest.rs)); a file with a bad signature is not installed.
   The launcher updates itself through the same key; on macOS that is the `.app.tar.gz` archive with the
   `.sig` signature from `latest.json`.
4. `EpochLauncherSetup.exe` is a small Windows bootstrap loader built from [installer/](installer/). It does not
   contain the launcher: it downloads the current installer, verifies its signature and starts it. Its
   own SHA-256 is recorded in [installer/site-files.json](installer/site-files.json). On macOS the launcher is
   installed from the `.dmg` on the Releases page.

## Verify it yourself in a minute

**Compare the hash.** Compute the SHA-256 of `EpochLauncherSetup.exe` and compare it with the value in
[installer/site-files.json](installer/site-files.json) (and with the release notes):

| System | Command |
| --- | --- |
| Windows (PowerShell) | `Get-FileHash .\EpochLauncherSetup.exe` |
| Windows (cmd) | `certutil -hashfile EpochLauncherSetup.exe SHA256` |
| macOS / Linux | `shasum -a 256 "Epoch.Launcher_<version>_aarch64.dmg"` |

You can also paste that hash into [virustotal.com](https://www.virustotal.com) to see scans by dozens
of antivirus engines. Antivirus false positives on an unsigned installer or a non-notarized macOS build
are possible; see [SECURITY.md](SECURITY.md) for what is out of scope.

**Read the code.** Everything the launcher does with your account and files is in this repository
([ARCHITECTURE.md](ARCHITECTURE.md) describes the borders).

**Build it yourself:** instructions are in [BUILDING.md](BUILDING.md).

## What the launcher downloads and from where

Everything is visible in the code. Intercept the traffic and compare it with this table.

| What | From where | How it is checked |
| --- | --- | --- |
| The launcher itself and its updates | update manifest `https://cdn.cheesestd.xyz/launcher/latest.json`; the file from the URL named in the manifest on `cdn.cheesestd.xyz/launcher/` or GitHub Releases of this repository; the bootstrap installer also tries the manifest on GitHub Releases | minisign signature with the public key in [tauri.conf.json](src-tauri/tauri.conf.json) and [installer/src/manifest.rs](installer/src/manifest.rs); allowed hosts in the bootstrap; stable version only; bootstrapper checksum in [installer/site-files.json](installer/site-files.json) |
| Minecraft 1.21.1 client, libraries, natives and assets | `https://piston-meta.mojang.com` and `https://resources.download.minecraft.net` | SHA-1 and size from the official Mojang version manifest; files are downloaded as `.part`, checked and only then renamed ([install.rs](src-tauri/src/install.rs)) |
| NeoNeoForge 21.1.268 installer | `https://maven.neoforged.net/releases/net/neoforged/neoforge/21.1.268/neoforge-21.1.268-installer.jar` | HTTPS to the official Maven; the launcher does not check a separate checksum for this jar, then runs it with `--installClient` and checks the installed files ([install.rs](src-tauri/src/install.rs)) |
| Java 21 (Temurin, Zulu or Semeru) | `https://api.adoptium.net`, `https://api.azul.com` (download only from `https://cdn.azul.com/`), `https://api.adoptopenjdk.net` | HTTPS; Azul download URL must be on `cdn.azul.com`; the archive (zip or tar.gz on macOS) is unpacked with path traversal protection; the launcher checks `java -version` after unpacking. No vendor checksum is checked ([files.rs](src-tauri/src/files.rs)) |
| Managed build Epoch: Evolution, file by file | `https://cdn.cheesestd.xyz/packs/evolution/latest.json` and the manifest of the current version | SHA-256 of every file from the manifest before rename; extra files are removed, `saves`, `screenshots`, `logs`, `crash-reports`, `backups` and personal files are kept; existing `options.txt`, `optionsof.txt`, `servers.dat` and caches are not overwritten on pack updates ([pack.rs](src-tauri/src/pack.rs)) |
| Content icons for build mods, resource packs and shaders | local jar/zip files inside the build; Modrinth `https://api.modrinth.com/v2/version_files` and `/v2/projects` by SHA-1/SHA-512; CurseNeoForge fingerprints (MurmurHash2) via `https://api.cheesestd.xyz/v2/launcher/cf/fingerprints` | only file hashes are sent to look up icons; the CurseNeoForge API key stays on the server; icons are cached in `data_dir/cache/content_icons.json`; fallback is the image from the local archive or the section icon ([content_icons.rs](src-tauri/src/content_icons.rs)) |
| Player head avatars | `https://mc-heads.net/avatar/<nick>/<size>` | image request only; a nickname is placed in the URL when an avatar is shown ([lib.rs](src-tauri/src/lib.rs), `head_avatar`) |
| Epoch sign-in and account | `https://auth.cheesestd.xyz` sign-in page, `https://api.cheesestd.xyz/v2/auth/...` polling | the password is entered only on the website in your browser; the launcher polls with a device code and stores the received token in the Rust core, not in the webview ([auth.rs](src-tauri/src/auth.rs), [lib.rs](src-tauri/src/lib.rs)) |
| Microsoft licence sign-in | `https://login.microsoftonline.com`, `https://login.live.com`, `https://user.auth.xboxlive.com`, `https://xsts.auth.xboxlive.com`, `https://api.minecraftservices.com` | device code or a separate OAuth window on Windows (device code on macOS and Linux); the launcher never receives the Microsoft password; tokens stay in the Rust core ([auth.rs](src-tauri/src/auth.rs), [oauth_window.rs](src-tauri/src/oauth_window.rs)) |
| Epoch API: cosmetics, wardrobe, skins, feedback, telemetry, updates | `https://api.cheesestd.xyz/v2` (telemetry paths are listed in [TELEMETRY.md](TELEMETRY.md)) | HTTPS; the Epoch token is added by the Rust `epoch_api` command and never exposed to the webview; telemetry has a separate switch |
| Sharing a game log | `https://api.cheesestd.xyz/v2/launcher/logs`, result at `https://cdn.cheesestd.xyz/logs/<id>.txt` | only after you press "Share" in the build page Logs tab; log file up to 2 MB; the returned link is copied to the clipboard |
| CurseNeoForge/Modrinth CDN mirrors (if content is fetched through the server) | `https://api.cheesestd.xyz/v2/launcher/dl` only for allowlisted CDN hosts (`cdn.modrinth.com`, `edge.forgecdn.net`, `mediafilez.forgecdn.net`, `media.forgecdn.net`) | HTTPS only; the server refuses any other host |
| Background music links added by the user | `https://www.youtube-nocookie.com` or `https://w.soundcloud.com` iframe | played only when you add a playlist/link yourself; not started by the launcher |

## Your account cannot be stolen, and here is why

| The fear | How it really works | Where to check |
| --- | --- | --- |
| The launcher will see your password | You enter the Microsoft password on the Microsoft site and the Epoch password on the Epoch sign-in page; the launcher receives only a token via device-code polling | [lib.rs](src-tauri/src/lib.rs) (`epoch_login_poll`), [auth.rs](src-tauri/src/auth.rs) |
| The Windows token will go to Epoch | The Microsoft/Xbox/Minecraft token goes only to Microsoft and Mojang/Minecraft services and is passed to the game at launch, as in any launcher. It is never sent to Cheese Studio servers | [auth.rs](src-tauri/src/auth.rs) |
| A page inside the launcher will grab the token | The webview never sees tokens: `epoch_api` adds the Epoch token in Rust and returns only the response; `secrets.rs` keeps Microsoft tokens in the core | [lib.rs](src-tauri/src/lib.rs), [secrets.rs](src-tauri/src/secrets.rs) |
| The launcher will rummage through files or run anything | The interface has no filesystem or shell permissions, only the core's commands and the listed window/updater permissions | [capabilities/default.json](src-tauri/capabilities/default.json) |
| A fake update is slipped in | An update without the Epoch minisign signature will not install; the bootstrap accepts only allowed release hosts and stable versions | [installer/src/install.rs](installer/src/install.rs), [installer/src/manifest.rs](installer/src/manifest.rs), [tauri.conf.json](src-tauri/tauri.conf.json) |
| Launch hooks run arbitrary commands | They are configured by the user in the build Options tab and confirmed in a native dialog; nobody else can set them for you | [lib.rs](src-tauri/src/lib.rs) (`launch_hooks`, `set_launch_hooks`) |

Tokens are stored only on your computer, in `secrets.json` inside the launcher data folder (`~/.epoch-launcher` on
macOS). On Windows the file is encrypted with Windows DPAPI ([secrets.rs](src-tauri/src/secrets.rs)). On macOS
and Linux the file is not encrypted with the system keychain: it is protected by file mode `0600` and is
accessible only to your user. The encryption prevents carrying the file to another PC. No launcher can protect
you from a virus that already sits on your computer.

Statistics (version, hardware, crashes, clicks; tied to a random install id): what is sent, why and how to
turn it off is in [TELEMETRY.md](TELEMETRY.md). The switch is in the build page under Options → Launcher → Statistics.

## Honestly, about what is not here

- **Server code.** The API, telemetry intake and k7 admin panel are ignored by git and live on Cheese Studio
  servers; they are not part of the public repository. The addresses are `api.cheesestd.xyz`,
  `auth.cheesestd.xyz`, `cdn.cheesestd.xyz`, `k7.cheesestd.xyz` and `db.cheesestd.xyz`.
- **Update signing.** Releases are signed with the Epoch minisign key after the build; the signature is a
  separate file and does not change the installer bytes. The private key is kept outside the repository
  (`.tauri/` is ignored).
- **Windows Authenticode.** Builds are not signed with a code-signing certificate yet, so Windows may show
  "Unknown publisher" and some antivirus engines may flag an unsigned installer. The Windows installer is
  built from `installer/` in this repository; its checksum is in
  [installer/site-files.json](installer/site-files.json). How this is handled is described in
  [CODE_SIGNING.md](CODE_SIGNING.md).
- **macOS without notarization.** The `.app` is signed with `rcodesign`: ad-hoc with a stable identifier
  requirement by default, or with a Developer ID certificate when `APPLE_CERTIFICATE` is set. Apple
  notarization and separate `.dmg` signing are not done yet, so Gatekeeper may warn on first launch. The macOS
  build code lives in `src-tauri/`, `scripts/build-macos.mjs` and `scripts/macos-bundle.mjs`.
- **No GitHub attestations or CI verification.** Release builds are made manually from this repository, not
  by a public CI workflow; there is no GitHub artifact attestation. Compare the checksum and build the source
  yourself if you need an independent check.

Found a security hole? See [SECURITY.md](SECURITY.md).
