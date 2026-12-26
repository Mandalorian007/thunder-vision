<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Thunder Vision — notes for agents

A Next.js + shadcn UI for your projects and the agents (tmux sessions) working
in them, served to a tailnet. Read `README.md` first
(setup, features, security), then `docs/development.md` for the layout and the
API, and `docs/devices.md` for the hub / device split. Settings live outside
the repo, in `~/.thunder-vision/config.toml` (see `config.example.toml` and
`docs/configuration.md`); keep machine-specific values (paths, logins,
hostnames) out of tracked files.

## The live app runs a release, not this folder

homelab-ci deploys this repo (`.homelab.yml`): a push to `main` runs
`scripts/release.sh` on the target device. It snapshots the checkout into
`~/.thunder-vision/releases/<id>`, builds it there, tries it on spare ports,
points `releases/current` at it, and rolls back by itself if the health check
fails; the launchd agents run from `current`. So edits here reach nobody until
pushed to `main`, and a deploy is a short visible blip (terminals reconnect,
pages reload on the `X-TV-Boot` header). Push when the user asks or the task
calls for it, not as a way to test. `pnpm release` runs the same script by
hand; use it only when homelab-ci can't.

- Two processes: the hub (`server.ts`: Next, the pages, relays) and a device
  (`device.ts`: this machine's projects, tmux, ptys, uploads). The hub never
  touches tmux itself.
- `pnpm dev` runs both with live reload on ports 7701 / 7711, beside the live
  app. Test there.
- `hl rollback` redeploys the previous sha; on the device, `pnpm release
rollback` goes back one and `pnpm release list` shows what's kept.
- Logs: `~/Library/Logs/thunder-vision.log` (hub) and
  `thunder-vision-device.log`. Restart:
  `launchctl kickstart -k gui/$(id -u)/<label>` (add `.device` for the
  device; the label is `launchd_label` in the config file, default
  `local.thunder-vision`).

## Checks before calling something done

```sh
npx prettier --write src server.ts device.ts
npx tsc --noEmit     # TS6053 on .next/dev/types = dev server mid-regen; rerun
pnpm lint
pnpm build           # must be warning-free; safe alongside dev (.next vs .next/dev)
                     # (NODE_ENV=production pnpm build if the shell sets NODE_ENV)
```

Then exercise it on `pnpm dev` (http://127.0.0.1:7701), and through the
tailnet URL once deployed: the origin checks key off `x-forwarded-host`, so
curl calls need a matching `Origin` header. Clean up any test sessions
(`tmux kill-session -t =name`) and folders you made. Opening a real session in
a test browser resizes it for the user, so use a tmux server of your own:
`TMUX_BIN` pointing at a wrapper for `tmux -L other`, and `TV_AGENT` at a stub.

## Conventions and gotchas

- The folder under `src/` says which program code belongs to (`hub`, `device`,
  `node` for both, `shared` for those and the page) or, in `features/`, which
  part of the page. Lint refuses an import that crosses them. Where a new file
  goes, and what to call it: `docs/development.md`, "Where code goes".
- pnpm only. Don't commit unless asked.
- A new setting goes in `SETTINGS` in `src/node/config.mjs` (config key →
  the environment variable the code reads) and in `config.example.toml`.
  That file is plain JS because the shell scripts read it too
  (`scripts/config.mjs`). There is no `.env`.
- Plan usage comes from the Agent SDK (`src/hub/usage.ts`), which lets
  Claude Code use its own login. Don't read the Claude login token or call the
  undocumented `/api/oauth/usage` endpoint: Anthropic's terms bar third-party
  tools from using those credentials. Don't add a status line or hooks to the
  user's Claude sessions to collect data either.
- The SDK spawns its own `claude` binary, so it stays in
  `serverExternalPackages` (`next.config.ts`). Client components import only
  `src/shared/usage.ts`; importing `src/hub/usage.ts` would pull the SDK into
  the browser bundle.
- Never move either process off `127.0.0.1` or onto a Tailscale Funnel port.
  Keep the same-origin checks on the hub's WebSocket upgrades and mutating API
  calls. The device is the one endpoint that isn't same-origin, on purpose:
  it takes the hub's calls instead, so it must keep refusing anything with an
  `Origin` header and anything without the shared secret (`rejectReason` in
  `device.ts`).
- Status pages (`docs/status-pages.md`) run arbitrary scripts, so they stay on
  the reports port, never on the hub's origin, and `readReport` serves only
  the inside of a project's `.thunder-vision/`. `~/.thunder-vision` holds the
  shared secret and must stay refused. The convention is described in
  `report-readme.ts` and `skills/status-report/`; keep the two in step.
- Maps (`docs/maps.md`) come from the `holoscape` package (npm's `holoscope`
  is someone else's). They stay on the reports port too, and `MAP_FILE` in
  `reports-site.ts` lists every path passed on to the device; keep it a list.
  Make maps with `ai: false`: naming sends the repo's details to Claude, so
  only the user starts that. Test with `HOLOSCAPE_HOME` set to a scratch
  folder, since `~/.holoscape` is the user's library.
- Anything that touches tmux, a pty or the machine's files belongs in the
  device (`src/device/api.ts`) with a relay in the hub; bump
  `DEVICE_PROTOCOL` when the two would disagree. Projects are identified by
  `device:~/folder` and sessions by `device:name` (`projectId`, `sessionId` in
  `src/shared/devices.ts`) everywhere in the UI.
- Other machines join by `pnpm pair` (`scripts/pair.mjs`, `pairing.ts`), each
  with its own secret, kept in `~/.thunder-vision/devices.json`. To try it
  without touching this machine's agents or Tailscale, run a copy of the script
  beside a stub `release.sh`, with `TV_DEVICE_URL`, `TV_CONFIG` and
  `TV_DATA_DIR` set.
- The app is about projects; sessions are what runs in one. Projects are found,
  never registered (`src/device/projects.ts`); creating one only makes a repo in
  the root, by a plain name (`toProjectName`). Anything else a device does is to
  a folder it lists (`findProject`), never to a path as given. The poll
  lists them all every 2 seconds, so read files there and don't start
  `git` (looking for active worktrees runs apart from it).
- A terminal's size is shared by every screen attached to the session. Don't
  animate its width or mount it before it is opened.
- tmux targets: `=name` for exact session match, `=name:` for `send-keys`.
  Strip `TMUX` / `TMUX_PANE` from the env (`cleanEnv()` in `src/device/tmux.ts`)
  so commands work when the server itself runs inside tmux.
- Session naming lives in `src/shared/names.ts` and is shared by client and
  server; change it there, never in one place only.
- Runtime filesystem paths in server code need `/*turbopackIgnore: true*/`,
  or the build tries to trace the home folder (see `src/device/repos.ts`).
- Touch matters as much as desktop: size with the `pointer-coarse:` variant,
  don't hide controls behind hover only, and don't steal focus into the
  terminal on touch devices (it pops the iOS keyboard).
- shadcn components in `src/components/ui/` are generated; when adding one with
  the CLI, decline overwrites of existing files.
