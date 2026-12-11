import * as React from "react"
import { CheckIcon, ChevronRightIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { cn } from "@/lib/utils"

import { StatusBadge, ValueBar } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { DeleteLearningDialog, MergeDialog } from "@/dialogs/confirm-dialogs"
import { todayStr } from "@/lib/dates"
import { areasOf, assigneeLabel, IDEA_OPEN, istLabel, KINDS, kindLabel, mergeBlock, pname, score, taskDue, TST_ACTIVE, tstLabel } from "@/lib/domain"
import { tr } from "@/lib/i18n"
import { useData, useStore } from "@/lib/store"
import type { Idea, Learning, Task } from "@/lib/types"

function SectionHead({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">{children}</h2>
      {action}
    </div>
  )
}

/** Keyboard-openable card/row: Enter or Space acts like a click. */
const openOnKey = (open: () => void) => (e: React.KeyboardEvent) => {
  if (e.target !== e.currentTarget) return
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault()
    open()
  }
}

// ---------- tasks ----------

function TaskLine({ t, onMerge }: { t: Task; onMerge: (t: Task) => void }) {
  const data = useData()
  const { call, openModal } = useStore()
  const code = t.assignee === "code"
  const act = TST_ACTIVE.includes(t.status)
  const over = act && !!t.due && t.due < todayStr()
  return (
    <div
      role="button"
      tabIndex={0}
      data-id={t.id}
      onClick={() => openModal("t", t.id)}
      onKeyDown={openOnKey(() => openModal("t", t.id))}
      className={cn(
        "grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-2xl border bg-card px-4 py-2.5 outline-none hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:grid-cols-[104px_minmax(0,1fr)_auto]",
        !act && "opacity-60"
      )}
    >
      <span
        className={cn(
          "col-span-full text-xs font-semibold sm:col-span-1",
          !act ? "font-normal text-muted-foreground" : over ? "text-red-600 dark:text-red-400" : "text-amber-700 dark:text-amber-400"
        )}
      >
        {t.due ? taskDue(t) : <span className="font-normal text-muted-foreground">{tr("no due date")}</span>}
      </span>
      <div className="min-w-0">
        <div className="truncate">{t.title}</div>
        <div className="mt-1 flex flex-wrap gap-1">
          <StatusBadge status={t.status} label={tstLabel(t.status)} />
          <span className="rounded-full bg-muted px-2 text-xs text-muted-foreground">{assigneeLabel(data, t.assignee)}</span>
          {t.project ? <span className="rounded-full bg-muted px-2 text-xs text-muted-foreground">{pname(data, t.project)}</span> : null}
        </div>
      </div>
      <div className="flex gap-1">
        {t.status === "review" && code ? (
          <Button
            size="sm"
            variant="outline"
            disabled={!!mergeBlock(t)}
            title={mergeBlock(t) || undefined}
            onClick={(e) => {
              e.stopPropagation()
              onMerge(t)
            }}
          >
            {tr("Merge")}
          </Button>
        ) : act && !code ? (
          <Button
            size="icon-sm"
            variant="outline"
            aria-label={tr("Done")}
            title={tr("Done")}
            onClick={(e) => {
              e.stopPropagation()
              void call("save_task", { id: t.id, status: "done" }, tr("Done"))
            }}
          >
            <CheckIcon />
          </Button>
        ) : null}
      </div>
    </div>
  )
}

export function TasksView() {
  const data = useData()
  const { openModal } = useStore()
  const [merge, setMerge] = React.useState<Task | null>(null)
  const order = (t: Task) => TST_ACTIVE.indexOf(t.status)
  const open = data.tasks
    .filter((t) => TST_ACTIVE.includes(t.status))
    .sort(
      (a, b) =>
        (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1) ||
        order(a) - order(b) ||
        (a.due || "9999").localeCompare(b.due || "9999")
    )
  const done = data.tasks
    .filter((t) => !TST_ACTIVE.includes(t.status))
    .sort((a, b) => (b.updated || "").localeCompare(a.updated || ""))
    .slice(0, 15)
  return (
    <div>
      <SectionHead
        action={
          <Button onClick={() => openModal("t", null)}>
            <PlusIcon data-icon="inline-start" />
            {tr("New task")}
          </Button>
        }
      >
        {tr("Active ({n})", { n: open.length })}
      </SectionHead>
      <div className="space-y-1.5">
        {open.length ? open.map((t) => <TaskLine key={t.id} t={t} onMerge={setMerge} />) : <p className="text-muted-foreground">{tr("No open tasks.")}</p>}
      </div>
      {done.length ? (
        <div className="mt-8">
          <SectionHead>{tr("Recently done or discarded")}</SectionHead>
          <div className="space-y-1.5">
            {done.map((t) => (
              <TaskLine key={t.id} t={t} onMerge={setMerge} />
            ))}
          </div>
        </div>
      ) : null}
      <MergeDialog task={merge} open={!!merge} onOpenChange={(o) => !o && setMerge(null)} />
    </div>
  )
}

// ---------- ideas ----------

function IdeaCard({ i }: { i: Idea }) {
  const data = useData()
  const { openModal } = useStore()
  const area = areasOf(data).find((a) => a.id === i.area)
  return (
    <article
      role="button"
      tabIndex={0}
      data-id={i.id}
      onClick={() => openModal("i", i.id)}
      onKeyDown={openOnKey(() => openModal("i", i.id))}
      className="flex cursor-pointer flex-col gap-2 rounded-2xl border bg-card p-4 outline-none hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <h3 className="leading-snug font-semibold">{i.title}</h3>
      <div className="text-xs text-muted-foreground">
        {area?.label || i.area || ""}
        {i.project ? " · " + pname(data, i.project) : ""}
      </div>
      <div className="mt-auto flex items-center gap-2">
        <StatusBadge status={i.status} label={istLabel(i.status)} />
        <ValueBar idea={i} />
      </div>
    </article>
  )
}

const CARDS = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-2"

export function IdeasView() {
  const data = useData()
  const { openModal } = useStore()
  const ord = (i: Idea) => ["in_progress", "testing", "new"].indexOf(i.status)
  const open = data.ideas
    .filter((i) => IDEA_OPEN.includes(i.status))
    .sort((a, b) => ord(a) - ord(b) || (score(b) ?? -99) - (score(a) ?? -99))
  const closed = data.ideas
    .filter((i) => !IDEA_OPEN.includes(i.status))
    .sort((a, b) => (b.updated || "").localeCompare(a.updated || ""))
  return (
    <div>
      <SectionHead
        action={
          <Button onClick={() => openModal("i", null)}>
            <PlusIcon data-icon="inline-start" />
            {tr("New idea")}
          </Button>
        }
      >
        {tr("Open ({n})", { n: open.length })}
      </SectionHead>
      {open.length ? (
        <div className={CARDS}>
          {open.map((i) => (
            <IdeaCard key={i.id} i={i} />
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground">{tr("No open ideas.")}</p>
      )}
      {closed.length ? (
        <Collapsible className="mt-8">
          <CollapsibleTrigger className="group flex items-center gap-1 rounded-md font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <ChevronRightIcon className="size-4 transition-transform group-data-panel-open:rotate-90 motion-reduce:transition-none" />
            {tr("Implemented or discarded ({n})", { n: closed.length })}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className={cn(CARDS, "mt-3")}>
              {closed.map((i) => (
                <IdeaCard key={i.id} i={i} />
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  )
}

// ---------- learnings ----------

export function LearningsView() {
  const data = useData()
  const [del, setDel] = React.useState<Learning | null>(null)
  const by: Record<string, Learning[]> = {}
  for (const l of data.learnings) (by[l.kind || "tech"] ||= []).push(l)
  const kinds = [...Object.keys(KINDS), ...Object.keys(by).filter((k) => !KINDS[k])].filter((k) => by[k])
  return (
    <div>
      <p className="mb-4 text-xs text-muted-foreground">
        {tr(
          "{n} learnings - Claude uses them when they fit the project. Delete entries that are no longer relevant or sensitive for good via the trash can.",
          { n: data.learnings.length }
        )}
      </p>
      {kinds.map((k) => (
        <section key={k} className="mb-6">
          <SectionHead>{kindLabel(k)}</SectionHead>
          <div className="space-y-1.5">
            {by[k]
              .sort((a, b) => (b.created || "").localeCompare(a.created || ""))
              .map((l) => (
                <div key={l.id} className="flex items-start gap-3 rounded-2xl border border-l-4 border-l-emerald-500 bg-card py-2.5 pr-2 pl-4">
                  <p className="flex-1 text-sm">
                    {l.text}
                    {l.source ? <span className="block text-xs text-muted-foreground">{l.source}</span> : null}
                  </p>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={tr("Delete learning")}
                    title={tr("Delete")}
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => setDel(l)}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              ))}
          </div>
        </section>
      ))}
      <DeleteLearningDialog learning={del} onOpenChange={(o) => !o && setDel(null)} />
    </div>
  )
}
