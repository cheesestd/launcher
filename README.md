## Требования

- Windows 10/11 (основная платформа);
- Node.js 20+ и npm;
- Rust stable и компоненты Tauri для Windows;
- WebView2 (обычно уже установлен в Windows).

## Установка

```powershell
npm install
```

## Запуск интерфейса

```powershell
npm run dev
```

Открывает Vite на `http://127.0.0.1:5173`. Это только браузерный интерфейс: команды Tauri в нём недоступны.

## Запуск приложения

```powershell
npm run tauri dev
```

## Сборка

```powershell
npm run build:epoch
npm run build:release
```

`build:epoch` собирает фронтенд в `dist`. `build:release` собирает установщик Tauri.

## Проверки

```powershell
npm run typecheck
cargo fmt --check
cargo check
cargo clippy
npm test
```

Тесты запускаются через Bun (`npm test`). Если Bun не установлен, тесты не выполнятся.

## Структура

- `src/` — React-интерфейс;
- `src-tauri/` — Rust-ядро и конфигурация Tauri;
- `scripts/` — служебные скрипты сборки и проверок;
- `public/` — статические ресурсы интерфейса.

## Подпись Windows

Windows-сборки Epoch Launcher подписываются через программу SignPath Foundation
для open-source проектов.

## Лицензия

GPL-3.0-only. Полный текст в `LICENSE`.
