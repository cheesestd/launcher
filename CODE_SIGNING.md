# Code signing policy

Russian version: [CODE_SIGNING.ru.md](CODE_SIGNING.ru.md)

How Epoch Launcher files are signed and who is responsible for it.

## What we have now

- **Update signature.** Launcher updates are signed with the Epoch minisign key. The public part is in
  [tauri.conf.json](src-tauri/tauri.conf.json) (`plugins.updater.pubkey`) and in
  [installer/src/manifest.rs](installer/src/manifest.rs) (`PUBKEY`). The launcher and the bootstrap installer
  will not install an update without this signature.
- **Installer checksum.** `EpochLauncherSetup.exe` downloads the current release manifest, verifies the
  minisign signature of the downloaded installer against the embedded public key and starts it. The checksum
  of the published bootstrap installer is stored in [installer/site-files.json](installer/site-files.json).
- **Windows signature (Authenticode).** Windows builds are currently not signed with an Authenticode
  certificate. Windows may show "Unknown publisher" on first launch. Signing with a certificate is planned;
  until then the update signature and the published checksum remain the integrity checks.

## Roles

- **Maintainers** are members of the [cheesestd](https://github.com/cheesestd) organization. Changes from
  outside are accepted through a pull request.
- **Release managers** are the repository administrators. The update signing key is kept outside the repository
  (`.tauri/` is ignored by git) and is available only to release builds.

## What is signed

Only files built from the source of this repository are signed with the update key. Third-party libraries and
files are not signed with our key. Release tags are `vX.Y.Z` without suffixes; the stable update channel is
published at `https://cdn.cheesestd.xyz/launcher/latest.json`.

## Data

What the launcher sends and how to turn it off: [TELEMETRY.md](TELEMETRY.md).
Account and file safety: [SAFETY.md](SAFETY.md). To report a vulnerability: [SECURITY.md](SECURITY.md).
