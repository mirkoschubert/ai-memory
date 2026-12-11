import * as React from "react"

import { asHostError, connectHost, NO_HOST_CODES, payloadText, SRV, type McpClient, type SampleFn } from "./host"
import { locale, resolveLang, setLang, tr } from "./i18n"
import { normalizeMemory, type Memory } from "./types"

export type View = "projects" | "tasks" | "ideas" | "learnings" | "graph" | "analysis"
export const VIEWS: View[] = ["projects", "tasks", "ideas", "learnings", "graph", "analysis"]

export type ModalRef = { k: "p" | "t" | "i"; id: string | null }

export type Notice =
  | { kind: "nohost" }
  | { kind: "text"; text: string; hint?: string; retry?: boolean }

export interface Reply {
  text: string
  acts: string[]
}

interface StoreValue {
  data: Memory | null
  readonly: boolean
  connected: boolean
  canSample: boolean
  sample: SampleFn | null
  mcp: McpClient | null
  status: string
  setStatus: (s: string) => void
  notice: Notice | null
  view: View
  setView: (v: View) => void
  modal: ModalRef | null
  openModal: (k: ModalRef["k"], id: string | null) => void
  closeModal: () => void
  /** Pauses the silent reload while a confirmation dialog is open or Claude is working. */
  setPaused: (key: "confirm" | "ask", on: boolean) => void
  askBusy: boolean
  reply: Reply | null
  setReply: React.Dispatch<React.SetStateAction<Reply | null>>
  load: (silent?: boolean) => Promise<void>
  call: (tool: string, args: Record<string, unknown>, msg?: string) => Promise<boolean>
  /** Calls a tool and returns its payload text; throws the host error. Used where the caller shows the error itself. */
  callRaw: (tool: string, args: Record<string, unknown>) => Promise<string>
  openFile: (file: File) => Promise<void>
  stamp: () => string
}

const StoreContext = React.createContext<StoreValue | null>(null)

const VIEW_KEY = "aim-view"
function storedView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY) as View | null
    if (v && VIEWS.includes(v)) return v
  } catch {
    /* storage not available */
  }
  return "projects"
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = React.useState<Memory | null>(null)
  const [readonly, setReadonly] = React.useState(false)
  const [host, setHost] = React.useState<{ mcp: McpClient | null; sample: SampleFn | null; ready: boolean }>({
    mcp: null,
    sample: null,
    ready: false,
  })
  const [status, setStatus] = React.useState(() => tr("Connecting …"))
  const [notice, setNotice] = React.useState<Notice | null>(null)
  const [view, setViewState] = React.useState<View>(storedView)
  const [modal, setModal] = React.useState<ModalRef | null>(null)
  const [paused, setPausedState] = React.useState({ confirm: false, ask: false })
  const [reply, setReply] = React.useState<Reply | null>(null)
  const lastRaw = React.useRef("")
  // The host as a ref too, so load() can run right after connecting without waiting for a re-render.
  const hostRef = React.useRef<{ mcp: McpClient | null }>({ mcp: null })

  // The UI language follows config.language; set it before children render so tr() is right everywhere.
  setLang(resolveLang(data?.config?.language))

  const stamp = React.useCallback(
    () => tr("Updated {time}", { time: new Date().toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) }),
    []
  )

  const noHost = React.useCallback((hasData: boolean) => {
    setStatus(hasData ? tr("Read only (file)") : tr("Not connected"))
    setNotice({ kind: "nohost" })
  }, [])

  const onErr = React.useCallback(
    (err: unknown) => {
      const e = asHostError(err)
      if (e.code && NO_HOST_CODES.includes(e.code)) return noHost(false)
      if (e.code === "cancelled") return setStatus(tr("Cancelled"))
      if (e.code === "not_in_manifest") {
        setNotice({
          kind: "text",
          text: tr(
            'This function is not enabled for the app yet. That has to happen once from a local Claude Code session - or access was denied; then "Reconnect" asks again.'
          ),
          retry: true,
        })
        return setStatus(tr("Not enabled"))
      }
      setStatus(tr("Error"))
      setNotice({ kind: "text", text: tr("Error from ai-memory: ") + (e.message || e.code || String(err)), retry: true })
    },
    [noHost]
  )

  const load = React.useCallback(
    async (silent?: boolean) => {
      const { mcp } = hostRef.current
      if (!silent) setStatus(tr("Loading …"))
      if (!mcp) {
        if (!silent) noHost(false)
        return
      }
      try {
        const raw = payloadText(await mcp.callTool(SRV, "export_json", {}, { cache: false }))
        if (silent && raw === lastRaw.current) return setStatus(stamp())
        lastRaw.current = raw
        const next = normalizeMemory(JSON.parse(raw))
        setLang(resolveLang(next.config?.language))
        setData(next)
        setReadonly(false)
        setNotice(null)
        setStatus(stamp())
      } catch (e) {
        if (silent) setStatus(stamp() + " · " + tr("update failed"))
        else onErr(e)
      }
    },
    [noHost, onErr, stamp]
  )

  // Connect once, then load.
  React.useEffect(() => {
    let alive = true
    connectHost().then((h) => {
      if (!alive) return
      hostRef.current = h
      setHost({ ...h, ready: true })
      void load()
    })
    return () => {
      alive = false
    }
  }, [load])

  // Reload quietly in the background - not while the user is typing, a dialog is open or Claude is working.
  const busyRef = React.useRef(false)
  React.useEffect(() => {
    busyRef.current = !!modal || paused.confirm || paused.ask
  }, [modal, paused])
  React.useEffect(() => {
    const auto = () => {
      const a = document.activeElement
      const typing = !!a && a.matches("input,textarea,select") && a.id !== "q"
      if (!document.hidden && host.mcp && !readonly && !busyRef.current && !typing) void load(true)
    }
    const timer = window.setInterval(auto, 30000)
    const onVis = () => {
      if (!document.hidden) auto()
    }
    document.addEventListener("visibilitychange", onVis)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [host.mcp, readonly, load])

  const call = React.useCallback(
    async (tool: string, args: Record<string, unknown>, msg?: string) => {
      if (readonly || !host.mcp) {
        setStatus(tr("Read only - not connected"))
        return false
      }
      setStatus(tr("Saving …"))
      try {
        await host.mcp.callTool(SRV, tool, args, { cache: false })
        await load()
        setStatus(stamp() + " · " + (msg || tr("Saved")))
        return true
      } catch (err) {
        const e = asHostError(err)
        if (e.code === "tool_error" && /Unknown tool|Unbekanntes Werkzeug/.test(e.message || "")) {
          setNotice({ kind: "text", text: tr("This function needs the new server version: restart the desktop app completely once.") })
          setStatus(tr("Restart needed"))
          return false
        }
        if (e.code === "tool_error") {
          setStatus(tr("Error"))
          setNotice({
            kind: "text",
            text: tr("ai-memory reports: ") + (e.message || ""),
            hint: tr("If this concerns a new function: update the ai-memory server and restart the desktop app."),
          })
          return false
        }
        onErr(err)
        return false
      }
    },
    [readonly, host.mcp, load, stamp, onErr]
  )

  const callRaw = React.useCallback(
    async (tool: string, args: Record<string, unknown>) => {
      if (readonly || !host.mcp) throw { code: "readonly", message: tr("Read only - not connected") }
      return payloadText(await host.mcp.callTool(SRV, tool, args, { cache: false }))
    },
    [readonly, host.mcp]
  )

  const openFile = React.useCallback(async (file: File) => {
    try {
      const next = normalizeMemory(JSON.parse(await file.text()))
      setLang(resolveLang(next.config?.language))
      setData(next)
      setReadonly(true)
      setStatus(tr("Read only (file)"))
    } catch {
      setStatus(tr("File not readable"))
    }
  }, [])

  const setView = React.useCallback((v: View) => {
    setViewState(v)
    setModal(null)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      /* storage not available */
    }
  }, [])

  const setPaused = React.useCallback((key: "confirm" | "ask", on: boolean) => {
    setPausedState((p) => (p[key] === on ? p : { ...p, [key]: on }))
  }, [])

  const value: StoreValue = {
    data,
    readonly,
    connected: !!host.mcp && !readonly,
    canSample: !!host.sample && !!host.mcp && !readonly,
    sample: host.sample,
    mcp: host.mcp,
    status,
    setStatus,
    notice,
    view,
    setView,
    modal,
    openModal: (k, id) => setModal({ k, id }),
    closeModal: () => setModal(null),
    setPaused,
    askBusy: paused.ask,
    reply,
    setReply,
    load,
    call,
    callRaw,
    openFile,
    stamp,
  }
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const s = React.useContext(StoreContext)
  if (!s) throw new Error("useStore must be used inside StoreProvider")
  return s
}

/** Store with loaded data; only use below a component that renders after data is present. */
export function useData(): Memory {
  const { data } = useStore()
  if (!data) throw new Error("useData needs loaded data")
  return data
}
