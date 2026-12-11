Weekly memory maintenance for {{user}} (AI Memory). Work without asking questions, be brief. {{reply}}.

1. Call `overview` (include_archived: false), `list_learnings` (status: all) and `list_ideas` (status: all).
2. Check: projects that have been idle for more than 60 days and are not paused/archived -> do not change them yourself, note them as a suggestion ("pause?").
3. Merge duplicate or outdated learnings, or set them to "applied" when it is clear (`save_learning`). Only suggest anything unclear.
4. Open ideas are new, testing and in_progress. Rate new ideas without a rating (gain/effort/cost/fit 1-5 + a short verdict) with `save_idea`. No status change without {{user}}.
5. Add obvious missing links (`link`).
5b. Call `plan_moves` and include the suggested folder moves in the report. Never move anything yourself.
6. Write a report in Markdown (max. 40 lines) with: what I changed · suggestions to pause/archive · top 3 ideas by rating · folder moves for approval (from plan_moves) · patterns in the learnings (how {{user}} can work in a more structured way, what they can do on their own) · suggestions for new or better skills (suggestions only).
   Return the report as your last output.
Never change prio or status of projects, and never delete anything.
