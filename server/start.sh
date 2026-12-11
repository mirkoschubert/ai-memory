#!/bin/zsh
# Startet den MCP-Server mit der Node-Version aus ../.node-version (via fnm).
# Wird von Claude Code, der Desktop-App und der Wochenroutine aufgerufen – ohne Login-Shell.
DIR="${0:A:h}"
export PATH="$HOME/.homebrew/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/share/fnm:$HOME/.fnm:$HOME/.cargo/bin:/usr/bin:/bin:$PATH"
if command -v fnm >/dev/null 2>&1; then
  exec fnm exec --using="$DIR/../.node-version" node --no-warnings "$DIR/${AI_MEMORY_SCRIPT:-server.ts}" "$@"
else
  exec node --no-warnings "$DIR/${AI_MEMORY_SCRIPT:-server.ts}" "$@"
fi
