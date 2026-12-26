# ⚡ Thunder Vision

Your projects and the agents working in them, in the browser, over Tailscale.
See where each one stands and step into its terminal from a desk, an iPad or a
phone. The terminals are tmux sessions, so closing the browser just detaches
and whatever's running keeps going.

![Thunder Vision: projects in the sidebar with plan usage below, a project's status page, and its terminal over it](docs/screenshot.png)

## Features

- **Projects are just your folders.** Every repo in `~/repos` is there, with
  nothing to register. The sidebar shows the ones with something running;
  search (⌘K) finds the rest, or creates one by the name you typed.
  [More](docs/configuration.md#projects-and-sessions).
- **Status pages.** A project opens on what its agent wrote in
  `.thunder-vision/status.html`, themed and reloading as it changes. With none,
  you see the latest commits and a button to ask for one.
  [More](docs/status-pages.md).
- **Maps.** The Map view draws the project's repo in 3D: how it grew, commit
  by commit, and what is being worked on now in each worktree.
  [More](docs/maps.md).
- **Terminal, when you want it.** The button at the bottom right opens the
  project's session over the page, or starts Claude Code there if nothing is
  running. **Side by side** docks it next to the page, **Pop out** floats it
  again.
- **One terminal per project**, and its controls are on the project in the
  sidebar: right-click it, or press its **…**, to rename the session, move the
  project or close it.
- **Worktrees belong to their project.** Their sessions and status pages show
  on it, and it says which worktrees changed in the last few minutes.
- **Busy dots** pulse while a session is printing, i.e. Claude is mid-turn.
- **More than one machine.** Run a small device process on a laptop or a
  second Mac and its projects join the same sidebar, marked with the machine
  they're on. Add one by pasting a command there, and update it with a button.
  [Devices](docs/devices.md).
- **Talk to Claude.** The mic under the terminal types what you say into the
  session: hold it and let go, or tap to start and tap to stop. A rough draft
  shows beside it as you speak, and at each pause that phrase is transcribed
  properly and typed while you keep talking. It runs whisper.cpp on your own
  machine (no cloud, no key). Nothing is sent until you press **Send** or
  Enter. [Setup](docs/configuration.md#voice).
- **Attach files from anywhere.** The paperclip next to the mic (or a drop or
  an image paste on desktop) uploads a file to the machine the project is on
  and types its path, so Claude can see a screenshot from your phone. Uploads
  go to `~/.thunder-vision/uploads/` (max 25 MB) and are cleared after a week.
- **Plan usage** in the sidebar: your session and weekly caps, as `/usage`
  shows them. [How it works](docs/plan-usage.md).
- **Machine health** in the top bar: CPU, RAM and disk of the machine the
  project is on, as percentages that turn amber or red when it struggles.
  Point at them (or tap) for the last 30 minutes; on a phone, look in your
  menu.
- **Touch friendly.** A drawer sidebar on phones and a key bar with esc, tab,
  ctrl, arrows and the other keys iOS lacks. Drag a finger to scroll back
  (with momentum; tmux's `mouse on` needed), then **Back to live**. iOS
  dictation types cleanly.
- **Your menu** at the top right: who Tailscale says you are, text size, the
  key bar, the theme, and **Devices…**: every machine, to add, update, rename
  or remove one.
- **Self-healing.** Terminals reconnect after a blip; pages reload when the
  server restarts.

| Keys    | Does                      |
| ------- | ------------------------- |
| ⌘K      | Find a project            |
| ⌥1 – ⌥9 | Jump to a running project |

With the terminal focused, everything else goes to it, tmux prefix keys
included.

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
- A device on another machine answers only the hub: it needs that machine's own
  secret and refuses anything sent by a browser.
  [More](docs/devices.md#who-gets-in).
- Status pages can run any script, so they and maps are served from another
  port that can't reach the terminals.
  [More](docs/status-pages.md#the-second-port).
- `allowed_logins` narrows it to your own Tailscale login when others share
  the tailnet. [Configuration](docs/configuration.md).

## Docs

- [Configuration](docs/configuration.md): settings, voice, projects, releases
- [Devices](docs/devices.md): adding a laptop or another machine
- [Status pages](docs/status-pages.md): HTML reports from your agents
- [Maps](docs/maps.md): the repo in 3D, past and present
- [Plan usage](docs/plan-usage.md): where the numbers come from
- [Development](docs/development.md): architecture, API, checks
- [Troubleshooting](docs/troubleshooting.md)

## License

MIT. See [LICENSE](LICENSE).
