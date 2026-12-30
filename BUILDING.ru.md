# Как собрать Epoch Launcher самому

[English version: BUILDING.md](BUILDING.md)

Основные платформы — Windows 10/11, macOS 11+ (Apple Silicon и Intel) и Linux (x86_64 и ARM64). Первая сборка Rust занимает несколько минут, дальше пересобирается только изменённое.

## 1. Установи инструменты

- **Node.js 20+** с npm (в репозитории лежит `package-lock.json`).
- **Rust stable** из [rustup.rs](https://rustup.rs) с компонентом `clippy`.
- **Bun** — нужен для `npm test`, `npm run build:web` и `npm run build:mac`; сборка Windows без него обходится.

Для Windows:

- **Visual Studio Build Tools** с рабочей нагрузкой «Разработка классических приложений на C++» (нужен линкер MSVC).
- **WebView2 Runtime** — уже есть в Windows 11, для Windows 10 ставится отдельно.

Для macOS:

- **Xcode Command Line Tools**: `xcode-select --install`.
- Цели Rust для нужных процессоров: `rustup target add aarch64-apple-darwin x86_64-apple-darwin`.
- **rcodesign** из пакета `apple-codesign` (`cargo install apple-codesign`) — им подписывается `.app`, в том числе ad-hoc без сертификата Apple.
- `hdiutil`, `tar` и `ditto` уже входят в macOS. Сборка DMG и `.app` на Mac ничего дополнительного не требует.

Если собирать macOS-версию с Linux (кросс-сборка), дополнительно нужны `rsvg-convert`, ImageMagick (`magick`), `xorrisofs`, утилита `dmg` и Python-пакеты `ds_store` и `mac_alias` — ими строится и оформляется DMG.

Для Linux (база релиза — Ubuntu 22.04 LTS, как в CI-образе):

- Зависимости Tauri: `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf libxdo-dev libasound2-dev libssl-dev build-essential file wget xdg-utils desktop-file-utils binutils rpm2cpio cpio zstd` и GStreamer (`libgstreamer1.0-0 libgstreamer-plugins-base1.0-0 gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-libav gstreamer1.0-gl gstreamer1.0-pulseaudio gstreamer1.0-alsa`).
- Для AppImage нужен FUSE или `APPIMAGE_EXTRACT_AND_RUN=1` при сборке; `linuxdeploy-plugin-appimage` Tauri скачает сам при первом запуске.

```powershell
npm install
```

## 2. Запуск и сборка

```powershell
npm run dev            # Vite на http://127.0.0.1:5173, только браузер, команд ядра нет
npm run tauri dev      # окно лаунчера с Rust-ядром
```

**Windows.** Собрать фронтенд и установщик:

```powershell
npm run build:epoch     # tsc + Vite → dist/
npm run build:release   # NSIS-установщик Tauri
```

**macOS.** Собрать `.app`, DMG и архив автообновления:

```bash
npm run build:mac         # архитектура текущего Mac
npm run build:mac:arm64   # Apple Silicon (aarch64-apple-darwin)
npm run build:mac:x64     # Intel (x86_64-apple-darwin)
```

`build:mac` запускает `scripts/build-macos.mjs`: собирает фронтенд (`build:epoch`), затем `cargo build --release --target <triple> --features tauri/custom-protocol` и `scripts/macos-bundle.mjs`. Скрипт собирает `Epoch Launcher.app` с `Info.plist` и `Entitlements.plist`, подписывает его через `rcodesign`, пакует `Epoch Launcher_<версия>_<aarch64|x64>.app.tar.gz` и подписывает его ключом обновлений (`TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`), затем делает `.dmg` штатным `hdiutil`.

Без `TAURI_SIGNING_PRIVATE_KEY` сборка macOS остановится на подписи обновления. Для локальной проверки без ключа можно передать флаг напрямую: `bun scripts/build-macos.mjs --skip-update-sign` — такой архив обновления не подойдёт для автообновления.

`build:web` дополнительно прогоняет гейты фронтенда и бюджета старта; для неё нужен Bun. Конфигурация релиза лежит в `src-tauri/tauri.release.conf.json`, основная — в `src-tauri/tauri.conf.json`, окно macOS — в `src-tauri/tauri.macos.conf.json`, цели Linux-пакетов (`appimage`, `deb`, `rpm`) — в `src-tauri/tauri.linux.conf.json`.

**Linux.** Собрать AppImage, deb и rpm на Linux-машине (или в Ubuntu 22.04):

```bash
npm ci
npm run build:linux
```

Workflow [.github/workflows/linux.yml](.github/workflows/linux.yml) собирает обе архитектуры (`x86_64` и `aarch64`) в контейнерах Ubuntu 22.04, перепаковывает AppImage без встроенных `libwayland` и `libsoup2`, проверяет, что deb и AppImage содержат рабочий ELF, собирает Linux-загрузчик (`epoch-launcher-setup-linux-<arch>`), подписывает сырой AppImage ключом minisign (`TAURI_SIGNING_PRIVATE_KEY`) и прикладывает файлы к выбранному тегу релиза. Запускается вручную с тегом (например, `v2.4.2`) или из GitHub Actions. `scripts/launcher-manifest.mjs` добавляет в `latest.json` записи Linux `AppImage` в `platforms` (обновлятору нужна подпись у каждой записи `platforms`), а пакеты `deb`/`rpm` — отдельно в `downloads`.

В GitHub Actions настроен workflow [.github/workflows/macos.yml](.github/workflows/macos.yml): при публикации релиза или ручном запуске он собирает DMG для Apple Silicon и Intel на macOS-раннерах и прикладывает их к релизу. Если в секретах репозитория задан `TAURI_SIGNING_PRIVATE_KEY`, туда же попадают подписанные `.app.tar.gz` и `.sig` для автообновления.

## 3. Что получится

| Что | Где |
| --- | --- |
| Фронтенд | `dist/` |
| Лаунчер (отладка) | `npm run tauri dev` |
| Установщик Tauri (Windows) | `src-tauri\target\release\bundle\nsis\Epoch Launcher_<версия>_x64-setup.exe` и `.sig` |
| Установщик-загрузчик (Windows) | `installer\target\release\EpochLauncherSetup.exe` (`cargo build --release --manifest-path installer/Cargo.toml`) |
| Приложение macOS | `src-tauri/target/<triple>/release/bundle/macos/Epoch Launcher.app` |
| Архив автообновления macOS | `src-tauri/target/<triple>/release/bundle/macos/Epoch Launcher_<версия>_<aarch64\|x64>.app.tar.gz` и `.sig` |
| DMG macOS | `src-tauri/target/<triple>/release/bundle/dmg/Epoch Launcher_<версия>_<aarch64\|x64>.dmg` |
| Linux-пакеты | `src-tauri/target/release/bundle/`: `appimage/`, `deb/`, `rpm/` (`Epoch Launcher_<версия>_amd64.AppImage`, `..._amd64.deb`, `..._x86_64.rpm`; на ARM64 — `aarch64`/`arm64`) |
| Linux-загрузчик | `installer/target/release/EpochLauncherSetup` (`epoch-launcher-setup-linux-<x86_64\|aarch64>`) |

`<triple>` — `aarch64-apple-darwin` для Apple Silicon или `x86_64-apple-darwin` для Intel. В Linux `npm run build:linux` использует `src-tauri/tauri.linux.conf.json`; при релизе файлы переименовываются в `Epoch.Launcher_<версия>_<arch>.AppImage`, `.deb` и `.rpm`, а в `latest.json` публикуются записи `linux-x86_64` / `linux-aarch64` (обновление ставится из сырого AppImage, подписанного ключом minisign Tauri).

## Проверки

```powershell
npm run typecheck
npm test
cd src-tauri
cargo check
cargo clippy
```

Для macOS-кода полезно проверить и цель под Mac (на Mac или с установленным кросс-тулчейном):

```bash
cd src-tauri
cargo check --target aarch64-apple-darwin
```

`npm test` запускает `scripts/test.mjs` через Bun. Переводы проверяет `scripts/i18n-extract.mjs`: каждый ключ из `t('...')` должен быть в `src/i18n/locales/en.json` и `uk.json`.

## Переменные окружения

| Переменная | Зачем |
| --- | --- |
| `EPOCH_DATA_DIR` | папка данных лаунчера вместо `%APPDATA%\Epoch Launcher` (Windows) или `~/.epoch-launcher` (macOS/Linux) |
| `EPOCH_GAME_DIR` | папка игры вместо `data_dir/game` или `.minecraft` |
| `EPOCH_COSMETICS_DIR` | папка локальной косметики |
| `EPOCH_JAVA` | явный путь к Java |
| `JAVA_HOME` | стандартный поиск JDK/JRE |
| `EPOCH_MS_CLIENT_ID` | свой client id Microsoft |
| `EPOCH_API_BASE` | свой адрес API вместо `https://api.cheesestd.xyz/v2` |
| `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | подпись обновлений релиза, см. [CODE_SIGNING.ru.md](CODE_SIGNING.ru.md) |
| `APPLE_CERTIFICATE` / `APPLE_CERTIFICATE_PASSWORD` | необязательная подпись `.app` сертификатом Apple Developer ID (base64 от `.p12`); без неё сборка macOS подписывается ad-hoc через `rcodesign` |
| `CDN_ADMIN_TOKEN` или `CDN_ADMIN_EMAIL` / `CDN_ADMIN_PASSWORD` | необязательные секреты репозитория для `scripts/launcher-manifest.mjs --publish-cdn`: загрузка объединённого `latest.json` в `cdn.cheesestd.xyz/launcher/latest.json` из workflow macOS |

## Чеклист релиза

1. Поднять версию в `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, `installer/Cargo.toml` и `installer/Cargo.lock`.
2. Собрать установщик Tauri для Windows с ключом подписи обновлений: `npm run build:release`.
3. Собрать версии macOS на Mac с тем же ключом подписи обновлений: `npm run build:mac:arm64` и `npm run build:mac:x64`. Получатся два `.dmg`, два архива `Epoch Launcher_<версия>_<aarch64|x64>.app.tar.gz` и два `.sig`.
4. Собрать Linux-пакеты из тега релиза: `npm run build:linux` или запустить workflow `.github/workflows/linux.yml` с тегом релиза. Получатся `Epoch.Launcher_X.Y.Z_amd64.AppImage` (+ `.sig`), `.deb`, `.rpm` и загрузчик `epoch-launcher-setup-linux-x86_64` (и варианты `aarch64`).
5. Собрать `EpochLauncherSetup.exe` и обновить его SHA-256 в `installer/site-files.json`.
6. Создать GitHub-релиз `Epoch Launcher vX.Y.Z` и загрузить: `Epoch.Launcher_X.Y.Z_x64-setup.exe`, `EpochLauncherSetup.exe`. Для macOS workflow `.github/workflows/macos.yml` сам соберёт и приложит `Epoch.Launcher_X.Y.Z_aarch64.dmg`, `Epoch.Launcher_X.Y.Z_x64.dmg`; при заданном секрете `TAURI_SIGNING_PRIVATE_KEY` — также `Epoch.Launcher_X.Y.Z_<архитектура>.app.tar.gz` и `.sig`. Для Linux `linux.yml` так же прикладывает пакеты и загрузчики (с подписанным сырым AppImage). Затем выполни `node scripts/launcher-manifest.mjs --tag vX.Y.Z --upload-release --publish-cdn` (или дай это сделать job `manifest` в macOS-workflow), чтобы `latest.json` и `SHA256SUMS` включили доступные платформы.
7. Опубликовать `https://cdn.cheesestd.xyz/launcher/latest.json`. Если в секретах репозитория заданы `CDN_ADMIN_TOKEN` (или `CDN_ADMIN_EMAIL` и `CDN_ADMIN_PASSWORD`), job `manifest` может сам загрузить объединённый манифест на CDN. Без секретов загрузи `latest.json` из job `manifest` вручную или выполни `node scripts/launcher-manifest.mjs --tag vX.Y.Z --upload-release --publish-cdn`. Не публикуй манифест без `darwin-aarch64` и `darwin-x86_64`, пока выпуск macOS активен: macOS-клиенты не увидят обновлений. Если выпуск macOS намеренно приостановлен, опубликуй манифест с Windows и Linux (а записи macOS добавятся после возобновления) и укажи приостановку в описании релиза.

## Если не собирается

| Проблема | Что сделать |
| --- | --- |
| `linker 'link.exe' not found` | Поставь Visual Studio Build Tools с нагрузкой C++ |
| `npm` или `cargo` «не является командой» | Перезапусти терминал после установки |
| Порт 5173 занят | Останови старый dev-сервер и запусти снова |
| В браузере не работают аккаунты и игра | Так и должно быть: нужен `npm run tauri dev` |
| Тесты не запускаются | Установи Bun |
| macOS: `can't find crate for core` / `target may not be installed` | `rustup target add aarch64-apple-darwin x86_64-apple-darwin` |
| macOS: `rcodesign: command not found` | `cargo install apple-codesign` и перезапусти терминал |
| macOS: сборка просит ключ обновления | Задай `TAURI_SIGNING_PRIVATE_KEY` или запусти с `--skip-update-sign` для локальной сборки |
| Linux: `webkit2gtk-4.1 not found` | Поставь Linux-пакеты из раздела 1 |
| Linux: AppImage падает на `linuxdeploy` | Задай `APPIMAGE_EXTRACT_AND_RUN=1` или собери только deb/rpm |

Хочешь прислать правку — [CONTRIBUTING.ru.md](CONTRIBUTING.ru.md). Форк под своим именем — [TRADEMARK.ru.md](TRADEMARK.ru.md).
