# Security

Russian version: [SECURITY.ru.md](SECURITY.ru.md)

Thank you for taking the time to report a problem. The launcher starts the game, uses the
network, unpacks archives and jars from local builds and external catalogs, and stores the
user's tokens. A bug in any of these places can cost a person their account or files, so
we handle such reports first.

## Where to report

**security@cheesestd.xyz**

Please do not open a public issue. Do not describe the vulnerability in a pull
request, discussions or chats until it is fixed. A public description before
the update is out gives a ready attack scenario against users who have an
old build. Give us time to fix it and ship a release. After that we
do not mind a publication, and we will credit you if you want that.

Copyright and DMCA notices are not security reports. Send them to [dmca@cheesestd.xyz](mailto:dmca@cheesestd.xyz); see [DMCA.md](DMCA.md).

What helps us understand faster:

- the launcher version and the operating system;
- steps to reproduce, or a minimal proof of concept;
- the practical impact: what exactly the attacker gets;
- logs or files, if they are needed to understand the problem. Please do not send tokens,
  passwords or the contents of `secrets.json` and `ui-prefs.json`.

## Timing

We give the first answer within **72 hours**. In it we confirm that we got your report and say
whether we reproduced the problem. After that we keep you updated during the review and tell you
when the fix is in a release.

## In scope

The launcher itself: the code in this repository and the builds made from it:

- handling archives and content: local jars and zips used for build icons, the managed
  pack from the CDN, Java archives (zip and tar.gz), the NeoForge installer and macOS
  `Info.plist`/`Entitlements.plist` build files;
- path handling: leaving the game or launcher data directory during unpacking, build file
  operations, screenshots and logs;
- storing and passing credentials: the local secret storage (`secrets.json`), the boundary
  between the core and the webview, Epoch and Microsoft sessions, the `epoch_api` proxy;
- the update mechanism: update signature check, manifest URL allowlist, the bootstrap
  installer `EpochLauncherSetup.exe`, the macOS `.app.tar.gz` update archive and its `.sig`,
  replacing release artifacts;
- starting the game: building JVM arguments, choosing Java, GPU preference, launch hooks,
  the managed pack folder and its protected files;
- core integrations: tray, clipboard, opening external links and folders, sharing a log;
- the security configuration of the build: CSP, Tauri capabilities, frontend isolation.

## Out of scope

- Our servers and services: `api.cheesestd.xyz`, `auth.cheesestd.xyz`, `cdn.cheesestd.xyz`,
  `k7.cheesestd.xyz`, `db.cheesestd.xyz`, `cheesestd.xyz`, their sites and panels. Testing
  them is not agreed at this address. Report problems in them to the same address, but in
  a separate message and without active scanning.
- Vulnerabilities in third-party services and catalogs (Modrinth, CurseForge, Microsoft,
  Mojang, `mc-heads.net`). Report them to their owners.
- Social engineering, phishing, physical access to someone else's device, attacks on
  employees.
- Reports from automatic scanners and linters without confirmed exploitation: a list of
  "vulnerable" dependencies, scores without a working scenario, antivirus detections on an
  unsigned installer or the "Unknown publisher" warning.
- Scenarios where the attacker already needs administrator rights or access to the user's
  account on their machine.
- A missing protection that we never promised. For example, the launcher is not meant to
  stop a user who changes their own game files or writes launch hooks.

## Supported builds

Fixes ship only in the latest release. The launcher updates itself, so before you send a
report, check that the problem still happens on the current version. The number is shown in
the launcher settings under "Launcher".

| Version | Support |
| --- | --- |
| latest release | yes |
| anything older | no |
