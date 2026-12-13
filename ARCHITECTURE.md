# Как устроен Epoch Launcher

Epoch — настольный лаунчер Minecraft. Сверху React 19 и TypeScript, снизу
небольшое Rust-ядро на Tauri 2. Между ними — команды и события.

## Где проходит граница

Webview рисует интерфейс и собирает ввод. Токены он не читает. По произвольным
путям на диске не ходит. Всё, что связано с файлами, процессами и секретами,
делает Rust. Фронтенд знает имена сборок, id аккаунтов и ключи задач, а не
содержимое токенов.

Отсюда и странность: в браузере `npm run dev` половина кнопок ничего не умеет.
Команд Tauri там просто нет. Для настоящей проверки нужен `npm run tauri dev`.

## Ядро

| Файл | Чем занят |
| --- | --- |
| `src-tauri/src/lib.rs` | окно, трей, `config.json`, каталоги данных и игры, запуск, команды, `epoch_api` |
| `src-tauri/src/auth.rs` | вход Epoch и Microsoft, сессии, профиль, плащи |
| `src-tauri/src/files.rs` | папки игры, кэш, диск, Java, логи, дедупликация |
| `src-tauri/src/secrets.rs` | токены и чувствительные строки |
| `src-tauri/src/oauth_window.rs` | отдельное окно OAuth в Windows |

`data_dir()` умеет три вещи. Берёт `EPOCH_DATA_DIR`, если он задан. Иначе на
Windows смотрит в `%APPDATA%\Epoch Launcher`. На других системах — в
`~/.epoch-launcher`. Каталог игры ищется похожим образом: `EPOCH_GAME_DIR`,
потом `config.json`, потом `data_dir/game`, потом `.minecraft`.

`epoch_api` проксирует запросы в `https://api.cheesestd.xyz/v2`: добавляет
токен Epoch из `secrets.json`, заголовки языка и рынка. Вход Epoch идёт через
`epoch_login_poll` и `https://auth.cheesestd.xyz`; токен остаётся в Rust и в
webview не попадает. Панель телеметрии — `https://k7.cheesestd.xyz`.

## Фронтенд

Экранов немного: `ClassicHome`, `Play`, `Skins`, `Login`. Остальное — модалки
и компоненты оболочки.

```
src/screens        экраны
src/components     общие компоненты
src/components/lobby     персонаж, фон, амбиент
src/components/character гардероб
src/modals         настройки, онбординг, аккаунты
src/state          zustand-хранилища
src/lib            логика, API, 3D, кэш, формат
src/i18n           ключи и таблицы en/uk
src/styles         тема, пиксельный язык, плотность
src/vendor/mine3d  локальная 3D-сцена
src/ipc            invoke и типы команд
```

Стили лежат слоями. `02-kit.css` задаёт базовые переменные и тёмную тему.
`epoch-theme.css` перекрашивает её в медь и латунь. `12-pixel.css` добавляет
срезанные углы. Дальше идут плотность, ширина, лайт-режим и отдельные файлы
экранов.

## Команды

`src/ipc/commands.ts` — тонкая обёртка над `invoke`. Команд много, но группы
понятные:

- версия и запуск: `app_version`, `core_version`, `frontend_ready`;
- аккаунты и сессии: `session_status`, `ms_*`, `epoch_logout`;
- сборки: `list_profiles`, `get_profile_groups`, `launch_profile`, `launch_game`;
- контент: `list_content`, `modpack_info`, `modpack_versions`;
- файлы: `files::*`, `cache_size`, `disk_usage`, `open_game_folder`;
- Java: `files::default_java`, `detect_java`, `download_java_runtime`;
- игра: `running_games`, `stop_game`, `cancel_launch`;
- интерфейс: `ui_prefs`, `set_ui_pref`, `set_ui_texts`;
- музыка, обновления, трей, окно.

В webview данные лежат в localStorage. Часть ключей стоит держать в голове:

| Ключ | Что внутри |
| --- | --- |
| `m-accounts` | список аккаунтов |
| `epoch.account.v1`, `epoch.account.v2` | активный аккаунт |
| `epoch-worn:<account>` | надетые вещи |
| `epoch-outfits:<account>` | сохранённые образы |
| `m-cosmetic-stars` | избранное |
| `m-anim-char`, `m-anim-bg` | анимации персонажа и фона |
| `m-ms-cape` | плащ Microsoft в лобби |
| `m-text-scale`, `m-density` | масштаб и плотность |
| `m-telemetry-queue`, `m-telemetry-off` | очередь телеметрии и отказ |

Плащи и эмоции из гардероба вырезаны. Старые записи с `CAPE` и `EMOTE`
отфильтровываются при чтении и перезаписываются.

## Косметика

Магазина здесь нет. Каталог и файлы лежат в `cosmetic-source/`, а Vite-плагин
из `scripts/dev-cosmetic-models.mjs` отдаёт их по `/cosmetics-local/`. При
сборке те же папки копируются в `dist/cosmetics-local/`. Путь можно
переопределить через `EPOCH_COSMETICS_DIR`.

`src/lib/wardrobeCatalog.ts` читает `catalog.json`. Дальше `Skins.tsx` строит
ленту, `SkinStage3D.tsx` собирает вещь на фигуре, `itemShot.ts` делает снимок
для карточки. Маски, частицы и emissive подключаются отдельными модулями.

Если папки с ресурсами нет, гардероб просто останется пустым. Ошибка не
валит лаунчер.

## Лобби

`LobbyKeeper.tsx` держит сцену в портале и не даёт ей пересоздаваться при
каждом переходе. `LobbyCharacter.tsx` ставит скин, слим-модель, надетые вещи,
маски, частицы и плащ аккаунта.

Эмоции берутся из `CURATED_EMOTES` в `src/lib/lobbyEmotes.ts`. Там 28 записей,
остальные эмоции лежат в каталоге и в лобби сами не играются. Для парных
эмоций есть `duoEmotes`, `duoScenes`, `duoStage`, `duoPreview` и `duoClips.json`.

Плащ Microsoft показывается только для аккаунта Microsoft и только если
включён `m-ms-cape`.

## Тексты

Русские строки в коде — источник ключей. `en.json` и `uk.json` содержат
переводы. `t(key, vars)` подставляет значения, `tx(raw)` переводит сообщения
ядра.

`scripts/i18n-extract.mjs` собирает все `t('...')` и русские строки Rust.
`src/i18n/coverage.test.ts` падает, если в публичной локали нет ключа. Так что
новый текст без перевода не проходит проверку.

## Тормоза и деградация

На слабых машинах включается `liteMode` или `gpuLite`. Тогда часть эффектов
отключается, а карточки гардероба остаются с плоскими превью.

`useIdle3d` и `glPool` следят за числом 3D-контекстов. `itemShot` рендерит
снимки по одному, с кэшем на 120 штук и таймаутом. Если снимок не успел,
карточка показывает обычную картинку.

`prefers-reduced-motion` выключает анимации персонажа и фона. Проверка стоит в
нескольких местах. Одного глобального флага для этого нет.

## Если что-то упало

`Guard` ловит ошибки отдельных React-блоков. `BootUpdate` и `earlyWindow`
показывают загрузку и обновление. `webviewHealth` и `crash` помогают поднять
webview, если он не ответил. Необратимые действия идут через `ConfirmModal`.

Ошибки API попадают в тосты через `apiError`. Молча глотать их не нужно: потом
невозможно понять, почему у человека ничего не произошло.

## Проверки

```powershell
npx tsc --noEmit
cargo check
cargo clippy
cargo fmt --check
npm test
```

Тесты лежат рядом с модулями и называются `*.test.ts`. `scripts/test.mjs`
запускает их через Bun. Если Bun не установлен, тесты не стартуют — это
ограничение окружения.

Сборка:

```powershell
npm run build:epoch
npm run build:release
```

## Что делать с новой функцией

Сначала решить, нужна ли команда ядра. Если нужна — добавить её в `lib.rs` или
`files.rs` и обёртку в `src/ipc/commands.ts`.

Состояние, которое переживает экран, лучше держать в zustand-сторе. Локальный
`useState` подходит для открытой модалки, но не для надетого скина.

Потом русские строки и переводы. И проверка на узком окне, в лайт-режиме и с
выключенными анимациями. В конце — `tsc`, тесты и сборка.
