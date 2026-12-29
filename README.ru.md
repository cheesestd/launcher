*[English version: README.md](README.md) | Русский*

<p align="center">
  <img src="screenshots/launcher-preview.png" alt="Epoch Launcher">
</p>

<p align="center">
  <a href="https://github.com/cheesestd/launcher/releases/latest"><img src="https://img.shields.io/github/v/release/cheesestd/launcher?label=%D0%B2%D0%B5%D1%80%D1%81%D0%B8%D1%8F&color=9B6BFF" alt="Последняя версия"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/%D0%BB%D0%B8%D1%86%D0%B5%D0%BD%D0%B7%D0%B8%D1%8F-GPL--3.0-555" alt="Лицензия GPL-3.0"></a>
</p>

Epoch Launcher — настольный лаунчер Minecraft для Windows 10/11, macOS 11+ и Linux (x86_64 и ARM64) на Tauri 2 (Rust) и React. Он устанавливает, обновляет и запускает одну сборку — Epoch: Evolution на Minecraft 1.21.1 с NeoForge — и держит в одном месте Java, файлы игры и обновления.

## Установка

**Windows**

1. Скачай [EpochLauncherSetup.exe](https://github.com/cheesestd/launcher/releases/latest/download/EpochLauncherSetup.exe) или установщик для Windows со страницы [релизов](https://github.com/cheesestd/launcher/releases/latest).
2. Запусти установщик — лаунчер откроется сам.
3. Нажми «Играть»: при первом запуске лаунчер скачает сборку, Java и файлы игры и запустит Minecraft.

**macOS**

1. Скачай образ со страницы [релизов](https://github.com/cheesestd/launcher/releases/latest): `Epoch.Launcher_<версия>_aarch64.dmg` для Apple Silicon или `Epoch.Launcher_<версия>_x64.dmg` для Intel.
2. Открой `.dmg` и перетащи «Epoch Launcher» в «Программы».
3. Запусти лаунчер из «Программ» и нажми «Играть» — сборка, Java и файлы игры скачаются при первом запуске.

Сборки macOS пока не нотаризованы Apple. Если система не даёт открыть приложение, разреши его в «Системные настройки» → «Конфиденциальность и безопасность» → «Всё равно открыть».

**Linux**

1. Скачай `Epoch.Launcher_<версия>_amd64.AppImage` (или пакет `.deb` / `.rpm`) со страницы [релизов](https://github.com/cheesestd/launcher/releases/latest). Сборки ARM64 называются `aarch64`.
2. Для AppImage выполни `chmod +x Epoch.Launcher_<версия>_amd64.AppImage` и запусти файл (если нет FUSE, поставь `libfuse2` или запусти с `--appimage-extract-and-run`). Пакеты deb/rpm устанавливаются штатным менеджером пакетов.
3. Нажми «Играть» — сборка, Java и файлы игры скачаются при первом запуске.

Сборки Linux (AppImage/deb/rpm) распространяются без подписи сертификатом ОС; целостность подтверждают подписанный манифест обновлений и опубликованные контрольные суммы SHA-256.

Обновления лаунчера и сборки ставятся автоматически. Сборку также можно проверить или переустановить на странице сборки.

## Что умеет

- Одна готовая сборка: моды, ресурспаки, конфиги и обновления качаются с нашего CDN и проверяются по SHA-256.
- Страница сборки с пятью вкладками: «Контент», «Скриншоты», «Логи», «Файлы» и «Параметры».
- Иконки модов и шейдеров подтягиваются по хэшу файла из Modrinth и CurseForge, а при отсутствии берутся из локальных jar и zip.
- Java 21 скачивается автоматически; версию, вендора (Temurin, Zulu, Semeru), путь, память и видеокарту можно выбрать в «Параметрах».
- Хуки запуска для опытных: обёртка, команды до запуска и после выхода, переменные окружения.
- Вход через аккаунт Epoch, лицензию Microsoft или ник.

## Вопросы

<details>
<summary><b>Это бесплатно?</b></summary>

Да. Без рекламы и постороннего софта в установщике.
</details>

<details>
<summary><b>Java ставить нужно?</b></summary>

Нет, лаунчер скачает подходящую сам. Если хочешь свою Java — выбери её на странице сборки в «Параметрах».
</details>

<details>
<summary><b>Нужен аккаунт Microsoft?</b></summary>

Нет: можно войти через аккаунт Epoch или играть по нику. Если Minecraft куплен, можно войти через Microsoft — пароль вводится только на сайте Microsoft.
</details>

<details>
<summary><b>Что-то не работает</b></summary>

Напиши в [Telegram](https://t.me/siiam96) или заведи issue. К отчёту приложи лог игры со страницы сборки («Логи» → «Файлы»).
</details>

<details>
<summary><b>Как удалить?</b></summary>

Windows: «Параметры» → «Приложения» → «Epoch Launcher» → «Удалить». macOS: закрой лаунчер и перетащи «Epoch Launcher» из «Программ» в «Корзину». Миры и скриншоты остаются в папке данных лаунчера (`%APPDATA%\Epoch Launcher` в Windows, `~/.epoch-launcher` в macOS), пока ты не удалишь её сам.
</details>

## Разработчикам

Rust-ядро (Tauri 2) и интерфейс на React 19. Основные платформы — Windows 10/11, macOS 11+ и Linux. Лицензия: [GPL-3.0-only](LICENSE).

[Как собрать самому](BUILDING.ru.md) · [Устройство](ARCHITECTURE.ru.md) · [Как прислать правку](CONTRIBUTING.ru.md) · [Уязвимости](SECURITY.ru.md) · [Телеметрия](TELEMETRY.ru.md) · [Название и логотип](TRADEMARK.ru.md)

## Авторские права / DMCA

Уведомления об авторских правах и DMCA: [dmca@cheesestd.xyz](mailto:dmca@cheesestd.xyz). Что должно быть в уведомлении: [DMCA.ru.md](DMCA.ru.md).

<sub>Не является официальным продуктом Minecraft. Не одобрено Mojang или Microsoft и не связано с ними. Minecraft — товарный знак Mojang Synergies AB / Microsoft; все права на игру принадлежат их владельцам.</sub>
