# Подпись Epoch Launcher

Лаунчер: **Epoch Launcher**. Издатель: **Cheese Studio**.

Нужны две разные подписи. Они не заменяют друг друга.

> **Важно:** minisign-ключ ниже — это **не** сертификат Windows. Он проверяет
> обновления внутри установщика. Windows по нему доверять не начнёт.

## 1. Подпись обновления (Tauri, minisign) — настроена на ваш ключ

Это подпись, которую проверяет `installer/src/install.rs`.

Сейчас прописан публичный ключ с id `29350D5FEA85B977`:

- `installer/src/manifest.rs` → `PUBKEY`;
- `src-tauri/tauri.conf.json` → `plugins.updater.pubkey`.

Для сборки нужен **приватный ключ, который соответствует этому публичному**.
Без него установщик не примет ни одну вашу сборку.

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content путь\к\private.key -Raw
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = 'пароль'
npm run build:release
```

Tauri создаст установщик и `.sig` рядом с ним. Не меняйте файл установщика после этого: любая правка ломает подпись.

Если приватного ключа от `29350D5FEA85B977` нет, используйте сгенерированную пару
в `.tauri/` и верните её публичный ключ в оба места. Она уже проверена и работает.

## 2. Подпись Windows (Authenticode)

Это то, что видит Windows и SmartScreen. Бесплатной и мгновенной доверенной подписи не существует:

- **SignPath.io** — бесплатно для open-source, но нужна заявка и проверка репозитория;
- **Certum Open Source** — бесплатный сертификат для open-source, но нужна проверка и токен;
- **Azure Trusted Signing** — платно и требует историю организации;
- **самоподписанный сертификат** — бесплатно и сразу, но доверяет только ваш компьютер.

Для локальной проверки (подпись будет действительна только на этом ПК):

```powershell
.\scripts\sign-windows.ps1 installer\target\release\EpochLauncherSetup.exe -Trust
```

`-Trust` добавляет самоподписанный сертификат в `CurrentUser\TrustedPublisher` и
`CurrentUser\Root`. На других компьютерах подпись всё равно будет неизвестной.

Для настоящего сертификата:

```powershell
$env:CHEESE_CERT_PFX = 'C:\path\cert.pfx'
$env:CHEESE_CERT_PASSWORD = 'пароль'
.\scripts\sign-windows.ps1 installer\target\release\EpochLauncherSetup.exe
```

`EpochLauncherSetup.exe` Tauri не подписывает: это отдельный Rust-крейт, его подписывают вручную.

## 3. Порядок

1. Собрать Tauri-установщик.
2. Подписать его Authenticode (если есть сертификат).
3. Убедиться, что `.sig` посчитан по финальному файлу.
4. Подписать `EpochLauncherSetup.exe`.
5. Заполнить SHA-256 в `installer/site-files.json`.
6. Загрузить файлы и `latest.json` на `cdn.cheesestd.xyz`.

## 4. Стабильный канал

Установщик берёт только стабильные версии:

- `installer/src/manifest.rs` отклоняет версию с `-` (`1.0.0-dev`, `1.0.0-beta`);
- `scripts/attach-manifest.mjs` не прикрепляет `latest.json` к prerelease;
- тег релиза — `v1.0.0`, без суффиксов.

Манифест должен быть обычным:

```json
{
  "version": "1.0.0",
  "platforms": {
    "windows-x86_64": {
      "url": "https://cdn.cheesestd.xyz/launcher/releases/EpochLauncher_1.0.0_x64-setup.exe",
      "signature": "base64-minisign"
    }
  }
}
```
