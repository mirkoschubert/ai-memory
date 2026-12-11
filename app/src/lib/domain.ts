import { fmtDate, fmtDue } from "./dates"
import { tr } from "./i18n"
import type { Assignee, IdeaStatus, Memory, Project, ProjectStatus, Task, TaskStatus } from "./types"

// ---------- values (server v2) ----------
export const PST: ProjectStatus[] = ["active", "planned", "live", "maintained", "paused", "archived"]
export const ACTIVE: ProjectStatus[] = ["active", "planned"]
export const IST: IdeaStatus[] = ["new", "testing", "in_progress", "implemented", "discarded"]
export const IDEA_OPEN: IdeaStatus[] = ["new", "testing", "in_progress"]
export const TST_ACTIVE: TaskStatus[] = ["open", "in_progress", "review", "waiting_limit", "error"]
export const KINDS: Record<string, string> = {
  workflow: "Workflow",
  diy: "Do it yourself",
  structure: "Structure",
  prompting: "Prompting",
  tech: "Tech",
}

const IST_LABEL: Record<string, string> = {
  new: "new",
  testing: "testing",
  in_progress: "in progress",
  implemented: "implemented",
  discarded: "discarded",
}
const TST_LABEL: Record<string, string> = {
  open: "open",
  in_progress: "working",
  review: "review",
  waiting_limit: "waiting for limit",
  error: "error",
  done: "done",
  discarded: "discarded",
}
const LINK_LABEL: Record<string, string> = {
  part_of: "part of",
  supports: "supports",
  replaced_by: "replaced by",
  used_by: "used by",
  replaces: "replaces",
  uses: "uses",
  related: "related",
  blocks: "blocks",
  inspires: "inspires",
}

export const pstLabel = (s: string) => tr(s)
export const istLabel = (s: string) => tr(IST_LABEL[s] || s)
export const tstLabel = (s: string) => tr(TST_LABEL[s] || s)
export const linkLabel = (k?: string | null) => tr(LINK_LABEL[k || ""] || String(k || "").replace(/_/g, " "))
export const kindLabel = (k: string) => tr(KINDS[k] || k)

// ---------- areas ----------
// Areas come from config.json (via export_json); without config, the areas found in the data are shown.
const PALETTE = ["#4fd1a5", "#ff8fb1", "#f2a541", "#b48cff", "#7aa2ff", "#6fd3e8"]
export interface Area {
  id: string
  label: string
  color: string
}
export function areasOf(data: Memory): Area[] {
  const list = data.config?.areas?.length
    ? data.config.areas
    : [...new Set([...data.projects, ...data.ideas].map((x) => x.area).filter((a): a is string => !!a))].map(
        (id) => ({ id, label: id, color: undefined as string | undefined })
      )
  return list.map((a, i) => ({ id: a.id, label: a.label || a.id, color: a.color || PALETTE[i % PALETTE.length] }))
}

// ---------- projects ----------
export const prioOf = (p: Project) => (p.prio != null && p.prio >= 1 && p.prio <= 5 ? p.prio : null)
export const pname = (data: Memory, id?: string | null) => data.projects.find((p) => p.id === id)?.name || id || ""
export const nodeName = (data: Memory, id: string) =>
  data.projects.find((p) => p.id === id)?.name || data.ideas.find((i) => i.id === id)?.title || id

// ---------- ideas ----------
type Rated = { gain?: number | null; fit?: number | null; effort?: number | null; cost?: number | null }
/** Gain and fit count twice, minus effort and cost; missing values count as 3. */
export const score = (i: Rated) =>
  i.gain == null && i.fit == null ? null : (i.gain ?? 3) * 2 + (i.fit ?? 3) * 2 - (i.effort ?? 3) - (i.cost ?? 3)
/** score scaled to 0-10, one decimal. */
export function score10(i: Rated): number | null {
  const s = score(i)
  return s == null ? null : Math.round(((s + 6) / 24) * 100) / 10
}

// ---------- tasks ----------
export const userName = (data: Memory | null) => data?.config?.user?.name || "the user"
export const assigneeLabel = (data: Memory | null, a?: Assignee | null) =>
  a === "user" || !a ? data?.config?.user?.name || tr("You") : tr({ cowork: "Cowork", code: "Claude Code" }[a] || a)

// Notes the runner writes into the result; the server refuses the merge for them (runner/lib.ts).
const MERGE_BLOCKS: [string, string][] = [
  ["Warning: hook/script configuration changed", "Branch changes hook/script configuration"],
  ["install skipped", "Install was skipped (package manager configuration changed)"],
]
export function mergeBlock(t: Task): string | null {
  const b = MERGE_BLOCKS.find(([k]) => (t.result || "").includes(k))
  return b ? tr(b[1]) : null
}
export const commitMsgOf = (t: Task) =>
  [...(t.result || "").matchAll(/^Commit [0-9a-f]+: (.+)$/gm)].at(-1)?.[1] || `claude: ${t.id} ${t.title}`
/** Due date of a task: relative ("today", "2 d overdue") while active, the plain date once closed. */
export const taskDue = (t: Task) => (t.due ? (TST_ACTIVE.includes(t.status) ? fmtDue(t.due) : fmtDate(t.due)) : "")
export const branchOf = (t: Task) => t.branch || `claude/${t.id}`

// ---------- relations ----------
export interface NetNode {
  id: string
  label: string
  area: string
  idea: boolean
  n: number
}
export function netNodes(data: Memory): NetNode[] {
  const ids = new Set(data.links.flatMap((l) => [l.a, l.b]))
  return [...ids].map((id) => {
    const p = data.projects.find((x) => x.id === id)
    const i = data.ideas.find((x) => x.id === id)
    return {
      id,
      label: p ? p.name : i ? i.title : id,
      area: (p || i)?.area || "",
      idea: !p && !!i,
      n: data.links.filter((l) => l.a === id || l.b === id).length,
    }
  })
}

// ---------- status colours (Tailwind classes, readable in light and dark) ----------
export const STATUS_TEXT: Record<string, string> = {
  active: "text-emerald-600 dark:text-emerald-400",
  planned: "text-blue-600 dark:text-blue-400",
  live: "text-violet-600 dark:text-violet-400",
  new: "text-blue-600 dark:text-blue-400",
  testing: "text-amber-700 dark:text-amber-400",
  in_progress: "text-emerald-600 dark:text-emerald-400",
  implemented: "text-violet-600 dark:text-violet-400",
  review: "text-amber-700 dark:text-amber-400",
  error: "text-red-600 dark:text-red-400",
  waiting_limit: "text-blue-600 dark:text-blue-400",
}
export const STATUS_DOT: Record<string, string> = {
  active: "bg-emerald-500",
  planned: "bg-blue-500",
  live: "bg-violet-500",
}
/** Chart colours per idea status (CSS colours usable in SVG). */
export const IST_COL: Record<string, string> = {
  new: "var(--color-blue-500)",
  testing: "var(--color-amber-500)",
  in_progress: "var(--color-emerald-500)",
  implemented: "var(--color-violet-500)",
  discarded: "var(--color-zinc-500)",
}
export const PST_COL: Record<string, string> = {
  active: "var(--color-emerald-500)",
  planned: "var(--color-blue-500)",
  live: "var(--color-violet-500)",
  maintained: "var(--color-zinc-400)",
  paused: "var(--color-zinc-500)",
  archived: "var(--color-zinc-600)",
}
