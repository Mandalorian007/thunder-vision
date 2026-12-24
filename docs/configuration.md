# Configuration

- [Settings](#settings)
- [Voice](#voice)
- [Sessions and the palette](#sessions-and-the-palette)
- [Releases and launchd](#releases-and-launchd-macos)
- [Linux](#linux)
- [Tailscale notes](#tailscale-notes)

## Settings

Settings live in one file per machine, outside the repo:
`~/.thunder-vision/config.toml`. Every line is optional, and with no file you
get the defaults. [`config.example.toml`](../config.example.toml) lists them
all with comments; copy what you need from it.

```toml
name = "mini"
root = "~/code"
allowed_logins = ["you@github"]

[devices]
laptop = "https://laptop.your-tailnet.ts.net:7710"
```

The hub and the device read the file when they start, so
[restart them](#releases-and-launchd-macos) after a change. A mistake stops
them from starting rather than being ignored; the log names the setting.

| Setting              | Default                  | Purpose                                                |
| -------------------- | ------------------------ | ------------------------------------------------------ |
| `name`               | _(host name)_            | What the sidebar calls this machine                    |
| `role`               | `"hub"`                  | `"device"` on a machine that only lends its sessions   |
| `root`               | `"~/repos"`              | Folders the palette lists; new folders land here       |
| `allowed_logins`     | _(anyone on tailnet)_    | List of Tailscale logins allowed in                    |
| `data_dir`           | `"~/.thunder-vision"`    | Releases, uploads, last plan usage check, stats        |
| `launchd_label`      | `"local.thunder-vision"` | Label of the launchd agents                            |
| `hub.port`           | `7700`                   | Hub port, always on `127.0.0.1` ([why][sec])           |
| `hub.reports_port`   | _(hub port + 2)_         | [Status pages][st] and maps, also on `127.0.0.1`       |
| `device.port`        | `7710`                   | Device port, always on `127.0.0.1`                     |
| `device.secret`      | _(a file, made once)_    | What the hub shows devices ([more][dev])               |
| `[devices]`          | _(none)_                 | Other machines, as `name = "https://host.ts.net:7710"` |
| `bin.tmux`           | `tmux`                   | tmux binary (a release bakes in the one on PATH)       |
| `bin.claude`         | _(bundled with SDK)_     | `claude` for the plan usage check ([more][usage])      |
| `bin.whisper_server` | `whisper-server`         | whisper.cpp server, kept warm while you talk           |
| `bin.whisper`        | `whisper-cli`            | Fallback when the server won't start                   |
| `bin.ffmpeg`         | `ffmpeg`                 | ffmpeg, for clips that aren't already 16 kHz WAV       |
| `voice.model`        | _(see [Voice](#voice))_  | whisper.cpp model for the mic                          |
| `voice.draft_model`  | _(see [Voice](#voice))_  | Faster model for the live draft while you talk         |
| `voice.lang`         | `"en"`                   | Spoken language (`"auto"` to detect)                   |
| `dev.port`           | `7701`                   | `pnpm dev` hub port (`dev.device_port`: `7711`)        |
| `dev.reports_port`   | _(dev port + 2)_         | `pnpm dev` port for status pages and maps              |

`allowed_logins` checks the `Tailscale-User-Login` header that
`tailscale serve` adds, so it only means something behind `tailscale serve`:
anything reaching the port directly could forge the header. List your
tailnet's logins with `tailscale status --json | jq -r '.User[].LoginName'`.

Each setting is also an environment variable (`SETTINGS` in
`src/server/config.mjs` maps them), and a variable that is set wins over the
file. That is for one-off runs: the launchd agents only see the file.
`TV_CONFIG` points at a different file.

[sec]: ../README.md#security
[usage]: plan-usage.md
[dev]: devices.md
[st]: status-pages.md

## Voice

The mic button transcribes on the hub's machine with [whisper.cpp], so it needs
whisper.cpp and two models: an accurate one for the text that gets typed, and
a fast one for the grey draft you watch while you talk.

```sh
brew install whisper-cpp ffmpeg
mkdir -p ~/.whisper && cd ~/.whisper
base=https://huggingface.co/ggerganov/whisper.cpp/resolve/main
curl -LO $base/ggml-large-v3-turbo-q5_0.bin   # typed text, 574 MB
curl -LO $base/ggml-base.en.bin               # live draft, 148 MB
```

How it runs: the page records raw 16 kHz audio. About every half second it
sends the phrase so far for a draft (`base.en`, ~0.1s), and at each pause it
sends the whole phrase for the final pass (`large-v3-turbo`, ~1s), which is
typed in. The app starts one `whisper-server` per model on a free loopback
port when the mic opens (~0.25s), and stops them a minute after the last
phrase, so the ~1 GB they hold is only used while you talk. Without
`whisper-server` it falls back to one `whisper-cli` run per phrase, with no
drafts.

Without `voice.model` the final pass uses the first of these in
`~/.whisper`: `ggml-large-v3-turbo-q5_0.bin` (good with code words), the other
`large-v3-turbo` builds, `ggml-small.en.bin`, `ggml-base.en.bin`. Without
`voice.draft_model` drafts use `ggml-base.en.bin`, `ggml-base.bin`,
`ggml-tiny.en.bin` or `ggml-small.en.bin`, else the final model (about a
draft a second).

The browser only offers the mic on the `https://` tailnet address, and asks
for permission the first time. On iOS, if you said no, allow it again under
Settings → Apps → Safari → Microphone (or the site's aA menu).

[whisper.cpp]: https://github.com/ggml-org/whisper.cpp

## Sessions and the palette

The palette (⌘K or **+**) shows the machines along its top (pick where the
session starts; one that is away is greyed out) and that machine's folders
under `root`, two levels deep, with a dot and a count on any that already
hold sessions. You can also type:

- a new name → **Create** it under `root`, optionally with `git init`
- a `~/…` or `/…` path → start there (created if missing)
- a git URL (`https://…`, `git@…`, `ssh://…`) → **Clone** into
  `<root>/<repo>` and start there

**Tab** on a row (the sliders button on touch) opens its options: the
session name, a start command (recent ones plus `claude`, `claude --resume`,
`claude --continue`) and `git init`.

**More than one session in a folder.** Picking a folder that already has a
session opens the options instead of starting straight away. Switch to one
that's there, or start another and give it a label: sessions in `my-app` are
named `my-app`, then `my-app-<label>` (`my-app-fix-login`), or `my-app-2`,
`my-app-3`… with no label. To name a session yourself, type it in the
**Name** box at the top of the palette before picking the folder, or in the
session name field of the options card. With a label, the start commands offer
`claude --worktree <label>`, so Claude Code makes its own worktree under the
same name. The sidebar shows the repo and branch each session is actually in.

Rename and kill a session from its tab's ⋯ menu, or right-click / long-press
the tab. Text size, the key bar and the theme are in the menu behind your
picture at the top right, remembered per browser.

## Releases and launchd (macOS)

The live app never runs from the folder you edit. `pnpm release`:

1. copies this folder as it is on disk (committed or not, minus ignored
   files) to `~/.thunder-vision/releases/<time>-<commit>`,
2. installs and builds there,
3. starts that build on spare ports to see that it answers,
4. points `releases/current` at it and reinstalls the launchd agents, which
   run from `current`,
5. checks the live ports, and switches back by itself if they don't answer.

```sh
pnpm release              # build what's here and put it live
pnpm release rollback     # back to the one before
pnpm release list         # what's kept (the newest three)
git pull && pnpm release  # updating
```

There are two per-user agents, started at login and restarted on a crash:
`<label>` (the hub) and `<label>.device` (the [device](devices.md)); with
`role = "device"` only the second. They run plain `node` on a bundled build,
with the `node` and `tmux` paths at release time (or your `bin.tmux`) baked
in, since launchd's PATH is minimal. If you switch Node versions with nvm or
fnm, release again.

```sh
tail -f ~/Library/Logs/thunder-vision.log ~/Library/Logs/thunder-vision-device.log
launchctl kickstart -k gui/$(id -u)/local.thunder-vision          # restart the hub
launchctl kickstart -k gui/$(id -u)/local.thunder-vision.device   # restart the device
launchctl bootout gui/$(id -u)/local.thunder-vision               # stop / uninstall
```

Use your `launchd_label` in place of `local.thunder-vision` if you set one.
After changing the label or `role`, run `./scripts/install-launchd.sh` (and
`bootout` the old label). Other settings only need a restart. Restarting the
device closes open terminals for a moment; the sessions themselves live in
tmux and are untouched.

## Linux

The app isn't Mac-specific, only the release and launchd scripts are.
node-pty builds from source there, so install a compiler first
(`build-essential` and `python3` on Debian/Ubuntu). Then run `pnpm build`,
and keep `pnpm start:device` and `pnpm start` (only the first on a
device-only machine) running under systemd or similar. They read the same
config file.

## Tailscale notes

`tailscale serve` settings survive reboots. If you changed `hub.port`, use
`--https=<port>` with it; status pages and maps need [an entry of their
own](status-pages.md#the-second-port). `tailscale status` lists the machine
name; the tailnet name is on the
[DNS page](https://login.tailscale.com/admin/dns).
Requests carrying `Tailscale-Funnel-Request` are refused, but don't rely on
that: check `tailscale serve status` says "(tailnet only)".
