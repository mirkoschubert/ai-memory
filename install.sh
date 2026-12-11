#!/bin/zsh
# Installs the launchd jobs (task runner, weekly routine) for this checkout, or removes them.
# Usage: ./install.sh [--uninstall] [runner|weekly ...]   (default: both jobs)
set -e
DIR="${0:A:h}"
AGENTS="$HOME/Library/LaunchAgents"
DOMAIN="gui/$(id -u)"

typeset -A TEMPLATES
TEMPLATES=(runner "$DIR/runner/ai-memory.runner.plist.template" weekly "$DIR/routine/ai-memory.weekly.plist.template")

UNINSTALL=0
JOBS=()
for arg in "$@"; do
  case "$arg" in
    --uninstall) UNINSTALL=1 ;;
    runner|weekly) JOBS+=("$arg") ;;
    -h|--help) sed -n '2,3p' "$0"; exit 0 ;;
    *) echo "Unknown argument: $arg" >&2; exit 1 ;;
  esac
done
(( ${#JOBS} )) || JOBS=(runner weekly)

for job in $JOBS; do
  label="ai-memory.$job"
  plist="$AGENTS/$label.plist"
  launchctl bootout "$DOMAIN/$label" 2>/dev/null || true
  if (( UNINSTALL )); then
    rm -f "$plist"
    echo "Removed $label"
    continue
  fi
  mkdir -p "$AGENTS" "$DIR/routine/reports" "$DIR/runner"
  # Escape characters that are special in the sed replacement (paths with "&" in them would also need XML escaping).
  esc=$(printf '%s' "$DIR" | sed -e 's/[&|\\]/\\&/g')
  sed "s|__AI_MEMORY_DIR__|$esc|g" "${TEMPLATES[$job]}" > "$plist"
  launchctl bootstrap "$DOMAIN" "$plist"
  echo "Installed $label -> $plist"
done

if (( ! UNINSTALL )) && [[ ! -f "$DIR/config.json" ]]; then
  echo "Note: no config.json yet. Copy config.example.json to config.json and adjust areas, name and language."
fi
