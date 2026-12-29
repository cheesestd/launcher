# How to contribute

Russian version: [CONTRIBUTING.ru.md](CONTRIBUTING.ru.md)

Epoch Launcher is a desktop Minecraft launcher built with Tauri 2 (Rust) and React 19.
The main platforms are Windows 10/11 and macOS 11+. The core (`src-tauri`) installs and starts the game and
works with files, downloads and secrets. The frontend (`src`) is the view on top of the
core's IPC commands.

Thank you for wanting to help. Below is everything you need to set up the project,
make your change look like the rest of the code, and write a pull request that
can be reviewed quickly.

## What to install

- [Node.js](https://nodejs.org) 20+ with `npm`. The repository has a `package-lock.json`.
- [Bun](https://bun.sh) — the test runner and script runner for `npm test`, `npm run build:web`
  and the scripts in `scripts/`. The launcher itself builds without it, but tests need it.
- [Rust](https://rustup.rs) from the stable channel with the `clippy` component. The repository
  has a `rust-toolchain.toml`; use the stable toolchain it names.
- Tauri 2 system dependencies for Windows:

  - Visual Studio Build Tools with the "Desktop development with C++" workload
    (you need the MSVC linker).
  - WebView2 Runtime. Windows 11 already has it. On Windows 10 you install it separately.

- Tauri 2 system dependencies for macOS:

  - Xcode Command Line Tools (`xcode-select --install`).
  - Rust targets: `rustup target add aarch64-apple-darwin x86_64-apple-darwin`.
  - `rcodesign` from `apple-codesign` (`cargo install apple-codesign`) for the `.app` bundle.

- Tauri 2 system dependencies for Linux (Ubuntu 22.04 is the release base):
  `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`, `libxdo-dev`,
  `libasound2-dev`, `libssl-dev`, `build-essential` and the GStreamer runtime packages (see
  [BUILDING.md](BUILDING.md)). Build Linux bundles with `npm run build:linux`.

## Run the project

```powershell
npm install
npm run tauri dev
```

To build the macOS version use `npm run build:mac` (or `build:mac:arm64` / `build:mac:x64`); see [BUILDING.md](BUILDING.md) for details. The first Rust build takes a few minutes. After that, only the changed crates are rebuilt.

If your change touches only layout and screen logic, it is faster to run the frontend
on its own:

```powershell
npm run dev      # http://127.0.0.1:5173, without the core
```

In a browser without Tauri, the sections that need the core show placeholders, and requests to
`api.cheesestd.xyz` fail unless the Vite proxy is used. In the app they go through the Rust
command `epoch_api`. To check anything that touches installation, starting the game, paths,
accounts or secrets, you need `npm run tauri dev`.

Signing in with a Microsoft licence needs an Azure app: the `client_id` is built in at compile
time from `EPOCH_MS_CLIENT_ID`. Without it, the launcher uses the built-in client ID from
`src-tauri/src/auth.rs`; forks should set their own value. A fork also needs its own update
signing key and its own services; see [TRADEMARK.md](TRADEMARK.md).

## What to run before a pull request

```powershell
npm run typecheck                                  # tsc, strict, incremental
npm test                                           # frontend tests (Bun)

cd src-tauri
cargo clippy --all-targets -- -D warnings          # required
cargo test
```

`-D warnings` is not a wish: clippy warnings must be fixed, not ignored. The repository has no
formatter (no Prettier and no mandatory `cargo fmt`). Clippy is what keeps the Rust code
quality, so a change with warnings cannot be merged.

If you changed the installer crate, also run:

```powershell
cd installer
cargo test
```

It also helps to run `npm run build:epoch` or `npm run build:web`; the latter additionally runs
`scripts/check-frontend-gate.mjs` and `scripts/check-startup-budget.mjs` and needs Bun.

The test suite is not completely green at the moment: some tests in `npm test` fail because of
known mismatches in stub/unfinished screens. Make sure your change does not add new failures.

## Code style

There is no single formatter config, so the reference is the neighboring code. What it
actually does:

**TypeScript and React (`src/`)**

- Indent with 2 spaces, no semicolons at the end of lines, single quotes for strings.
- Lines stay around 100 characters. Longer lines are usually a long literal or a JSX attribute.
- `camelCase` for variables and functions, `PascalCase` for components and types,
  `UPPER_SNAKE_CASE` for module constants. Helpers and stores are `camelCase.ts`; components and
  screens are `PascalCase.tsx`.
- TypeScript runs in `strict` mode, plus `noUnusedLocals`, `noUnusedParameters` and
  `verbatimModuleSyntax`. A type import is written as `import type { … }`.
- State is one zustand store per area (`src/state/*.ts`). The IPC wrappers live in
  `src/ipc/commands.ts`, events in `src/ipc/events.ts`. Pure helpers are in `src/lib/`.
- CSS is plain files in `src/styles/` (including `src/styles/pixel/`). Do not change the import
  order in `src/main.tsx` without checking the cascade.
- User-visible strings go through `t('...')` from `src/i18n`; new keys must exist in both
  `src/i18n/locales/en.json` and `uk.json`. `src/i18n/coverage.test.ts` checks this.

**Rust (`src-tauri/`, `installer/`)**

- Standard rustfmt style: 4-space indent, line width around 100.
  Running `cargo fmt` is not required, but the code must look as if it was run.
- `snake_case` for functions and modules, `CamelCase` for types,
  `SCREAMING_SNAKE_CASE` for constants.
- Core modules are flat files under `src-tauri/src/`: `lib.rs` has the Tauri app, commands and
  launch pipeline; `files.rs`, `install.rs`, `pack.rs`, `content_icons.rs`, `auth.rs`,
  `cosmetics.rs`, `secrets.rs` and `oauth_window.rs` own their domains. Put a new function next
  to related ones, not in a general module.
- Unit tests live in `#[cfg(test)] mod tests` **at the end of the file**. Clippy with
  `-D warnings` complains about `items_after_test_module` if more code appears after the test
  module.
- The bootstrap installer is a separate crate in `installer/`.

**Comments**

The code should read on its own: clear names, small functions, explicit types instead of
explanations. Leave a comment where it explains a non-obvious "why", not the "what".
Examples: a workaround for a Windows quirk, a requirement of the Minecraft or NeoForge launch
format, the reason for a non-intuitive order of steps. Such things cannot be recovered without
a note.

Comments in the repository are mostly in Russian; write them in the language of the
surrounding code. The interface may be in any language — this rule is only about comments in code.

## Commits

Two forms exist in the history, and both are fine:

- Conventional Commits with a scope: `feat(build): …`, `fix(java): …`,
  `docs: …`, `chore: …`.
- A plain sentence that describes the result for the user, for example "Build page: options tab
  with Java and launch hooks", "Tray: return the window and resume rendering".

Write the title in Russian or English, on one line, with no period at the end, in the spirit of
"what it is now", not "what I touched".

Add a commit body where the change is not clear from the title. The usual format: a paragraph
about why it was like this and what broke, then a list of changes, then a line about checking,
for example `typecheck, npm test, cargo check, cargo test all green`.

One commit is one change. Keep README and docs changes separate from code.

## Pull request

Work from `main`. In the PR description, write:

- **What and why**: which problem the change solves. If there is an issue, link to it.
- **How you checked**: which commands you ran and what you did by hand: on which OS, which
  build and loader, which scenario you reproduced.
- **A screenshot or a short recording**: required for anything that changes the interface.
  If the change touches a theme, attach both versions: light and dark.

Say separately if the change alters the user data format: keys in `localStorage` or
`ui-prefs.json`, profile settings in `settings/<profile>.json`, `secrets.json`, the layout of
game or pack files. Such things break installed launchers, so they need a migration and a clear
note in the description.

The same checklist is in [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md).

## Where to write

- **A bug**: open an issue on [GitHub](https://github.com/cheesestd/launcher/issues) and
  describe the launcher version, Windows version, steps and the game log.
- **An idea or a wish**: open an issue and describe the task and how you work around it now.
- **A vulnerability**: not in an issue. The procedure is in [SECURITY.md](SECURITY.md).
- **A quick question**: [Telegram](https://t.me/siiam96).

In communication we follow the [code of conduct](CODE_OF_CONDUCT.md).
