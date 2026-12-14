# Epoch trademarks and brand

Russian version: [TRADEMARK.ru.md](TRADEMARK.ru.md)

The source code of Epoch Launcher is distributed under the **GPL-3.0-only** license (the file
[LICENSE](LICENSE)). This license **does not cover the brand**. Copyright
and trademark rights are different things, and the GPL grants rights to the code only.

Epoch Launcher is derived in part from Millida Launcher (see [NOTICE](NOTICE)).
The name and marks of Millida belong to their owners and are not covered by the Epoch brand
or by the GPL. Do not use them as the name or visual identity of your own builds.

## What the GPL does not cover

The following materials remain the property of Cheese Studio. The code license does not grant rights to them:

- the name **"Epoch"**, "Epoch Launcher", and any word or graphic marks that are confusingly
  similar to them;
- the emblem and logo: `public/brand/epoch-emblem.png`, the app icons in `src-tauri/icons/`
  and `public/app-icons/`;
- the Epoch cape `public/capes/epoch.png`;
- covers, banners, background images and other design materials: `public/bg/`,
  `public/hero-*.png`, `public/ruby.webp`, `public/lobby/`, `public/presets/`,
  `public/catalog-art/`, `public/mode-art/`, `public/mr-icons/`, `public/build-icons/`,
  `public/block-icons/`, `public/chests/`, `public/currency/`, `public/emoji/`,
  `public/emotes/`, `public/ny-cal/`, `public/ny-shop/`, `public/season/`, `public/sounds/`,
  `public/privacy/` and similar places;
- the screenshots and preview images in `screenshots/`;
- the domain names and the design of Cheese Studio sites and services (`cheesestd.xyz` and
  its subdomains).

These files are in the repository only so that official builds can be built from source
"as is". Having them in the project tree does not give you the right to use them in derived
products.

## Requirements for forks

If you fork the project and distribute your own builds, you can use and modify
the code under the terms of GPL-3.0. But you must also do this:

1. **Change the name.** Your product must not be called "Epoch", "Epoch Launcher"
   or anything similar. This applies to the app name, the bundle identifier
   (`identifier` in `src-tauri/tauri.conf.json`, currently `ru.epoch.launcher`), the name of
   the executable, the window title and the entries in the menu and autostart.
2. **Replace the visual brand.** Remove or replace the emblem, icons, cape and the design
   images and sounds from the list above with your own.
3. **Do not claim affiliation.** You must not say or hint that your build was released by
   Cheese Studio, approved by Cheese Studio, supported by Cheese Studio or is "official".
   A phrase like "a fork of the Epoch Launcher project" is fine — it is a statement of fact
   about where the code comes from, and we do not object to it. But "Epoch Launcher Pro" or
   the Epoch emblem on a landing page is not fine.
4. **Use your own keys and endpoints.** The build variables, signing keys and service
   addresses of Cheese Studio belong to us and are meant for official builds:
   - `EPOCH_MS_CLIENT_ID` is the client ID of a Microsoft Entra ID (Azure) app. The default
     client ID in `src-tauri/src/auth.rs` belongs to Cheese Studio. Register **your own** app
     in Azure and build with your own ID. You must not use our ID: it is tied to our
     organization, and signing in with it from someone else's build counts as abuse.
   - Update signing: generate your own minisign key pair and replace the public key in
     `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`) and
     `installer/src/manifest.rs` (`PUBKEY`). Never sign releases with the Epoch key.
   - API, CDN, auth, telemetry, cosmetics and update addresses in `src/lib/api.ts`,
     `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`, `installer/src/manifest.rs` and
     `installer/site-files.json`: run your own services or turn off the features that call
     them.

   Requests to the Cheese Studio infrastructure from unofficial builds may be blocked on our
   side without notice.
5. **Keep the license notices.** The files `LICENSE`, `NOTICE`, `THIRD-PARTY.md` and this file
   must stay in your fork (the text of `TRADEMARK.md` describes our marks, not yours. You can
   add a section of your own). Keep the Millida attribution in `NOTICE` as well.

## What you can do without separate permission

- Mention Epoch in texts: "based on Epoch Launcher", "fork of Epoch Launcher", comparisons,
  reviews, discussions, bug reports.
- Link to the official repository and releases.
- Build the unchanged code for personal use, including builds for yourself with the original
  brand (without distributing them).
- Distribute patches and diffs for the project.

## If in doubt, ask

We do not want to get in the way of forks. The rules have one goal: the user must know whose
build is running and whom to write to if something breaks. If your case is not described
above, write to [dmca@cheesestd.xyz](mailto:dmca@cheesestd.xyz) or
[Telegram](https://t.me/siiam96) and we will agree on it.

Copyright and DMCA notices go to [dmca@cheesestd.xyz](mailto:dmca@cheesestd.xyz); see [DMCA.md](DMCA.md).
