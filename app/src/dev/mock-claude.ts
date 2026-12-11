// Dev-only stand-in for window.claude: serves the invented fixture and keeps changes in memory.
// Loaded only when import.meta.env.DEV (see main.tsx), never part of the build.
// URL switches: ?lang=de|en|auto, ?nohost (no window.claude, tests the file fallback), ?nosample.

import type { McpClient, SampleFn } from "@/lib/host"
import type { Idea, Learning, Memory, Project, Task } from "@/lib/types"
import fixture from "./fixture.json"

type Args = Record<string, unknown>

const params = new URLSearchParams(location.search)

/** Moves every YYYY-MM-DD date in the fixture by the days between its anchor and today. */
function shiftDates<T>(value: T, offset: number): T {
  const move = (s: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})(.*)$/.exec(s)
    if (!m) return s
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + offset)
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}${m[4]}`
  }
  const walk = (v: unknown): unknown =>
    typeof v === "string"
      ? move(v)
      : Array.isArray(v)
        ? v.map(walk)
        : v && typeof v === "object"
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
          : v
  return walk(value) as T
}

const { _anchor, ...raw } = fixture as unknown as Memory & { _anchor: string }
const [ay, am, ad] = _anchor.split("-").map(Number)
const now = new Date()
const offset = Math.round(
  (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(ay, am - 1, ad).getTime()) / 864e5
)
const db: Memory = shiftDates(structuredClone(raw), offset)
const lang = params.get("lang")
if (lang && db.config) db.config.language = lang

const today = () => new Date().toISOString().slice(0, 10)
const stamp = () => new Date().toISOString().slice(0, 19).replace("T", " ")
const delay = (ms = 150) => new Promise((r) => setTimeout(r, ms))
const toolError = (message: string) => ({ code: "tool_error", message })
let nextN = Math.max(0, ...db.log.map((l) => l.n)) + 1
const nextId = (prefix: string, list: { id: string }[]) =>
  `${prefix}-${Math.max(0, ...list.map((x) => Number(x.id.split("-").pop()) || 0)) + 1}`

function addLog(ref: string, text: string) {
  db.log.push({ n: nextN++, ref, date: today(), text, source: "app" })
}

/** Copies the given fields, skipping undefined; empty strings clear a field. */
function assign<T extends object>(target: T, args: Args, skip: string[] = []) {
  for (const [k, v] of Object.entries(args)) if (v !== undefined && !skip.includes(k)) (target as Args)[k] = v
}

const tools: Record<string, (a: Args) => unknown> = {
  export_json: () => JSON.stringify(db),
  save_project: (a) => {
    let p = db.projects.find((x) => x.id === a.id)
    if (!p) {
      p = { id: String(a.id || String(a.name).toLowerCase().replace(/\W+/g, "-")), name: String(a.name || a.id), status: "active", created: stamp() } as Project
      db.projects.push(p)
    }
    assign(p, a, ["note"])
    if (a.prio === 0) p.prio = null
    p.updated = stamp()
    p.last_activity = today()
    if (a.note) addLog(p.id, String(a.note))
    return `Saved ${p.id}`
  },
  save_task: (a) => {
    let t = db.tasks.find((x) => x.id === a.id)
    if (a.merge) {
      if (!t) throw toolError("Unknown task")
      if (/Warning: hook\/script|install skipped/.test(t.result || "")) throw toolError("Merge refused: hook configuration changed")
      t.status = "done"
      t.result = (t.result || "") + "\nMerged as 4d5e6f7"
      t.updated = stamp()
      return `Merged ${t.id} as 4d5e6f7`
    }
    if (!t) {
      t = { id: nextId("task", db.tasks), title: "", status: "open", assignee: "user", created: stamp() } as Task
      db.tasks.push(t)
    }
    assign(t, a, ["merge"])
    t.updated = stamp()
    return `Saved ${t.id}`
  },
  save_idea: (a) => {
    let i = db.ideas.find((x) => x.id === a.id)
    if (!i) {
      i = { id: nextId("idea", db.ideas), title: "", status: "new", created: stamp() } as Idea
      db.ideas.push(i)
    }
    assign(i, a)
    i.updated = stamp()
    return `Saved ${i.id}`
  },
  save_learning: (a) => {
    if (a.delete) {
      db.learnings = db.learnings.filter((l) => l.id !== a.id)
      return `Deleted ${String(a.id)}`
    }
    let l = db.learnings.find((x) => x.id === a.id)
    if (!l) {
      l = { id: nextId("learn", db.learnings), text: "", kind: "tech", status: "open", created: stamp() } as Learning
      db.learnings.push(l)
    }
    assign(l, a)
    return `Saved ${l.id}`
  },
  log: (a) => {
    addLog(String(a.ref), String(a.text))
    return "Logged"
  },
  link: (a) => {
    db.links.push({ a: String(a.from), b: String(a.to), kind: String(a.kind || "related"), note: "" })
    return "Linked"
  },
  search: (a) => {
    const q = String(a.query || "").toLowerCase()
    return JSON.stringify([...db.projects, ...db.tasks, ...db.ideas].filter((x) => JSON.stringify(x).toLowerCase().includes(q)).map((x) => x.id))
  },
  get: (a) => JSON.stringify([...db.projects, ...db.tasks, ...db.ideas, ...db.learnings].find((x) => x.id === a.id) || null),
}

const mcp: McpClient = {
  async callTool(server, tool, args) {
    await delay()
    if (server !== "host:ai-memory") throw { code: "server_not_connected", message: server }
    const fn = tools[tool]
    if (!fn) throw toolError(`Unknown tool: ${tool}`)
    return { payload: fn(args || {}) }
  },
}

const sample: SampleFn = async (prompt, opts) => {
  // When tools are offered (the "tell Claude" line), record the instruction as a log note on the first project.
  const instruction = /Instruction from [^:]+: ([\s\S]*)$/.exec(prompt)?.[1]
  if (instruction && opts.tools) {
    const logTool = opts.tools.find((t) => t.name === "log")
    await logTool?.execute({ ref: db.projects[0].id, text: instruction, merge: true }, {})
  }
  const answer = instruction
    ? `Noted on ${db.projects[0].name}: "${instruction}". (dev mock)`
    : "This is a dev mock answer. In the Claude desktop app, Claude answers here, streamed sentence by sentence."
  let text = ""
  for (const word of answer.split(" ")) {
    await delay(40)
    text += (text ? " " : "") + word
    opts.onText?.({ text })
  }
  return text
}

if (!params.has("nohost")) {
  window.claude = {
    use: (async (name: string) => {
      if (name === "mcp") return mcp
      if (name === "sample" && !params.has("nosample")) return sample
      throw { code: "capability_disabled" }
    }) as NonNullable<Window["claude"]>["use"],
  }
}
