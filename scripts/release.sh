#!/usr/bin/env bash
# Build what's in this folder and put it live.
#
#   pnpm release            snapshot → build → try it on spare ports → switch
#                           → restart → check; goes back by itself if the
#                           check fails
#   pnpm release rollback   switch to the release before the current one
#   pnpm release list       what's kept, newest last
#
# Releases live in $TV_DATA_DIR/releases/<time>-<commit>, each with its own
# node_modules and build, and `current` points at the one being served. The
# launchd agents run from `current`, so nothing you edit here reaches the
# live app until you release it.
set -euo pipefail
# shellcheck source=scripts/lib.sh
. "$(dirname "$0")/lib.sh"

KEEP=3
CURRENT="$RELEASES/current"
mkdir -p "$RELEASES"

current_id() { [[ -L "$CURRENT" ]] && basename "$(readlink "$CURRENT")" || true; }
list() { find "$RELEASES" -mindepth 1 -maxdepth 1 -type d ! -name '.*' -exec basename {} \; | sort; }

# Point `current` at a release and restart the agents on it.
switch_to() {
  ln -sfn "$1" "$CURRENT"
  "$CURRENT/scripts/install-launchd.sh" >/dev/null
  if [[ "$ROLE" == hub ]]; then wait_healthy "$DEVICE_PORT" "$PORT"; else wait_healthy "$DEVICE_PORT"; fi
}

case "${1:-}" in
  list)
    now="$(current_id)"
    list | while read -r id; do
      [[ "$id" == "$now" ]] && echo "$id  (current)" || echo "$id"
    done
    exit 0
    ;;
  rollback)
    now="$(current_id)"
    before="$(list | awk -v now="$now" '$0 == now { print prev } { prev = $0 }')"
    [[ -n "$before" ]] || { echo "Nothing older than $now to go back to." >&2; exit 1; }
    switch_to "$before" || { echo "$before didn't come up either; see ~/Library/Logs/thunder-vision*.log" >&2; exit 1; }
    echo "Back on $before (was $now)"
    exit 0
    ;;
  "") ;;
  *)
    echo "usage: pnpm release [rollback|list]" >&2
    exit 2
    ;;
esac

cd "$REPO"
id="$(date +%Y%m%d-%H%M%S)-$(git rev-parse --short HEAD)"
[[ -z "$(git status --porcelain)" ]] || id+="-dirty"
dest="$RELEASES/$id"
trap 'echo "Release failed; the live app is untouched." >&2; rm -rf "$dest"' ERR

echo "→ Snapshot $id"
mkdir "$dest"
# Tracked and untracked-but-not-ignored files, as they are on disk right now.
git ls-files -co --exclude-standard -z |
  while IFS= read -r -d '' f; do [[ -e "$f" ]] && printf '%s\0' "$f"; done |
  rsync -a --from0 --files-from=- ./ "$dest/"
# Where a device pulls from when the hub asks it to update (update.ts).
printf '%s\n' "$REPO" >"$dest/.source"

echo "→ Install and build"
cd "$dest"
pnpm install --frozen-lockfile --silent
NODE_ENV=production pnpm -s build

echo "→ Try it on spare ports"
try_device=$((DEVICE_PORT + 80))
try_hub=$((PORT + 80))
pids=()
stop_trial() { kill "${pids[@]}" 2>/dev/null || true; wait "${pids[@]}" 2>/dev/null || true; }
NODE_ENV=production TV_DEVICE_PORT=$try_device node dist/device.cjs >"$dest/.trial.log" 2>&1 &
pids+=($!)
if [[ "$ROLE" == hub ]]; then
  NODE_ENV=production TV_DEVICE_PORT=$try_device PORT=$try_hub TV_REPORTS_PORT=$((try_hub + 2)) node dist/server.cjs >>"$dest/.trial.log" 2>&1 &
  pids+=($!)
  wait_healthy "$try_device" "$try_hub" || { stop_trial; cat "$dest/.trial.log" >&2; false; }
else
  wait_healthy "$try_device" || { stop_trial; cat "$dest/.trial.log" >&2; false; }
fi
stop_trial
rm -f "$dest/.trial.log"
trap - ERR

before="$(current_id)"
echo "→ Switch${before:+ from $before}"
if ! switch_to "$id"; then
  echo "✗ $id didn't come up." >&2
  if [[ -n "$before" ]] && switch_to "$before"; then
    echo "  Back on $before. The failed build is kept at $dest" >&2
  else
    echo "  Nothing to go back to; see ~/Library/Logs/thunder-vision*.log" >&2
  fi
  exit 1
fi

# Keep the newest few, and never the one being served or the one before it.
# (grep finding nothing to prune is not a failure.)
list | { grep -vx -e "$id" -e "${before:-$id}" || true; } | sort -r | tail -n +$((KEEP - 1)) |
  while read -r old; do rm -rf "${RELEASES:?}/$old"; done

echo "✓ $id is live. Undo with: pnpm release rollback"
