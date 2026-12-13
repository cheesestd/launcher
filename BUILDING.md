# Сборка Epoch Launcher

Для работы нужны Windows 10/11, Node.js 20+, Rust stable и WebView2. Tauri
ставится вместе с зависимостями проекта. Bun нужен только для тестов и
проверок — сама сборка без него обходится.

```powershell
npm install
```

## Два режима

`npm run dev` поднимает Vite на `http://127.0.0.1:5173`. Это браузер. Команд
Tauri здесь нет: аккаунты, файлы, Java и запуск игры не работают. Зато удобно
править вёрстку и смотреть гардероб.

`npm run tauri dev` открывает окно лаунчера. Vite запускается сам. Вот здесь
уже работают команды ядра, лобби и настройки. Если проверяете не только CSS,
запускайте этот режим.

## Косметика

Гардероб не тянет вещи из сети. Ему нужна распакованная папка:

```
cosmetic-source/
  assets/
    millida/
      cosmetics/
        manifest.json
        models/
        textures/
      previews/
      masks/
      emissive/
      catalog.json
```

Путь по умолчанию — `cosmetic-source/assets/millida`. Другой можно задать
через `EPOCH_COSMETICS_DIR`.

В разработке файлы отдаёт плагин `scripts/dev-cosmetic-models.mjs` по
`/cosmetics-local/`. При сборке те же папки копируются в
`dist/cosmetics-local/`. Если папки нет, в консоли будет
`[local-cosmetics] каталог не найден`, а гардероб останется пустым.

`cosmetic-source/` в `.gitignore`. Это локальные ресурсы, в репозиторий они не
попадают.

## Сборка

```powershell
npm run build:epoch
```

Сначала идёт `tsc`, потом Vite. Результат — в `dist/`.

Установщик Tauri:

```powershell
npm run build:release
```

Конфигурация релиза лежит в `src-tauri/tauri.release.conf.json`, основная — в
`src-tauri/tauri.conf.json`.

Есть ещё `npm run build:web`: она добавляет проверки бюджета и фронтенд-гейта.
Для неё нужен Bun.

## Проверки

```powershell
npm run typecheck
cargo fmt --check
cargo check
cargo clippy
npm test
```

`npm test` запускает `scripts/test.mjs`, а тот гоняет `*.test.ts` через Bun.
Если Bun нет, тесты просто не стартуют. Это не падение кода.

Переводы проверяются отдельно:

```powershell
node -e "import('./scripts/i18n-extract.mjs').then(m => m.extractKeys())"
```

`src/i18n/coverage.test.ts` требует, чтобы каждый ключ из `t('...')` был в
`en.json` и `uk.json`. Добавили строку — добавьте перевод.

## Переменные окружения

| Переменная | Зачем |
| --- | --- |
| `EPOCH_DATA_DIR` | свой каталог данных вместо `%APPDATA%\Epoch Launcher` |
| `EPOCH_GAME_DIR` | свой каталог игры |
| `EPOCH_COSMETICS_DIR` | папка с локальной косметикой |
| `EPOCH_JAVA` | конкретный путь к Java |
| `JAVA_HOME` | стандартный JDK/JRE |
| `EPOCH_MS_CLIENT_ID` | свой client id Microsoft |

## Если не работает

Порт 5173 занят. Убейте старый `npm run dev` или `npm run tauri dev` и
запустите снова. Tauri ждёт именно этот порт.

Нет косметики. Проверьте `cosmetic-source/assets/millida/cosmetics/manifest.json`
и `catalog.json`. Если папка лежит в другом месте, задайте
`EPOCH_COSMETICS_DIR`.

В браузере не работают аккаунты и игра. Так и должно быть. Нужен
`npm run tauri dev`.

API отвечает 502 или `ENOTFOUND`. В офлайне это нормально: лаунчер и локальный
гардероб работают, сетевые экраны — нет.

Тесты не запускаются. Установите Bun.

## Чего в сборке нет

Магазина, рубинов, кейсов, платных наборов и серверного каталога косметики.
Плащи и эмоции из гардероба тоже вырезаны. Если в интерфейсе появится что-то
из этого списка, значит, в рабочее дерево попал лишний код.
