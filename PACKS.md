# Сборка в лаунчере

Пак живёт на нашем CDN, лаунчер сам его докачивает и запускает. Игрок ничего
не выбирает и не настраивает: нажал «Играть» — лаунчер догнал версию и открыл
Minecraft с модами.

Текущая сборка: **FTB Continuum 2**, Minecraft 1.21.1, NeoForge 21.1.268,
338 модов.

## Что где лежит

```
https://cdn.cheesestd.xyz/packs/continuum2/latest.json
https://cdn.cheesestd.xyz/packs/continuum2/1.0.4/manifest.json
https://cdn.cheesestd.xyz/packs/continuum2/1.0.4/mods/<файл>.jar
```

`latest.json` — указатель на актуальную версию:

```json
{
  "pack": "continuum2",
  "name": "FTB Continuum 2",
  "version": "1.0.4",
  "minecraft": "1.21.1",
  "loader": "neoforge",
  "loaderVersion": "21.1.268",
  "totalSize": 848396230,
  "manifest": "continuum2/1.0.4/manifest.json"
}
```

`manifest.json` — пофайловый список с `path`, `size` и `sha256`. Адреса
относительные: базой служит папка версии.

## Что делает лаунчер при нажатии «Играть»

1. `list_profiles` показывает сборку даже до установки (виртуальная запись),
   поэтому кнопка активна с первого запуска.
2. `install::ensure` — Java 21, ваниль 1.21.1 (client jar, библиотеки, ассеты
   по sha1), NeoForge через его установщик (`--installClient`).
3. `pack::sync` — читает `latest.json`, сравнивает `sha256` каждого файла с
   состоянием `.epoch-pack.json` и качает только отличия. Скачивание идёт в
   `*.part`, проверяется sha256, потом переименовывается. Докачка — через
   `Range` (Apache отдаёт 206).
4. Лишние файлы (модов больше нет в паке) удаляются, иначе сервер выкидывает
   игрока за мод-мисматч. Неприкосновенны только `saves/`, `screenshots/`,
   `logs/`, `crash-reports/`, `backups/` и личные файлы вроде `options.txt`.
5. Запуск: Java из папки лаунчера, `--gameDir` папки сборки, при необходимости
   `--quickPlayMultiplayer` или `--quickPlaySingleplayer`.

Одна тонкость NeoForge: его `-DignoreList=client-extra,${version_name}.jar`
совпадает только с jar, названным по id профиля. Поэтому установщик копирует
ванильный `1.21.1.jar` в `versions/neoforge-21.1.268/neoforge-21.1.268.jar`.
Без этой копии ModLauncher видит сразу два модуля `minecraft` и падает с
`ResolutionException: Modules ... export package ... to module`.

Папки у игрока:

```
%APPDATA%\Epoch Launcher\
  java\21\...                    Java, качается сама
  game\libraries\ assets\ versions\1.21.1 versions\neoforge-21.1.268\
  game\packs\continuum2\         mods, config, kubejs, resourcepacks, saves
  game\packs\continuum2\.epoch-pack.json
```

Первая установка — около 1.3 ГБ (пак 810 МБ и ассеты Mojang ~500 МБ).
Обновление — только изменённые файлы.

## Как выпустить обновление

Панель: **https://k7.cheesestd.xyz** → раздел **«Сборки»**. Вход — админский
аккаунт (`admins` в MariaDB), тот же, что у панели телеметрии.

1. Собрать архив `.rar`/`.zip`/`.7z` с папкой сборки внутри (как экспорт
   CurseForge — можно и корнем).
2. Указать код сборки (`continuum2`) и, если нужно, версию. Если не указывать,
   версия берётся из `manifest.json` внутри архива.
3. Нажать «Опубликовать».

Сервер: заливает архив во `.incoming/`, распаковывает (`unrar`/`7z`),
считает sha256 каждого файла, пишет `manifest.json`, переносит версию в
`packs/<pack>/<version>/` и **последним шагом** переключает `latest.json`.
Пока последний шаг не выполнен, клиенты ничего не видят. Держатся 3 последние
версии, остальные удаляются.

Эндпоинты: `GET/POST /v2/admin/packs` (Bearer-токен админа).

## Ручная публикация без панели

Если панель недоступна:

```bash
# 1. распаковать архив на сервере
unrar x -o+ pack.rar /var/www/cdn/packs/continuum2/1.0.5/
# 2. посчитать манифест (скрипт на локальной машине или на сервере с node)
node scripts/pack-manifest.mjs /var/www/cdn/packs/continuum2/1.0.5 \
  --pack continuum2 --version 1.0.5 --out /var/www/cdn/packs/continuum2/1.0.5
# 3. переключить latest.json — последним шагом
```

`scripts/pack-manifest.mjs` пишет `manifest.json` и `latest.json` рядом,
`scripts/pack-verify.sh` сверяет диск с манифестом и проверяет отдачу по HTTP.

## Если запуск долгий

Долгий этап «Ключ запуска сборки» — это почти всегда сверка файлов, а не сеть.

| Что видно | Причина | Что делать |
| --- | --- | --- |
| Первый запуск минуты | качается 809 МБ пака | один раз, дальше только отличия |
| Каждый запуск ~20 с | нет `game\packs\continuum2\.epoch-pack.json`, лаунчер хэширует 800 МБ | дать ему дойти до конца: состояние пишется каждые 3 с и переживает обрыв |
| Каждый запуск 1–2 с | обычная сверка + `latest.json` | норма |

Состояние `.epoch-pack.json` — карта `путь → sha256`. Пока она есть, файлы
сверяются по размеру и сеть не нужна. Удалил — следующий запуск заново
посчитает хэши всех файлов.

## Что настроено на CDN

- `manifest.json` и файлы версии — `Cache-Control: immutable`, год в кэше;
- `latest.json` — 30 секунд, чтобы обновление подхватывалось быстро;
- JSON сжимается gzip: манифест 514 КБ уходит как 142 КБ;
- Range работает, поэтому докачка с обрыва продолжается, а не начинается заново.

## Если что-то сломалось

| Симптом | Что смотреть |
| --- | --- |
| «Не скачалось …» | `curl -I` на файл из манифеста, права `www-data`, место на диске |
| Игра крашится на старте | `game\packs\continuum2\logs\latest.log`, чаще всего не хватает мода из пака |
| `Missing or unsupported mandatory dependencies: Mod ID: 'minecraft'` | NeoForge не доустановился: нет `libraries\net\neoforged\neoforge\21.1.268\neoforge-21.1.268-client.jar` или `libraries\net\minecraft\client\*\*-srg.jar`. Лаунчер проверяет это и переставляет сам при следующем запуске |
| Сервер выкидывает за мод-мисматч | файл не удалился: удалить `.epoch-pack.json` и запустить снова |
| NeoForge не установился | вывод установщика попадает в текст ошибки, чаще всего нет Java 21 |
| Карточка «ждём окно игры» висит | окно так и не открылось; `game-window` приходит по строке `Sound engine started` из лога |
| Кнопка залипла в «Останавливаем…» | процесс уже умер; состояние подчищается через `running_games` |
| Обновление не приходит | `latest.json` не переключился или CDN отдаёт старую копию (`Cache-Control` 30 с) |
