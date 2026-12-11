import * as React from "react"
import { cn } from "@/lib/utils"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { linkLabel, nodeName, score10, STATUS_TEXT } from "@/lib/domain"
import { locale, tr } from "@/lib/i18n"
import { useData, useStore } from "@/lib/store"
import type { Idea } from "@/lib/types"

/** Small status pill; the colour comes from the raw status value, the text is already translated. */
export function StatusBadge({ status, label, className }: { status: string; label: string; className?: string }) {
  return (
    <Badge variant="secondary" className={cn("font-medium", STATUS_TEXT[status], className)}>
      {label}
    </Badge>
  )
}

export function MetaPill({ children }: { children: React.ReactNode }) {
  return (
    <Badge variant="outline" className="font-normal text-muted-foreground">
      {children}
    </Badge>
  )
}

export function AreaDot({ color, className }: { color: string; className?: string }) {
  return <span aria-hidden="true" className={cn("inline-block size-2 shrink-0 rounded-full", className)} style={{ background: color }} />
}

/** Idea value 0-10 as a bar, or "not rated". */
export function ValueBar({ idea, className }: { idea: Idea; className?: string }) {
  const v = score10(idea)
  if (v == null) return <span className={cn("text-xs text-muted-foreground", className)}>{tr("not rated")}</span>
  const title = tr("Gain {g} · effort {e} · cost {c} · fit {f}", {
    g: idea.gain ?? "-",
    e: idea.effort ?? "-",
    c: idea.cost ?? "-",
    f: idea.fit ?? "-",
  })
  return (
    <span title={title} className={cn("flex flex-1 items-center gap-2 text-xs text-muted-foreground tabular-nums", className)}>
      {tr("Value {v}", { v: v.toLocaleString(locale()) })}
      <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-amber-500" style={{ width: `${v * 10}%` }} />
      </span>
    </span>
  )
}

export function SectionTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={cn("mt-5 mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase", className)}>{children}</h3>
}

/** Definition list for stored metadata. */
export function KeyValues({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">
      {items.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="break-words">{v}</dd>
        </React.Fragment>
      ))}
    </dl>
  )
}

/** Last ten log entries of an id plus an input to add a note. */
export function LogBlock({ id }: { id: string }) {
  const data = useData()
  const { call } = useStore()
  const [text, setText] = React.useState("")
  const log = data.log
    .filter((l) => l.ref === id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.n - a.n)
    .slice(0, 10)
  const add = async () => {
    const x = text.trim()
    if (x && (await call("log", { ref: id, text: x }, tr("Noted")))) setText("")
  }
  return (
    <div>
      <SectionTitle>{tr("Log")}</SectionTitle>
      <ul className="space-y-1 text-sm">
        {log.length ? (
          log.map((l) => (
            <li key={l.n}>
              <span className="text-muted-foreground tabular-nums">{l.date}</span> {l.text}
            </li>
          ))
        ) : (
          <li className="text-muted-foreground">{tr("nothing yet")}</li>
        )}
      </ul>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
      >
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={tr("Note or decision …")}
          aria-label={tr("Log entry")}
        />
        <Button type="submit" variant="outline">
          {tr("Add note")}
        </Button>
      </form>
    </div>
  )
}

/** Relations of an id, as "kind -> other" or "other kind -> here". */
export function LinksBlock({ id }: { id: string }) {
  const data = useData()
  const links = data.links.filter((l) => l.a === id || l.b === id)
  if (!links.length) return null
  return (
    <div>
      <SectionTitle>{tr("Relations")}</SectionTitle>
      <RelationList id={id} />
    </div>
  )
}

export function RelationList({ id }: { id: string }) {
  const data = useData()
  const links = data.links.filter((l) => l.a === id || l.b === id)
  return (
    <ul className="space-y-1 text-sm">
      {links.map((l) => (
        <li key={`${l.a}|${l.b}|${l.kind}`}>
          {l.a === id
            ? `${linkLabel(l.kind)} → ${nodeName(data, l.b)}`
            : `${nodeName(data, l.a)} ${linkLabel(l.kind)}${tr(" -> here")}`}
          {l.note ? <span className="text-muted-foreground"> ({l.note})</span> : null}
        </li>
      ))}
    </ul>
  )
}

/** Copies text from a click handler; reports success or refusal in the status line. */
export function useCopy() {
  const { setStatus } = useStore()
  return async (text: string, done = tr("Copied")) => {
    try {
      await navigator.clipboard.writeText(text)
      setStatus(done)
    } catch {
      setStatus(tr("Copying not allowed"))
    }
  }
}
