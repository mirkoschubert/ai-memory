import * as React from "react"
import { CheckIcon, ChevronRightIcon } from "lucide-react"
import { cn } from "@/lib/utils"

import { AreaDot } from "@/components/common"
import { Stars } from "@/components/stars"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Toggle } from "@/components/ui/toggle"
import { addDays, days, fmtDue, todayStr } from "@/lib/dates"
import { ACTIVE, areasOf, pname, prioOf, PST, pstLabel, STATUS_DOT } from "@/lib/domain"
import { locale, tr } from "@/lib/i18n"
import { useData, useStore } from "@/lib/store"
import type { Project } from "@/lib/types"

type Sort = "prio" | "old" | "recent" | "name"

function DueBand() {
  const data = useData()
  const { call, openModal } = useStore()
  const list = data.tasks
    .filter((t) => t.status === "open" && t.due && t.due <= addDays(7))
    .sort((a, b) => a.due!.localeCompare(b.due!))
  if (!list.length) {
    return <p className="rounded-2xl border bg-card px-4 py-3 text-sm text-muted-foreground">{tr("Nothing due in the next 7 days.")}</p>
  }
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-2">
      {list.map((t) => {
        const over = t.due! < todayStr()
        return (
          <div
            key={t.id}
            className={cn(
              "flex items-start gap-3 rounded-2xl border border-l-4 bg-card py-2.5 pr-2 pl-3",
              over ? "border-l-red-500" : "border-l-amber-500"
            )}
          >
            <span
              className={cn(
                "pt-0.5 text-xs font-semibold whitespace-nowrap",
                over ? "text-red-600 dark:text-red-400" : "text-amber-700 dark:text-amber-400"
              )}
            >
              {fmtDue(t.due!)}
            </span>
            <button
              type="button"
              data-id={t.id}
              onClick={() => openModal("t", t.id)}
              className="min-w-0 flex-1 rounded-md text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {t.title}
              {t.project ? <small className="block text-xs text-muted-foreground">{pname(data, t.project)}</small> : null}
            </button>
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={tr("Done")}
              title={tr("Done")}
              onClick={() => void call("save_task", { id: t.id, status: "done" }, tr("Done"))}
            >
              <CheckIcon />
            </Button>
          </div>
        )
      })}
    </div>
  )
}

function ProjectRow({ p }: { p: Project }) {
  const { openModal, modal } = useStore()
  const d = days(p.last_activity)
  const old = d != null && d > 60 && ACTIVE.includes(p.status)
  const w = d == null ? 0 : Math.max(4, 100 - Math.min(d, 180) / 1.8)
  return (
    <div
      role="button"
      tabIndex={0}
      data-id={p.id}
      onClick={() => openModal("p", p.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          openModal("p", p.id)
        }
      }}
      className={cn(
        "grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-t px-4 py-2 outline-none first:border-t-0 hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset sm:grid-cols-[minmax(0,2.2fr)_auto_110px_minmax(0,3fr)]",
        modal?.k === "p" && modal.id === p.id && "bg-muted/60"
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          title={pstLabel(p.status)}
          className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[p.status] || "bg-muted-foreground/40")}
        />
        <span className="sr-only">{pstLabel(p.status)}:</span>
        <b className="truncate font-medium">{p.name}</b>
      </div>
      <Stars project={p} />
      <div className={cn("col-start-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums sm:col-start-auto", old && "text-red-600 dark:text-red-400")}>
        {d == null ? tr("unknown") : d === 0 ? tr("today") : tr("{n} d ago", { n: d })}
        <div className="mt-1 h-0.5 max-w-28 rounded-full bg-border">
          <i className={cn("block h-full rounded-full", old ? "bg-red-500" : "bg-emerald-500")} style={{ width: `${w}%` }} />
        </div>
      </div>
      <div className="col-span-full truncate text-sm text-muted-foreground sm:col-span-1">{p.next_step || p.summary || ""}</div>
    </div>
  )
}

export function ProjectsView() {
  const data = useData()
  const [q, setQ] = React.useState("")
  const [idle, setIdle] = React.useState(false)
  const [noprio, setNoprio] = React.useState(false)
  const [sort, setSort] = React.useState<Sort>("prio")

  const query = q.trim().toLowerCase()
  const match = (p: Project) =>
    (!query || [p.name, p.id, p.next_step, p.summary, p.paths, p.tags].join(" ").toLowerCase().includes(query)) &&
    (!idle || (ACTIVE.includes(p.status) && (days(p.last_activity) ?? 0) > 60)) &&
    (!noprio || (!prioOf(p) && ACTIVE.includes(p.status)))
  const cmp = (a: Project, b: Project) =>
    sort === "name"
      ? a.name.localeCompare(b.name, locale())
      : sort === "old"
        ? (days(b.last_activity) ?? -1) - (days(a.last_activity) ?? -1)
        : sort === "recent"
          ? (days(a.last_activity) ?? 1e9) - (days(b.last_activity) ?? 1e9)
          : PST.indexOf(a.status) - PST.indexOf(b.status) ||
            (prioOf(a) ?? 9) - (prioOf(b) ?? 9) ||
            a.name.localeCompare(b.name, locale())
  const filtered = !!query || idle || noprio

  const groups = areasOf(data)
    .map((area) => {
      const all = data.projects.filter((p) => p.area === area.id && match(p)).sort(cmp)
      return { area, main: all.filter((p) => ACTIVE.includes(p.status)), rest: all.filter((p) => !ACTIVE.includes(p.status)) }
    })
    .filter((g) => g.main.length || g.rest.length)

  return (
    <div className="space-y-5">
      <DueBand />
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id="q"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={tr("Search …")}
          aria-label={tr("Search projects")}
          className="min-w-48 flex-[1_1_220px]"
        />
        <Toggle variant="outline" pressed={idle} onPressedChange={setIdle}>
          {tr("Idle > 60 days")}
        </Toggle>
        <Toggle variant="outline" pressed={noprio} onPressedChange={setNoprio}>
          {tr("No priority")}
        </Toggle>
        <NativeSelect value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={tr("Sort order")}>
          <NativeSelectOption value="prio">{tr("By priority")}</NativeSelectOption>
          <NativeSelectOption value="old">{tr("Idle longest")}</NativeSelectOption>
          <NativeSelectOption value="recent">{tr("Recently active")}</NativeSelectOption>
          <NativeSelectOption value="name">{tr("Name")}</NativeSelectOption>
        </NativeSelect>
      </div>
      {groups.length ? (
        groups.map(({ area, main, rest }) => (
          <section key={area.id} aria-label={area.label}>
            <h2 className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <AreaDot color={area.color} />
              {area.label} · {tr("{n} active/planned", { n: main.length })}
              {rest.length ? tr(", {n} more", { n: rest.length }) : ""}
            </h2>
            <div className="overflow-hidden rounded-2xl border bg-card">
              {main.map((p) => (
                <ProjectRow key={p.id} p={p} />
              ))}
              {rest.length ? (
                <Collapsible
                  key={filtered || !main.length ? "open" : "closed"}
                  defaultOpen={filtered || !main.length}
                  className={cn(main.length && "border-t")}
                >
                  <CollapsibleTrigger className="group flex w-full items-center gap-1 px-4 py-2 text-left text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset">
                    <ChevronRightIcon className="size-3.5 transition-transform group-data-panel-open:rotate-90 motion-reduce:transition-none" />
                    {tr("{n} live, maintained, paused or archived", { n: rest.length })}
                  </CollapsibleTrigger>
                  <CollapsibleContent className="border-t">
                    {rest.map((p) => (
                      <ProjectRow key={p.id} p={p} />
                    ))}
                  </CollapsibleContent>
                </Collapsible>
              ) : null}
            </div>
          </section>
        ))
      ) : (
        <p className="p-5 text-muted-foreground">{tr("No projects for this filter.")}</p>
      )}
    </div>
  )
}
