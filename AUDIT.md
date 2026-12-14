# Аудит Epoch Launcher

Что реализовано, что заглушка, что отсутствует. Собрано по коду, ссылки
`файл:строка` рядом; спорные утверждения перепроверены руками (список в конце).
Ничего не запускалось на «чистой» машине, поэтому всё ниже — статический разбор
плюс живые проверки там, где они были возможны.

Метки: ✅ реализовано · 🟡 частично · ⛔ заглушка · ❌ нет в ядре

## 1. Карта

```mermaid
graph TD
    U[Пользователь] --> W["Webview: React 19 + TS"]
    W -->|"invoke: 341 команда"| C["Ядро Rust: 94 команды"]
    C -->|"emit: progress, log, window, exit"| W
    C --> FS["Диск: %APPDATA%, game/, java/"]
    C --> NET["Сеть: Mojang, NeoForge, CDN"]
    C --> GAME["Java + Minecraft"]
    W -->|"epoch_api (токен в ядре)"| API["api.cheesestd.xyz"]
    API --> DB[("MariaDB")]
    API --> CDN["cdn.cheesestd.xyz"]
    K7["k7.cheesestd.xyz: админка"] --> API
    AUTH["auth.cheesestd.xyz"] --> API
    SETUP["EpochLauncherSetup.exe"] --> CDN
```

| Слой | Файлов | Строк | Состояние |
| --- | --- | --- | --- |
| Фронтенд TS | 380 | 39 457 | широкий, много вызовов без ядра |
| Фронтенд TSX | 81 | 11 979 | экраны и компоненты готовы |
| Ядро Rust | 9 | 4 688 | 94 команды |
| Сервер TS | 13 | 2 504 | работает целиком |
| Админка k7 | 24 | ≈9 900 | 9 экранов, 4.6k CSS |
| Установщик Rust | 6 | 1 793 | работает |
| Скрипты mjs | 37 | 5 316 | 6 живых, остальное вручную |

```mermaid
pie showData title Строки кода
    "Фронтенд" : 51436
    "Скрипты" : 5316
    "Ядро" : 4688
    "Сервер" : 2504
    "Установщик" : 1793
```

Фронтенд в 11 раз больше ядра: интерфейс написан под полноценный лаунчер с
магазином, модами и хостингом, а нижний слой закрывает вход, установку и запуск.

## 2. Покрытие команд

```mermaid
pie showData title Команды Tauri
    "Совпадают с ядром (90)" : 90
    "Нет в ядре (251)" : 251
```

Статическая сверка `src/ipc/*.ts` с `generate_handler!` (`lib.rs:1748-1843`):

| Метрика | Значение |
| --- | --- |
| Уникальных целей `invoke` во фронте | 341 |
| Зарегистрировано в ядре | 94 |
| Пересечение | 90 |
| Нет в ядре | **251** |
| Пустых `catch {}` во фронте | 77 |
| Событий из `ipc/events.ts`, которые никто не слушает | 10 из 24 |

Что происходит при отсутствии команды (`commands.ts:209-219`):

1. `stubAnswer()` (`lib/stubBackend.ts:9-70`) — 40 команд возвращают **фейковый
   ответ** вместо ошибки, причём в том числе в релизе;
2. `reportCoreFailure()` (`lib/crash.ts:230`) — отправляется только в
   телеметрию;
3. вызывающий код решает сам: чаще всего `catch {}` — игрок не видит ничего.

## 3. Ядро: реализовано (что делает каждая команда)

| Команда | Что делает |
| --- | --- |
| `app_version` | версия приложения из `Cargo.toml` |
| `core_version` | версия ядра (сейчас совпадает с приложением) |
| `page_boot_note` | пишет заметку о загрузке webview в `logs/boot.log` |
| `session_status` | по списку аккаунтов отвечает, есть ли сохранённый токен |
| `ui_prefs` | читает сохранённые настройки интерфейса |
| `set_ui_pref` | сохраняет одну настройку интерфейса |
| `list_profiles` | список сборок: наша сборка + установленные версии |
| `device_specs` | ОС, архитектура, число ядер (CPU и RAM пустые) |
| `api_reachability` | проверяет доступность `services.minecraft` |
| `open_url` | открывает http(s) в браузере, иное отклоняет |
| `game_dir` | путь к папке игры |
| `files::set_game_dir` | меняет папку игры, по флагу переносит данные |
| `files::pick_game_dir` | диалог выбора папки игры |
| `open_game_folder` | открывает папку игры в проводнике |
| `files::cache_size` | размер кэша лаунчера |
| `files::clear_cache` | очищает кэш и возвращает освобождённое |
| `files::disk_usage` | считает занятое место по сборкам (в фоне) |
| `files::clean_old_logs` | удаляет старые логи игры |
| `files::dedupe_scan` | ищет одинаковые файлы между сборками |
| `files::dedupe_run` | схлопывает дубли в общее хранилище |
| `files::dedupe_gc` | чистит хранилище дублей от лишнего |
| `files::backups_root_dir` | папка для бэкапов миров |
| `files::pick_backups_root` | диалог выбора папки бэкапов |
| `files::reset_backups_root` | сбрасывает папку бэкапов на стандартную |
| `files::open_profile_folder` | открывает папку конкретной сборки |
| `files::default_java` | какая Java выбрана по умолчанию |
| `files::detect_java` | ищет Java в системе (PATH, JAVA_HOME, реестр) |
| `files::java_majors` | список поддерживаемых мажорных версий |
| `files::list_java_runtimes` | скачанные лаунчером рантаймы |
| `files::set_default_java` | выбирает Java вручную или сбрасывает |
| `files::pick_java_path` | диалог выбора `java.exe` |
| `files::test_java` | запускает `java -version` и возвращает строку |
| `files::download_java_runtime` | качает JRE нужного мажора с Adoptium |
| `files::remove_java_runtime` | удаляет скачанный рантайм |
| `epoch_login_poll` | опрашивает device-code и выдаёт сессию Epoch |
| `epoch_logout` | удаляет Epoch-токен из хранилища |
| `epoch_api` | прокси в `api/v2`: добавляет токен, `X-Lang`, `X-Market`, `X-Tz` |
| `ms_device_start` | начинает вход Microsoft (окно или device-code) |
| `ms_device_poll` | опрашивает device-code Microsoft |
| `ms_session_commit` | привязывает полученную сессию к аккаунту |
| `ms_session_refresh` | обновляет токен Microsoft |
| `ms_session_validate` | проверяет, что токен ещё жив |
| `ms_session_forget` | забывает сессию Microsoft |
| `ms_profile` | профиль Microsoft: ник, UUID, скин, плащ |
| `cosmetics_asset` | скачивает и расшифровывает ассет косметики |
| `cosmetics_store_token` | сохраняет токен косметики в секреты |
| `cosmetics_clear_token` | удаляет токен косметики |
| `running_games` | какие сборки сейчас запущены |
| `raise_running` | поднимает окно запущенной игры |
| `stop_game` | останавливает игру (или все игры) |
| `head_avatar` | ссылка на аватарку по нику (mc-heads) |
| `open_music_folder` | открывает папку музыки лаунчера |
| `tray_available` | есть ли системный трей |
| `hide_to_tray` | сворачивает окно в трей |
| `show_from_tray` | показывает окно из трея |
| `main_window_visible` | видно ли главное окно |
| `unload_main_window` | выгружает webview для экономии памяти |
| `launch_profile` | ставит и запускает сборку (managed-путь) |
| `launch_game` | запускает конкретную установленную версию |
| `quick_play` | быстрый вход в мир или на сервер |
| `pack_info` | версия, число файлов и папка нашей сборки |

## 4. Ядро: заглушки (что должна делать и что отдаёт)

| Команда | Должна делать | Сейчас |
| --- | --- | --- |
| `frontend_ready` | сообщать ядру, что webview ожил | всегда `{emergency:false}` |
| `get_profile_groups` | группы сборок для сайдбара | `{}` |
| `protected_builds` | сборки, которые нельзя удалить | `[]` |
| `list_content` | моды/ресурспаки/шейдеры сборки | `[]` |
| `get_play_stats` | агрегат: часы, сессии, серверы, последняя игра | нули |
| `get_playtime` | наигранное время по сборке | `0` |
| `load_profile_settings` | RAM, JVM-аргументы, окно, CDS сборки | фиксированные 4096 МБ |
| `fps_boost_state` | включён ли FPS-буст и какие моды поставлены | «выключено» |
| `active_installs` | идущие установки и их прогресс | `[]` |
| `autostart_state` | включён ли автозапуск лаунчера | `false` (а `autostart_set` нет) |
| `disk_kind` | SSD или HDD для оценки скорости | всегда `"ssd"` |
| `take_webview_failure` | отдать запись о падении webview | `None` |
| `read_crashes` | список крашей лаунчера | `[]` |
| `clear_crashes` | очистить журнал крашей | null, ничего не делает |
| `remember_install_id` | сохранить id установки для телеметрии | null |
| `minecraft_news` | новости Minecraft с сайта | `[]` |
| `modpack_info` | инфо о модпаке профиля (слаг, версия) | `None` |
| `modpack_versions` | версии модпака из каталога | `[]` |
| `list_backups` | бэкапы миров сборки | `[]` |
| `count_screenshots` | число скриншотов сборки | `0` |
| `mc_textures` | скин и плащ по нику | пустой профиль |
| `ui_text_keys` | ключи кастомных текстов интерфейса | `[]` |
| `set_ui_texts` | записать кастомные тексты | `0`, не пишет |
| `set_webview_low_memory` | включить режим экономии памяти | no-op |
| `remember_beat` | отправить presence через ядро | no-op |
| `set_game_telemetry` | включить/выключить телеметрию игры | no-op |
| `music_tracks` | список треков лаунчера | `[]` |
| `music_add` | импортировать треки | `{added:0}` |
| `music_remove` | удалить трек | no-op |
| `cancel_launch` | прервать идущую установку/запуск | `Ok(())`, ничего не прерывает |
| `set_tray_last_build` | запомнить сборку для трея | no-op |
| `set_restore_on_exit` | возвращать окно после выхода из игры | no-op |
| `warm_launch` | прогреть запуск заранее | «skipped» |

## 5. Реестр отсутствующих команд (251)

Описание — что команда должна делать по сигнатуре фронтенда и месту вызова.

### Сборки и профили

| Команда | Что делает |
| --- | --- |
| `create_profile` | создаёт сборку: имя, версия, лоадер |
| `delete_profile` | удаляет сборку со всем содержимым |
| `rename_profile` | переименовывает папку и запись сборки |
| `duplicate_profile` | копирует сборку целиком |
| `set_profile_loader` | меняет лоадер и его версию |
| `set_profile_ram` | задаёт объём памяти сборке |
| `set_profile_cds` | включает CDS-архив для быстрого старта JVM |
| `set_profile_gpu` | выбирает GPU (дискретная/встроенная) для сборки |
| `set_profile_java_major` | фиксирует мажор Java для сборки |
| `set_profile_java_vendor` | выбирает вендора JDK |
| `set_profile_icon` | ставит иконку сборки |
| `set_profile_group` | кладёт сборку в группу |
| `save_profile_settings` | сохраняет JVM-аргументы, размер окна, путь Java |
| `apply_milli_options` | записывает рекомендованные `options.txt` |
| `tune_profile` | авто-подбор памяти и GC под машину |
| `set_auto_tune` | включает авто-тюнинг для сборки |
| `set_auto_tune_global` | включает авто-тюнинг по умолчанию |
| `auto_tune_global` | запускает авто-тюнинг для всех сборок |
| `repair_profile` | чинит сборку: недостающие библиотеки, битые файлы |
| `migrate_plan` | план перехода сборки на другую версию/лоадер |
| `migrate_profile` | выполняет этот переход |
| `list_build_templates` | список шаблонов сборок |
| `save_build_template` | сохраняет текущую сборку как шаблон |
| `apply_build_template` | создаёт сборку из шаблона |
| `delete_build_template` | удаляет шаблон |
| `list_build_files` | файлы внутри сборки для просмотра |
| `reveal_build_file` | открывает файл в проводнике |
| `delete_build_file` | удаляет файл из сборки |
| `create_build_shortcut` | ярлык на рабочем столе: сборка/мир/сервер |
| `shortcut_trusted` | проверяет, что ярлык ведёт в известную сборку |
| `import_instance` | импортирует сборку из другой папки |
| `import_pack_file` | импортирует `.mrpack`/архив CurseForge |
| `import_dropped_pack` | импорт файла, перетащенного в окно |
| `import_extras` | подтягивает дополнительные папки при импорте |
| `import_packwiz` | импортирует packwiz-пак |
| `scan_imports` | ищет установки других лаунчеров |
| `pick_import_dir` | диалог выбора папки для импорта |
| `export_pack` | экспорт сборки в архив |
| `export_mrpack` | экспорт сборки в `.mrpack` |
| `tlauncher_nick` | достаёт ник из TLauncher |
| `plan_moves` | план переноса сборок на другой диск |
| `move_instance` | переносит сборку |
| `move_blockers` | показывает, что мешает переносу |
| `close_move_sources` | закрывает исходные папки после переноса |
| `pick_profile_cover` | выбор обложки сборки (диалог) |
| `pick_cover_image` | выбор картинки обложки |
| `clear_profile_cover` | сбрасывает обложку |
| `set_pack_visibility` | видимость сборки в общем доступе |

### Контент: моды, ресурспаки, шейдеры

| Команда | Что делает |
| --- | --- |
| `scan_content` | сканирует папку контента и распознаёт файлы |
| `scan_content_local` | распознаёт локальные файлы без каталога |
| `add_local_file` | добавляет локальный файл в сборку |
| `pick_content_files` | диалог выбора файлов контента |
| `scan_picked_files` | проверяет выбранные файлы перед установкой |
| `install_content` | ставит контент: мод, ресурспак, шейдер, датапак |
| `install_mod` | ставит конкретный мод по проекту и версии |
| `toggle_content` | включает/выключает файл (`.disabled`) |
| `delete_content` | удаляет файл контента |
| `update_content` | обновляет один файл до новой версии |
| `update_all` | обновляет весь контент сборки |
| `content_versions` | список доступных версий файла |
| `set_content_version` | фиксирует версию файла |
| `content_tags` | теги/категории файла |
| `set_content_tags` | сохраняет теги |
| `set_content_locked` | запрещает обновление/удаление файла |
| `check_updates` | проверяет обновления контента по каталогам |
| `dep_plan` | план зависимостей: что подтянется, что конфликтует |
| `install_dep_items` | ставит выбранные зависимости |
| `audit_deps` | проверяет зависимости уже собранной сборки |
| `mod_dependents` | кто зависит от этого мода |
| `restore_removed_deps` | возвращает случайно удалённые зависимости |
| `disable_mods_named` | выключает моды по именам (после краша) |
| `keep_mods_off` | не включает выключенные моды обратно |
| `quarantine_mods` | отправляет подозрительные моды в карантин |
| `quarantine_packs` | то же для ресурспаков |
| `dismiss_embedded_jars` | скрывает предупреждение о jar-в-jar |
| `scan_mod_safety` | проверяет мод на опасные классы |
| `scan_pack_safety` | проверяет пак на опасные пути |
| `list_versions` | список версий Minecraft |
| `list_versions_typed` | то же с типами (release/snapshot) |
| `list_loader_versions` | версии лоадера для конкретной версии MC |
| `install_version` | ставит версию Minecraft |
| `install_catalog_file` | ставит файл из каталога по прямой ссылке |

### Каталоги и модпаки

| Команда | Что делает |
| --- | --- |
| `cf_search` | поиск по CurseForge |
| `cf_project` | карточка проекта CurseForge |
| `cf_files` | файлы проекта под версию игры |
| `cf_install` | установка файла CurseForge |
| `cf_install_modpack` | установка модпака CurseForge |
| `cf_install_world` | установка мира CurseForge |
| `catalog_install` | установка из нашего каталога |
| `catalog_install_plan` | предпросмотр установки из каталога |
| `catalog_pack_contents` | содержимое пака из каталога |
| `install_catalog_pack` | ставит пак из каталога |
| `update_catalog_pack` | обновляет пак из каталога |
| `sync_catalog_pack` | сверяет сборку с каталогом |
| `modpack_contents` | файлы модпака по версии |
| `install_modpack` | ставит модпак по слагу |
| `install_modpack_version` | ставит конкретную версию модпака |
| `update_modpack` | обновляет модпак до версии |
| `ftb_search` | поиск по FTB |
| `ftb_install` | установка FTB-пака |
| `ftb_check_update` | проверка обновления FTB-пака |
| `ftb_update` | обновление FTB-пака |
| `pack_auto_update` | включено ли автообновление пака |
| `set_pack_auto_update` | переключает автообновление |
| `pack_preview` | предпросмотр пака |
| `pack_review_candidate` | пак на модерации: кандидат |
| `pack_review_queue` | очередь модерации паков |
| `install_pack_candidate` | ставит пак из очереди |
| `pack_buy_url` | ссылка на покупку пака |
| `redeem_pack_key` | активация ключа пака |
| `shared_pack_sync` | синхронизация общей сборки |
| `share_profile` | публикует сборку по короткому коду |
| `unshare_profile` | снимает публикацию |
| `install_shared_pack` | ставит сборку по коду |
| `common_share_state` | состояние общего доступа сборки |
| `set_common_share` | настраивает общий доступ |
| `set_game_invite` | приглашение в игру по коду |
| `claim_game_invites` | забирает входящие приглашения |
| `packwiz_check` | проверяет packwiz-пак |
| `packwiz_update` | обновляет packwiz-пак |

### Миры и датапаки

| Команда | Что делает |
| --- | --- |
| `list_worlds` | список миров с карточками из `level.dat` |
| `delete_world` | удаляет мир |
| `backup_world` | архивирует мир в zip |
| `list_world_installs` | в каких сборках установлен мир |
| `world_datapacks` | датапаки мира |
| `set_world_datapack` | включает/выключает датапак |
| `delete_world_datapack` | удаляет датапак мира |
| `add_datapack_to_world` | добавляет датапак в мир |

### Скриншоты и картинки

| Команда | Что делает |
| --- | --- |
| `list_screenshots` | галерея скриншотов сборки |
| `screenshot_gallery` | полная галерея с датами и размерами |
| `delete_screenshot` | удаляет снимок |
| `save_screenshot_as` | сохраняет снимок через диалог |
| `crop_screenshot` | обрезает снимок |
| `set_screenshot_note` | подпись к снимку |
| `open_screenshots` | открывает папку скриншотов |
| `share_screenshot` | загружает снимок по ссылке |
| `copy_picture` | копирует картинку в буфер |
| `save_picture_as` | сохраняет картинку |
| `export_png` | экспортирует PNG (скины, иконки) |

### Скины и внешний вид

| Команда | Что делает |
| --- | --- |
| `list_textures` | локальная библиотека скинов |
| `save_texture` | сохраняет скин в библиотеку |
| `delete_texture` | удаляет скин |
| `set_texture_slim` | переключает модель (классик/слим) |
| `pick_texture` | диалог выбора файла скина |
| `fetch_texture` | скачивает скин по ссылке |
| `set_local_skin` | применяет локальный скин |
| `skin_diagnose` | диагностика: почему скин не виден |
| `skin_mod_state` | установлен ли мод скинов |
| `set_skin_mod` | ставит/убирает мод скинов (CSL) |
| `ms_upload_skin` | загружает скин в аккаунт Microsoft |
| `ms_set_cape` | меняет плащ Microsoft |
| `ms_reset_skin` | сбрасывает скин на стандартный |

### Графика, память, производительность

| Команда | Что делает |
| --- | --- |
| `ram_check` | сколько памяти нужно сборке и сколько свободно |
| `seed_video_options` | готовит `options.txt` под железо |
| `set_fps_boost` | включает FPS-буст: моды, флаги, видео |
| `shaders_state` | включены ли шейдеры |
| `set_shaders` | включает/выключает шейдеры |
| `gfx_preset_state` | какой графический пресет выбран |
| `apply_gfx_preset` | применяет пресет (видео, батарея, авто) |
| `revert_gfx_preset` | откатывает пресет |
| `gfx_unchosen_builds` | сборки без выбранного пресета |
| `choose_gfx_preset` | выбирает пресет для сборки |
| `gpu_driver_issue` | проверяет известные проблемы драйвера |
| `gpu_switch_supported` | умеет ли система переключать GPU |
| `horizon_state` | состояние запасного запуска Java |
| `horizon_state_for` | то же для сборки |
| `horizon_java_once` | разовый запуск через запасную Java |
| `horizon_mods_state` | состояние модов запасного запуска |
| `horizon_mod_install` | ставит мод запасного запуска |
| `horizon_mod_remove` | убирает его |
| `set_horizon` | включает/выключает запасной запуск |

### Логи и диагностика

| Команда | Что делает |
| --- | --- |
| `list_logs` | список логов сборки |
| `read_log` | читает лог |
| `share_log` | отправляет лог по ссылке |
| `game_log_snapshot` | снимок текущего лога игры |
| `game_notice` | уведомление из игры (краш, предупреждение) |
| `apply_crash_fix` | выполняет одно действие по крашу |
| `breaking_stages` | этапы, на которых ломается запуск |
| `bisect_start` | начинает бисекцию модов |
| `bisect_status` | статус бисекции |
| `bisect_answer` | ответ «падает/не падает» |
| `bisect_finish` | завершает и находит виновника |
| `bisect_verify` | проверяет найденный мод |
| `free_disk_space` | сколько свободно на диске |
| `open_antivirus_settings` | открывает настройки антивируса |

### Хостинг и серверы

| Команда | Что делает |
| --- | --- |
| `host_console_start` | запускает консоль сервера |
| `host_console_stop` | останавливает консоль |
| `host_download` | скачивает файл с сервера |
| `host_upload` | загружает файл на сервер |
| `hosting_send_build` | отправляет сборку на сервер |
| `install_server_pack_file` | ставит пак на сервер |
| `install_server_mod_file` | ставит мод на сервер |
| `ping_server` | пинг сервера по протоколу Minecraft |
| `label_server` | сохраняет имя сервера |
| `pin_server_dat` | добавляет сервер в `servers.dat` |
| `unpin_server_dat` | убирает сервер из `servers.dat` |

### Bedrock

| Команда | Что делает |
| --- | --- |
| `bedrock_state` | состояние установки Bedrock |
| `bedrock_install` | ставит Bedrock |
| `bedrock_launch` | запускает Bedrock |
| `bedrock_join` | подключает к серверу по адресу |
| `bedrock_ownership` | проверяет владение аккаунтом |

### Оверлей и PvP

| Команда | Что делает |
| --- | --- |
| `overlay_open` | открывает игровой оверлей |
| `overlay_hide` | скрывает оверлей |
| `overlay_state` | состояние оверлея |
| `overlay_ready` | сообщает, что оверлей готов |
| `overlay_notify` | уведомление в оверлее |
| `overlay_toast` | тост в оверлее |
| `overlay_cleared` | сбрасывает оверлей |
| `overlay_hit_areas` | области клика |
| `overlay_set_enabled` | включает/выключает оверлей |
| `overlay_set_toasts` | включает тосты |
| `overlay_set_card_ms` | время показа карточки |
| `pvp_hud_default` | HUD PvP по умолчанию |
| `set_pvp_hud_default` | задаёт HUD по умолчанию |
| `realtime_relay` | запрос через realtime-канал |
| `realtime_relay_state` | состояние канала |
| `realtime_beat` | presence через сокет |

### Обновления лаунчера

| Команда | Что делает |
| --- | --- |
| `update_staged` | готов ли скачанный установщик |
| `update_delta_stage` | применяет дельту обновления |
| `update_fallback_check` | проверка через свой канал (без плагина) |
| `update_fallback_stage` | скачивание через свой канал |
| `update_fallback_run` | запуск установщика из своего канала |
| `update_stable_return_stage` | возврат на стабильную версию |
| `show_after_update` | показать окно после обновления |
| `update_notes` | заметки к выпуску |
| `is_flatpak` | запущен ли под Flatpak |
| `take_cli_action` | действие из командной строки/ярлыка |
| `take_window_resume` | восстановление состояния окна |

### Прочее

| Команда | Что делает |
| --- | --- |
| `discord_presence` | выставляет Rich Presence |
| `discord_status` | состояние подключения к Discord |
| `discord_reconnect` | переподключается |
| `discord_clear` | сбрасывает статус |
| `download_mc_music` | качает музыку Minecraft |
| `ui_sounds` | список звуков интерфейса |
| `download_ui_sounds` | качает звуки интерфейса |
| `pick_wallpaper` | выбор обоев |
| `publish_wallpaper` | публикует обои |
| `save_library_wallpaper` | сохраняет обои в библиотеку |
| `launch_hooks` | предзапусковые хуки сборки |
| `set_launch_hooks` | задаёт хуки |
| `autostart_set` | включает/выключает автозапуск лаунчера |
| `cancel_install` | отменяет установку |
| `pause_install` | ставит установку на паузу |
| `epoch_upload_raw` | загрузка байтов в api от имени аккаунта |
| `epoch_mod_state` | состояние нашего мода |
| `epoch_mod_install` | ставит наш мод |
| `epoch_mod_enabled` | включён ли наш мод |
| `set_epoch_mod_enabled` | включает/выключает |
| `lift_epoch_mod_quarantine` | снимает карантин с нашего мода |
| `linux_tools_state` | состояние linux-инструментов |
| `set_linux_tools` | включает их |

## 6. Запуск игры

```mermaid
sequenceDiagram
    participant UI as Webview
    participant Core as Ядро
    participant M as Mojang
    participant CDN as CDN
    participant J as Java

    UI->>Core: launch_profile / quick_play
    Core->>Core: install::ensure
    Core->>Core: Java 21 есть?
    alt нет
        Core->>M: Adoptium JRE 21
    end
    Core->>M: version_manifest_v2 → 1.21.1
    Core->>M: client.jar, библиотеки, ассеты (sha1)
    Core->>M: NeoForge installer --installClient
    Core->>CDN: latest.json → manifest.json
    Core->>CDN: только отличия (sha256, Range)
    Core->>J: java -cp … --gameDir packs/continuum2
    J-->>Core: stdout / stderr
    Core-->>UI: launch-progress, game-log, game-window, game-exit
```

Проверено живым запуском: 338 модов, меню загрузилось, 2863 файла пака сошлись
по sha256. Детали и грабли — `PACKS.md`.

На фронте путь такой (`lib/launch.ts`): защита от второй копии → проверка места
(`free_disk_space` ❌, поэтому проверка всегда «ок») → карточка прогресса →
`prepareLaunch` (RAM-совет и auth параллельно) → `launchProfile`/`quickPlay` →
на успех `awaitGameWindow`, через 3 с сверка `running_games`, через 90 с
принудительное закрытие карточки. На ошибку — `launchFix`, но все четыре его
команды отсутствуют, поэтому «исправить и перезапустить» не срабатывает.

## 7. Фронтенд

### Экраны и модалки

| Что | Файл | Статус |
| --- | --- | --- |
| `Play` (лобби) | `screens/Play.tsx:62` | ✅ |
| `ClassicHome` | `screens/ClassicHome.tsx:23` | ✅ (layout=classic) |
| `Skins` | `screens/Skins.tsx:137` | ✅, но «мои скины» пустые |
| `Settings` | `modals/Settings.tsx:138` | ✅ |
| `Login`, `AccountAdd`, `Confirm`, `Wallpaper`, `Lightbox` | `hosts.tsx` | ✅ |
| `Onboarding` | `modals/Onboarding.tsx:409` | ⛔ недостижим (см. ниже) |
| `MoveBuildsModal` | `modals/MoveBuilds.tsx:233` | мёртвая обёртка |

**10 модалок-призраков.** `ui.ts:11-23` и `escClose.ts:4-16` знают id, но
компонентов нет: `nbModal` (новая сборка), `bsModal` (настройки сборки),
`impModal` (импорт), `mvModal`, `pjModal`, `setModal`, `shotOverlay`,
`mpOverlay`, `mgModal`, `wnModal`, `smModal`. Клик по «Новая сборка»
(`ClassicHome.tsx:192`), по карточке сборки и её пунктам меню
(`BuildCard.tsx:39-147`) открывает состояние и **ничего не рисует**.

### Домены команд

| Домен | Что зовёт фронт | В ядре |
| --- | --- | --- |
| Сборки | `create_profile`, `delete_profile`, `duplicate_profile`, `set_profile_*`, `import_*`, `plan_moves` | ❌ |
| Контент | `install_content`, `install_mod`, `toggle_content`, `update_content`, `check_updates`, `update_all` | ❌ |
| Модпаки | `cf_*`, `catalog_*`, `ftb_*`, `modpack_*` | ❌ |
| Миры и бэкапы | `list_worlds`, `delete_world`, `backup_world`, datapacks | ❌ (ни одна не вызывается из UI) |
| Хостинг | `host_*`, `install_server_*`, `set_game_invite` | ❌ |
| Скины | `list_textures`, `save_texture`, `set_local_skin`, `ms_upload_skin` | ❌ |
| Обновления | `update_fallback_*`, `update_staged`, `update_delta_stage` | ❌ |
| Графика/RAM | `ram_check`, `gfx_preset_*`, `set_fps_boost`, `set_profile_ram` | ❌ (кроме `fps_boost_state`) |
| Файлы/логи | `list_logs`, `read_log`, `share_log`, `export_pack`, `list_build_files` | ❌ |
| Запуск | `launch_*`, `quick_play`, `running_games`, `stop_game` | ✅ |
| Java | `detect_java`, `default_java`, `list_java_runtimes`, `download_java_runtime` | ✅ |
| Окно | `hide_to_tray`, `show_from_tray`, `unload_main_window` | ✅ (кроме `take_window_resume`) |

### Заглушки и «тихие» места

| Что | Файл | Суть |
| --- | --- | --- |
| Фейковые ответы ядра | `lib/stubBackend.ts:9-70` | 40 команд отдают демо-данные, **и в релизе** |
| Демо-аккаунт и выключенный онбординг | `lib/stubMode.ts:1-15` | безусловно ставит `m-onb-done=1`; онбординг с единственным переключателем телеметрии не показывается никогда |
| Фейковый прогресс запуска | `lib/launch.ts:794-816` | случайный процент и «Игра запущена» без игры |
| Ссылки со словом «epoch» | `lib/api.ts:219-223` | `openExt` молча не открывает любой URL, где есть «epoch» |
| Графика выключена флагом | `lib/graphicsRelease.ts:1` | `GRAPHICS_PRESETS_PUBLIC=false` |
| Лобби жёстко на первой сборке | `screens/Play.tsx:140` | выбрать другую нельзя, ветка `version` мертва |
| `packUpdate = null` | `screens/Play.tsx:146` | баннер обновления сборки мёртв |
| Очередь установок | `state/installs.ts:144-270` | `runInstall`/`initInstalls` никто не вызывает |
| Офлайн-вход | `lib/offlineEntry.ts:125` | хук `useOfflineEntry` не используется |
| «Починить» | `lib/cli.ts:38` | только из CLI, а `take_cli_action` в ядре нет |
| Тесты на несуществующее | `graphicsRelease.test.ts:9`, `telemetryWording.test.ts:5` | ссылаются на `engine/…` и раздел настроек, которых нет |

### Телеметрия на фронте

| Что | Факт |
| --- | --- |
| `initTelemetry` | **не вызывается нигде**, кроме тестов (`telemetry.ts:616`) → нет `app_start`/`app_exit`, нет флаша по таймеру, нет `beforeunload` |
| Очередь | `m-telemetry-queue`, максимум 200, батч 100 |
| Флаш | только при 200 событиях, при входе и при сворачивании в трей |
| Скраб | пути `C:\Users\<x>`, `/home/<x>`, `~` → `<user>`; имя сборки хэшируется |
| Согласие | единственный переключатель — в онбординге, а он отключён |
| В настройках | раздела приватности нет |

## 8. Телеметрия и админка

```mermaid
flowchart LR
    A["Событие в UI"] --> B["Очередь m-telemetry-queue"]
    B --> C{"m-telemetry-off?"}
    C -->|да| X["не уходит"]
    C -->|нет| D["скраб"]
    D --> E["POST /v2/launcher/telemetry<br/>≤200 событий, ≤2 МБ"]
    E --> F[("devices, events,<br/>heartbeats, error_groups")]
    F --> G["GET /v2/admin/telemetry/dashboard"]
    G --> K7["k7: Overview, Errors, Events,<br/>Devices, Funnels, Performance,<br/>Versions, Cosmetics"]
```

| Слой | Состояние |
| --- | --- |
| Приём | ✅ три маршрута, без авторизации и rate limit |
| Хранение | ✅ 4 таблицы, индексы есть |
| Retention | ⛔ нет: `events`/`heartbeats`/`error_groups` не чистятся, партиций нет |
| Панель | ✅ 9 экранов, ~20 агрегатов + N+1 по ошибкам, без кэша |
| Метрики | crash-free, версии с p95, ОС, GPU, RAM, воронки, медленные экраны, jank, FPS, топ ошибок |
| Нет | DAU/WAU/MAU, retention, когорты, длины сессий, география, выручка |
| Врёт | `live.latency` = 0, `jankSeries` константа, `funnels[].median` = «—», «исправлено» всегда 0 |

Дыры: `POST /launcher/telemetry/forget` без токена стирает чужие записи;
`equipped` без токена отдаёт гардероб по любым id; `game_crash` без кода кладёт
`message` (255) в `VARCHAR(160)` → батч падает целиком.

## 9. Сервер

| Группа | Маршруты | Авторизация |
| --- | --- | --- |
| Вход Epoch | `/v2/auth/launcher/*` | init/poll — нет |
| Аккаунт | `/auth/login`, `/auth/register`, `/auth/me`, `/users/me` | логин/регистрация — нет |
| Телеметрия | `/launcher/telemetry`, `/heartbeat`, `/forget` | **нет** |
| Прокси | `/launcher/dl?url=` | нет, allowlist 4 хоста |
| Косметика | `/cosmetics/*` | смешанно, `equipped` — без токена |
| Админка | `/admin/telemetry/dashboard`, `/cdn/upload`, `/packs` | admin |
| Открыто | `/admin/telemetry/health` | **нет** |
| Заглушки | `/rubies/rules`, `/friends*`, `/newbie`, `/daily/status`, `/search`, catch-all | нет |

Сессии: токен = 32 байта, в БД HMAC(`APP_SECRET`), user 30 дней, admin 7 дней.
Пароли — bcryptjs (cost 10, синхронно). `user_code` для подтверждения входа —
на `Math.random`. Rate limit, lockout и 2FA отсутствуют. `server/` целиком в
`.gitignore` — истории и код-ревью нет.

## 10. CDN

```mermaid
flowchart LR
    Z["Архив .rar/.zip"] --> P["/packs-admin"]
    P --> U["POST /v2/admin/packs"]
    U --> T[".incoming + unrar/7z"]
    T --> H["sha256 по файлам"]
    H --> M["manifest.json"]
    M --> L["latest.json — последним"]
    L --> A["Apache /var/www/cdn"]
    A --> C["Клиент: докачка отличий"]
    L --> K["Остаются 3 версии"]
```

| Параметр | Значение |
| --- | --- |
| Корень | `/var/www/cdn`, база `https://cdn.cheesestd.xyz` |
| Загрузка файлов | `/v2/admin/cdn/upload`, 256 МБ, `file.toBuffer()` в память |
| Сборки | `/v2/admin/packs`, до 4 ГиБ, 3 версии, без проверки путей в архиве |
| Кэш | версии и `manifest.json` — `immutable` на год, `latest.json` — 30 с |
| Сжатие | gzip для JSON: 514 КБ → 142 КБ |
| Range | 206, докачка работает |

Расхождения: в репозитории `deploy/api-ssl.conf` всё ещё `ProxyTimeout 130`,
на сервере 2400; конфиг `/packs` (кэш, gzip) добавлен только на сервере.

## 11. Обновления

```mermaid
flowchart LR
    A["updater.pollUpdate"] --> B["tauri-plugin-updater"]
    B --> C["cdn/launcher/latest.json"]
    C --> D{"minisign"}
    D -->|нет| X["отказ"]
    D -->|да| E["скачивание setup.exe"]
    E --> F["installer: проверка подписи снова"]
    F --> G["NSIS: staging + MoveFileEx"]
```

Работает только плагинный канал. Шесть команд ядрового канала
(`update_fallback_check/stage/run`, `update_staged`, `update_delta_stage`,
`update_stable_return_stage`) отсутствуют → нет дельты, нет запасного
установщика, нет возврата на стабильную ветку.

`server/cdn/launcher/latest.json` — заглушка: версия `0.3.4` и пустые
`platforms`, при версии приложения `0.5.1`. То есть обновление по этому файлу
сейчас не сработает вообще.

## 12. Установщик и сборка

```mermaid
flowchart TD
    A["EpochLauncherSetup.exe"] --> B["один экземпляр + чистка мусора"]
    B --> C["manifest: cdn, затем GitHub"]
    C --> D["allowlist: https, cdn/launcher,<br/>github.com/cheesestd/launcher"]
    D --> E["скачивание: 4 части, 3 попытки"]
    E --> F{"minisign 29350D5FEA85B977"}
    F -->|нет| X["файл удалить, пробовать зеркало"]
    F -->|да| G["payload /S /R (NSIS)"]
    G --> H["staging + MoveFileExW, ярлыки"]
```

| Модуль | Роль |
| --- | --- |
| `main.rs` | режимы, mutex, паника → окно ошибки |
| `manifest.rs` | allowlist хостов и путей, версия канала, платформы |
| `install.rs` | манифест, скачивание (Range/поток), minisign, запуск |
| `place.rs` | unix: AppImage/`.app`, `.desktop`, схема `epoch://` |
| `ui.rs` / `console.rs` | окно прогресса / текстовый режим |

Ограничения: манифест ≤64 КБ, установщик ≤1 ГБ, 5 редиректов (каждый снова
проверяется), 3 попытки, 4 части от 4 МБ, мусор старше часа удаляется.

Чего нет: **sha256 в установщике нет** (только minisign), CI отсутствует
(каталога `.github` в проекте нет), Unix-uninstall не реализован.

Ключи расходятся: в конфигах вшит `29350D5FEA85B977`, а локальная пара в
`.tauri/` — `8F63BF18B4CDF688`. Приватного ключа от вшитого нет, значит релиз с
валидной подписью сейчас не собрать. Рядом с ключом лежит `key-password.txt`.

### Скрипты

| Живые | 6: `build.mjs`, два гейта, три плагина Vite |
| Вручную/по тестам | `i18n-extract.mjs`, `pack-manifest.mjs`, `pack-fetch.sh`, `pack-verify.sh`, `attach-manifest.mjs`, `sign-windows.ps1`, `delta-release.mjs`, `verify-downloads.mjs` |
| Не вызывается ниоткуда | `macos-bundle.mjs`, `edges-sign.mjs`, арт-скрипты |

`npm run build:fast` ссылается на профиль `fast`, которого нет в
`src-tauri/Cargo.toml`; гейты запускаются только из `build:web`, а Tauri
собирает через `build:epoch` — то есть релиз их не проходит.

### Гейты

| Метрика | Лимит |
| --- | --- |
| `index-*.js` | 352 700 Б (цель 300 000) |
| стартовый JS | 857 000 Б |
| стартовый JS gzip | 328 400 Б |
| стартовый CSS | 411 500 Б |

Плюс запрет на чанки `three`, `mine3d`, `lamejs`, `LobbyCharacter` и экраны в
стартовом наборе; запрет `(?<=`, `(?<!`, `??=`, `||=`, `&&=`, `inset:` для
WebKit Safari 13; обязательный маркер `frontend_ready`.

## 13. Итог: что не работает

| Область | Состояние | Чем это видно игроку |
| --- | --- | --- |
| Лобби и запуск | ✅ работает | «Играть» ставит и запускает сборку |
| Вход Epoch и Microsoft | ✅ работает | вход, сессии, скины MS |
| Java и установка игры | ✅ работает | ставится само |
| Сборка с CDN | ✅ работает | докачка и обновление |
| Телеметрия | 🟡 принимает, но не инициализируется и не чистится | данных почти нет |
| Админка k7 | ✅ работает | метрики, ошибки, устройства |
| CDN | ✅ работает, есть дыры | раздача и публикация |
| Обновление лаунчера | ⛔ канал есть, манифест-заглушка, ключ не тот | обновления не приходят |
| Управление сборками | ⛔ нет UI и команд | клики в пустоту |
| Моды, модпаки, миры, хостинг | ⛔ нет ядра | пустые списки |
| Скины и косметика UI | ⛔ нет ядра | пустой гардероб |
| Графика и RAM | ⛔ нет ядра | настройки не сохраняются |

## 14. Сравнение с Millida-Template

`D:\Millida-Template` — полноценный апстрим (Millida Launcher, GPL-3.0-only), от
которого Epoch унаследован: тот же Tauri 2, React 19, `secrets.rs`, тот же стиль
документации. Epoch — это Millida с вырезанным движком и своим сервером.

```mermaid
graph LR
    subgraph Millida["Millida-Template"]
        M1["397 команд"]
        M2["engine: 163 файла,<br/>9 доменов"]
        M3["220 Rust-файлов,<br/>94 826 строк"]
        M4["368 тестов, 8 CI"]
        M5["18 экранов"]
    end
    subgraph Epoch["Epoch"]
        E1["94 команды"]
        E2["9 Rust-файлов,<br/>4 700 строк"]
        E3["138 тестов, CI нет"]
        E4["3 экрана"]
        E5["свой сервер,<br/>CDN, админка"]
    end
    Millida -->|"унаследован фронтенд"| Epoch
    Epoch -.->|"245 команд можно<br/>перенести обратно"| Millida
```

### Размеры

| Метрика | Millida-Template | Epoch | Разница |
| --- | --- | --- | --- |
| Команд ядра | 397 | 94 | ×4.2 |
| Rust: файлов / строк | 220 / 94 826 | 9 / 4 688 | ×24 по файлам |
| TypeScript/TSX: строк | 194 793 | 51 436 | ×3.8 |
| Экранов | 18 | 3 | ×6 |
| Тестов | 368 | 138 | ×2.7 |
| CI | 8 workflow | нет | — |
| Движок | `engine/` из 9 доменов | отсутствует | — |

### Что есть в Millida и чего нет в Epoch

Главная цифра: из **251** команды, которых не хватает ядру Epoch, **245 уже
реализованы в Millida**. Не хватает только семи собственных (`epoch_api`,
`epoch_mod_*`), их и писать с нуля.

| Домен | Millida | Epoch |
| --- | --- | --- |
| Сборки: создать, копировать, переименовать, группы, обложки | ✅ `engine/profiles` (25 файлов) | ⛔ 25 команд |
| Импорт из Prism/MultiMC/ATLauncher/CurseForge | ✅ `profiles/imports.rs` | ⛔ |
| Контент: Modrinth + CurseForge, зависимости, обновления | ✅ `engine/content` (31 файл) | ⛔ 40 команд |
| Миры: карточки из `level.dat`, бэкапы, экспорт | ✅ `game/worldmgr.rs`, `nbt.rs` | ⛔ 12 команд |
| Скины: библиотека, upload, плащи, authlib, CSL | ✅ `engine/skins` (7 файлов) | ⛔ 8 команд |
| Пинг серверов, `servers.dat`, Quick Play | ✅ `game/ping.rs` | 🟡 `quick_play` есть, `pin_server_dat` нет |
| FPS Boost, авто-подбор RAM/GC | ✅ `game/tuning.rs`, `fpsboost.rs` | ⛔ |
| Разбор крашей и автопочинка | ✅ `game/crashfix.rs` | ⛔ |
| Логи: чтение, отправка, шаринг | ✅ `profiles/logs.rs` | ⛔ |
| Хостинг своего сервера | ✅ `host_*` (4 команды, панель) | ⛔ |
| Оверлей и PvP HUD | ✅ `overlay_*` | ⛔ |
| Дельты обновлений, fallback, возврат на стабильную | ✅ `update_delta_stage`, `update_fallback_*` | ⛔ 6 команд |
| Самовосстановление webview | ✅ `core/selfheal.rs` | ⛔ (`frontend_ready` всегда «ok») |
| Дедупликация файлов по sha1, GC | ✅ `core/dedup.rs` | 🟡 есть, но проще |
| Bedrock | ✅ `engine/bedrock` | ⛔ |
| Друзья, рейтинг, магазин | ✅ команды есть (сервер внешний) | ⛔ |

### Что уникально у Epoch

| Что | Почему это плюс |
| --- | --- |
| Свой сервер в репозитории | Fastify + MariaDB + админки. У Millida бэкенд внешний и закрыт |
| Свой CDN-пайплайн сборок | `manifest.json` + sha256 + `latest.json` + панель `/packs-admin`; у Millida каталоги Modrinth/CurseForge и коды шаринга |
| Админка телеметрии `k7` | 9 экранов, в Millida дашборда в репозитории нет |
| Свой мод `epoch-cosmetics` | в Millida аналог — их собственный мод |
| Свой формат косметики | envelope-шифрование ассетов с ключом на сессию |

### Что это значит практически

1. **Писать 245 команд с нуля не нужно.** Это не «недописанный лаунчер», а
   «обрезанный форк»: движок Millida закрывает почти весь список. Лицензии
   совпадают (GPL-3.0-only), перенос возможен с сохранением уведомлений
   (`NOTICE`, `THIRD-PARTY.md`).
2. **Дорогая часть — не код, а стык с нашим сервером.** Millida-команды ходят в
   `api.millida.net` (каталоги, шаринг, хостинг, друзья). Наши `epoch_api` и
   `api.cheesestd.xyz` реализуют только часть: вход, телеметрию, косметику,
   сборки. Каталог модов, шаринг и хостинг придётся либо поднимать у себя, либо
   честно выключать в UI.
3. **Порядок переноса по цене/пользе:**

```mermaid
flowchart LR
    A["1. profiles + worlds<br/>локальные, сервера не нужны"] --> B["2. content:<br/>Modrinth публичный,<br/>CurseForge через прокси"]
    B --> C["3. skins + tuning +<br/>crashfix + logs"]
    C --> D["4. обновления:<br/>дельта и fallback"]
    D --> E["5. хостинг, друзья,<br/>рейтинг: нужен сервер"]
```

| Волна | Что | Нужен сервер? | Оценка |
| --- | --- | --- | --- |
| 1 | сборки, миры, бэкапы, импорт | нет | 3–5 дней на перенос + адаптация UI |
| 2 | каталог Modrinth, зависимости, обновления контента | частично (прокси CF) | 1–2 недели |
| 3 | скины, FPS Boost, крашфикс, логи | нет | 3–4 дня |
| 4 | дельты и fallback обновлений | нет | 2–3 дня |
| 5 | хостинг, друзья, рейтинг | да, писать API | отдельный проект |

4. **Наши заглушки — это не «не успели написать», а «вырезали движок».**
   Поэтому у 30 команд ядра ответ константой: их тела в Millida есть, но зависят
   от `engine/`, которого в Epoch нет. Перенос движка автоматически оживит
   большинство из них.

## 15. Что уместно добавить под наш сценарий

Сценарий узкий и от этого проще: **один сервер, одна сборка, косметика позже**.
Значит лаунчер — не каталог сборок, а пропуск на сервер. Всё, что не помогает
зайти и играть, должно уйти с глаз, а не висеть мёртвым.

Факты, с которыми считаемся:

- пак `continuum2` 1.21.1 NeoForge, 339 модов, 809 МБ, публикуется через
  `/packs-admin`;
- в паке есть мод авторизации `NeoAuth`, но нашего `epoch-cosmetics` в паке
  **нет** — отрисовывать косметику нечем;
- `serverCosmetics()` в релизной сборке возвращает `true`, то есть API
  косметики включён, а отрисовывать нечего — мода нет;
- сервер игры хостится отдельно, автозахода пока нет.

### Как должен выглядеть путь игрока

```mermaid
flowchart LR
    A["Запуск лаунчера"] --> B["Тихая проверка:<br/>обновление пака"]
    B --> C["Лобби:<br/>персонаж, ник,<br/>статус сервера"]
    C --> D{"Сервер онлайн?"}
    D -->|да| E["Играть →<br/>Minecraft,<br/>сразу на сервере"]
    D -->|нет| F["Сервер недоступен:<br/>играть в одиночку /<br/>повторить"]
    E --> G{"Игра упала?"}
    G -->|да| H["Причина +<br/>«Проверить файлы» +<br/>«Отправить лог»"]
    G -->|нет| I["Игра"]
```

### Обязательный минимум (без этого сценарий не работает)

| Что добавить | Зачем | Что есть сейчас |
| --- | --- | --- |
| Автозаход на сервер: `pin_server_dat` + `--quickPlayMultiplayer` | «Играть» = сразу в игру на сервере, без списка серверов | ядро умеет `--quickPlayMultiplayer`, но в UI не передаётся, `pin_server_dat` ❌ |
| `ping_server` по протоколу MC | живой статус: онлайн/офлайн, MOTD, пинг, игроки, версия | ❌ |
| Проверка обновления пака при старте лаунчера | игрок жмёт «Играть» и не ждёт 800 МБ | сейчас только в момент клика |
| «Проверить файлы» одной кнопкой | битый файл после сбоя питания чинится без переустановки | в ядре есть `pack::sync`, UI нет |
| Экран «сервер недоступен» + одиночная игра | сервер может лежать, пак всё равно играбелен | ❌ |
| Лог + «Отправить отчёт» после краша | иначе разбор только по скриншотам | `read_log`, `share_log` ❌ |
| Понятный первый запуск: прогресс пака, докачка, пауза | 809 МБ на первом входе | прогресс есть, паузы/лимита нет |

### Что стоит добавить сверх минимума

| Что | Зачем |
| --- | --- |
| «Кто я на сервере»: ник, скин, UUID из Epoch | игрок видит, под кем зайдёт, и это отлаживает вход |
| Авто-подбор RAM и Java под ПК (`ram_check`, авто-тюнинг) | 338 модов требуют 8 ГБ, а не «сколько дал» |
| Игровое время и последняя игра (`get_playtime`) | маленькая, но тёплая метрика у одной сборки |
| Один ярлык на рабочем столе: «Epoch: играть» | у одной сборки нет смысла в ярлыках на каждую |
| Автозапуск после установки | стандарт для лаунчеров |
| Голосовой статус в Discord (`discord_presence`) | сейчас команды нет, статус не выставляется |
| Проверка «сервер той же версии» | если сервер обновили раньше пака, предупредить, а не кикать |

### Косметика: что нужно сделать до включения

Косметика сейчас выключена, но её нельзя просто «включить кнопкой» — есть три
блокера в коде, которые проявятся в первую минуту.

```mermaid
flowchart TD
    A["Каталог выдан"] --> B["launcher: каталог, owned,<br/>превью в лобби"]
    B --> C{"Мод epoch-cosmetics<br/>в паке?"}
    C -->|нет| X["Клиент не наденет вещь"]
    C -->|есть| D{"Ассет доступен<br/>игроку?"}
    D -->|"сейчас только staff"| Y["403 на текстуру"]
    D -->|да| E["Гардероб: надеть,<br/>сохранить на сервере"]
    E --> F{"Сервер MC принимает<br/>косметику?"}
    F -->|нет| Z["Другие игроки не видят"]
    F -->|да| G["Косметика видна в игре"]
```

| Блокер | Факт | Что делать |
| --- | --- | --- |
| Мода нет в паке | 339 модов, `NeoAuth` есть, `epoch-cosmetics-1.0.0.jar` нет | добавить в пак и перепубликовать версию |
| Ассеты только для staff | `cosmetics.ts:423` — `assetEnvelope` требует staff | разрешить по владению (`hasGrant`) + дневной лимит |
| Модели открыты всем | `/cosmetics/models/:id` отдаёт геометрию без проверки владения, `COSMETICS_PLAIN_MODELS=true` | проверять грант; платную геометрию не отдавать |
| Серверная часть | нет подтверждения, что мод на сервере принимает гардероб | проверить связку `wardrobe` → мод |
| Токен косметики | живёт 30 дней и не отзывается при выходе | отзывать при `logout` или сократить срок |

После этого косметика — это три экрана, которых у игрока пока нет:

1. **Гардероб**: сетка вещей с превью на персонаже (у нас есть `mine3d` и
   `SkinStage3D`), фильтр по слотам, «надеть/снять».
2. **Выдачи**: «мои вещи» отдельно от каталога, чтобы не путать бесплатное и
   выданное.
3. **Первый вход**: ник и скин из Epoch, чтобы на сервере игрок был узнаваем.

### Что спрятать, а не дописывать

Пока сценарий «одна сборка», всё это выглядит сломанным и тянет поддержку.
Лучше выключить флагом, как уже сделано с `GRAPHICS_PRESETS_PUBLIC=false`, и
вернуть, когда появится смысл.

| Спрятать | Почему |
| --- | --- |
| Каталог модов, менеджер контента, обновления модов | в паке 339 модов, игрок их не выбирает |
| Создание/импорт/клонирование сборок, шаблоны, группы | сборка одна и ставится сама |
| Менеджер миров, бэкапы, датапаки | для серверной игры не нужны, для одиночной — потом |
| Хостинг, друзья, рейтинг, магазин, рубины | требуют API, которого нет |
| Скриншоты-редактор, обои, музыка-плеер | приятно, но не про вход на сервер |
| Bedrock, оверлей, PvP HUD | отдельные продукты |
| Графические пресеты | флаг уже выключен |
| Онбординг в текущем виде | он всё равно не показывается, а настройки телеметрии висят в нём |

### Порядок и оценка

| Шаг | Работа | Оценка |
| --- | --- | --- |
| 1 | Автозаход: `pin_server_dat`, `--quickPlayMultiplayer`, адрес в настройках | 1 день |
| 2 | `ping_server` и статус сервера в лобби, экран «недоступен» | 1–2 дня |
| 3 | Обновление пака при старте + «Проверить файлы» | 1 день |
| 4 | Логи и «Отправить отчёт», экран краша | 1–2 дня |
| 5 | Спрятать лишние разделы флагами, почистить лобби | 1 день |
| 6 | Косметика: мод в пак, права на ассеты, гардероб, приём на сервере | 3–5 дней |

Итого две–три недели, после которых лаунчер делает ровно то, для чего он нужен:
открылся, обновил сборку, показал сервер и завёл в игру.

### По каким метрикам понять, что получилось

| Метрика | Цель |
| --- | --- |
| Время от клика «Играть» до окна игры (после первой установки) | до 15 с |
| Доля успешных запусков | 95%+ |
| Доля игроков, у кого пак обновился без ошибок | 99% |
| Краши на старте сборки | меньше 2% |
| Доля игроков, зашедших на сервер после запуска | 90%+ |

## 16. Приоритеты

1. **Довести запуск до конца** (1–2 дня): проверка обновления при старте
   лаунчера, `pin_server_dat` для автозахода, `cancel_launch`.
2. **Закрыть безопасность сервера** (1 день): rate limit и токен на телеметрии,
   `equipped`, `telemetry/health`; CSP на k7; CSPRNG для `user_code`; убрать
   `telemetry/forget` без токена.
3. **Retention телеметрии** (0.5 дня): TTL по `received_at`, партиции, чистка
   `cosmetic_requests`/`device_codes`.
4. **Починить обновления** (1 день): сгенерировать пару ключей и обновить
   `PUBKEY` + `tauri.conf.json`, пересобрать `latest.json` с реальной версией.
5. **Заглушки, которые видит игрок** (2–3 дня): `load_profile_settings`,
   `get_playtime`, `list_content`, `set_restore_on_exit`, `cancel_launch`,
   `initTelemetry` и переключатель телеметрии в настройках.
6. **Перенести движок Millida волнами** вместо написания с нуля: 245 из 251
   недостающих команд там уже есть. Волна 1 — сборки/миры/бэкапы/импорт
   (3–5 дней), волна 2 — каталог Modrinth и обновления контента (1–2 недели),
   волна 3 — скины, FPS Boost, крашфикс, логи (3–4 дня), волна 4 — дельты
   обновлений (2–3 дня). Хостинг, друзья и рейтинг требуют своего API — это
   отдельный проект, а не задача на вечер.

## 17. Что проверено руками

- Живой запуск пака: 338 модов, меню открылось, 2863 файла по sha256.
- `/v2/admin/telemetry/health` без токена отвечает 200.
- `equipped` и `telemetry/forget` — без авторизации.
- `user_code` генерируется `Math.random` (`auth.ts:131`).
- `initTelemetry` не вызывается нигде, кроме тестов.
- `stubMode.ts` ставит `m-onb-done=1` безусловно.
- `openExt` не открывает ссылки со словом «epoch».
- `GRAPHICS_PRESETS_PUBLIC = false`.
- Ключи minisign не совпадают (`.tauri` против конфигов).
- `server/cdn/launcher/latest.json` — версия 0.3.4 при 0.5.1.
- В `.htaccess` `.jar` в списке immutable **есть** (одно утверждение аудита
  оказалось неверным и сюда не попало).
