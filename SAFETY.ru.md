# Откуда берётся лаунчер и как это проверить

[English version: SAFETY.md](SAFETY.md)

## Коротко

```
код в этом репозитории ──► локальная сборка ──► GitHub Releases ──► установщик и автообновление
```

1. Код, который ты видишь здесь, — весь код самого лаунчера. Сервер API, приём телеметрии и
   админ-панель k7 в этот публичный репозиторий не входят; они работают на серверах Cheese Studio.
   Что лаунчер скачивает с них — в таблице ниже.
2. Сборки делаются из исходников этого репозитория; готовые файлы лежат в
   [Releases](https://github.com/cheesestd/launcher/releases). Сборки Windows пока не подписаны
   сертификатом Authenticode, а сборки macOS не нотаризованы Apple (`.app` подписан ad-hoc или сертификатом
   Developer ID), поэтому при первом запуске система может предупредить о неизвестном издателе.
   Целостность обеспечивают подпись обновлений и опубликованные контрольные суммы.
3. О последней версии лаунчер узнаёт из `https://cdn.cheesestd.xyz/launcher/latest.json`
   (установщик-загрузчик для Windows также пробует
   `https://github.com/cheesestd/launcher/releases/latest/download/latest.json`). Установщик принимает
   только адреса релизов на `cdn.cheesestd.xyz/launcher/` или `github.com/cheesestd/launcher/releases/...`
   и только стабильные версии без суффикса. Скачанный установщик проверяется встроенным открытым ключом
   minisign ([tauri.conf.json](src-tauri/tauri.conf.json), [installer/src/manifest.rs](installer/src/manifest.rs));
   файл с плохой подписью не устанавливается. Лаунчер обновляет себя тем же ключом; в macOS это архив
   `.app.tar.gz` с подписью `.sig` из `latest.json`.
4. `EpochLauncherSetup.exe` — небольшой установщик-загрузчик для Windows из [installer/](installer/). Лаунчера внутри
   нет: он скачивает установщик текущей версии, проверяет подпись и запускает его. Его собственная сумма
   SHA-256 записана в [installer/site-files.json](installer/site-files.json). Для macOS лаунчер ставится из `.dmg`
   со страницы релизов.

## Проверить самому за минуту

**Сравнить отпечаток.** Посчитай SHA-256 файла `EpochLauncherSetup.exe` и сравни со значением в
[installer/site-files.json](installer/site-files.json) (и с заметками к релизу):

| Система | Команда |
| --- | --- |
| Windows (PowerShell) | `Get-FileHash .\EpochLauncherSetup.exe` |
| Windows (cmd) | `certutil -hashfile EpochLauncherSetup.exe SHA256` |
| macOS / Linux | `shasum -a 256 "Epoch.Launcher_<версия>_aarch64.dmg"` |

Тот же отпечаток можно вбить в поиск на [virustotal.com](https://www.virustotal.com) и посмотреть
проверку десятками антивирусов. Ложные срабатывания на неподписанный установщик и на macOS-сборку без
нотаризации возможны; что не считается уязвимостью — в [SECURITY.ru.md](SECURITY.ru.md).

**Прочитать код.** Всё, что лаунчер делает с аккаунтом и файлами, лежит в этом репозитории
([ARCHITECTURE.ru.md](ARCHITECTURE.ru.md) описывает границы).

**Собрать самому** — инструкция в [BUILDING.ru.md](BUILDING.ru.md).

## Что лаунчер скачивает и откуда

Всё видно в коде — перехвати трафик и сверь с этой таблицей.

| Что | Откуда | Как проверяется |
| --- | --- | --- |
| Сам лаунчер и его обновления | манифест `https://cdn.cheesestd.xyz/launcher/latest.json`; файл по адресу из манифеста на `cdn.cheesestd.xyz/launcher/` или в GitHub Releases этого репозитория; загрузчик также пробует манифест на GitHub Releases | подпись minisign открытым ключом из [tauri.conf.json](src-tauri/tauri.conf.json) и [installer/src/manifest.rs](installer/src/manifest.rs); разрешённые хосты в загрузчике; только стабильная версия; сумма загрузчика в [installer/site-files.json](installer/site-files.json) |
| Клиент Minecraft 1.21.1, библиотеки, нативы и ассеты | `https://piston-meta.mojang.com` и `https://resources.download.minecraft.net` | SHA-1 и размер из официального манифеста Mojang; файлы качаются в `.part`, проверяются и только потом переименовываются ([install.rs](src-tauri/src/install.rs)) |
| Установщик NeoNeoForge 21.1.268 | `https://maven.neoforged.net/releases/net/neoforged/neoforge/21.1.268/neoforge-21.1.268-installer.jar` | HTTPS к официальному Maven; отдельную контрольную сумму этого jar лаунчер не сверяет, затем запускает его с `--installClient` и проверяет установленные файлы ([install.rs](src-tauri/src/install.rs)) |
| Java 21 (Temurin, Zulu или Semeru) | `https://api.adoptium.net`, `https://api.azul.com` (скачивание только с `https://cdn.azul.com/`), `https://api.adoptopenjdk.net` | HTTPS; ссылка Azul обязана вести на `cdn.azul.com`; архив (zip или tar.gz в macOS) распаковывается с защитой от выхода из папки; после распаковки лаунчер проверяет `java -version`. Контрольная сумма вендора не сверяется ([files.rs](src-tauri/src/files.rs)) |
| Управляемая сборка Epoch: Evolution, файл за файлом | `https://cdn.cheesestd.xyz/packs/evolution/latest.json` и манифест актуальной версии | SHA-256 каждого файла из манифеста до переименования; лишние файлы удаляются, `saves`, `screenshots`, `logs`, `crash-reports`, `backups` и личные файлы сохраняются; существующие `options.txt`, `optionsof.txt`, `servers.dat` и кэши не перезаписываются при обновлении сборки ([pack.rs](src-tauri/src/pack.rs)) |
| Иконки контента сборки — модов, ресурспаков и шейдеров | локальные jar/zip внутри сборки; Modrinth `https://api.modrinth.com/v2/version_files` и `/v2/projects` по SHA-1/SHA-512; fingerprint CurseNeoForge (MurmurHash2) через `https://api.cheesestd.xyz/v2/launcher/cf/fingerprints` | для поиска иконок уходят только хеши файлов; ключ CurseNeoForge хранится на сервере; иконки кешируются в `data_dir/cache/content_icons.json`; запасной вариант — картинка из локального архива или иконка раздела ([content_icons.rs](src-tauri/src/content_icons.rs)) |
| Головы-аватарки игроков | `https://mc-heads.net/avatar/<ник>/<размер>` | только запрос картинки; ник попадает в URL, когда показывается аватар ([lib.rs](src-tauri/src/lib.rs), `head_avatar`) |
| Вход в аккаунт Epoch | страница входа `https://auth.cheesestd.xyz`, опрос `https://api.cheesestd.xyz/v2/auth/...` | пароль вводится только на сайте в браузере; лаунчер опрашивает сервер по коду устройства и хранит полученный токен в Rust-ядре, а не в вебвью ([auth.rs](src-tauri/src/auth.rs), [lib.rs](src-tauri/src/lib.rs)) |
| Вход по лицензии Microsoft | `https://login.microsoftonline.com`, `https://login.live.com`, `https://user.auth.xboxlive.com`, `https://xsts.auth.xboxlive.com`, `https://api.minecraftservices.com` | код устройства или отдельное окно OAuth в Windows (в macOS и Linux — код устройства); пароль Microsoft лаунчер не получает; токены остаются в Rust-ядре ([auth.rs](src-tauri/src/auth.rs), [oauth_window.rs](src-tauri/src/oauth_window.rs)) |
| API Epoch: косметика, гардероб, скины, отзывы, телеметрия, обновления | `https://api.cheesestd.xyz/v2` (пути телеметрии перечислены в [TELEMETRY.ru.md](TELEMETRY.ru.md)) | HTTPS; токен Epoch добавляет Rust-команда `epoch_api`, в вебвью он не попадает; у телеметрии отдельный переключатель |
| Отправка лога игры | `https://api.cheesestd.xyz/v2/launcher/logs`, результат на `https://cdn.cheesestd.xyz/logs/<id>.txt` | только после нажатия «Поделиться» на вкладке «Логи» страницы сборки; файл лога до 2 МБ; полученная ссылка копируется в буфер обмена |
| Зеркало CDN CurseNeoForge/Modrinth (если контент качается через сервер) | `https://api.cheesestd.xyz/v2/launcher/dl` только для разрешённых хостов CDN (`cdn.modrinth.com`, `edge.forgecdn.net`, `mediafilez.forgecdn.net`, `media.forgecdn.net`) | только HTTPS; любой другой хост сервер отклоняет |
| Ссылки на фоновую музыку, добавленные пользователем | iframe `https://www.youtube-nocookie.com` или `https://w.soundcloud.com` | играют, только если ты сам добавил плейлист или ссылку; сами по себе не запускаются |

## Аккаунт украсть нельзя — вот почему

| Чего боятся | Как на самом деле | Где проверить |
| --- | --- | --- |
| Лаунчер увидит пароль | Пароль Microsoft вводится на сайте Microsoft, пароль Epoch — на странице входа Epoch; лаунчер получает только токен через опрос по коду устройства | [lib.rs](src-tauri/src/lib.rs) (`epoch_login_poll`), [auth.rs](src-tauri/src/auth.rs) |
| Токен Microsoft уйдёт в Epoch | Токен Microsoft/Xbox/Minecraft ходит только на сервера Microsoft, Mojang и Minecraft и передаётся самой игре при запуске, как в любом лаунчере. На сервера Cheese Studio он не отправляется никогда | [auth.rs](src-tauri/src/auth.rs) |
| Токен утащит страница внутри лаунчера | Вебвью токенов не видит: `epoch_api` добавляет токен Epoch в Rust и возвращает только ответ; `secrets.rs` хранит токены Microsoft в ядре | [lib.rs](src-tauri/src/lib.rs), [secrets.rs](src-tauri/src/secrets.rs) |
| Лаунчер полезет в файлы или запустит что угодно | У интерфейса нет прав на файловую систему и shell, только команды ядра и перечисленные права окна/updater | [capabilities/default.json](src-tauri/capabilities/default.json) |
| Подсунут обновление | Обновление без подписи Epoch minisign не установится; загрузчик принимает только разрешённые хосты релиза и стабильные версии | [installer/src/install.rs](installer/src/install.rs), [installer/src/manifest.rs](installer/src/manifest.rs), [tauri.conf.json](src-tauri/tauri.conf.json) |
| Хуки запуска выполняют что угодно | Их настраивает сам пользователь на вкладке «Параметры» страницы сборки, изменения подтверждаются системным диалогом; никто со стороны задать их не может | [lib.rs](src-tauri/src/lib.rs) (`launch_hooks`, `set_launch_hooks`) |

Токены лежат только на твоём компьютере, в `secrets.json` в папке данных лаунчера (`~/.epoch-launcher` в macOS).
В Windows файл шифруется Windows DPAPI ([secrets.rs](src-tauri/src/secrets.rs)). В macOS и Linux файл не
шифруется системной связкой ключей: он закрыт правами доступа `0600` и доступен только твоему пользователю.
Шифрование не даёт унести файл на другой ПК. От вируса, который уже сидит на твоём компьютере, не спасает
ни один лаунчер.

Статистика (версия, железо, вылеты, клики; привязана к случайному install id) — что уходит, зачем и как
выключить: [TELEMETRY.ru.md](TELEMETRY.ru.md). Переключатель — на странице сборки в «Параметрах» → «Лаунчер» → «Статистика».

## Честно о том, что не здесь

- **Код сервера.** API, приём телеметрии и админ-панель k7 игнорируются git и работают на серверах
  Cheese Studio; в публичный репозиторий они не входят. Адреса — `api.cheesestd.xyz`,
  `auth.cheesestd.xyz`, `cdn.cheesestd.xyz`, `k7.cheesestd.xyz` и `db.cheesestd.xyz`.
- **Подпись обновлений.** Релизы подписываются ключом Epoch minisign после сборки; подпись — отдельный
  файл, байты установщика она не меняет. Закрытый ключ хранится вне репозитория (`.tauri/` игнорируется).
- **Windows Authenticode.** Сборки пока не подписаны сертификатом подписи кода, поэтому Windows может
  показать «Неизвестный издатель», а часть антивирусов — сработать на неподписанный установщик. Установщик
  Windows собирается из `installer/` в этом репозитории; его сумма — в
  [installer/site-files.json](installer/site-files.json). Как с этим поступаем — в
  [CODE_SIGNING.ru.md](CODE_SIGNING.ru.md).
- **macOS без нотаризации.** `.app` подписывается через `rcodesign`: по умолчанию ad-hoc с постоянным
  требованием по идентификатору, с `APPLE_CERTIFICATE` — сертификатом Developer ID. Нотаризации Apple и
  отдельной подписи `.dmg` пока нет, поэтому Gatekeeper может предупредить при первом запуске. Код сборки
  macOS лежит в `src-tauri/`, `scripts/build-macos.mjs` и `scripts/macos-bundle.mjs`.
- **Нет аттестаций GitHub и CI-проверки.** Релизные сборки делаются вручную из этого репозитория, не
  публичным CI-workflow; аттестации GitHub у файлов нет. Если нужна независимая проверка — сравни сумму и
  собери исходники сам.

Нашёл дыру в безопасности — [SECURITY.ru.md](SECURITY.ru.md).
