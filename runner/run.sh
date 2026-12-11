#!/bin/zsh
# Task runner entry point (launchd: every 5 min + on runner/trigger). Args are passed through, e.g. --dry-run.
# Same PATH as routine/weekly.sh so `claude` is found; no API key, so the subscription is used.
export PATH="$HOME/.homebrew/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.npm-global/bin:/usr/bin:/bin"
unset ANTHROPIC_API_KEY
DIR="${0:A:h}"
AI_MEMORY_SCRIPT=../runner/run.ts exec /bin/zsh "$DIR/../server/start.sh" "$@"
