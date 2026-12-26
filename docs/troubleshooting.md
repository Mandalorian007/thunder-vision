# Troubleshooting

Logs: `~/Library/Logs/thunder-vision.log` (hub) and
`~/Library/Logs/thunder-vision-device.log` (device).

## Releases and settings

- **Page looks out of date.** Pages reload after a release or a restart, but
  a backgrounded tab can miss it. Refresh once. The menu at the top right
  shows the release being served.
- **A change isn't showing.** The live app runs the last release, not the
  repo folder: `pnpm release`.
- **A release failed.** The live app is left as it was (or switched back);
  the script prints the build or start-up error. `pnpm release list` shows
  what is current.
- **It won't start after a settings change.** A mistake in
  `~/.thunder-vision/config.toml` stops both processes; the last lines of
  `~/Library/Logs/thunder-vision*.log` say which setting.

## Devices

- **A device shows as offline.** The machine is asleep, off the tailnet, or
  its agent isn't running: on that machine,
  `tail ~/Library/Logs/thunder-vision-device.log` and
  `tailscale serve status`. It is retried every 10 seconds.
- **"refused the hub: check its secret".** The device's
  `~/.thunder-vision/device-secret` (or `device.secret`) differs from the
  hub's, or `allowed_logins` on the device doesn't include the login the
  hub's machine uses on Tailscale. [Devices](devices.md).
- **"needs an update".** Hub and device are on different versions:
  `git pull && pnpm release` on the older one.
- **`pnpm pair` stopped.** It prints why. Fix that and run it again; a code that
  hasn't been used or run out still works, otherwise get a new one from
  **Devices…**. "Can't reach" the hub means the new machine isn't on the tailnet,
  or the hub has no `tailscale serve` entry.
- **An update didn't finish.** Its error is in the `update-thunder-vision`
  session on that machine. Fix it, then end that session: **Update** won't start
  while it is there.

## Status and Map

- **"If this stays blank: it comes from port 7702…"** That port has no
  `tailscale serve` entry on the hub yet. Run the line it shows, once.
  [More](status-pages.md#the-second-port).
- **"status pages are off" in the hub's log.** Something else holds the
  second port. Free it or set `hub.reports_port`, then restart the hub.
- **"Maps need a git repo", "There are no commits yet".** A map is drawn from
  the repo's commits, so make the first one and try again.
- **A map looks wrong or stuck.** Delete its folder in `~/.holoscape` on the
  machine the repo is on, then open the map again. [Maps](maps.md).

## Sessions and terminals

- **Desktop terminal suddenly small.** tmux sizes a window to its most recently
  active client; typing from the phone shrinks it until you type on the
  desktop again.
- **`claude` shows up twice.** It's typed into the new shell before the
  prompt draws, so zsh echoes it once. Harmless.
- **Terminals won't open after an install.** node-pty 1.1.0 ships its macOS
  `spawn-helper` without the execute bit; `scripts/fix-node-pty.mjs` fixes
  that on postinstall, so rerun `pnpm install`.
- **New terminals fail everywhere: "forkpty: Device not configured" in
  iTerm/Terminal, `posix_spawnp failed` in the log.** macOS has run out of
  ptys (`kern.tty.ptmx_max`, 511). Find the holder with
  `lsof -n /dev/ptmx | awk 'NR>1{print $1,$2}' | sort | uniq -c | sort -rn`.
  node-pty 1.1.0 leaks one pty per spawn on macOS; `pty-bridge.ts` works
  around it, so if the server is the holder again, the workaround has
  regressed (look at the device process). Restarting its agent frees them.
- **A project's dev server picks up `PORT=7700` or `NODE_ENV=production`.** tmux
  hands every new session the environment its server was started with, and
  older releases passed the app's own along. `unset PORT NODE_ENV` fixes one
  shell; it is gone for good once tmux itself has restarted, which ends every
  session.
- **Session names changed.** tmux won't allow `.` or `:` in names, so they
  become `_`.
- **A project is missing.** Search for it: the sidebar lists only what is
  running. It has to be in `root`, or in a folder of repos there, unless a
  session runs in it.
- **A session shows under the wrong project.** It belongs to the folder it was
  started in, even after a `cd`. Start one in the other project instead.
- **Plan usage says it couldn't get usage.** Check
  `~/Library/Logs/thunder-vision.log` (or the `pnpm dev` terminal) for `usage:`
  lines. Usually Claude Code isn't logged in for this user, or an SDK update
  changed the experimental call.
- **A reset time looks wrong.** It's shown in the viewing device's time zone
  (Claude Code reports UTC). Compare with `/usage` in a session; they read the
  same data.
- **`403 unknown host`.** It only answers to `localhost` and `*.ts.net` names.
  Use the MagicDNS URL, not a Tailscale IP, LAN name or another proxy.
