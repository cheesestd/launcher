# Telemetry

Russian version: [TELEMETRY.ru.md](TELEMETRY.ru.md)

The launcher sends events about its own operation to `https://api.cheesestd.xyz/v2/launcher/telemetry`:
versions, hardware, launches, installs, errors, game crashes, screen transitions and button clicks.
Events are tied to a random install id, not to your Epoch account: the server stores events by `installId`
and does not write the account id into telemetry. The statistics switch is in the build page:
**Options → Launcher → Statistics** ("Параметры" → блок «Лаунчер» → «Статистика»). Statistics are on by default.

## Why we need it

Without error and crash events, we learn about a breakage only when someone writes to support.

- Errors are grouped by code and place (`error_groups`), so the admin panel shows the frequency, affected
  versions and open/fixed status of a failure instead of a pile of reports.
- Launch events show on which step the game failed (prepare, Java, download, launch), which loader, Java and
  hardware it happened on, and which host was unreachable.
- Device data shows which systems we are actually tested on: OS and version, GPU, RAM, CPU, disk kind.
- Performance samples show slow startup, long frames, WebView memory and slow screens.
- Screen views, impressions and clicks show which screens and buttons people find and which they do not.

## What is sent

Every batch carries a device block: install id, session id, OS and version, architecture, launcher version,
system language, time zone, screen resolution, CPU model, core and thread count, RAM size, graphics card name,
interface layout (`lobby` or `classic`), whether a Microsoft licence account is linked (a boolean), the chosen
graphics preset (`auto`, `none`, `potato`, `low`, `standard`, `high` or `epic`; `auto` by default), and the
number of builds and mods. A batch is sent every 5 minutes, when the window is hidden and on exit; the queue
keeps up to 200 events and sends up to 100 per request ([src/lib/telemetry.ts](src/lib/telemetry.ts)).

| Event | What is inside | Why |
|---|---|---|
| `app_start`, `app_exit`, `perf` (`window_reopen`) | boot time, session length, reopen time after the window was unloaded | slow startup and window recovery |
| `game_launch`, `game_exit` | build tag, Minecraft version, loader, managed pack slug and version, modpack slug, where "Play" was pressed from, duration; on failure the code, kind, stage and failing host; on exit the applied launch fix | why the game does not start |
| `content_install` | dependency/content step id, source, result, duration | broken installs |
| `error` | `where`, truncated error code (up to 120 characters), error kind, extra fields such as step, provider, stage, pack; repeated identical failures are sent at most once per minute | sign-in, install, update and launch failures |
| `account_link` | sign-in method: `epoch` or `microsoft` | which sign-in methods work |
| `feedback_send` | feedback kind, text length, rating (if any), outcome | feedback usage |
| `screen_view`, `impression` | screen, previous screen, section, card ids (joined up to 118 characters), count | what people find and what they do not |
| `ui_click` | screen, section, element label, id, kind, position, `data-src`/`data-mode`/`data-badge` attributes | which buttons go unnoticed |
| `perf` | long frames (`jank`) and their screen/visit; screen open time; WebView memory; disk kind (`ssd`, `hdd` or `unknown`, once per version); update check/download duration and result, KB; `slow_demote`; `horizon_fallback` reason | slow launches, slow disks and slow screens |
| `gfx_preset` | chosen graphics preset (`auto`, `none`, `potato`, `low`, `standard`, `high`, `epic`), scope (`global` or `build`), build tag when chosen for a build, action (`optimize`, `revert`) | which preset players choose |

The label in `ui_click` comes from `data-track`, `aria-label`, `title` or the button text: up to 40 characters,
digits are replaced with `#`, and strings containing `@` are dropped ([src/lib/uiClick.ts](src/lib/uiClick.ts)).
Clicks inside elements marked `data-private` record only the screen and the word `private`. A session records
at most 3000 clicks, and repeated clicks on the same element within 400 ms are deduplicated.

### Heartbeat

A separate request `POST https://api.cheesestd.xyz/v2/launcher/heartbeat` reports that the launcher is online.
It is sent when the status changes (launcher start, lobby, game launch, game exit), no more often than once
every 40 seconds. Body: install id, status (`idle` or `playing`), OS, launcher version, locale, time zone,
build tag, Minecraft version and the server name/address when a game is running on a server. The admin panel
uses it to show how many launchers are online and playing right now.

### Error reports

When statistics are enabled, the launcher sends error reports to `POST https://api.cheesestd.xyz/v2/errors`:
game crashes, core command failures, install failures, window/promise errors and native crash records read
from the launcher data folder. A report contains `source`, `level`, `name`, `message` (up to 500 characters),
`stack` (up to 12 000 characters), `release` (`launcher@<version>`), `url` (`catalog-pack:<slug>` when
applicable) and `context`: build tag, Minecraft version, loader, Java version and source, RAM choice, OS,
architecture, suspicious mods, applied actions ([src/lib/crash.ts](src/lib/crash.ts)). The number of reports
is limited per channel (5 crashes, 8 core failures, 5 install failures).

## What is tied to a person

- **Install id.** A random UUID created on first launch and stored in the webview `localStorage` under the key
  `m-install-id`. It does not change until you clear the app data. The server uses it to join events and
  heartbeats from one install.
- **Session id.** A new UUID on every launch.
- **Account.** Telemetry events are stored by install id; the Epoch account id is not written into telemetry
  events or device rows. The request itself goes through the launcher core, which adds the Epoch token when
  you are signed in.
- **IP and country.** The telemetry intake code does not record the IP address in the telemetry tables. As
  with any HTTP request, the server can see the IP in request metadata, rate limiting and system logs.
- **Presence for friends.** Separately, when you are signed in to an Epoch account, the launcher sends a
  presence heartbeat to `/friends/presence/heartbeat` with your status, server, nickname, build tag and linked
  Discord id. This is a friends-list feature, not statistics; the statistics switch does not affect it.
- **Local files.** While statistics are on, the install id is also passed to the core for the heartbeat. The
  queue of unsent events lives in `localStorage` under `m-telemetry-queue`. The statistics preference is kept
  in `ui-prefs.json` and `m-telemetry-off`.

Server-side retention: launcher events are deleted after 90 days, heartbeats after 30 days, expired device
codes and old cosmetics requests after 7 days. The `devices` row is updated on each batch and is not deleted
by the retention job; error groups keep aggregate counts and excerpts. The database is MariaDB on Cheese
Studio servers and is accessible only to administrators.

## What is not sent

- Passwords and tokens: Bearer values, access tokens, JWTs and similar patterns are removed from text
  ([src/lib/errorReport.ts](src/lib/errorReport.ts), `redactSecrets`).
- The user folder: `C:\Users\<name>`, `/home/<name>` and similar paths are replaced with `<user>`
  ([src/lib/telemetryPrivacy.ts](src/lib/telemetryPrivacy.ts), `scrubPaths`).
- The name of your own build: events carry a catalog slug or a 32-bit hash of the name (`buildTag`,
  `custom:<hash>`); in crash reports and failure texts the profile name and nickname are replaced with
  `<build>` and `<nick>`, and argument names are hashed (`h:<hash>`).
- The text of feedback and bug reports: the telemetry event contains only the kind, length, rating and result.
  The text itself is sent only when you press Send in the feedback form (`/launcher/feedback` or
  `/bug-reports`).
- File contents, worlds, screenshots, key presses and clipboard contents. There are no telemetry fields for
  them. Sharing a game log is a separate explicit action: pressing "Share" in the build page uploads the log
  file to `POST /launcher/logs` and returns a CDN link.

## How to turn it off

Open the build page → **Options** → the **Launcher** block → turn off **Statistics**. The switch is saved in
`ui-prefs.json` (`m-telemetry-off` = `1`), clears the unsent queue and stops events, heartbeat and error
reports. The launcher also asks the server to forget this install:
`POST https://api.cheesestd.xyz/v2/launcher/telemetry/forget` with the install id. It deletes the install's
events, heartbeats and device row and recalculates the counters of the affected error groups. If there is no
network at that moment, the request is repeated on the next start (`m-telemetry-forget`). Sign-in, updates,
catalog requests and explicit log sharing continue to work.

## How to check

- Client: [src/lib/telemetry.ts](src/lib/telemetry.ts), `track`, `push`, `send`, `liveBeat`; privacy helpers:
  [src/lib/telemetryPrivacy.ts](src/lib/telemetryPrivacy.ts). Clicks: [src/lib/uiTrack.ts](src/lib/uiTrack.ts),
  [src/lib/uiClick.ts](src/lib/uiClick.ts). Errors: [src/lib/crash.ts](src/lib/crash.ts).
- Intake endpoint: `POST https://api.cheesestd.xyz/v2/launcher/telemetry`, JSON body `{device, events}`. The
  request goes through the Rust core, so it does not appear in the browser DevTools. You can watch it through
  a system proxy (mitmproxy) or in the `m-telemetry-queue` queue in the webview's `localStorage`.
- Building from source: [BUILDING.md](BUILDING.md).

## The in-game mod

Epoch Launcher does not install a telemetry mod into Minecraft and does not collect game-side events.
