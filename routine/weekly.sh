#!/bin/zsh
# Weekly run: 1) last_activity from git (no AI)  2) maintenance + report with Claude Code (subscription, no API key)
export PATH="$HOME/.homebrew/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.npm-global/bin:/usr/bin:/bin"
cd "$(dirname "$0")" || exit 1
mkdir -p reports
DAY=$(date +%F)
AI_MEMORY_SCRIPT=../routine/refresh-activity.ts ../server/start.sh > "reports/$DAY.log" 2>&1
PROMPT=$(AI_MEMORY_SCRIPT=../routine/prompt.ts ../server/start.sh 2>> "reports/$DAY.log")
unset ANTHROPIC_API_KEY  # make sure the subscription is used
claude -p "$PROMPT" \
  --allowedTools "mcp__ai-memory__overview,mcp__ai-memory__get,mcp__ai-memory__search,mcp__ai-memory__list_ideas,mcp__ai-memory__list_learnings,mcp__ai-memory__save_idea,mcp__ai-memory__save_learning,mcp__ai-memory__link,mcp__ai-memory__graph,mcp__ai-memory__log,mcp__ai-memory__plan_moves" \
  > "reports/$DAY.md" 2>> "reports/$DAY.log"
