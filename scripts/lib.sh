# Shared by release.sh and install-launchd.sh: where things live, read from
# the config file the same way the servers read it. Sourced, not run.

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
# config.mjs needs the repo's dependencies. A fresh clone (a CI checkout, say)
# has none yet, so install them before the first call.
if [[ ! -d "$REPO/node_modules" ]]; then
  (cd "$REPO" && pnpm install --frozen-lockfile --silent)
fi
# Settings used to live in the repo's .env; carry them over once.
node "$REPO/scripts/config.mjs" migrate "$REPO/.env"
# The file's settings, under whatever the environment already sets.
settings="$(node "$REPO/scripts/config.mjs" sh)" || exit 1
eval "$settings"

DATA="${TV_DATA_DIR:-$HOME/.thunder-vision}"
DATA="${DATA/#\~/$HOME}"
RELEASES="$DATA/releases"
# hub: the UI plus this machine's device. device: only the device, for a
# machine whose sessions show up in a hub somewhere else.
ROLE="${TV_ROLE:-hub}"
LABEL="${TV_LAUNCHD_LABEL:-local.thunder-vision}"
PORT="${PORT:-7700}"
DEVICE_PORT="${TV_DEVICE_PORT:-7710}"
DOMAIN="gui/$(id -u)"

[[ "$ROLE" == hub || "$ROLE" == device ]] || { echo "role: hub or device." >&2; exit 1; }
[[ "$LABEL" =~ ^[A-Za-z0-9.-]+$ ]] || { echo "launchd_label: letters, digits, . and - only." >&2; exit 1; }

# The launchd agents for this role, as "label entry log" lines.
agents() {
  echo "$LABEL.device dist/device.cjs thunder-vision-device.log"
  [[ "$ROLE" == hub ]] && echo "$LABEL dist/server.cjs thunder-vision.log"
  return 0
}

# Up means: the device answers at all (403 without the secret is an answer),
# and on a hub, the page's own poll sees this machine's device.
healthy() { # device-port [hub-port]
  local code call
  code="$(curl -s -o /dev/null -m 3 -w '%{http_code}' "http://127.0.0.1:$1/v1/sessions" || true)"
  [[ "$code" == 403 ]] || return 1
  [[ -z "${2:-}" ]] && return 0
  # /api/sessions: a release from before projects, when rolling back to one.
  for call in fleet sessions; do
    curl -s -m 5 "http://127.0.0.1:$2/api/$call" | grep -q '"local":true,"laptop":[a-z]*,"online":true' && return 0
  done
  return 1
}

wait_healthy() { # device-port [hub-port]
  for _ in $(seq 40); do
    healthy "$@" && return 0
    sleep 0.5
  done
  return 1
}
