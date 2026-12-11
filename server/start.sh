#!/bin/zsh
# Starts the MCP server with the Node version from ../.node-version (via fnm, if installed).
# Called by Claude Code, the desktop app, the runner and the weekly routine - without a login shell.
DIR="${0:A:h}"
export PATH="$HOME/.homebrew/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/share/fnm:$HOME/.fnm:$HOME/.cargo/bin:/usr/bin:/bin:$PATH"
if command -v fnm >/dev/null 2>&1; then
  exec fnm exec --using="$DIR/../.node-version" node --no-warnings "$DIR/${AI_MEMORY_SCRIPT:-server.ts}" "$@"
else
  exec node --no-warnings "$DIR/${AI_MEMORY_SCRIPT:-server.ts}" "$@"
fi
