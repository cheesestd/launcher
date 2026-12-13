# Косметика Epoch: API, шифрование и хранение

Документ описывает серверный слой гардероба. Лаунчер и мод — потребители этого
контракта. Источник ассетов — `cosmetic-source/`, но в production он не
попадает ни в `dist`, ни в jar.

## Схема

```text
cosmetic-source/
  catalog.json + cosmetics/manifest.json
        │
        ▼
scripts/pack-cosmetics.mjs
        │  AES-256-GCM, по ключу на ассет
        ├──► build/cosmetics/assets/<id>.epca     зашифрованные модели и текстуры
        ├──► build/cosmetics/previews/*.png       открытые превью для карточек
        ├──► build/cosmetics/catalog.json         каталог в форме Миллиды
        └──► build/cosmetics/seed.json            строки для импорта в MariaDB
        │
        ▼
server/src/tools/import-cosmetics.ts
        │
        ▼
MariaDB: cosmetics, cosmetic_variants, cosmetic_assets,
         user_cosmetics, user_wardrobe, cosmetic_requests, cosmetic_audit

CDN: cdn.cheesestd.xyz/cosmetics/assets/*.epca
     cdn.cheesestd.xyz/cosmetics/previews/*.png
API: api.cheesestd.xyz/v2/cosmetics/*
```

Метаданные живут в базе, тяжёлые файлы — на CDN. В базе нет ни одной открытой
модели или текстуры: только путь к контейнеру, nonce, SHA-256 и завёрнутый
data key. Мастер-ключ лежит в `.env` вне веб-корня.

## Контракт API

Формат повторяет Миллиду. Лаунчер переводит его в свой `WardrobeItem` одной
функцией-адаптером.

### `GET /v2/cosmetics/catalog?lang=ru`

Публичный, кэш 1 час, ETag.

```json
{
  "items": [
    {
      "id": "3D_GLASSES",
      "name": "3D-очки",
      "slot": "FACE",
      "model": "geometry.3d_glasses",
      "modelAsset": "f6b1...",
      "texture": "https://cdn.cheesestd.xyz/cosmetics/assets/65ab....epca",
      "textureAsset": "65ab...",
      "emissive": null,
      "preview": "https://cdn.cheesestd.xyz/cosmetics/previews/3D_GLASSES.png",
      "access": "PURCHASE",
      "channel": "SHOP",
      "staffOnly": false,
      "priceRubies": 150,
      "rarity": "COMMON",
      "animation": null,
      "side": null,
      "tags": [],
      "hides": { "LONG_HAIR": ["outer"] },
      "masks": {
        "steve": "https://cdn.cheesestd.xyz/cosmetics/assets/8231....epca"
      },
      "maskAssets": { "steve": "8231..." },
      "baseId": null,
      "tint": null,
      "tintFrom": null,
      "releasedAt": "2026-09-14T14:55:13+00:00",
      "sales30d": 54,
      "variants": [
        {
          "name": "white",
          "title": "3D-очки снега",
          "color": "FFFFFF",
          "texture": "https://cdn.cheesestd.xyz/cosmetics/assets/0972....epca",
          "textureAsset": "0972...",
          "emissive": null,
          "preview": "https://cdn.cheesestd.xyz/cosmetics/previews/3D_GLASSES_white.png",
          "rarity": "COMMON",
          "price": 150,
          "code": "3D_GLASSES~white"
        }
      ]
    }
  ]
}
```

`texture`, `emissive` и `masks` — это URL зашифрованных контейнеров. Для
`<img>` они не годятся: превью берётся из `preview`, а текстуру клиент получает
через envelope и расшифровывает.

`CAPE` и `EMOTE` в каталоге есть, но лаунчер Epoch их пока скрывает
(`HIDDEN_SLOTS`). Это решение UI, а не API.

### `GET /v2/cosmetics/owned` (Bearer user)

Права игрока. Бесплатные вещи сюда не попадают: их и так видно по `access`.

```json
{
  "items": ["VIP_CAPE", "ANGEL_WINGS"],
  "variants": { "ANGEL_WINGS": ["white"] }
}
```

`variants` может отсутствовать. Если он есть, у вещи открыты только
перечисленные расцветки. Если нет — все расцветки.

### `POST /v2/cosmetics/equipped`

Публичный, как у Миллиды: по UUID можно узнать, что надето.

```json
{ "players": ["11111111-1111-1111-1111-111111111111"] }
```

```json
{
  "players": {
    "11111111-1111-1111-1111-111111111111": [
      { "id": "ANGEL_WINGS", "slot": "WINGS", "variant": "white" }
    ]
  }
}
```

### `POST /v2/cosmetics/wardrobe` (Bearer user)

Сервер перезаписывает набор целиком, а не патчит.

```json
{
  "items": [
    { "id": "ANGEL_WINGS", "slot": "WINGS", "variant": "white" },
    { "id": "HEDGEHOG", "slot": "PET", "variant": null }
  ]
}
```

```json
{ "ok": true, "applied": 2 }
```

`ok` истинно, только если приняты все вещи. `applied` — сколько реально
записано. В одном слоте одна вещь.

### `GET /v2/cosmetics/models/:modelId` (Bearer user)

Совместимость с Миллидой: сервер сам расшифровывает модель и отдаёт JSON.

```json
{ "geometry": { "...": "..." }, "geometrySlim": null, "animations": {} }
```

Лимит — 500 моделей в сутки на пользователя (`cosmetics_model_limit`).
Кэш `private, max-age=86400`. Когда лаунчер и мод перейдут на envelope, этот
эндпоинт можно выключить: `cosmetics_plain_models = false`.

### `POST /v2/cosmetics/token` (Bearer user)

Одноразовый scoped-токен для мода. Он принимается только косметическими
эндпоинтами и не даёт доступа к auth, магазину или админке.

```json
{ "token": "64 hex chars", "expiresAt": "2027-01-12T13:00:00+03:00" }
```

Срок — `cosmetics_token_days`, по умолчанию 30 дней. Лаунчер кладёт токен в
`%APPDATA%\Epoch Launcher\epoch-cosmetics.json`; мод читает его оттуда.

### `GET /v2/cosmetics/assets/:assetId/envelope` (Bearer user)

Ключ для зашифрованного контейнера, привязанный к текущей сессии.

```json
{
  "id": "f6b1...",
  "kind": "model",
  "url": "https://cdn.cheesestd.xyz/cosmetics/assets/f6b1....epca",
  "sha256": "…",
  "bytes": 471,
  "mime": "application/json",
  "alg": "AES-256-GCM",
  "wrap": "HKDF-SHA256",
  "wrapSalt": "epoch-cosmetics-v1",
  "wrapInfo": "<userId>|<assetId>",
  "wrapNonce": "dd1a8c6323cf71b4a7a0aafd",
  "wrappedKey": "base64…",
  "keyVersion": 1
}
```

Лимит — 2000 ассетов в сутки на пользователя (`cosmetics_asset_limit`).

## Как клиент расшифровывает

1. Получить envelope с Bearer-токеном.
2. Вывести сессионный ключ:
   `HKDF-SHA256(ikm = token, salt = "epoch-cosmetics-v1", info = userId + "|" + assetId, length = 32)`.
3. Развернуть data key: `wrappedKey` — это base64 от `ciphertext || tag(16)`.
   AES-256-GCM, ключ — сессионный, nonce — `wrapNonce`, AAD — `assetId`.
4. Скачать `url` (CDN). Контейнер:
   `magic "EPCA"` (4) + версия (1) + kind (1) + резерв (2) + nonce (12) +
   ciphertext + tag (16).
5. Расшифровать AES-256-GCM с data key, nonce из контейнера, AAD — первые
   8 байт заголовка.
6. Сверить SHA-256 с `sha256`.

Модели и текстуры можно кэшировать на диск **только в зашифрованном виде**.
Расшифрованные данные живут в памяти. Кэш считается свежим 7 дней, после
чего envelope запрашивается снова.

Важно: клиент всё равно видит расшифрованную модель в памяти. Шифрование
защищает от копирования файлов из репозитория, `dist`, jar и CDN, но не от
отладчика. Это выбранный уровень B.

## База

`server/cosmetics.sql`:

| Таблица | Что хранит |
|---|---|
| `cosmetics` | карточка: id, name, slot, model_id, asset id, access, price, rarity, hides, masks |
| `cosmetic_variants` | расцветки: name, title, color, texture/emissive asset, preview, code |
| `cosmetic_assets` | контейнер: kind, path, sha256, bytes, mime, nonce, wrap_nonce, wrapped_key, key_version |
| `user_cosmetics` | выдачи: user, cosmetic, variant, source, expires_at |
| `user_wardrobe` | что надето сейчас: user, slot, cosmetic, variant |
| `cosmetic_requests` | суточные лимиты моделей и ассетов |
| `cosmetic_audit` | кто, что и когда запросил |

Мастер-ключ в базе не хранится.

## Сборка и деплой

### 1. Упаковать ассеты

```powershell
$env:EPOCH_COSMETICS_KEY = "<64 hex chars>"
node scripts/pack-cosmetics.mjs
node scripts/check-cosmetics-pack.mjs
```

Без переменной скрипт создаст `build/cosmetics/master.key` для локального
запуска. Этот файл нельзя коммитить и нельзя класть в лаунчер.

Выход:

- `build/cosmetics/assets/*.epca`;
- `build/cosmetics/previews/*.png`;
- `build/cosmetics/catalog.json`;
- `build/cosmetics/seed.json`;
- `build/cosmetics/manifest.json`.

### 2. Выложить файлы

```text
/var/www/cdn/cosmetics/assets/    ← build/cosmetics/assets/
/var/www/cdn/cosmetics/previews/  ← build/cosmetics/previews/
```

### 3. Создать таблицы и импортировать каталог

```bash
mysql -u cheese_app -p cheese < /var/www/epoch-server/cosmetics.sql
cd /var/www/epoch-server
npm run import:cosmetics -- /var/www/epoch-server/data/cosmetics/seed.json
```

### 4. Прописать ключ

В `/var/www/epoch-server/.env`:

```dotenv
COSMETICS_KEY=<те же 64 hex chars>
CDN_BASE=https://cdn.cheesestd.xyz
COSMETICS_PLAIN_MODELS=true
COSMETICS_MODEL_LIMIT=500
COSMETICS_ASSET_LIMIT=2000
```

`.env` остаётся вне веб-корня. После проверки можно поставить
`COSMETICS_PLAIN_MODELS=false`, когда лаунчер и мод начнут ходить через
envelope.

## Админ-API

Все требуют Bearer администратора:

- `GET  /v2/admin/cosmetics?q=` — список;
- `POST /v2/admin/cosmetics/:id` — `name`, `access`, `priceRubies`, `visible`, `staffOnly`;
- `POST /v2/admin/cosmetics/:id/grant` — `{ userId | email, variant?, expiresAt? }`;
- `POST /v2/admin/cosmetics/:id/revoke` — `{ userId | email, variant? }`;
- `GET  /v2/admin/cosmetics/stats`.

Загрузка новых ассетов пока идёт через `pack-cosmetics.mjs` и импорт. Раздел
в `k7.cheesestd.xyz` использует эти эндпоинты.

## Разработка

В dev-режиме лаунчер может читать `cosmetic-source/` через
`/cosmetics-local/`. Это удобно без сети и без входа. В production этот путь
уже отключён: `scripts/dev-cosmetic-models.mjs` копирует локальную папку только
при `vite` или с `EPOCH_LOCAL_COSMETICS=1`.

Признак production-режима: `import.meta.env.PROD` или наличие Tauri.
Локальный каталог — только для `vite dev` и `?preview`.

## Что уже работает

1. Сервер: `server/cosmetics.sql`, `server/src/cosmetics.ts`, маршруты в
   `server/src/index.ts`, импорт `server/src/tools/import-cosmetics.ts`.
2. Упаковка: `scripts/pack-cosmetics.mjs` + проверка
   `scripts/check-cosmetics-pack.mjs`.
3. Лаунчер: `src/lib/cosmeticsApi.ts` (контракт и адаптер),
   `src/lib/cosmeticsAssets.ts` (blob/JSON-кэш), Rust-команда
   `cosmetics_asset` в `src-tauri/src/cosmetics.rs`, API-режим в
   `wardrobeCatalog.ts`, синхронизация надетого в `Skins.tsx`.
4. k7: страница «Косметика» — поиск, доступ, цена, видимость, выдача и снятие.

## Что дальше

1. Мод: HTTP-клиент, HKDF + AES-GCM на Java, динамические текстуры и модели,
   отказ от ассетов в jar.
2. Одноразовый токен для мода: лаунчер получает scoped-токен и кладёт его в
   `config/epoch-cosmetics.json`, чтобы мод не читал основной session token.
3. Кэш зашифрованных контейнеров на диске лаунчера и мода (7 дней).
4. Удалить ассеты из jar и оставить в моде только код и каталог.
