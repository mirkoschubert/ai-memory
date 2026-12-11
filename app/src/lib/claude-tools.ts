import { areasOf, IST, KINDS, PST, userName } from "./domain"
import { payloadText, SRV, type McpClient, type SampleTool } from "./host"
import type { Memory } from "./types"

// Tools offered to Claude for the "tell Claude" input line. Merge and delete are never passed on:
// they only happen through explicit buttons in the app.

type Schema = [description: string, properties: Record<string, unknown>, required?: string[]]

const str = { type: "string" }

function schemas(data: Memory): Record<string, Schema> {
  const areas = areasOf(data).map((a) => a.id).join("/")
  return {
    search: ["Full-text search over projects, tasks, ideas, learnings and log; returns ids.", { query: str }, ["query"]],
    get: ["Details of one id.", { id: str }, ["id"]],
    save_project: [
      `Update or create a project. Only the given fields change. status: ${PST.join("/")}; area: ${areas}; prio 1-5 (1 = highest, equals 5 stars), 0 = no priority.`,
      {
        id: str,
        name: str,
        area: str,
        status: str,
        prio: { type: "integer" },
        summary: str,
        next_step: str,
        note: { type: "string", description: "also written to the log" },
      },
    ],
    save_task: [
      "Create/update a task. due YYYY-MM-DD. status open/done/discarded. project = project id. assignee user (default)/cowork/code. For code: location = absolute repo path (required), mode plan/build/build-now, done = definition of done.",
      { id: str, title: str, project: str, due: str, status: str, note: str, assignee: str, location: str, mode: str, done: str },
    ],
    save_idea: [
      `Create/update an idea. area as above, project optional. status ${IST.join("/")}. Rating gain/effort/cost/fit 1-5 only when ${userName(data)} states it.`,
      { id: str, title: str, pitch: str, area: str, project: str, status: str },
    ],
    save_learning: [`Record a learning. kind: ${Object.keys(KINDS).join("/")}.`, { id: str, kind: str, text: str, source: str }],
    log: ["Short note/decision for an id in the log.", { ref: str, text: str }, ["ref", "text"]],
    link: ["Link two ids (kind e.g. part_of, uses, related).", { from: str, to: str, kind: str }, ["from", "to"]],
  }
}

export const ACTION_LABEL: Record<string, string> = {
  save_project: "Project",
  save_task: "Task",
  save_idea: "Idea",
  save_learning: "Learning",
  log: "Notes",
  link: "Link",
  search: "Search",
  get: "Looked up",
}

/** Removes merge/delete and empty values from tool input before it reaches the server. */
export function cleanToolInput(input: Record<string, unknown> | null | undefined): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(input || {}).filter(([k, v]) => !["merge", "delete"].includes(k) && v !== "" && v != null)
  )
}

/** Builds the sample() tools; onWrite is called with tool name and result for every write. */
export function buildTools(data: Memory, mcp: McpClient, onWrite: (tool: string, out: string) => void): SampleTool[] {
  return Object.entries(schemas(data)).map(([name, [description, properties, required]]) => ({
    name,
    description,
    inputSchema: { type: "object", properties, ...(required ? { required } : {}) },
    async execute(input, { signal }) {
      try {
        const out = payloadText(await mcp.callTool(SRV, name, cleanToolInput(input), { cache: false, signal }))
        if (name.startsWith("save") || name === "log" || name === "link") onWrite(name, out)
        return out.slice(0, 6000)
      } catch (err) {
        const e = err as { message?: string; code?: string }
        throw new Error(e?.message || e?.code || "Error", { cause: err })
      }
    },
  }))
}
