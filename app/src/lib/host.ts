import { tr } from "./i18n"

// Bridge to the Claude host (window.claude): MCP tool calls to ai-memory and sampling for the "ask Claude" features.

export const SRV = "host:ai-memory"

export interface HostError {
  code?: string
  message?: string
  text?: string
}

export interface McpClient {
  callTool(
    server: string,
    tool: string,
    args: Record<string, unknown>,
    opts?: { cache?: boolean; signal?: AbortSignal }
  ): Promise<{ payload: unknown }>
}

export interface SampleTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  execute(input: Record<string, unknown>, ctx: { signal?: AbortSignal }): Promise<string>
}

export type SampleFn = (
  prompt: string,
  opts: {
    tools?: SampleTool[]
    modelTier?: string
    cache?: boolean
    onText?: (e: { text: string }) => void
  }
) => Promise<unknown>

interface ClaudeHost {
  use(name: "mcp"): Promise<McpClient>
  use(name: "sample"): Promise<SampleFn>
}

declare global {
  interface Window {
    claude?: ClaudeHost
  }
}

/** Connects to the host; each part is null when it is missing or refused. */
export async function connectHost(): Promise<{ mcp: McpClient | null; sample: SampleFn | null }> {
  const host = window.claude
  if (!host) return { mcp: null, sample: null }
  const [mcp, sample] = await Promise.all([host.use("mcp").catch(() => null), host.use("sample").catch(() => null)])
  return { mcp, sample }
}

export const payloadText = (r: { payload: unknown }) =>
  typeof r.payload === "string" ? r.payload : JSON.stringify(r.payload)

export const asHostError = (e: unknown): HostError => (e && typeof e === "object" ? (e as HostError) : { message: String(e) })

/** Error codes that mean: ai-memory cannot be reached from this page. */
export const NO_HOST_CODES = ["server_not_connected", "held_export", "not_granted", "capability_disabled"]

/** Text for a failed sample() call. */
export function errText(e: HostError): string {
  if (e.code === "not_granted") return tr("Claude access is not allowed for this page.")
  if (e.code === "rate_limited") return tr("Too many requests right now or limit reached - try again later.")
  return tr("No answer ({code}).", { code: e.code || "?" })
}
