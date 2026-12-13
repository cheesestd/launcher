# Документация Epoch Launcher

- [ARCHITECTURE.md](ARCHITECTURE.md) — как разложен код, где ядро, где webview,
  что лежит в localStorage и как устроена локальная косметика.
- [DESIGN.md](DESIGN.md) — палитра, шрифты, пиксельные углы, компоненты,
  гардероб, лобби и настройки.
- [WARDROBE.md](WARDROBE.md) — каталог, примерка, образы, редкость, снимки
  вещей и хранение.
- [COSMETICS.md](COSMETICS.md) — серверный API косметики, MariaDB, шифрование
  ассетов, CDN, выдачи и админ-эндпоинты.
- [LOBBY.md](LOBBY.md) — персонаж, 28 эмоций, парные эмоции и плащ Microsoft.
- [BUILDING.md](BUILDING.md) — сборка, локальные ассеты, проверки и типичные
  ошибки.
- [TELEMETRY.md](TELEMETRY.md) — почему телеметрия сейчас выключена и что
  будет, если её включить.

Команды, которые чаще всего нужны:

```powershell
npm run dev          # интерфейс в браузере, без Tauri
npm run tauri dev    # приложение целиком
npm run build:epoch  # фронтенд в dist
npm run build:release
npm run typecheck
npm test
```
