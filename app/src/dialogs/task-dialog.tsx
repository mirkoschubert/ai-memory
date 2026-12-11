import * as React from "react"
import { ChevronRightIcon } from "lucide-react"

import { KeyValues, MetaPill, SectionTitle, StatusBadge, useCopy } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { fmtDue } from "@/lib/dates"
import { assigneeLabel, branchOf, mergeBlock, TST_ACTIVE, tstLabel } from "@/lib/domain"
import { locale, tr } from "@/lib/i18n"
import { useData, useStore } from "@/lib/store"
import type { Assignee, Memory, Task, TaskMode, TaskStatus } from "@/lib/types"
import { MergeDialog } from "./confirm-dialogs"
import { DetailBody, DetailHeader } from "./detail-dialog"

/** Project options for selects: no archived ones unless already chosen. */
export function ProjectOptions({ data, current }: { data: Memory; current?: string | null }) {
  return (
    <>
      <NativeSelectOption value="">{tr("no project")}</NativeSelectOption>
      {data.projects
        .filter((p) => p.status !== "archived" || p.id === current)
        .sort((a, b) => a.name.localeCompare(b.name, locale()))
        .map((p) => (
          <NativeSelectOption key={p.id} value={p.id}>
            {p.name}
          </NativeSelectOption>
        ))}
    </>
  )
}

function RunnerBlock({ t }: { t: Task }) {
  const { call } = useStore()
  const copy = useCopy()
  const [merging, setMerging] = React.useState(false)
  const act = TST_ACTIVE.includes(t.status)
  const block = mergeBlock(t)
  const diff = `git -C ${t.location || "."} diff main..${branchOf(t)}`
  const review = t.status === "review"
  return (
    <section>
      <SectionTitle>{tr("Runner")}</SectionTitle>
      {act && t.status !== "in_progress" ? (
        <div className="flex flex-wrap gap-2">
          {(["plan", "build", "build-now"] as TaskMode[]).map((m) => (
            <Button
              key={m}
              variant="outline"
              size="sm"
              onClick={() => void call("save_task", { id: t.id, mode: m, status: "open" }, `${t.id}: ${m}`)}
            >
              {{ plan: "Plan", build: "Build", "build-now": "Build now" }[m]}
            </Button>
          ))}
          {review ? (
            <Button size="sm" disabled={!!block} title={block ? block + tr(" - please merge by hand") : undefined} onClick={() => setMerging(true)}>
              {tr("Merge")}
            </Button>
          ) : null}
        </div>
      ) : null}
      {review ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {tr("Branch")} <code className="rounded bg-muted px-1.5 break-all">{branchOf(t)}</code>
          <code className="rounded bg-muted px-1.5 break-all">{diff}</code>
          <Button size="xs" variant="outline" onClick={() => void copy(diff)}>
            {tr("Copy")}
          </Button>
        </div>
      ) : null}
      {review && block ? (
        <p className="mt-2 text-xs text-red-600 dark:text-red-400">{tr("Merge blocked: {why} - please merge by hand.", { why: block })}</p>
      ) : null}
      {t.status === "waiting_limit" && t.not_before ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {tr("continues at {t}", {
            t: new Date(t.not_before).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }),
          })}
        </p>
      ) : null}
      {t.result ? (
        <Collapsible defaultOpen={review} className="mt-2">
          <CollapsibleTrigger className="group flex items-center gap-1 rounded-md text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <ChevronRightIcon className="size-3.5 transition-transform group-data-panel-open:rotate-90 motion-reduce:transition-none" />
            {tr("Result")}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="mt-2 max-h-[420px] overflow-auto rounded-2xl bg-muted p-3 text-xs whitespace-pre-wrap">{t.result}</div>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
      <MergeDialog task={t} open={merging} onOpenChange={setMerging} />
    </section>
  )
}

export function TaskDialog({ id }: { id: string | null }) {
  const data = useData()
  const { call, closeModal, setStatus } = useStore()
  const t = id ? data.tasks.find((x) => x.id === id) || null : null
  const [f, setF] = React.useState({
    title: t?.title || "",
    project: t?.project || "",
    due: t?.due || "",
    assignee: (t?.assignee || "user") as Assignee,
    location: t?.location || "",
    mode: (t?.mode || "plan") as TaskMode,
    done: t?.done || "",
    note: t?.note || "",
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const code = f.assignee === "code"
  const act = !t || TST_ACTIVE.includes(t.status)

  // Fill the location with the first path of the project when a non-user assignee has none yet.
  const fillLocation = (assignee: Assignee, project: string) => {
    if (assignee === "user") return
    setF((x) => {
      if (x.location) return x
      const first = data.projects.find((p) => p.id === project)?.paths?.split(",")[0]?.trim()
      return first ? { ...x, location: first } : x
    })
  }

  const save = async () => {
    const title = f.title.trim()
    if (!title) return setStatus(tr("Title missing"))
    const args: Record<string, unknown> = {
      title,
      assignee: f.assignee,
      project: f.project || undefined,
      due: f.due,
      note: f.note.trim(),
    }
    if (t) args.id = t.id
    if (f.assignee !== "user") args.location = f.location.trim()
    if (code) {
      args.mode = f.mode
      args.done = f.done.trim()
      if (!t) args.status = "open"
    }
    if (await call("save_task", args, tr(t ? "Saved" : "Task created"))) closeModal()
  }
  const setStatusTo = (s: TaskStatus) => void call("save_task", { id: t!.id, status: s })

  return (
    <>
      <DetailHeader
        title={t ? t.title : tr("New task")}
        meta={
          t ? (
            <>
              <StatusBadge status={t.status} label={tstLabel(t.status)} />
              <MetaPill>{assigneeLabel(data, t.assignee)}</MetaPill>
              {t.due ? <MetaPill>{fmtDue(t.due)}</MetaPill> : null}
              {t.assignee === "code" && t.attempts ? (
                <MetaPill>{tr(t.attempts === 1 ? "{n} run" : "{n} runs", { n: t.attempts })}</MetaPill>
              ) : null}
              <MetaPill>{t.id}</MetaPill>
            </>
          ) : null
        }
      />
      <DetailBody>
        {t && t.assignee === "code" ? <RunnerBlock t={t} /> : null}
        <SectionTitle className={t?.assignee === "code" ? undefined : "mt-1"}>{tr(t ? "Settings" : "Details")}</SectionTitle>
        <form
          className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,200px),1fr))] gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <Field className="col-span-full">
            <FieldLabel htmlFor="fTitle">{tr("Title")}</FieldLabel>
            <Input id="fTitle" required autoFocus={!t} value={f.title} onChange={(e) => set("title", e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="fProj">{tr("Project")}</FieldLabel>
            <NativeSelect
              id="fProj"
              className="w-full"
              value={f.project}
              onChange={(e) => {
                set("project", e.target.value)
                fillLocation(f.assignee, e.target.value)
              }}
            >
              <ProjectOptions data={data} current={f.project} />
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="fDue">{tr("Due")}</FieldLabel>
            <Input id="fDue" type="date" value={f.due} onChange={(e) => set("due", e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="fAss">{tr("Assignee")}</FieldLabel>
            <NativeSelect
              id="fAss"
              className="w-full"
              value={f.assignee}
              onChange={(e) => {
                const a = e.target.value as Assignee
                set("assignee", a)
                fillLocation(a, f.project)
              }}
            >
              {(["user", "cowork", "code"] as Assignee[]).map((a) => (
                <NativeSelectOption key={a} value={a}>
                  {assigneeLabel(data, a)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          {f.assignee !== "user" ? (
            <Field className="col-span-full">
              <FieldLabel htmlFor="fLoc">{tr("Location (absolute path, git repo for Claude Code)")}</FieldLabel>
              <Input id="fLoc" value={f.location} placeholder="/path/to/repo" onChange={(e) => set("location", e.target.value)} />
            </Field>
          ) : null}
          {code ? (
            <>
              <Field>
                <FieldLabel htmlFor="fMode">{tr("Mode")}</FieldLabel>
                <NativeSelect id="fMode" className="w-full" value={f.mode} onChange={(e) => set("mode", e.target.value as TaskMode)}>
                  <NativeSelectOption value="plan">{tr("Plan (implementation plan only)")}</NativeSelectOption>
                  <NativeSelectOption value="build">{tr("Build (next tick)")}</NativeSelectOption>
                  <NativeSelectOption value="build-now">{tr("Build now (immediately)")}</NativeSelectOption>
                </NativeSelect>
              </Field>
              <Field className="col-span-full">
                <FieldLabel htmlFor="fDone">{tr("Done when")}</FieldLabel>
                <Input id="fDone" value={f.done} placeholder={tr("e.g. pnpm test passes")} onChange={(e) => set("done", e.target.value)} />
              </Field>
            </>
          ) : null}
          <Field className="col-span-full">
            <FieldLabel htmlFor="fNote">{tr("Notes")}</FieldLabel>
            <Textarea id="fNote" rows={(t?.note?.length ?? 0) > 300 ? 8 : 3} value={f.note} onChange={(e) => set("note", e.target.value)} />
          </Field>
          <div className="col-span-full flex flex-wrap gap-2">
            <Button type="submit">{tr(t ? "Save" : "Create")}</Button>
            {t && act && t.status !== "in_progress" ? (
              <>
                <Button type="button" variant="outline" onClick={() => setStatusTo("done")}>
                  {tr("Done")}
                </Button>
                <Button type="button" variant="outline" onClick={() => setStatusTo("discarded")}>
                  {tr("Discard")}
                </Button>
              </>
            ) : null}
            {t && !act ? (
              <Button type="button" variant="outline" onClick={() => setStatusTo("open")}>
                {tr("Reopen")}
              </Button>
            ) : null}
          </div>
        </form>
        {t ? (
          <>
            <SectionTitle>{tr("Stored")}</SectionTitle>
            <KeyValues
              items={[
                [tr("created"), t.created || ""],
                [tr("changed"), t.updated || ""],
              ]}
            />
          </>
        ) : null}
      </DetailBody>
    </>
  )
}
