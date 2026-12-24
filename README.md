# ⚡ Thunder Vision

Your tmux sessions as browser tabs, over Tailscale. Drive long-running Claude
Code sessions from a desk, an iPad or a phone, no terminal app needed. Closing
the browser just detaches, so whatever's running keeps going.

![Thunder Vision: tmux sessions in the sidebar, a terminal, the Terminal, Status and Map switch, machine health and plan usage](docs/screenshot.png)

## Features

- **Tabs are tmux sessions.** Sessions made anywhere show up within 2s, and
  each has its own bookmarkable URL.
- **More than one machine.** Run a small device process on a laptop or a
  second Mac and its sessions join the same sidebar. Every row shows which
  machine it lives on. [Devices](docs/devices.md).
- **Busy dots** pulse while a session is printing, i.e. Claude is mid-turn.
- **Drag to reorder** sessions (by the grip on touch, or Move up / down in a
  row's menu). The order is stored in tmux itself, so it survives restarts
  and renames without touching what runs inside.
- **New session palette** (⌘K): pick the machine and a folder, type a new
  name or path, or paste a git URL to clone. Optionally name the session
  yourself and run a start command like `claude`.
- **Several sessions per repo.** Start another in a folder that already has
  one and give it a label: `my-app`, `my-app-fix-login`, `my-app-2`.
  [More](docs/configuration.md#sessions-and-the-palette).
- **Plan usage** in the sidebar: your session and weekly caps, as `/usage`
  shows them. [How it works](docs/plan-usage.md).
- **Status pages.** An agent writes `.thunder-vision/status.html` in its
  project and it shows in the Status tab beside the terminal, themed and
  reloading as it changes. [More](docs/status-pages.md).
- **Maps.** The Map tab draws the session's repo in 3D: how it grew, commit by
  commit, and what is being worked on now in each worktree.
  [More](docs/maps.md).
- **Machine health** above the terminal: CPU, RAM and disk of the machine the
  session is on, as percentages that turn amber or red when it struggles. Point
  at them (or tap) for the last 30 minutes; on a phone, look in your menu.
- **Touch friendly.** A drawer sidebar on phones and a key bar with esc, tab,
  ctrl, arrows and the other keys iOS lacks. Drag a finger to scroll back
  (with momentum; tmux's `mouse on` needed), then **Back to live**. iOS
  dictation types cleanly.
- **Talk to Claude.** The mic above the terminal types what you say into the
  session: hold it and let go, or tap to start and tap to stop. A rough draft
  shows over the terminal as you speak, and at each pause that phrase is
  transcribed properly and typed while you keep talking. It runs whisper.cpp
  on your own machine (no cloud, no key) and never presses Enter.
  [Setup](docs/configuration.md#voice).
- **Attach files from anywhere.** The paperclip next to the mic (or a drop or
  an image paste on desktop) uploads a file to the machine the session is on
  and types its path, so Claude can see a screenshot from your phone. Uploads
  go to `~/.thunder-vision/uploads/` (max 25 MB) and are cleared after a week.
- **Your menu** at the top right: who Tailscale says you are, text size, the
  key bar, the theme, and each device with whether it's reachable.
- **Self-healing.** Terminals reconnect after a blip; pages reload when the
  server restarts.

| Keys    | Does                                            |
| ------- | ----------------------------------------------- |
| ⌘K, +   | New session (Tab on a row for name and command) |
| ⌥1 – ⌥9 | Jump to tab 1–9                                 |

Everything else goes to the terminal, tmux prefix keys included.

## Quick start

You need macOS ([or Linux](docs/configuration.md#linux)), Node 22+, pnpm, tmux,
git and [Tailscale](https://tailscale.com/download) on the host, and Tailscale
on each device you'll use.

```sh
brew install node pnpm tmux git
git clone https://github.com/Mandalorian007/thunder-vision && cd thunder-vision
pnpm install
pnpm release                  # build it and start it: http://127.0.0.1:7700
```

`pnpm release` builds a copy outside this folder and installs launchd agents
that start it at login. It keeps running, and nothing you edit here touches
it until the next `pnpm release`.

**Put it on your tailnet.** Turn on MagicDNS and HTTPS certificates in
Tailscale's [DNS settings](https://login.tailscale.com/admin/dns). With the Mac
app, turn on its **Install CLI** setting so `tailscale` works in a terminal.
Then:

```sh
tailscale serve --bg --https=7700 http://127.0.0.1:7700
tailscale serve --bg --https=7702 http://127.0.0.1:7702   # status pages and maps
tailscale serve status        # must say "(tailnet only)"
```

Open `https://<machine>.<tailnet>.ts.net:7700` from any device on the tailnet.
On iOS, **Share → Add to Home Screen** makes it full-screen.

**Update** with `git pull && pnpm release`; `pnpm release rollback` undoes it.

For the plan usage meters, be logged in to Claude Code as the same user. It
runs with no settings at all; to change any, see
[configuration](docs/configuration.md).

## Security

This is a shell with no login of its own. Tailscale is the lock:

- Both processes listen on `127.0.0.1` only, so `tailscale serve` is the way
  in. Anything that reaches the port gets a shell as you, including other
  accounts on a shared Mac.
- **Never use `tailscale funnel`**, which makes a port public.
- It answers only to `localhost` and `*.ts.net` names, and only to requests
  from its own pages, so other sites in your browser can't drive it. A raw
  Tailscale IP or LAN name gets `403 unknown host`.
- A device on another machine answers only the hub: it needs a shared secret
  and refuses anything sent by a browser. [More](docs/devices.md#who-gets-in).
- Status pages can run any script, so they and maps are served from another
  port that can't reach the terminals.
  [More](docs/status-pages.md#the-second-port).
- `allowed_logins` narrows it to your own Tailscale login when others share
  the tailnet. [Configuration](docs/configuration.md).

## Docs

- [Configuration](docs/configuration.md): settings, voice, releases, launchd
- [Devices](docs/devices.md): adding a laptop or another machine
- [Status pages](docs/status-pages.md): HTML reports beside the terminal
- [Maps](docs/maps.md): the repo in 3D, past and present
- [Plan usage](docs/plan-usage.md): where the numbers come from
- [Development](docs/development.md): architecture, API, checks
- [Troubleshooting](docs/troubleshooting.md)

## License

MIT. See [LICENSE](LICENSE).
