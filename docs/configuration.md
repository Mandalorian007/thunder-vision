# Configuration

- [Settings](#settings)
- [Voice](#voice)
- [Projects and sessions](#projects-and-sessions)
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

| Setting              | Default                  | Purpose                                                               |
| -------------------- | ------------------------ | --------------------------------------------------------------------- |
| `name`               | _(host name)_            | What the sidebar calls this machine                                   |
| `role`               | `"hub"`                  | `"device"` on a machine that only lends its projects                  |
| `root`               | `"~/repos"`              | Every folder in here is a project ([more][proj])                      |
| `agent`              | `"claude"`               | What the Terminal button starts; `""` for a shell                     |
| `allowed_logins`     | _(anyone on tailnet)_    | List of Tailscale logins allowed in                                   |
| `data_dir`           | `"~/.thunder-vision"`    | Releases, uploads, last plan usage check, stats                       |
| `launchd_label`      | `"local.thunder-vision"` | Label of the launchd agents                                           |
| `hub.port`           | `7700`                   | Hub port, always on `127.0.0.1` ([why][sec])                          |
| `hub.reports_port`   | _(hub port + 2)_         | [Status pages][st] and maps, also on `127.0.0.1`                      |
| `device.port`        | `7710`                   | Device port, always on `127.0.0.1`                                    |
| `device.secret`      | _(a file, made once)_    | What the hub shows devices ([more][dev])                              |
| `[devices]`          | _(none)_                 | Machines [added by hand][dev], as `name = "https://host.ts.net:7710"` |
| `bin.tmux`           | `tmux`                   | tmux binary (a release bakes in the one on PATH)                      |
| `bin.claude`         | _(bundled with SDK)_     | `claude` for the plan usage check ([more][usage])                     |
| `bin.whisper_server` | `whisper-server`         | whisper.cpp server, kept warm while you talk                          |
| `bin.whisper`        | `whisper-cli`            | Fallback when the server won't start                                  |
| `bin.ffmpeg`         | `ffmpeg`                 | ffmpeg, for clips that aren't already 16 kHz WAV                      |
| `voice.model`        | _(see [Voice](#voice))_  | whisper.cpp model for the mic                                         |
| `voice.draft_model`  | _(see [Voice](#voice))_  | Faster model for the live draft while you talk                        |
| `voice.lang`         | `"en"`                   | Spoken language (`"auto"` to detect)                                  |
| `dev.port`           | `7701`                   | `pnpm dev` hub port (`dev.device_port`: `7711`)                       |
| `dev.reports_port`   | _(dev port + 2)_         | `pnpm dev` port for status pages and maps                             |

`allowed_logins` checks the `Tailscale-User-Login` header that
`tailscale serve` adds, so it only means something behind `tailscale serve`:
anything reaching the port directly could forge the header. List your
tailnet's logins with `tailscale status --json | jq -r '.User[].LoginName'`.

Each setting is also an environment variable (`SETTINGS` in
`src/node/config.mjs` maps them), and a variable that is set wins over the
file. That is for one-off runs: the launchd agents only see the file.
`TV_CONFIG` points at a different file.

[sec]: ../README.md#security
[usage]: plan-usage.md
[dev]: devices.md
[proj]: #projects-and-sessions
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

## Projects and sessions

A **project** is a repo or a plain folder in `root`. A folder that only holds
repos stands for the repos in it, and any other folder with a tmux session in
it is a project too. There is nothing to register: make or clone a folder
there and it shows up. Or type a new name into the search and pick **Create**,
which makes the folder and runs `git init` in it.

The sidebar lists projects with a session first; drag those into the order you
like (by the grip on touch, or Move up / down in a row's menu). The order is
stored in tmux itself, so it survives restarts and touches nothing that runs.
Search finds every other project, by part of its name or by its initials (`tv`
for `thunder-vision`). A project's address can be bookmarked.

A **session** is an ordinary tmux session. It belongs to the project it was
started in, wherever it was started from, so one you made in iTerm shows up
within 2 seconds. One started in a worktree belongs to the repo the worktree
came from.

**Terminal** opens the project's session. With none running it starts one,
named after the folder, and types `agent` into it. **Send**
presses Enter for you, after waiting for the mic to finish typing. Closing the
panel ends nothing.

The page starts one session per project. Its controls are in the project's menu
in the sidebar: right-click, long-press, or the **…** on its row.

- **Rename session…** changes its name in tmux; what runs in it keeps running.
- **Close project…** ends its session, Claude included, after asking, and takes
  the project off the list. Its files stay, and search finds it again.

If you start more sessions in a project yourself, with `tmux`, its menu lists
them to switch between, and closing the project ends them all.

Text size, the key bar and the theme are in the menu behind your picture at
the top right, remembered per browser.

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
