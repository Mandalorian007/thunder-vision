# Development

The app is two processes, a hub and a device ([devices](devices.md)).
`pnpm dev` runs both under `tsx watch` on their own ports, 7701 and 7711,
beside the released app on 7700 / 7710. They share your tmux, so the sessions
are real, but nothing you break reaches the live pages.

| You edit                                               | What happens                                               |
| ------------------------------------------------------ | ---------------------------------------------------------- |
| `src/app`, `src/features`, `src/components`, `src/lib` | Next HMR updates open pages in place                       |
| `server.ts`, `src/hub`, `next.config.ts`               | Hub restarts; terminals reconnect, pages reload themselves |
| `device.ts`, `src/device`, the config file             | Device restarts; terminals reconnect                       |
| `src/node`, `src/shared`                               | Whichever of the two uses the file restarts                |

Before calling a change done:

```sh
npx prettier --write src server.ts device.ts
npx tsc --noEmit
pnpm lint
pnpm build        # safe while dev runs: dev uses .next/dev, build uses .next
```

CI runs lint, build and `tsc` on pushes to main and on pull requests.
`pnpm release` puts the result live; see
[configuration](configuration.md#releases-and-launchd-macos).

To see two devices on one machine, start a second device on another port
(`TV_DEVICE_PORT`) with its own tmux server (`TMUX_BIN` pointing at a wrapper
for `tmux -L other`), and name it under `[devices]` as
`other = "http://127.0.0.1:<port>"`.

## Where code goes

Three programs share this repo: the hub, the device and the page. The folder says
which one a file belongs to.

| Folder in `src/` | Holds                                                                          | May import                                                             |
| ---------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `hub/`           | what runs once, beside the pages                                               | `node`, `shared`                                                       |
| `device/`        | what runs on every machine                                                     | `node`, `shared`                                                       |
| `node/`          | what both processes need (Node.js, not "a machine")                            | `shared`                                                               |
| `shared/`        | what hub, device and page agree on: types, names, limits                       | nothing, packages included                                             |
| `app/`           | Next's routes, kept thin                                                       | `hub`, `node`, `shared`; the page also `features`, `components`, `lib` |
| `features/`      | the page, by what you see: `shell`, `projects`, `terminal`, `views`, `devices` | `components`, `lib`, `shared`; only `shell` uses the others            |
| `components/`    | pieces several features use; `ui/` is shadcn's                                 | `lib`, `shared`                                                        |
| `lib/`           | browser helpers several features use                                           | `shared`                                                               |

### Who may import whom

Lint enforces the last column (`eslint.config.mjs`), type imports included. The
hub and the device never import each other: they talk over HTTP, and what they
agree on goes in `shared/`. `server.ts` and `device.ts` follow the hub's and the
device's rows, and scripts may use only `node/config.mjs`.

### Naming

- Files are kebab-case. A server file is named for its concept, without
  repeating the folder: `device/api.ts`. A component's file is named for what it
  exports, in full, so it reads well in a tab: `terminal/terminal-panel.tsx`
  exports `TerminalPanel`. A hook's is `use-….ts`.
- The same name in two folders is the same concept: `shared/projects.ts` is what
  they agree on, `device/projects.ts` does the work.
- A helper starts beside its one user, and moves to `components/` or `lib/` when
  a second feature needs it.
- One word per concept: a **device** is a machine, a **report** is an HTML file
  an agent wrote ("status page" to the user), a **view** is Status or Map, a
  **session** is tmux's and the **terminal** shows it.
- Import with `@/` in `app` and across the page's folders, `./` within a feature,
  and relative paths in `hub`, `device`, `node` and `shared`.

## How it fits together

```
browser ──https──▶ tailscale serve ──▶ server.ts, the hub (127.0.0.1:7700)
                                        ├─ /ws/pty    → pty-relay ─┐
                                        ├─ /api/*     → devices.ts ┤
                                        ├─ the pages (Next)        │
                                        └─ :7702 pages and maps ───┤
                                                                   ▼
                                  device.ts (127.0.0.1:7710, one per machine)
                                        ├─ WS /v1/pty → pty-bridge: tmux attach in node-pty
                                        └─ /v1/*      → api: projects, tmux, uploads,
                                                         status pages, maps
```

Opening a terminal opens a WebSocket to the hub, which opens one to the session's
device, which runs `tmux attach` in a pty (node-pty). Closing the page kills
only that tmux client, so the session lives on. The hub asks every device for
its projects and sessions on the page's 2s refresh; one that misses is shown as
away, with its projects as last seen, and retried in the background every 10s,
so a sleeping laptop doesn't slow the list.

The hub:

- `server.ts`: Next.js, the `/ws/pty` upgrade, Host, origin, cross-site and
  Funnel guards, and the `X-TV-Boot` header pages use to spot a restart
- `src/hub/devices.ts`: the list of devices (its own, `[devices]`, and those
  in `paired.ts`), `ask()` to call one, and `fleet()`, every device's projects
  and sessions merged; `pty-relay.ts` pipes a browser socket to a device's
- `src/hub/pairing.ts`: the one-time code, and letting a machine join
- `src/app/api/`: `fleet` is the poll; `projects`, `sessions`, `commits`,
  `stats`, `uploads`, `reports` and `maps` relay to a device (`onDevice` in
  `src/hub/relay.ts`); `usage`, `transcribe` and `devices` (all but `update`)
  are the hub's own
- `src/hub/reports-site.ts`: [status pages](status-pages.md) on their own
  port, relayed from the device; adds the theme and reload script
  (`report-theme.ts`) to HTML on its way out. Also [maps](maps.md), under
  `/_map/<device>/`: only the paths in `MAP_FILE` are passed on
- `src/hub/usage.ts`: plan usage and account, via the Agent SDK; the
  last good check is kept in `usage.json` across restarts
- `src/hub/transcribe.ts`: a phrase (16 kHz WAV from the page) → text,
  on a warm `whisper-server` (`whisper.ts` starts one per model and stops it
  when idle), falling back to ffmpeg + `whisper-cli`

The device:

- `device.ts`: plain `http` + `ws`, no Next; lets in only the hub
  (`rejectReason`: secret, no `Origin`, known host, allowed login)
- `src/device/api.ts`: its HTTP calls, as one `Request → Response`
  function
- `src/device/pty-bridge.ts`: one `tmux attach` pty per WebSocket; closes the
  pty fd node-pty 1.1.0 leaks on each macOS spawn (remove at node-pty 1.2)
- `src/device/tmux.ts`: `list-sessions` parsing; new / rename / kill; the
  agent is started via `send-keys`; the sidebar order, kept on each session as the
  `@tv_order` user option (it follows renames and touches nothing running)
- `src/device/projects.ts`: what counts as a project, which one a session
  belongs to, when each was last touched, its latest commits, and which of its
  worktrees are being worked in. Calls name a project by its folder, and
  `findProject` accepts only a listed one. `makeProject` adds an empty repo
- `src/device/repos.ts`: the repo, branch and worktrees behind a folder, read
  from `.git` with no `git` call, so listing every project stays cheap enough
  for the poll
- `src/device/reports.ts`: finds a project's `.thunder-vision/` and those of
  its worktrees, adds each README (`report-readme.ts`) and `.gitignore`, and
  reads files out of it and nowhere else
- `src/device/maps.ts`: Holoscape's page server for the Map view, in a worker
  thread (`maps-worker.mjs`, plus `maps-build.mjs` for each first map; run from
  `src/` unbundled, since Holoscape is ESM). Its live feed is an event stream,
  so replies are piped (`stream.ts`), not buffered. It writes to
  `~/.holoscape`; set `HOLOSCAPE_HOME` to try things in a library of your own
- `src/device/stats.ts`: CPU, memory and disk every 10s, the last 30 minutes
  kept in memory and in `~/.thunder-vision/stats/<port>.jsonl`, so a restart
  or a deploy keeps them. On a Mac, memory is Activity
  Monitor's "Memory Used", and its color follows the system's memory pressure
  rather than the percentage
- `src/device/update.ts`: the Update button: pulls and releases the checkout
  named in the release's `.source` (`release.sh` writes it), in a tmux session
- `src/device/uploads.ts`: files from the paperclip, saved under
  `~/.thunder-vision/uploads/` with shell-safe names and pruned after a week

Both processes (`src/node/`), and what the page shares with them
(`src/shared/`):

- `src/node/config.mjs`: reads `~/.thunder-vision/config.toml` into the
  environment variables the code uses (`env.ts` runs it first thing);
  `scripts/config.mjs` hands the same settings to the shell scripts
- `src/node/secret.ts`: this machine's device secret, made on first use
- `src/node/data.ts`: the data folder and the JSON read / write helpers
- `src/node/http.ts`: replies, and the same-origin check; `origin.ts`: which hosts
  and origins are let in; `stream.ts`: piping a reply through
- `src/shared/devices.ts`: `Fleet` (`Device`, `Project`, `Session`), their ids and
  the protocol version; `src/shared/projects.ts`: what a device says about a
  project, and the search; `src/shared/names.ts`: session and new project names,
  shared by the page and the device; `src/shared/reports.ts`: the status page
  convention and addresses; `src/shared/protocol.ts`: WebSocket messages, close
  codes and the upload limit; `src/shared/usage.ts`: plan usage
- `scripts/`: `release.sh` and `install-launchd.sh` (with `lib.sh`),
  `pair.mjs` (`pnpm pair`, on a [new machine](devices.md#add-a-machine)),
  `bundle.mjs` (esbuild: `server.ts` and `device.ts` → `dist/*.cjs`),
  `dev.mjs` (`pnpm dev`)

The page (`src/features/`):

- `shell/`: `thunder-vision.tsx` holds which project and view are open, where the
  terminal sits, and every change to the fleet; `use-fleet.ts` is the poll,
  `use-project-hash.ts` the project in the address, `use-shortcuts.ts` the
  keyboard, `top-bar.tsx` the bar. `user-menu.tsx`: the menu at the top right (who
  you are per Tailscale's headers, the machine's health on a phone, display
  settings, devices, the release); `usage-meters.tsx`: plan usage
- `projects/`: `project-sidebar.tsx`, the projects and their search;
  `sortable.tsx`, the drag-to-reorder (dnd-kit: the whole row with a mouse, a grip
  on touch, Move up / down in the menus); `project-menu.tsx`, an open project's
  menu (right-click, long-press or its "…"), and `project-dialogs.tsx`, what it
  asks: a new name for the session, or whether to close the project
- `views/`: `view-switch.tsx`, `status-view.tsx` and `map-view.tsx`, each view in
  a `page-frame.tsx` from the second port
- `terminal/`: `terminal-panel.tsx`, the terminal over or beside the page, with
  the row for files, voice and Send. Every width it takes
  resizes tmux for all attached screens, so it doesn't animate, a drag of the
  divider counts on release, and a closed panel keeps its size.
  `terminal-pane.tsx`: one xterm and its WebSocket; `voice-button.tsx` and
  `attach-button.tsx`: the mic and paperclip; `voice.ts`: the mic's pure side (the
  hold-or-tap gesture, cutting at pauses, downsampling, WAV, dropping what whisper
  says to silence)
- `devices/`: `devices-dialog.tsx`, every machine, and adding, updating, renaming
  or removing one; `device-stats.tsx`, a machine's health as three percentages in
  the top bar, with half-hour charts

`src/components/logo.tsx` is the mark, also in `src/app/icon.svg` and the other
icons.

A busy dot pulses while a session's window printed output in the last 5s.

## API

Mutating calls take JSON and need a same-origin `Origin` header, except `join`,
which a browser can't make and which needs the code.

| Call                            | Body                                               | Returns                 |
| ------------------------------- | -------------------------------------------------- | ----------------------- |
| `GET /api/fleet`                |                                                    | fleet                   |
| `POST /api/sessions`            | `{device, dir, prompt?}` (its first message)       | 201 `{name, …fleet}`    |
| `PATCH /api/sessions`           | `{device, name, to}`                               | `{name, …fleet}`        |
| `DELETE /api/sessions`          | `{device, name}`                                   | fleet                   |
| `POST /api/sessions/live`       | `{device, name}` (leave copy mode)                 | fleet                   |
| `PUT /api/sessions/order`       | `{ids}` (sidebar order; the rest follow)           | fleet                   |
| `POST /api/projects`            | `{device, name}` (a new, empty repo in its `root`) | `{dir, …fleet}`         |
| `POST /api/reports`             | `{device, dir}` (make its `.thunder-vision/`)      | fleet                   |
| `POST /api/maps`                | `{device, dir}` (make its repo's map, if need be)  | `{map, …fleet}`         |
| `GET /api/commits?device=&dir=` |                                                    | the latest `Commit[]`   |
| `GET /api/stats?device=`        |                                                    | `Stats` or `null`       |
| `GET /api/usage`                |                                                    | `Usage` or `null`       |
| `POST /api/usage`               |                                                    | same, checked now       |
| `POST /api/uploads?device=`     | the file as the body, `X-File-Name` header         | `{path}` on that device |
| `POST /api/devices/code`        |                                                    | `{code, expiresAt}`     |
| `POST /api/devices/join`        | `{code, name, url, secret?}` (from `pnpm pair`)    | `{id}`                  |
| `POST /api/devices/update`      | `{device}`                                         | 202 fleet               |
| `PATCH /api/devices`            | `{device, to}`                                     | `{id, …fleet}`          |
| `DELETE /api/devices`           | `{device}`                                         | fleet                   |
| `POST /api/transcribe`          | audio as the body (`?draft=1`, `?warm=1`)          | `{text}`                |

A session's `id` is `device:name`, a project's `device:~/repos/my-app`. "fleet"
is `{devices, projects, sessions}`, so the page updates from any reply. Each
device entry says whether it is `online` and, if not, the `problem` to show.

`/api/transcribe` takes 16 kHz mono WAV (the page sends that) or any format
ffmpeg reads, with its `Content-Type`. `?draft=1` is the quick pass of the
phrase so far (WAV only, 503 without `whisper-server`); `?warm=1`, with no
body, starts the models and returns 204.

`dir` is a project's folder exactly as the fleet lists it; anything else is a 404. A new session takes the folder's name, with `-2`, `-3`… if that's taken,
and `prompt` is the agent's first message. Errors come back as `{error}` with
400 (bad input), 403 (cross-site, unknown host), 404 (no such project, session
or device), 409 (name taken; includes `{name}`), 501 (the device is too old for
that call), 502 (the device didn't answer) or 504 (it is taking too long).

`WS /ws/pty?device=<id>&session=<name>&cols=<n>&rows=<n>` streams raw terminal output.
Send `{"t":"i","d":"…"}` for input and `{"t":"r","cols":n,"rows":n}` on resize.
Close code 4000 means the tmux client exited (killed or detached), 4404 means
no such session, 4502 that the device can't be reached (the page keeps
trying); the page reconnects on anything else.

The device's own API (`/v1/fleet`, `/v1/projects`, `/v1/sessions`,
`/v1/sessions/order`, `/v1/sessions/live`, `/v1/commits`, `/v1/stats`,
`/v1/uploads`, `/v1/reports`, `/v1/maps`, `/v1/update`, `WS /v1/pty`) mirrors
these without the `device` field, takes `Authorization: Bearer <secret>`, and
is only ever called by a hub. Two calls have no twin above, since the second
port makes them: `GET /v1/reports?path=` (a file from a `.thunder-vision/`) and
`GET /v1/maps/<file>`.
