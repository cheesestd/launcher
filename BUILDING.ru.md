# Как собрать Epoch Launcher самому

[English version: BUILDING.md](BUILDING.md)

Основная платформа — Windows 10/11. Первая сборка Rust занимает несколько минут, дальше пересобирается только изменённое.

## 1. Установи инструменты

- **Node.js 20+** с npm (в репозитории лежит `package-lock.json`).
- **Rust stable** из [rustup.rs](https://rustup.rs) с компонентом `clippy`.
- **Visual Studio Build Tools** с рабочей нагрузкой «Разработка классических приложений на C++» (нужен линкер MSVC).
- **WebView2 Runtime** — уже есть в Windows 11, для Windows 10 ставится отдельно.
- **Bun** — нужен только для `npm test` и гейтов `build:web`; сама сборка без него обходится.

```powershell
npm install
```

## 2. Запуск и сборка

```powershell
npm run dev            # Vite на http://127.0.0.1:5173, только браузер, команд ядра нет
npm run tauri dev      # окно лаунчера с Rust-ядром
```

Собрать фронтенд и установщик:

```powershell
npm run build:epoch     # tsc + Vite → dist/
npm run build:release   # NSIS-установщик Tauri
```

`build:web` дополнительно прогоняет гейты фронтенда и бюджета старта; для неё нужен Bun. Конфигурация релиза лежит в `src-tauri/tauri.release.conf.json`, основная — в `src-tauri/tauri.conf.json`.

## 3. Что получится

| Что | Где |
| --- | --- |
| Фронтенд | `dist/` |
| Лаунчер (отладка) | `npm run tauri dev` |
| Установщик Tauri | `src-tauri\target\release\bundle\nsis\Epoch Launcher_<версия>_x64-setup.exe` и `.sig` |
| Установщик-загрузчик | `installer\target\release\EpochLauncherSetup.exe` (`cargo build --release --manifest-path installer/Cargo.toml`) |

## Проверки

```powershell
npm run typecheck
npm test
cd src-tauri
cargo check
cargo clippy
```

`npm test` запускает `scripts/test.mjs` через Bun. Переводы проверяет `scripts/i18n-extract.mjs`: каждый ключ из `t('...')` должен быть в `src/i18n/locales/en.json` и `uk.json`.

## Переменные окружения

| Переменная | Зачем |
| --- | --- |
| `EPOCH_DATA_DIR` | папка данных лаунчера вместо `%APPDATA%\Epoch Launcher` |
| `EPOCH_GAME_DIR` | папка игры вместо `data_dir/game` или `.minecraft` |
| `EPOCH_COSMETICS_DIR` | папка локальной косметики |
| `EPOCH_JAVA` | явный путь к Java |
| `JAVA_HOME` | стандартный поиск JDK/JRE |
| `EPOCH_MS_CLIENT_ID` | свой client id Microsoft |
| `EPOCH_API_BASE` | свой адрес API вместо `https://api.cheesestd.xyz/v2` |
| `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | подпись обновлений релиза, см. [CODE_SIGNING.ru.md](CODE_SIGNING.ru.md) |

## Чеклист релиза

1. Поднять версию в `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, `installer/Cargo.toml` и `installer/Cargo.lock`.
2. Собрать установщик Tauri с ключом подписи обновлений: `npm run build:release`.
3. Собрать `EpochLauncherSetup.exe` и обновить его SHA-256 в `installer/site-files.json`.
4. Создать GitHub-релиз `Epoch Launcher vX.Y.Z` и загрузить `Epoch.Launcher_X.Y.Z_x64-setup.exe` и `EpochLauncherSetup.exe`.
5. Обновить `https://cdn.cheesestd.xyz/launcher/latest.json`: версия, ссылка, подпись и SHA-256.

## Если не собирается

| Проблема | Что сделать |
| --- | --- |
| `linker 'link.exe' not found` | Поставь Visual Studio Build Tools с нагрузкой C++ |
| `npm` или `cargo` «не является командой» | Перезапусти терминал после установки |
| Порт 5173 занят | Останови старый dev-сервер и запусти снова |
| В браузере не работают аккаунты и игра | Так и должно быть: нужен `npm run tauri dev` |
| Тесты не запускаются | Установи Bun |

Хочешь прислать правку — [CONTRIBUTING.ru.md](CONTRIBUTING.ru.md). Форк под своим именем — [TRADEMARK.ru.md](TRADEMARK.ru.md).
