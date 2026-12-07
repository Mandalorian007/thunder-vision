#!/usr/bin/env bash
# Install (or reinstall) Thunder Vision's per-user launchd agents: they start
# at login and restart on a crash. They run the current release, never this
# folder, so `pnpm release` runs this for you; run it by hand after changing
# launchd_label or role in the config file.
#
#   role = "hub" (default)  the UI ($LABEL) and this machine's device ($LABEL.device)
#   role = "device"         only the device, for a machine another hub reaches
#
# Settings live in ~/.thunder-vision/config.toml (see config.example.toml);
# the servers read it on start.
set -euo pipefail
# shellcheck source=scripts/lib.sh
. "$(dirname "$0")/lib.sh"

CURRENT="$RELEASES/current"
[[ -f "$CURRENT/dist/device.cjs" ]] || { echo "No release yet: run pnpm release." >&2; exit 1; }
NODE="$(command -v node || true)"
TMUX_BIN="${TMUX_BIN:-$(command -v tmux || true)}"
[[ -n "$NODE" ]] || { echo "node not found on PATH." >&2; exit 1; }
[[ -n "$TMUX_BIN" ]] || { echo "tmux not found: brew install tmux, or set bin.tmux in the config file." >&2; exit 1; }
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"

install_agent() { # label entry log
  local label="$1" entry="$2" log="$HOME/Library/Logs/$3"
  local plist="$HOME/Library/LaunchAgents/$label.plist"
  cat >"$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$label</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE</string>
    <string>--enable-source-maps</string>
    <string>$entry</string>
  </array>
  <key>WorkingDirectory</key>
  <string>$CURRENT</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>NODE_ENV</key>
    <string>production</string>
    <key>LANG</key>
    <string>${LANG:-en_US.UTF-8}</string>
    <key>TMUX_BIN</key>
    <string>$TMUX_BIN</string>
    <key>PATH</key>
    <string>$(dirname "$NODE"):$(dirname "$TMUX_BIN"):/usr/bin:/bin</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>5</integer>
  <key>StandardOutPath</key>
  <string>$log</string>
  <key>StandardErrorPath</key>
  <string>$log</string>
</dict>
</plist>
PLIST
  # bootout returns before the old instance is gone; bootstrap fails until it is.
  if launchctl bootout "$DOMAIN/$label" 2>/dev/null; then
    for _ in $(seq 50); do
      launchctl print "$DOMAIN/$label" >/dev/null 2>&1 || break
      sleep 0.1
    done
  fi
  launchctl bootstrap "$DOMAIN" "$plist"
  echo "Installed $label (logs: $log)"
}

# The device first, so the hub finds it when it comes up.
while read -r label entry log; do
  install_agent "$label" "$entry" "$log"
done < <(agents)

# A hub that becomes device-only shouldn't keep serving the old UI.
if [[ "$ROLE" == device ]] && launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null; then
  rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
  echo "Removed $LABEL (this machine is a device only now)"
fi

if [[ "$ROLE" == hub ]]; then
  echo "Hub on http://127.0.0.1:$PORT, device on http://127.0.0.1:$DEVICE_PORT"
else
  echo "Device on http://127.0.0.1:$DEVICE_PORT"
fi
echo "Restart: launchctl kickstart -k $DOMAIN/<label>"
echo "Remove:  launchctl bootout $DOMAIN/<label> && rm ~/Library/LaunchAgents/<label>.plist"
