# Third-party components

Russian version: [THIRD-PARTY.ru.md](THIRD-PARTY.ru.md)

Epoch Launcher is distributed under [GPL-3.0-only](LICENSE). Below are the components
of third parties that end up in the build or are used to make it, together with their
licenses.

The lists were collected automatically:

- Rust: `cargo metadata --format-version 1` in `src-tauri` and `installer`, the `license` field
  of each package (including transitive and build dependencies; the union of both lockfiles).
- JavaScript/TypeScript: `package-lock.json` and the `license` fields from `node_modules/*/package.json`.

The data is current as of the last update of this file. When dependencies change,
the lists must be rebuilt.

## Compatibility with GPL-3.0

We checked all direct and transitive dependencies.
**No licenses incompatible with GPL-3.0 were found.** Some cases are not obvious, so we
explain them:

- `MPL-2.0` (Rust: `cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`,
  `selectors`; npm: `lightningcss` and its platform packages). MPL 2.0 explicitly lists
  GPL-3.0 as a compatible secondary license (section 3.3). Files under MPL stay under MPL.
- `Unicode-3.0` (the ICU4X family of crates) is a permissive Unicode license.
  The FSF recognizes it as compatible with the GPL.
- `CDLA-Permissive-2.0` (`webpki-roots`, `webpki-root-certs`) is a permissive
  license for data (root certificates). It puts no limits on distribution.
- `LGPL-3.0` (`@breezystack/lamejs`, used for MP3 encoding) is compatible with GPL-3.0:
  LGPLv3 is designed to be combined with GPLv3, and the library remains under its own license.
- `MIT OR Apache-2.0 OR LGPL-2.1-or-later` (`r-efi`) can be used under the MIT or Apache-2.0
  option; both are compatible with GPL-3.0.
- `CC-BY-4.0` (`caniuse-lite`) is a browser database. It is used only at
  build time (Browserslist) and does not end up in the shipped binary.
- For dual licenses like `MIT OR Apache-2.0` we use either the MIT or the
  Apache-2.0 option. Both are compatible with GPL-3.0 (Apache-2.0 is compatible with
  version 3 of the GPL specifically, not with version 2).

## Vendored code in the repository

- `src/vendor/mine3d` is the source of the 3D skin preview engine
  [mine3d-embedded](https://github.com/studioberry-hub/mine3d-embedded) (Undefined
  Studio), license **MIT**. The license text is next to it in `src/vendor/mine3d/LICENSE`.
  The vendored engine reports version `0.3.4` and is built together with the frontend.
  It is adapted for the launcher: skin textures are loaded by the launcher, and the engine
  is used for the lobby/wardrobe character, animations and cosmetics.

  The engine relies on the npm packages [three.js](https://github.com/mrdoob/three.js),
  [skin3d](https://github.com/cosmic-fi/skin3d) and
  [skinview-utils](https://github.com/bs-community/skinview-utils). All are under **MIT**.

## Fonts

All fonts in `public/fonts/` are under the **SIL Open Font License 1.1**. The full text
is in [`public/fonts/OFL.txt`](public/fonts/OFL.txt):

| Font | Files | Copyright holder |
| --- | --- | --- |
| Manrope | `Manrope-cyrillic.woff2`, `Manrope-latin.woff2` | The Manrope Project Authors, 2018 |
| Geist | `Geist-Variable.woff2` | The Geist Project Authors, 2024 (Vercel) |
| Unbounded | `Unbounded-cyrillic.woff2`, `Unbounded-latin.woff2` | The Unbounded Project Authors, 2022 |
| Monocraft | `Monocraft-nametag.woff2` | Idrees Hassan, 2022 |
| Oswald | `oswald-cyrillic.woff2`, `oswald-latin.woff2` | The Oswald Project Authors |

OFL 1.1 is compatible with the GPL: fonts are separate works. They are distributed
under their own license and do not make the program a derivative of them.

## Music

The radio tracks listed in [src/state/music.ts](src/state/music.ts) and the holiday track
`public/music/chip-christmas.ogg` are works of other people under free licenses.
The GPL does not apply to them:

- "Chibi Ninja", "Jumpshot", "HHavok", "A Night Of Dizzy Spells":
  Music: Eric Skiff, Resistor Anthems, https://ericskiff.com/music/,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- "Secret Base": PPEAK (Preston Peak), "FREE Action Chiptune Music Pack",
  https://opengameart.org/content/free-action-chiptune-music-pack,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- "Starlight City": Zane Little,
  https://opengameart.org/content/starlight-city-loop-included,
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- "Level 2": Juhani Junkala (SubspaceAudio), "5 Chiptunes (Action)",
  https://opengameart.org/content/5-chiptunes-action,
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- "Jingle Bells · We Wish You a Merry Christmas": Epoch 8-bit, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/),
  `public/music/chip-christmas.ogg`.

The radio tracks are played by the launcher's media system from `media/music/`; the holiday
track is shipped in `public/music/chip-christmas.ogg`.

## Other resources

- Background images and videos (`public/bg/`, `public/lobby/`, `public/hero-*.png`), block
  icons (`public/block-icons/`), interface sounds (`public/sounds/`), brand images and other
  design materials: see [TRADEMARK.md](TRADEMARK.md). Cheese Studio brand assets are not covered
  by the GPL.
- Epoch Launcher contains portions derived from Millida Launcher, Copyright (C) 2024-2026 Millida,
  licensed under GPL-3.0-only; see [NOTICE](NOTICE).
- Minecraft, Mojang/Microsoft resources, and CurseForge/Modrinth content
  are not distributed by the launcher. It only downloads them from the official sources
  to the user's machine.

## Dependencies

### Rust (crates.io)

| License | Packages |
| --- | --- |
| `MIT OR Apache-2.0` | 298 |
| `MIT` | 132 |
| `Apache-2.0 OR MIT` | 62 |
| `Unicode-3.0` | 31 |
| `Zlib OR Apache-2.0 OR MIT` | 19 |
| `MIT/Apache-2.0` | 14 |
| `Apache-2.0 OR ISC OR MIT` | 6 |
| `Unlicense OR MIT` | 6 |
| `Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT` | 5 |
| `ISC` | 5 |
| `MIT OR Apache-2.0 OR Zlib` | 5 |
| `MPL-2.0` | 5 |
| `Apache-2.0` | 4 |
| `Apache-2.0/MIT` | 4 |
| `BSD-3-Clause` | 3 |
| `CDLA-Permissive-2.0` | 3 |
| `MIT OR Apache-2.0 OR LGPL-2.1-or-later` | 3 |
| `(MIT OR Apache-2.0) AND Unicode-3.0` | 2 |
| `BSD-2-Clause OR Apache-2.0 OR MIT` | 2 |
| `BSD-3-Clause OR Apache-2.0` | 2 |
| `BSD-3-Clause OR MIT OR Apache-2.0` | 2 |
| `MIT OR Zlib OR Apache-2.0` | 2 |
| `Unlicense/MIT` | 2 |
| `Zlib` | 2 |
| `0BSD OR MIT OR Apache-2.0` | 1 |
| `Apache-2.0 / MIT` | 1 |
| `Apache-2.0 AND ISC` | 1 |
| `Apache-2.0 AND MIT` | 1 |
| `Apache-2.0 OR BSL-1.0` | 1 |
| `Apache-2.0 WITH LLVM-exception` | 1 |
| `BSD-3-Clause AND MIT` | 1 |
| `BSD-3-Clause/MIT` | 1 |
| `CC0-1.0 OR MIT-0 OR Apache-2.0` | 1 |

**Total: 628**

<details>
<summary>Full package list</summary>

**MIT OR Apache-2.0** (298)

- `aead 0.6.1`
- `aes 0.9.4`
- `android_system_properties 0.1.7`
- `anyhow 1.0.105`
- `arbitrary 1.5.0`
- `async-broadcast 0.7.2`
- `async-compression 0.4.54`
- `async-recursion 1.2.0`
- `async-trait 0.1.92`
- `base64 0.21.7`
- `base64 0.22.1`
- `base64 0.23.1`
- `bitflags 2.13.1`
- `bitflags 2.13.2`
- `block-buffer 0.10.4`
- `block-buffer 0.12.2`
- `bumpalo 3.20.3`
- `bumpalo 3.20.4`
- `camino 1.2.6`
- `cargo-platform 0.3.3`
- `cc 1.13.0`
- `cc 1.4.4`
- `cfg-expr 0.20.11`
- `cfg-if 1.0.4`
- `cfg-if 1.0.5`
- `chacha20 0.10.2`
- `chrono 0.4.45`
- `cipher 0.5.2`
- `compression-codecs 0.4.49`
- `compression-core 0.4.34`
- `cookie 0.18.3`
- `core-foundation 0.10.1`
- `core-foundation 0.9.4`
- `core-foundation-sys 0.8.7`
- `core-graphics 0.25.0`
- `core-graphics-types 0.2.0`
- `cpubits 0.1.1`
- `cpufeatures 0.2.17`
- `cpufeatures 0.3.1`
- `crc32fast 1.5.6`
- `crossbeam-channel 0.5.17`
- `crossbeam-utils 0.8.23`
- `crypto-common 0.1.7`
- `crypto-common 0.2.2`
- `ctr 0.10.1`
- `deranged 0.5.9`
- `derive_arbitrary 1.5.0`
- `digest 0.10.7`
- `digest 0.11.3`
- `dirs 6.0.0`
- `dirs 7.0.0`
- `dirs-sys 0.5.0`
- `displaydoc 0.2.7`
- `dtoa 1.0.11`
- `dyn-clone 1.0.20`
- `embed_plist 1.2.2`
- `enumflags2 0.7.12`
- `enumflags2_derive 0.7.12`
- `erased-serde 0.4.11`
- `errno 0.3.15`
- `fdeflate 0.3.7`
- `field-offset 0.3.6`
- `find-msvc-tools 0.1.11`
- `find-msvc-tools 0.1.17`
- `flate2 1.1.11`
- `form_urlencoded 1.2.2`
- `form_urlencoded 1.2.3`
- `futures-channel 0.3.34`
- `futures-core 0.3.34`
- `futures-executor 0.3.34`
- `futures-io 0.3.34`
- `futures-macro 0.3.34`
- `futures-sink 0.3.34`
- `futures-task 0.3.34`
- `futures-util 0.3.34`
- `getrandom 0.2.17`
- `getrandom 0.3.4`
- `getrandom 0.4.3`
- `getrandom 0.4.4`
- `glob 0.3.4`
- `hashbrown 0.12.3`
- `hashbrown 0.17.1`
- `hashbrown 0.17.2`
- `heck 0.5.0`
- `hermit-abi 0.5.3`
- `hex 0.4.3`
- `hkdf 0.13.0`
- `hmac 0.13.0`
- `html5ever 0.40.1`
- `http 1.5.0`
- `http 1.6.0`
- `httparse 1.10.1`
- `hybrid-array 0.4.15`
- `iana-time-zone 0.1.65`
- `iana-time-zone-haiku 0.1.2`
- `idna 1.1.0`
- `image 0.25.10`
- `inout 0.2.6`
- `ipnet 2.12.1`
- `ipnet 2.12.3`
- `itoa 1.0.18`
- `itoa 1.0.19`
- `jni 0.22.4`
- `jni-macros 0.22.4`
- `jni-sys 0.3.1`
- `jni-sys 0.4.1`
- `jni-sys-macros 0.4.1`
- `js-sys 0.3.104`
- `js-sys 0.3.107`
- `jsonptr 0.8.2`
- `keyboard-types 0.8.3`
- `libc 0.2.189`
- `libc 0.2.191`
- `lock_api 0.4.14`
- `log 0.4.34`
- `log 0.4.35`
- `markup5ever 0.40.0`
- `md-5 0.10.6`
- `mime 0.3.18`
- `ndk 0.9.0`
- `ndk-context 0.1.1`
- `ndk-sys 0.6.0+11769913`
- `num-conv 0.2.2`
- `num-traits 0.2.19`
- `once_cell 1.21.4`
- `openssl-probe 0.2.1`
- `openssl-probe 0.2.2`
- `ordered-stream 0.2.0`
- `osakit 0.3.1`
- `parking_lot 0.12.5`
- `parking_lot_core 0.9.12`
- `percent-encoding 2.3.2`
- `piper 0.2.5`
- `pkg-config 0.3.34`
- `png 0.18.1`
- `powerfmt 0.2.1`
- `ppv-lite86 0.2.21`
- `proc-macro-crate 3.5.0`
- `proc-macro2 1.0.107`
- `quinn 0.11.11`
- `quinn 0.11.12`
- `quinn-proto 0.11.17`
- `quinn-proto 0.11.19`
- `quinn-udp 0.5.15`
- `quinn-udp 0.5.16`
- `quote 1.0.47`
- `rand 0.10.2`
- `rand 0.10.4`
- `rand 0.9.5`
- `rand_chacha 0.9.0`
- `rand_core 0.10.1`
- `rand_core 0.9.5`
- `rand_pcg 0.10.2`
- `rand_pcg 0.10.3`
- `regex 1.13.2`
- `regex-automata 0.4.19`
- `regex-syntax 0.8.12`
- `reqwest 0.12.28`
- `reqwest 0.13.5`
- `rustc_version 0.4.1`
- `rustls-pki-types 1.15.1`
- `rustls-pki-types 1.16.0`
- `rustls-platform-verifier 0.7.1`
- `rustls-platform-verifier-android 0.2.0`
- `rustversion 1.0.23`
- `scopeguard 1.2.0`
- `security-framework 3.7.0`
- `security-framework-sys 2.17.0`
- `semver 1.0.28`
- `serde 1.0.229`
- `serde_core 1.0.229`
- `serde_derive 1.0.229`
- `serde_derive_internals 0.29.1`
- `serde_json 1.0.151`
- `serde_json 1.0.157`
- `serde_repr 0.1.21`
- `serde_spanned 1.1.1`
- `serde_spanned 1.1.3`
- `serde_with 3.25.0`
- `serde_with_macros 3.25.0`
- `serde-untagged 0.1.9`
- `serialize-to-javascript 0.1.2`
- `serialize-to-javascript-impl 0.1.2`
- `servo_arc 0.5.0`
- `sha1 0.10.7`
- `sha2 0.11.3`
- `shlex 2.0.1`
- `signal-hook-registry 1.4.9`
- `simdutf8 0.1.5`
- `siphasher 1.0.4`
- `smallvec 1.15.2`
- `smallvec 1.16.6`
- `socket2 0.6.5`
- `softbuffer 0.4.8`
- `stable_deref_trait 1.2.1`
- `string_cache 0.11.0`
- `string_cache_codegen 0.11.2`
- `swift-rs 1.0.9`
- `syn 2.0.119`
- `syn 3.0.10`
- `syn 3.0.4`
- `system-configuration 0.7.0`
- `system-configuration-sys 0.6.0`
- `system-deps 7.0.8`
- `system-deps 9.0.1`
- `tao-macros 0.1.4`
- `tar 0.4.46`
- `tempfile 3.27.0`
- `tendril 0.5.1`
- `thiserror 1.0.69`
- `thiserror 2.0.20`
- `thiserror 2.0.21`
- `thiserror-impl 1.0.69`
- `thiserror-impl 2.0.20`
- `thiserror-impl 2.0.21`
- `time 0.3.55`
- `time-core 0.1.9`
- `time-macros 0.2.32`
- `tokio-rustls 0.26.4`
- `tokio-rustls 0.26.6`
- `toml 1.1.4+spec-1.1.0`
- `toml 1.2.3+spec-1.1.0`
- `toml_datetime 1.1.1+spec-1.1.0`
- `toml_datetime 1.1.3+spec-1.1.0`
- `toml_edit 0.25.21+spec-1.1.0`
- `toml_parser 1.1.3+spec-1.1.0`
- `toml_parser 1.1.7+spec-1.1.0`
- `toml_writer 1.1.2+spec-1.1.0`
- `toml_writer 1.2.0+spec-1.1.0`
- `tray-icon 0.27.0`
- `typeid 1.0.3`
- `typenum 1.20.1`
- `unicode-segmentation 1.13.3`
- `universal-hash 0.6.1`
- `url 2.5.8`
- `url 2.5.9`
- `wasm-bindgen 0.2.127`
- `wasm-bindgen 0.2.130`
- `wasm-bindgen-futures 0.4.77`
- `wasm-bindgen-futures 0.4.80`
- `wasm-bindgen-macro 0.2.127`
- `wasm-bindgen-macro 0.2.130`
- `wasm-bindgen-macro-support 0.2.127`
- `wasm-bindgen-macro-support 0.2.130`
- `wasm-bindgen-shared 0.2.127`
- `wasm-bindgen-shared 0.2.130`
- `wasm-streams 0.5.0`
- `web_atoms 0.3.0`
- `web-sys 0.3.104`
- `web-sys 0.3.107`
- `web-time 1.1.0`
- `windows 0.62.2`
- `windows_aarch64_gnullvm 0.42.2`
- `windows_aarch64_gnullvm 0.52.6`
- `windows_aarch64_gnullvm 0.53.1`
- `windows_aarch64_msvc 0.42.2`
- `windows_aarch64_msvc 0.52.6`
- `windows_aarch64_msvc 0.53.1`
- `windows_i686_gnu 0.42.2`
- `windows_i686_gnu 0.52.6`
- `windows_i686_gnu 0.53.1`
- `windows_i686_gnullvm 0.52.6`
- `windows_i686_gnullvm 0.53.1`
- `windows_i686_msvc 0.42.2`
- `windows_i686_msvc 0.52.6`
- `windows_i686_msvc 0.53.1`
- `windows_x86_64_gnu 0.42.2`
- `windows_x86_64_gnu 0.52.6`
- `windows_x86_64_gnu 0.53.1`
- `windows_x86_64_gnullvm 0.42.2`
- `windows_x86_64_gnullvm 0.52.6`
- `windows_x86_64_gnullvm 0.53.1`
- `windows_x86_64_msvc 0.42.2`
- `windows_x86_64_msvc 0.52.6`
- `windows_x86_64_msvc 0.53.1`
- `windows-collections 0.3.2`
- `windows-core 0.62.2`
- `windows-future 0.3.2`
- `windows-implement 0.60.2`
- `windows-interface 0.59.3`
- `windows-link 0.101.0`
- `windows-link 0.2.1`
- `windows-numerics 0.3.1`
- `windows-registry 0.6.1`
- `windows-result 0.4.1`
- `windows-strings 0.5.1`
- `windows-sys 0.101.0`
- `windows-sys 0.45.0`
- `windows-sys 0.52.0`
- `windows-sys 0.59.0`
- `windows-sys 0.60.2`
- `windows-sys 0.61.2`
- `windows-targets 0.42.2`
- `windows-targets 0.52.6`
- `windows-targets 0.53.5`
- `windows-threading 0.2.1`
- `windows-version 0.1.7`
- `xattr 1.7.0`

**MIT** (132)

- `ashpd 0.11.1`
- `atk 0.19.0`
- `atk-sys 0.19.0`
- `block2 0.6.2`
- `bytes 1.12.1`
- `bytes 1.12.2`
- `cairo-rs 0.22.11`
- `cairo-sys-rs 0.22.9`
- `cargo_metadata 0.23.1`
- `cfb 0.14.0`
- `cfb 0.7.3`
- `cfg_aliases 0.2.2`
- `combine 4.6.9`
- `darling 0.24.1`
- `darling_core 0.24.1`
- `darling_macro 0.24.1`
- `derive_more 2.1.1`
- `derive_more-impl 2.1.1`
- `dlib 0.5.3`
- `dlopen2 0.8.2`
- `dlopen2_derive 0.4.3`
- `dom_query 0.30.0`
- `embed-resource 3.0.12`
- `endi 1.1.1`
- `gdk 0.19.0`
- `gdk-pixbuf 0.22.11`
- `gdk-pixbuf-sys 0.22.9`
- `gdk-sys 0.19.0`
- `gdkwayland-sys 0.19.0`
- `gdkx11 0.19.0`
- `gdkx11-sys 0.19.0`
- `generic-array 0.14.7`
- `gio 0.22.11`
- `gio-sys 0.22.11`
- `glib 0.22.11`
- `glib-macros 0.22.11`
- `glib-sys 0.22.11`
- `gobject-sys 0.22.9`
- `gtk 0.19.0`
- `gtk-sys 0.19.0`
- `gtk3-macros 0.19.0`
- `http-body 1.1.0`
- `http-body-util 0.1.5`
- `hyper 1.11.1`
- `hyper 1.13.1`
- `hyper-util 0.1.20`
- `hyper-util 0.1.21`
- `ico 0.6.0`
- `infer 0.19.0`
- `infer 0.22.0`
- `javascriptcore-rs 2.1.0`
- `javascriptcore-rs-sys 2.1.0`
- `libredox 0.1.25`
- `memoffset 0.9.1`
- `minisign-verify 0.2.5`
- `mio 1.2.2`
- `mio 1.2.5`
- `new_debug_unreachable 1.0.6`
- `objc2 0.6.5`
- `objc2-encode 4.1.0`
- `objc2-foundation 0.3.2`
- `pango 0.22.9`
- `pango-sys 0.22.11`
- `phf 0.14.0`
- `phf_codegen 0.14.0`
- `phf_generator 0.14.0`
- `phf_macros 0.14.0`
- `phf_shared 0.14.0`
- `plist 1.10.5`
- `precomputed-hash 0.1.1`
- `quick-xml 0.41.0`
- `quick-xml 0.42.0`
- `redox_syscall 0.5.18`
- `redox_users 0.5.3`
- `rfd 0.15.4`
- `schannel 0.1.29`
- `schannel 0.1.31`
- `schemars 0.8.22`
- `schemars_derive 0.8.22`
- `simd-adler32 0.3.10`
- `slab 0.4.12`
- `soup3 0.9.0`
- `soup3-sys 0.9.0`
- `strsim 0.11.1`
- `synstructure 0.13.2`
- `synstructure 0.14.0`
- `tauri-winres 0.3.7`
- `tokio 1.53.1`
- `tokio 1.54.1`
- `tokio-util 0.7.20`
- `tower 0.5.3`
- `tower-http 0.6.11`
- `tower-layer 0.3.3`
- `tower-service 0.3.3`
- `tracing 0.1.44`
- `tracing-attributes 0.1.31`
- `tracing-core 0.1.36`
- `try-lock 0.2.5`
- `uds_windows 1.2.1`
- `urlencoding 2.1.3`
- `urlpattern 0.6.0`
- `version-compare 0.2.1`
- `vswhom 0.1.0`
- `vswhom-sys 0.1.3`
- `want 0.3.1`
- `want 0.3.2`
- `wayland-backend 0.3.17`
- `wayland-client 0.31.15`
- `wayland-protocols 0.32.13`
- `wayland-scanner 0.31.11`
- `wayland-sys 0.31.11`
- `webkit2gtk 3.1.0`
- `webkit2gtk-sys 3.1.0`
- `webview2-com 0.39.1`
- `webview2-com-macros 0.8.1`
- `webview2-com-sys 0.39.1`
- `winnow 1.0.4`
- `winnow 1.0.5`
- `winreg 0.56.0`
- `winresource 0.1.31`
- `x11 2.21.0`
- `x11-dl 2.21.0`
- `zbus 5.19.0`
- `zbus_macros 5.19.0`
- `zbus_names 4.3.5`
- `zcheapstr 1.4.0`
- `zip 2.6.1`
- `zip 4.6.1`
- `zmij 1.0.23`
- `zvariant 5.15.1`
- `zvariant_derive 5.15.1`
- `zvariant_utils 4.2.0`

**Apache-2.0 OR MIT** (62)

- `aes-gcm 0.11.1`
- `async-channel 2.5.0`
- `async-executor 1.14.1`
- `async-fs 2.3.0`
- `async-io 2.6.0`
- `async-lock 3.5.0`
- `async-net 2.0.0`
- `async-process 2.6.0`
- `async-signal 0.2.15`
- `async-task 4.8.0`
- `atomic-waker 1.1.2`
- `autocfg 1.5.1`
- `bit-set 0.11.1`
- `bit-vec 0.10.2`
- `blocking 1.7.0`
- `cargo_toml 1.0.1`
- `cmov 0.5.4`
- `concurrent-queue 2.5.0`
- `const-oid 0.10.3`
- `ctor 1.0.14`
- `ctutils 0.4.9`
- `equivalent 1.0.2`
- `equivalent 1.0.3`
- `event-listener 5.4.2`
- `event-listener-strategy 0.5.4`
- `fastrand 2.5.0`
- `futures-lite 2.7.0`
- `ghash 0.6.0`
- `idna_adapter 1.2.2`
- `indexmap 1.9.3`
- `indexmap 2.14.1`
- `indexmap 2.14.2`
- `libappindicator 0.10.0`
- `libappindicator-sys 0.10.0`
- `link-section 0.19.4`
- `muda 0.22.2`
- `parking 2.2.1`
- `pin-project-lite 0.2.17`
- `pin-project-lite 0.2.19`
- `polling 3.12.0`
- `polyval 0.7.3`
- `rustc-hash 2.1.3`
- `rustc-hash 2.1.4`
- `simd_cesu8 1.2.1`
- `tauri 2.13.0`
- `tauri-build 2.8.0`
- `tauri-codegen 2.8.0`
- `tauri-macros 2.8.0`
- `tauri-plugin 2.8.1`
- `tauri-plugin-process 2.4.0`
- `tauri-plugin-updater 2.11.0`
- `tauri-runtime 2.13.0`
- `tauri-runtime-wry 2.13.0`
- `tauri-utils 2.11.1`
- `utf_types 1.0.0`
- `utf8_iter 1.0.4`
- `utf8_iter 1.1.0`
- `uuid 1.29.3`
- `window-vibrancy 0.8.1`
- `wry 0.58.2`
- `zeroize 1.9.0`
- `zeroize 1.9.2`

**Unicode-3.0** (31)

- `icu_collections 2.3.0`
- `icu_collections 2.4.0`
- `icu_locale_core 2.3.0`
- `icu_locale_core 2.4.0`
- `icu_normalizer 2.3.0`
- `icu_normalizer 2.4.0`
- `icu_normalizer_data 2.3.0`
- `icu_normalizer_data 2.4.0`
- `icu_properties 2.3.0`
- `icu_properties 2.4.0`
- `icu_properties_data 2.3.0`
- `icu_properties_data 2.4.0`
- `icu_provider 2.3.1`
- `icu_provider 2.4.0`
- `litemap 0.8.3`
- `potential_utf 0.1.6`
- `tinystr 0.8.4`
- `tinystr 0.8.5`
- `writeable 0.6.4`
- `yoke 0.8.3`
- `yoke 0.8.4`
- `yoke-derive 0.8.2`
- `yoke-derive 0.8.4`
- `zerofrom 0.1.8`
- `zerofrom-derive 0.1.7`
- `zerofrom-derive 0.1.8`
- `zerotrie 0.2.5`
- `zerovec 0.11.8`
- `zerovec 0.11.9`
- `zerovec-derive 0.11.6`
- `zerovec-derive 0.11.7`

**Zlib OR Apache-2.0 OR MIT** (19)

- `bytemuck 1.25.2`
- `dispatch2 0.3.1`
- `objc2-app-kit 0.3.2`
- `objc2-cloud-kit 0.3.2`
- `objc2-core-data 0.3.2`
- `objc2-core-foundation 0.3.2`
- `objc2-core-graphics 0.3.2`
- `objc2-core-image 0.3.2`
- `objc2-core-location 0.3.2`
- `objc2-core-text 0.3.2`
- `objc2-exception-helper 0.1.1`
- `objc2-io-surface 0.3.2`
- `objc2-osa-kit 0.3.2`
- `objc2-quartz-core 0.3.2`
- `objc2-ui-kit 0.3.2`
- `objc2-user-notifications 0.3.2`
- `objc2-web-kit 0.3.2`
- `tinyvec 1.12.0`
- `tinyvec 1.13.3`

**MIT/Apache-2.0** (14)

- `downcast-rs 1.2.1`
- `filetime 0.2.30`
- `foreign-types 0.5.0`
- `foreign-types-macros 0.2.4`
- `foreign-types-shared 0.3.1`
- `ident_case 1.0.1`
- `jni 0.21.1`
- `json-patch 5.0.0`
- `scoped-tls 1.0.1`
- `serde_urlencoded 0.7.1`
- `version_check 0.9.5`
- `winapi 0.3.9`
- `winapi-i686-pc-windows-gnu 0.4.0`
- `winapi-x86_64-pc-windows-gnu 0.4.0`

**Apache-2.0 OR ISC OR MIT** (6)

- `hyper-rustls 0.27.10`
- `hyper-rustls 0.27.9`
- `rustls 0.23.43`
- `rustls 0.23.48`
- `rustls-native-certs 0.8.4`
- `rustls-native-certs 0.8.5`

**Unlicense OR MIT** (6)

- `aho-corasick 1.1.5`
- `byteorder 1.5.1`
- `byteorder-lite 0.1.0`
- `memchr 2.8.3`
- `memchr 2.8.4`
- `winapi-util 0.1.11`

**Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT** (5)

- `linux-raw-sys 0.12.1`
- `rustix 1.1.6`
- `wasi 0.11.1+wasi-snapshot-preview1`
- `wasip2 1.0.4+wasi-0.2.12`
- `wit-bindgen 0.57.1`

**ISC** (5)

- `libloading 0.8.9`
- `libloading 0.9.1`
- `rustls-webpki 0.103.15`
- `rustls-webpki 0.103.17`
- `untrusted 0.9.0`

**MIT OR Apache-2.0 OR Zlib** (5)

- `lru-slab 0.1.2`
- `lru-slab 0.1.3`
- `raw-window-handle 0.6.2`
- `static_vcruntime 3.0.0`
- `tinyvec_macros 0.1.1`

**MPL-2.0** (5)

- `cssparser 0.38.0`
- `cssparser-macros 0.7.1`
- `dtoa-short 0.3.5`
- `option-ext 0.2.0`
- `selectors 0.41.0`

**Apache-2.0** (4)

- `sync_wrapper 1.0.2`
- `sync_wrapper 1.0.3`
- `tao 0.38.0`
- `zopfli 0.8.4`

**Apache-2.0/MIT** (4)

- `cesu8 1.1.0`
- `dbus 0.9.12`
- `libdbus-sys 0.2.7`
- `pollster 0.4.0`

**BSD-3-Clause** (3)

- `alloc-no-stdlib 3.0.0`
- `alloc-stdlib 0.3.0`
- `subtle 2.6.1`

**CDLA-Permissive-2.0** (3)

- `webpki-root-certs 1.0.12`
- `webpki-roots 1.0.12`
- `webpki-roots 1.0.9`

**MIT OR Apache-2.0 OR LGPL-2.1-or-later** (3)

- `r-efi 5.3.0`
- `r-efi 6.0.0`
- `r-efi 7.2.0`

**(MIT OR Apache-2.0) AND Unicode-3.0** (2)

- `unicode-ident 1.0.24`
- `unicode-ident 1.0.27`

**BSD-2-Clause OR Apache-2.0 OR MIT** (2)

- `zerocopy 0.8.66`
- `zerocopy-derive 0.8.66`

**BSD-3-Clause OR Apache-2.0** (2)

- `moxcms 0.8.1`
- `pxfm 0.1.30`

**BSD-3-Clause OR MIT OR Apache-2.0** (2)

- `num_enum 0.7.6`
- `num_enum_derive 0.7.6`

**MIT OR Zlib OR Apache-2.0** (2)

- `miniz_oxide 0.8.9`
- `miniz_oxide 0.9.1`

**Unlicense/MIT** (2)

- `same-file 1.0.6`
- `walkdir 2.5.1`

**Zlib** (2)

- `foldhash 0.2.0`
- `zlib-rs 0.6.9`

**0BSD OR MIT OR Apache-2.0** (1)

- `adler2 2.0.1`

**Apache-2.0 / MIT** (1)

- `fnv 1.0.7`

**Apache-2.0 AND ISC** (1)

- `ring 0.17.14`

**Apache-2.0 AND MIT** (1)

- `dpi 0.1.2`

**Apache-2.0 OR BSL-1.0** (1)

- `ryu 1.0.23`

**Apache-2.0 WITH LLVM-exception** (1)

- `target-lexicon 0.13.5`

**BSD-3-Clause AND MIT** (1)

- `brotli 9.1.5`

**BSD-3-Clause/MIT** (1)

- `brotli-decompressor 6.4.2`

**CC0-1.0 OR MIT-0 OR Apache-2.0** (1)

- `dunce 1.0.5`

</details>

### JavaScript / TypeScript (npm)

| License | Packages |
| --- | --- |
| `MIT` | 95 |
| `Apache-2.0 OR MIT` | 13 |
| `BSD-3-Clause` | 12 |
| `MPL-2.0` | 12 |
| `Apache-2.0` | 5 |
| `ISC` | 5 |
| `MIT OR Apache-2.0` | 3 |
| `0BSD` | 1 |
| `CC-BY-4.0` | 1 |
| `LGPL-3.0` | 1 |

**Total: 148**

<details>
<summary>Full package list</summary>

**MIT** (95)

- `@babel/code-frame 7.29.17`
- `@babel/compat-data 7.29.17`
- `@babel/core 7.29.17`
- `@babel/generator 7.29.17`
- `@babel/helper-compilation-targets 7.29.17`
- `@babel/helper-globals 7.29.17`
- `@babel/helper-module-imports 7.29.17`
- `@babel/helper-module-transforms 7.29.17`
- `@babel/helper-plugin-utils 7.29.17`
- `@babel/helper-string-parser 7.29.17`
- `@babel/helper-validator-identifier 7.29.17`
- `@babel/helper-validator-option 7.29.17`
- `@babel/helpers 7.29.17`
- `@babel/parser 7.29.17`
- `@babel/plugin-transform-react-jsx-self 7.29.7`
- `@babel/plugin-transform-react-jsx-source 7.29.7`
- `@babel/template 7.29.17`
- `@babel/traverse 7.29.17`
- `@babel/types 7.29.17`
- `@emnapi/core 1.11.1`
- `@emnapi/runtime 1.11.1`
- `@emnapi/wasi-threads 1.2.2`
- `@jridgewell/gen-mapping 0.3.13`
- `@jridgewell/remapping 2.3.5`
- `@jridgewell/resolve-uri 3.1.3`
- `@jridgewell/sourcemap-codec 1.6.0`
- `@jridgewell/trace-mapping 0.3.31`
- `@napi-rs/wasm-runtime 1.1.6`
- `@oxc-project/types 0.139.0`
- `@rolldown/binding-android-arm64 1.1.8`
- `@rolldown/binding-darwin-arm64 1.1.8`
- `@rolldown/binding-darwin-x64 1.1.8`
- `@rolldown/binding-freebsd-x64 1.1.8`
- `@rolldown/binding-linux-arm-gnueabihf 1.1.8`
- `@rolldown/binding-linux-arm64-gnu 1.1.8`
- `@rolldown/binding-linux-arm64-musl 1.1.8`
- `@rolldown/binding-linux-ppc64-gnu 1.1.8`
- `@rolldown/binding-linux-s390x-gnu 1.1.8`
- `@rolldown/binding-linux-x64-gnu 1.1.8`
- `@rolldown/binding-linux-x64-musl 1.1.8`
- `@rolldown/binding-openharmony-arm64 1.1.8`
- `@rolldown/binding-wasm32-wasi 1.1.8`
- `@rolldown/binding-win32-arm64-msvc 1.1.8`
- `@rolldown/binding-win32-x64-msvc 1.1.8`
- `@rolldown/pluginutils 1.0.0-rc.3`
- `@rolldown/pluginutils 1.1.1`
- `@tweenjs/tween.js 23.1.3`
- `@tybys/wasm-util 0.10.5`
- `@types/babel__core 7.20.5`
- `@types/babel__generator 7.27.0`
- `@types/babel__template 7.4.4`
- `@types/babel__traverse 7.28.0`
- `@types/bun 1.4.5`
- `@types/node 26.6.11`
- `@types/react 19.3.3`
- `@types/react-dom 19.3.0`
- `@types/stats.js 0.17.4`
- `@types/three 0.182.0`
- `@types/webxr 0.5.24`
- `@vitejs/plugin-react 5.2.0`
- `browserslist 4.29.6`
- `bun-types 1.4.5`
- `centrifuge 5.8.0`
- `convert-source-map 2.0.0`
- `csstype 3.2.4`
- `debug 4.4.3`
- `escalade 3.2.0`
- `events 3.3.0`
- `fdir 6.5.0`
- `fflate 0.8.4`
- `fsevents 2.3.3`
- `gensync 1.0.0-beta.2`
- `js-tokens 4.0.0`
- `jsesc 3.1.0`
- `json5 2.2.3`
- `meshoptimizer 0.22.0`
- `ms 2.1.3`
- `nanoid 3.3.20`
- `node-releases 2.0.67`
- `picomatch 4.0.7`
- `postcss 8.5.34`
- `react 19.3.1`
- `react-dom 19.3.1`
- `react-refresh 0.18.0`
- `rolldown 1.1.8`
- `scheduler 0.28.0`
- `skin3d 0.1.3`
- `skinview-utils 0.7.1`
- `three 0.182.0`
- `tinyglobby 0.2.17`
- `undici-types 8.14.1`
- `undici-types 8.9.0`
- `update-browserslist-db 1.4.0`
- `vite 8.1.7`
- `zustand 5.1.0`

**Apache-2.0 OR MIT** (13)

- `@tauri-apps/api 2.13.0`
- `@tauri-apps/cli 2.13.0`
- `@tauri-apps/cli-darwin-arm64 2.13.0`
- `@tauri-apps/cli-darwin-x64 2.13.0`
- `@tauri-apps/cli-linux-arm-gnueabihf 2.13.0`
- `@tauri-apps/cli-linux-arm64-gnu 2.13.0`
- `@tauri-apps/cli-linux-arm64-musl 2.13.0`
- `@tauri-apps/cli-linux-riscv64-gnu 2.13.0`
- `@tauri-apps/cli-linux-x64-gnu 2.13.0`
- `@tauri-apps/cli-linux-x64-musl 2.13.0`
- `@tauri-apps/cli-win32-arm64-msvc 2.13.0`
- `@tauri-apps/cli-win32-ia32-msvc 2.13.0`
- `@tauri-apps/cli-win32-x64-msvc 2.13.0`

**BSD-3-Clause** (12)

- `@protobufjs/aspromise 1.1.2`
- `@protobufjs/base64 1.1.2`
- `@protobufjs/codegen 2.0.5`
- `@protobufjs/eventemitter 1.1.1`
- `@protobufjs/fetch 1.1.1`
- `@protobufjs/float 1.0.2`
- `@protobufjs/path 1.1.2`
- `@protobufjs/pool 1.1.0`
- `@protobufjs/utf8 1.1.2`
- `@webgpu/types 0.1.74`
- `protobufjs 7.6.6`
- `source-map-js 1.3.0`

**MPL-2.0** (12)

- `lightningcss 1.33.0`
- `lightningcss-android-arm64 1.33.0`
- `lightningcss-darwin-arm64 1.33.0`
- `lightningcss-darwin-x64 1.33.0`
- `lightningcss-freebsd-x64 1.33.0`
- `lightningcss-linux-arm-gnueabihf 1.33.0`
- `lightningcss-linux-arm64-gnu 1.33.0`
- `lightningcss-linux-arm64-musl 1.33.0`
- `lightningcss-linux-x64-gnu 1.33.0`
- `lightningcss-linux-x64-musl 1.33.0`
- `lightningcss-win32-arm64-msvc 1.33.0`
- `lightningcss-win32-x64-msvc 1.33.0`

**Apache-2.0** (5)

- `@dimforge/rapier3d-compat 0.12.0`
- `baseline-browser-mapping 2.11.42`
- `detect-libc 2.1.2`
- `long 5.3.2`
- `typescript 5.9.3`

**ISC** (5)

- `electron-to-chromium 1.5.501`
- `lru-cache 5.1.1`
- `picocolors 1.1.1`
- `semver 6.3.2`
- `yallist 3.1.1`

**MIT OR Apache-2.0** (3)

- `@tauri-apps/plugin-clipboard-manager 2.5.0`
- `@tauri-apps/plugin-process 2.4.0`
- `@tauri-apps/plugin-updater 2.11.0`

**0BSD** (1)

- `tslib 2.9.1`

**CC-BY-4.0** (1)

- `caniuse-lite 1.0.30001832`

**LGPL-3.0** (1)

- `@breezystack/lamejs 1.2.7`

</details>
