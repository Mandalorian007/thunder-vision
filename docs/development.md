# Development

`pnpm dev` (and the launchd dev mode) runs `server.ts` under `tsx watch`:

| You edit                                               | What happens                                                  |
| ------------------------------------------------------ | ------------------------------------------------------------- |
| `src/app/**`, `src/components/**`, `src/lib/**`        | Next HMR updates open pages in place                          |
| `server.ts`, `src/server/**`, `next.config.ts`, `.env` | Server restarts; terminals reconnect, pages reload themselves |

A compile error shows Next's error overlay instead of the app, so keep another
way in (a `prod` install on another port, or plain ssh) while working on the
UI.

Before calling a change done:

```sh
npx prettier --write src server.ts
npx tsc --noEmit
pnpm lint
pnpm build        # safe while dev runs: dev uses .next/dev, build uses .next
```

CI runs lint, build and `tsc` on pushes to main and on pull requests.

## How it fits together

```
browser ──https──▶ tailscale serve ──▶ server.ts (127.0.0.1:7700)
                                        ├─ /ws/pty         → pty-bridge: tmux attach in node-pty
                                        ├─ /ws/log         → log-tail: a workflow run's log
                                        ├─ /_next/hmr      → Next dev (HMR)
                                        └─ everything else → Next app + /api routes
```

Opening a tab runs `tmux attach` in a pty (node-pty) and streams it to xterm.js
over a WebSocket. Closing the page kills only that tmux client, so the session
lives on.

- `server.ts`: custom Node server. Next.js, the `/ws/pty` upgrade, Host,
  origin, cross-site and Funnel guards, and the `X-TV-Boot` header pages use to
  spot a restart
- `src/server/pty-bridge.ts`: one `tmux attach` pty per WebSocket; closes the
  pty fd node-pty 1.1.0 leaks on each macOS spawn (remove at node-pty 1.2)
- `src/server/tmux.ts`: `list-sessions` parsing; new / rename / kill; start
  commands via `send-keys`; the sidebar order, kept on each session as the
  `@tv_order` user option (it follows renames and touches nothing running)
- `src/server/repos.ts`: folder listing under `TV_ROOT`, path resolution,
  mkdir / `git init` / `git clone`
- `src/server/usage.ts`: plan usage and account, via the Agent SDK; the
  last good check is kept in `usage.json` across restarts
- `src/server/workflows.ts`: finds and parses workflow files (repo and local),
  schedule state, the sidebar order (`order.json`), the run store, starting, stopping and pruning runs, kept
  worktrees; `scheduler.ts`: a 20s tick in `server.ts` that starts due runs;
  `workflow-runner.ts`: one detached process per run (worktree, steps,
  timeout, outputs, Claude's stream-json → readable log); `log-tail.ts`:
  `/ws/log`; `data.ts`: `DATA_DIR` and the one-time move from `.thunder/`
- `bin/tv-claude`: `claude -p` in auto mode with stream-json, on PATH in steps
- `src/server/transcribe.ts`: a phrase (16 kHz WAV from the page) → text,
  on a warm `whisper-server` (`whisper.ts` starts one per model and stops it
  when idle), falling back to ffmpeg + `whisper-cli`; `src/lib/voice.ts`
  holds the page's side, pure: the hold-or-tap gesture, cutting at pauses,
  downsampling, WAV and dropping what whisper says to silence;
  `voice-button.tsx` taps the mic, shows the live draft (`VoiceCaption`) and
  types each phrase in order
- `src/server/uploads.ts`: files from the paperclip, saved under
  `~/.thunder-vision/uploads/` with shell-safe names and pruned after a week
- `src/server/overview/`: the Overview tab. `resolve.ts` maps tmux panes to
  Claude sessions (`~/.claude/sessions/<pid>.json`) and their transcripts;
  `facts.ts` parses a transcript incrementally into agents, events and PRs
  (`state.json` per pane, re-parsed when `STATE_V` changes); `digest.ts`
  turns it into the Haiku input with `[eN]` line ids; `summary.ts` runs the
  locked, schema-checked `claude -p` call and resolves citations; `index.ts`
  serves the routes, the per-session interval (`@tv_overview_every`) and
  `overviewTick()`, called from the scheduler. `src/lib/overview.ts` holds
  the shared types
- `src/lib/workflows.ts`: workflow and run types, cron → words, the
  `$TV_OUTPUT` parser, shared with the UI; `src/lib/open-session.ts`: opening
  a tmux session from the UI (Continue in session, Edit with Claude)
- `src/lib/names.ts`: session naming, shared by the palette preview and the
  server; `src/lib/protocol.ts`: WebSocket messages and close codes
- `src/app/api/`: `sessions`, `dirs`, `usage`, `workflows`, `runs`,
  `overview`, `uploads` and `transcribe` routes
- `src/components/`: `thunder-vision.tsx` (shell, polling, dialogs),
  `session-sidebar.tsx`, `settings-menu.tsx`, `usage-meters.tsx`,
  `new-session-palette.tsx`, `rename-dialog.tsx`, `terminal-pane.tsx`,
  `key-bar.tsx`, `voice-button.tsx` and `attach-button.tsx` (the mic and
  paperclip at the top right), `overview-view.tsx` (the Overview tab),
  `rich-text.tsx` (markdown for reports and summaries), and for workflows `workflow-list.tsx`, `workflow-view.tsx`,
  `new-workflow-dialog.tsx`, `log-terminal.tsx`, `run-dots.tsx`;
  `sortable.tsx` is the drag-to-reorder shared by both lists (dnd-kit: the
  whole row with a mouse, a grip on touch, Move up / down in the menus); `ui/`
  is shadcn

Workflow and Overview state is all in files, never in memory: the scheduler (loaded by
`server.ts`) and the API routes (bundled by Next) are separate copies of the
module, and runs outlive server restarts. A `running` run whose runner pid is
gone is marked `lost` when next read.

A tab's busy dot pulses while its window printed output in the last 5s.

## API

Mutating calls take JSON and need a same-origin `Origin` header.

| Call                         | Body                                            | Returns                 |
| ---------------------------- | ----------------------------------------------- | ----------------------- |
| `GET /api/sessions`          |                                                 | `TmuxSession[]`         |
| `POST /api/sessions`         | `{dir, create?, git?, clone?, name?, command?}` | 201 `{name, sessions}`  |
| `PATCH /api/sessions`        | `{name, to}`                                    | `{name, sessions}`      |
| `DELETE /api/sessions`       | `{name}`                                        | `{sessions}`            |
| `POST /api/sessions/live`    | `{name}` (leave copy mode)                      | `{sessions}`            |
| `PUT /api/sessions/order`    | `{names}` (sidebar order; the rest follow)      | `{sessions}`            |
| `GET /api/dirs`              |                                                 | folders under `TV_ROOT` |
| `GET /api/usage`             |                                                 | `Usage` or `null`       |
| `POST /api/usage`            |                                                 | same, checked now       |
| `GET /api/workflows`         |                                                 | `WorkflowSummary[]`     |
| `POST /api/workflows`        | `{dir, name}` (writes a template)               | 201 `{id, file, …}`     |
| `PATCH /api/workflows`       | `{id, enabled}` (pause / resume the schedule)   | `{workflows}`           |
| `PUT /api/workflows/order`   | `{ids}` (sidebar order; the rest follow)        | `{workflows}`           |
| `GET /api/runs?workflow=`    | `&run=` for one: `{run, summary, artifacts}`    | `Run[]`, newest first   |
| `POST /api/runs`             | `{workflow, inputs?}` (run now)                 | `{run, runs}`           |
| `PATCH /api/runs`            | `{workflow, run, action: "stop" \| "discard"}`  | `{runs}`                |
| `DELETE /api/runs`           | `{workflow, run?}` (one, or all finished)       | `{runs}`                |
| `GET /api/runs/artifact`     | `?workflow=&run=&path=`                         | the file                |
| `GET /api/overview`          | `?session=`                                     | `{facts, summary}`      |
| `POST /api/overview`         | `{session}` (mark what's there as seen)         | `{ok}`                  |
| `POST /api/overview/refresh` | `{session}` (summarize now)                     | `{started}`             |
| `POST /api/overview/refresh` | `{session, every}` (0, 15, 30, 60 or 360 min)   | `{ok}`                  |
| `POST /api/uploads`          | the file as the body, `X-File-Name` header      | `{path}` on this Mac    |
| `POST /api/transcribe`       | audio as the body (`?draft=1`, `?warm=1`)       | `{text}`                |

`/api/transcribe` takes 16 kHz mono WAV (the page sends that) or any format
ffmpeg reads, with its `Content-Type`. `?draft=1` is the quick pass of the
phrase so far (WAV only, 503 without `whisper-server`); `?warm=1`, with no
body, starts the models and returns 204.

`dir` is relative to `TV_ROOT`, or a `~/…` / absolute path. Errors come back as
`{error}` with 400 (bad folder, git failure), 403 (cross-site, unknown host),
404 (no such session) or 409 (name taken; includes `{name}`).

`WS /ws/pty?session=<name>&cols=<n>&rows=<n>` streams raw terminal output.
Send `{"t":"i","d":"…"}` for input and `{"t":"r","cols":n,"rows":n}` on resize.
Close code 4000 means the tmux client exited (killed or detached), 4404 means
no such session; the page reconnects on anything else.

`WS /ws/log?workflow=<id>&run=<id>[&step=<n>]` streams a run's `output.log`
(the last 2MB, then new output), or just step `n`'s part of it (0-based). It
closes with 4000 once the run (or step) has finished, or 4404 for no such
run.
