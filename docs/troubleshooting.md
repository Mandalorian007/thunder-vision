# Troubleshooting

- **Page looks out of date.** Pages reload after a server restart, but a tab
  that was backgrounded during a UI-only hot update can miss it. Refresh once.
- **Page reloads over and over (dev mode).** Thunder Vision reloads a tab at
  most once every 15 seconds. A faster loop, where the browser console
  shows `[Fast Refresh] rebuilding` on every load, is Next's dev server
  stuck after a burst of server restarts. Restart the agent:
  `launchctl kickstart -k gui/$(id -u)/<label>`.
- **Desktop terminal suddenly small.** tmux sizes a window to its most recently
  active client; typing from the phone shrinks it until you type on the
  desktop again.
- **A start command shows up twice.** It's typed into the new shell before the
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
  regressed. Restarting the agent frees them.
- **Session names changed.** tmux won't allow `.` or `:` in names, so they
  become `_`. Folders two levels down are named `parent-child`.
- **Plan usage says it couldn't get usage.** Check
  `~/Library/Logs/thunder-vision.log` (or the `pnpm dev` terminal) for
  `usage:` lines. Usually Claude Code
  isn't logged in for this user, or an SDK update changed the experimental
  call.
- **A reset time looks wrong.** It's shown in the viewing device's time zone
  (Claude Code reports UTC). Compare with `/usage` in a session; they read the
  same data.
- **Clone fails on a private repo.** Clones never prompt for credentials, since
  nobody could answer. Use an SSH URL or a credential helper that works
  without prompting.
- **`403 unknown host`.** It only answers to `localhost` and `*.ts.net` names.
  Use the MagicDNS URL, not a Tailscale IP, LAN name or another proxy.
- **A repo workflow's schedule never fires.** Repo workflows start paused, so
  cloning or pulling a repo can't put its code on a timer. Press **Resume**
  on the workflow's page once.
- **A step can't find a command.** Steps get PATH from your login shell
  (`.zprofile`, not `.zshrc`). Add the folder there, or use the full path.
  `tv-claude` and the folder holding `CLAUDE_BIN` are always on PATH.
- **A step hangs until the timeout on `git push` or `gh`.** Nobody can answer
  a prompt in a run. Use SSH remotes or a credential helper, and run
  `gh auth status` in a session to check `gh` is logged in.
- **A worktree run is missing `.env` or `node_modules`.** A fresh worktree has
  only what's committed. Copy or install them in a first step
  ([worktrees](workflows.md#worktrees)).
- **A run says lost.** Its runner process died mid-run, usually a reboot or
  sleep. If it had a worktree, that's kept; discard it from the run's page.
- **No Overview tab on a Claude session.** It needs Claude Code's session
  record (`~/.claude/sessions/<pid>.json`) to name the tmux pane, which
  happens when `claude` starts inside tmux. A session started outside tmux,
  or with an older Claude Code, won't show one; restart `claude`
  in the pane.
- **Overview summary failed or is paused.** The red note gives the error;
  `[overview]` lines in the log have more. Usually Claude Code isn't logged in
  for this user or the plan is out of usage. Scheduled refreshes pause after
  three failures; press **Refresh** to resume.
