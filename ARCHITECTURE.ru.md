# Устройство Epoch Launcher

[English version: ARCHITECTURE.md](ARCHITECTURE.md)

Документ для тех, кто собирается править код. Он описывает фактическое состояние репозитория: слои, границы между ними, правила безопасности, путь запуска игры и порядок добавления новой IPC-команды.

## Два слоя и граница

```
src/**                  React 19 + TypeScript. Отображение, ввод, локальное состояние интерфейса.
   |  invoke(cmd, args) ^  события (game-log, launch-progress, window-visibility…)
   v                    |
src-tauri/src/lib.rs    приложение Tauri, трей, команды, настройки, запуск, прокси API
src-tauri/src/*.rs      files, install, pack, content_icons, auth, cosmetics, secrets
```

Правило границы: вебвью не знает секретов и не работает с путями на диске напрямую. Всё, что нужно диску, процессам или токенам, — команда ядра. Фронтенд оперирует именем сборки, id аккаунта и ключами настроек.

Файлы ядра:

- [src-tauri/src/main.rs](src-tauri/src/main.rs) — точка входа, вызывает `run()` и скрывает консоль в релизной сборке.
- [src-tauri/src/lib.rs](src-tauri/src/lib.rs) — сборка приложения Tauri: плагины updater и process, трей, команды в `generate_handler!`, запуск игры, настройки сборки, команды пака, список контента, логи, скриншоты и `epoch_api`.
- [src-tauri/src/files.rs](src-tauri/src/files.rs) — папки игры, размер и кэш, поиск и скачивание Java (Temurin, Zulu, Semeru; zip и tar.gz для macOS, системные JDK через `java_home`), логи, дедупликация, бэкапы, перенос папки игры.
- [src-tauri/src/install.rs](src-tauri/src/install.rs) — установка клиента Minecraft 1.21.1, библиотек, ассетов, Java 21 и NeoForge 21.1.268; выбор нативных библиотек под ОС и архитектуру (включая `natives-macos` и `natives-macos-arm64`).
- [src-tauri/src/pack.rs](src-tauri/src/pack.rs) — синхронизация сборки `evolution` с `cdn.cheesestd.xyz/packs` (и удаление папки прошлой сборки `brasshorizon`), проверка SHA-256, докачка, пауза/отмена, проверка и переустановка; защищённые пользовательские файлы верхнего уровня вроде `options.txt` сохраняются, если уже существуют.
- [src-tauri/src/content_icons.rs](src-tauri/src/content_icons.rs) — иконки из локальных jar/zip, Modrinth по sha1/sha512, CurseForge по fingerprint, кэш на диске.
- [src-tauri/src/auth.rs](src-tauri/src/auth.rs) — вход Epoch, device flow Microsoft (на macOS и Linux), цепочка Xbox Live/XSTS/Minecraft.
- [src-tauri/src/cosmetics.rs](src-tauri/src/cosmetics.rs) — обёртки токенов и ассетов косметики.
- [src-tauri/src/secrets.rs](src-tauri/src/secrets.rs) — локальное хранилище секретов `secrets.json`, на Windows шифруется DPAPI, на macOS и Linux права файла 0600.
- [src-tauri/src/oauth_window.rs](src-tauri/src/oauth_window.rs) — отдельное окно OAuth в Windows; на macOS и Linux вход идёт через код устройства.
- [src-tauri/src/app_icon.rs](src-tauri/src/app_icon.rs) — смена иконки: Dock и `.app` на macOS, ярлыки Windows на Windows, `.desktop` на Linux.

## Сервисы и сеть

| Адрес | Назначение |
| --- | --- |
| `https://api.cheesestd.xyz/v2` | API Epoch: вход, телеметрия, логи, прокси иконок и CurseForge |
| `https://auth.cheesestd.xyz` | страница входа Epoch |
| `https://cdn.cheesestd.xyz/packs/evolution` | манифест и файлы сборки |
| `https://cdn.cheesestd.xyz/launcher/latest.json` | манифест обновления лаунчера |
| `https://k7.cheesestd.xyz` | админ-консоль (телеметрия, сборки, косметика, MariaDB) |

`epoch_api` в Rust добавляет токен Epoch и заголовки языка перед запросом к API; токен в вебвью не попадает. Запросы к CDN Modrinth/CurseForge идут напрямую, где это возможно; `sharedFetch` и `mirrorAsset` при необходимости направляют их через API Epoch.

## Фронтенд

- Роутера нет. Экран переключается классом `on` на `<section class="screen">`. Активный экран хранится в `useUi().screen` ([src/state/ui.ts](src/state/ui.ts), `ScreenId`). Компоненты экранов подгружаются лениво в [src/screens/registry.ts](src/screens/registry.ts).
- Состояние — zustand, по стору на область: аккаунты, профили, установка пака, игра, обои, UI и другие в [src/state](src/state).
- CSS — обычные файлы без препроцессоров и фреймворков. Порядок импорта в [src/main.tsx](src/main.tsx) важен: `01-base` → `13-lite` → `epoch-theme`, дальше стили экранов в своих компонентах. Не меняйте порядок без проверки каскада.
- [src/ipc/tauri.ts](src/ipc/tauri.ts) — мост к Tauri. Глобальный объект выключен (`withGlobalTauri: false`), чтобы XSS не достал IPC. `hasTauri()` отличает приложение от браузера; без ядра экраны показывают заглушки.
- [src/ipc/commands.ts](src/ipc/commands.ts) — типизированные обёртки над `invoke`. [src/ipc/events.ts](src/ipc/events.ts) — подписки на события ядра (`game-log`, `launch-progress`, `game-exit`, `game-crash`, `launch-warning`, `game-window`, `launcher-log`, `tray-exit`, `window-visibility`).
- [src/lib](src/lib) — помощники: `api.ts`, `launch.ts`, `telemetry.ts`, `secure.ts`, `window.ts`, `renderGate.ts`, `clipboard.ts`, `ramPref.ts`, `telemetryPrivacy.ts`, `errorReport.ts`.
- Страница сборки — [src/modals/BuildPage.tsx](src/modals/BuildPage.tsx), вкладки [FilesTab](src/components/build/FilesTab.tsx), [OptionsTab](src/components/build/OptionsTab.tsx) и [LaunchHooksBlock](src/components/build/LaunchHooksBlock.tsx).

## Страница сборки и параметры

- Вкладка «Контент» показывает моды, ресурспаки и шейдеры управляемой сборки (`list_content`) и разрешает переключать только файлы из списка разрешённых `allowed.json` с CDN; файлы из манифеста пака заблокированы.
- Иконки приходят из `list_content`: сначала картинка из jar/zip, затем Modrinth по sha1 файла (запасной sha512), затем CurseForge по fingerprint через серверный прокси; иначе локальный data URI или иконка раздела в интерфейсе. Кэш — `data_dir/cache/content_icons.json`.
- Вкладка «Файлы» использует `list_build_files`, `delete_build_file` и `reveal_build_file`; путь проверяется на `..`, служебные файлы защищены.
- Вкладка «Логи»: живой вывод `game-log` и файлы логов с копированием и отправкой (`share_log` загружает лог через API Epoch и возвращает ссылку на CDN).
- Вкладка «Параметры» правит настройки в `data_dir/settings/<profile>.json`: название/иконку/группу/заметку, память, видеокарту, версию/вендора/путь Java, аргументы JVM, размер окна/полный экран, хуки запуска, проверку/переустановку и переключатель телеметрии. Значения хранят команды `set_profile_*` и `launch_hooks`/`set_launch_hooks`; хуки лежат вне папки сборки, изменения подтверждаются системным диалогом.

## Безопасность как принцип архитектуры

1. **Секреты только в Rust.** Токены лежат в `secrets.json`: на Windows шифруются Windows DPAPI через `secrets.rs`, на macOS и Linux файл закрыт правами `0600` (не системной связкой ключей). Фронтенд узнаёт лишь наличие сессии (`session_status`). Старые токены из `localStorage` удаляются.
2. **Вебвью не видит токены.** Команды, которым нужен токен (прокси API, сессии Microsoft/Epoch, профили), достают его в ядре. `epoch_api` возвращает только ответ API.
3. **Пути из внешних данных.** Имена и пути проверяются до использования: `build_file_path` отклоняет абсолютные пути и `..`, `safe_name` проверяет имена файлов, `pack.rs` хранит состояние внутри папки пака, `install.rs` использует фиксированные официальные адреса.
4. **Загрузки проверяются.** Файлы пака сверяются по SHA-256 из `manifest.json` до переименования, клиент и библиотеки Java — по хэшам Mojang, архивы Java — по ответу вендора, обновление лаунчера — по подписи minisign из `tauri.conf.json`.
5. **Права вебвью урезаны.** [src-tauri/capabilities/default.json](src-tauri/capabilities/default.json) разрешает только базовые core-права, управление окном, зум, updater и перезапуск процесса. Ни файловой системы, ни shell.
6. **CSP.** В [tauri.conf.json](src-tauri/tauri.conf.json) `default-src` — `'self'`, `script-src` — `'self'` и `blob:`, `object-src` — `'none'`, `frame-ancestors` — `'none'`. Внешние хосты изображений и медиа ограничены HTTPS, data и blob; `connect-src` дополнительно разрешает `https://cdn.cheesestd.xyz` для звука роликов сундуков.
7. **Без мелькания консоли.** Внутренние консольные утилиты (`reg`, `where`, Java-версия и установщик) запускаются через `hidden_command` с `CREATE_NO_WINDOW` в Windows. Пользовательские хуки запуска — единственное место, где внешняя команда запускается намеренно, после подтверждения.

## Как запускается игра

`launch_managed` в [lib.rs](src-tauri/src/lib.rs) обслуживает единственную управляемую сборку:

1. **Установка**: `install::ensure` проверяет наличие Java 21, затем ставит клиент Minecraft 1.21.1, библиотеки, ассеты и NeoForge 21.1.268 (`--installClient`). Прогресс идёт через `launch-progress`.
2. **Синхронизация пака**: `pack::sync` читает `latest.json` и `manifest.json`, качает только изменившиеся файлы в `*.part`, проверяет SHA-256, переименовывает и удаляет лишние файлы (сохраняя `config`, `saves`, `screenshots`, `logs`, `crash-reports`, `backups` и личные файлы).
3. **Настройки сборки**: `launch_version` читает `data_dir/settings/<profile>.json`: свои аргументы JVM, размер окна/полный экран, путь/версию/вендора Java, видеокарту, CDS и хуки запуска.
4. **Аргументы и JVM**: собирает classpath и аргументы Minecraft из JSON версии (разделитель classpath `;` в Windows и `:` в macOS/Linux), учитывает правила ОС (`windows`, `osx`, `linux`) и архитектуры, выбирает нативные библиотеки под платформу, добавляет `-Xmx`, `-XstartOnFirstThread` в macOS, флаги CDS (`-XX:+AutoCreateSharedArchive`, `-XX:SharedArchiveFile`), быстрый старт Java, выбор видеокарты (`reg add` в Windows, env в Linux; в macOS штатный выбор системы), обёртку/команды до запуска и переменные окружения.
5. **Процесс**: JVM стартует в папке пака, stdout/stderr транслируются в интерфейс как `game-log`; окно на время игры при желании прячется в трей. Мгновенный выход считается вылетом и отправляет `game-crash`; после выхода выполняются post-exit хуки.

## Как добавить IPC-команду

1. **Логика в ядре.** Добавьте функцию в подходящий модуль (`lib.rs`, `files.rs`, `pack.rs`) с возвратом `Result<T, String>`. Текст ошибки видит пользователь; пишите понятно.
2. **Обёртка команды.** Добавьте `#[tauri::command]` в `lib.rs` (или `files.rs`). Долгие операции делайте `async fn`, блокирующую работу переносите в `tauri::async_runtime::spawn_blocking`.
3. **Регистрация.** Добавьте команду в `tauri::generate_handler![...]` в [lib.rs](src-tauri/src/lib.rs). Без этого `invoke` вернёт ошибку неизвестной команды.
4. **Обёртка во фронтенде.** Добавьте типизированный вызов в [src/ipc/commands.ts](src/ipc/commands.ts). Имена аргументов на стороне JS — camelCase.
5. **События** при необходимости — в [src/ipc/events.ts](src/ipc/events.ts) с возвратом `null` вне Tauri.
6. **Проверка**: `npm run typecheck`, `npm test`, и в `src-tauri`: `cargo check` и `cargo test`.

## Тесты и проверки

- **Тесты фронтенда**: `npm test` запускает `scripts/test.mjs` через Bun. Тесты лежат рядом с модулями как `*.test.ts`; покрытие переводов проверяет `src/i18n/coverage.test.ts`.
- **Проверки Rust**: `cargo check` в `src-tauri`, плюс юнит-тесты в `installer/src`.
- **Гейт сборки**: `npm run build:web` добавляет `scripts/check-frontend-gate.mjs` и `scripts/check-startup-budget.mjs`.

## Сборка macOS

- [src-tauri/tauri.macos.conf.json](src-tauri/tauri.macos.conf.json) включает нативное окно с Overlay-заголовком и `trafficLightPosition`; фронтенд (`Titlebar.tsx`) на macOS скрывает свои кнопки окна и оставляет отступ под светофор.
- [src-tauri/Info.plist](src-tauri/Info.plist) добавляет `NSMicrophoneUsageDescription`, [src-tauri/Entitlements.plist](src-tauri/Entitlements.plist) — `com.apple.security.device.audio-input` и JIT-разрешения для hardened runtime.
- [scripts/build-macos.mjs](scripts/build-macos.mjs) собирает фронтенд, `cargo build --release --target <triple> --features tauri/custom-protocol` и вызывает [scripts/macos-bundle.mjs](scripts/macos-bundle.mjs). Тот собирает `.app`, подписывает его через `rcodesign` (ad-hoc с постоянным designated requirement или сертификатом из `APPLE_CERTIFICATE`), пакует и подписывает ключом Tauri архив обновления `.app.tar.gz`, затем делает `.dmg` через `hdiutil` (на Linux — через `xorrisofs` и `dmg`).
- Обновления macOS проверяются тем же minisign-ключом (`plugins.updater`), платформы в `latest.json` — `darwin-aarch64` и `darwin-x86_64`.

## Данные на диске

- Данные лаунчера — `data_dir()`: `EPOCH_DATA_DIR`, иначе `%APPDATA%\Epoch Launcher` в Windows (`~/.epoch-launcher` в macOS и Linux). Внутри: `secrets.json` (права `0600` на macOS/Linux), `ui-prefs.json`, `settings/<profile>.json`, `cache/`, `java/`, `logs/`, `tmp/`, `launch-hooks.json` и `game/`.
- Файлы игры — `game_root()`: `EPOCH_GAME_DIR`, затем `gameDir` из `config.json`, затем `data_dir/game`, затем установленный `.minecraft`. Сборка лежит в `game/packs/evolution/` с состоянием `.epoch-pack.json`; папка прошлой сборки `game/packs/brasshorizon/` предлагается к удалению баннером при запуске. `versions/`, `libraries/`, `assets/` общие.
- Папку игры можно перенести (`set_game_dir`); путь хранится в `config.json`.
