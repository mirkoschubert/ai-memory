import * as React from "react"

import { KeyValues, LinksBlock, LogBlock, MetaPill, SectionTitle, StatusBadge, useCopy } from "@/components/common"
import { Stars } from "@/components/stars"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { fmtDue, todayStr } from "@/lib/dates"
import { areasOf, istLabel, pstLabel, userName } from "@/lib/domain"
import { asHostError, errText } from "@/lib/host"
import { replyLang, tr } from "@/lib/i18n"
import { useData, useStore } from "@/lib/store"
import type { ProjectStatus } from "@/lib/types"
import { DetailBody, DetailHeader } from "./detail-dialog"

const STATUS_ACTIONS: [ProjectStatus, string][] = [
  ["active", "Activate"],
  ["paused", "Pause"],
  ["archived", "Archive"],
]

export function ProjectDialog({ id }: { id: string }) {
  const data = useData()
  const { call, openModal, sample, canSample } = useStore()
  const copy = useCopy()
  const p = data.projects.find((x) => x.id === id)!
  const [summary, setSummary] = React.useState(p.summary || "")
  const [next, setNext] = React.useState(p.next_step || "")
  const [taskTitle, setTaskTitle] = React.useState("")
  const [taskDue, setTaskDue] = React.useState("")
  const [question, setQuestion] = React.useState("")
  const [answer, setAnswer] = React.useState<string | null>(null)

  const area = areasOf(data).find((a) => a.id === p.area)
  const ideas = data.ideas.filter((i) => i.project === id)
  const tasks = data.tasks
    .filter((t) => t.project === id && t.status === "open")
    .sort((a, b) => (a.due || "9").localeCompare(b.due || "9"))
  const log = data.log
    .filter((l) => l.ref === id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.n - a.n)
    .slice(0, 10)
  const links = data.links.filter((l) => l.a === id || l.b === id)
  const context = () => JSON.stringify({ project: p, tasks, log, links, ideas })

  const createTask = async () => {
    const title = taskTitle.trim()
    if (!title) return
    if (await call("save_task", { title, project: id, due: taskDue || undefined }, tr("Task created"))) {
      setTaskTitle("")
      setTaskDue("")
    }
  }

  const ask = async () => {
    const q = question.trim()
    if (!q || !sample) return
    setAnswer(tr("Thinking …"))
    const about = data.config?.user?.about ? ` (${data.config.user.about})` : ""
    try {
      await sample(
        `You advise ${userName(data)}${about} briefly and honestly, in ${replyLang(data.config?.language)}, at most 8 sentences or bullet points. Today is ${todayStr()}. Project data from their memory (JSON):\n${context()}\n\nQuestion: ${q}`,
        { cache: false, onText: ({ text }) => setAnswer(text) }
      )
    } catch (err) {
      const e = asHostError(err)
      setAnswer(e.text || errText(e))
    }
  }

  return (
    <>
      <DetailHeader
        title={p.name}
        meta={
          <>
            <Stars project={p} small />
            <MetaPill>{area?.label || p.area || "-"}</MetaPill>
            <StatusBadge status={p.status} label={pstLabel(p.status)} />
            <MetaPill>
              {p.last_activity ? tr("last activity {d}", { d: p.last_activity }) : tr("activity unknown")}
            </MetaPill>
          </>
        }
      />
      <DetailBody>
        <div className="flex flex-wrap gap-2">
          {STATUS_ACTIONS.filter(([s]) => s !== p.status).map(([s, label]) => (
            <Button
              key={s}
              variant="outline"
              size="sm"
              onClick={() =>
                void call("save_project", { id, status: s, note: tr("Status -> {s} (app)", { s }) }, `${p.name}: ${pstLabel(s)}`)
              }
            >
              {tr(label)}
            </Button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {tr("Status only changes the entry in the memory. Folders stay where they are - move suggestions come with the weekly routine.")}
        </p>

        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void call("save_project", { id, summary: summary.trim(), next_step: next.trim() })
          }}
        >
          <Field>
            <FieldLabel htmlFor="dSum">{tr("Description")}</FieldLabel>
            <Textarea id="dSum" rows={4} maxLength={500} value={summary} onChange={(e) => setSummary(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="dNext">{tr("Next step")}</FieldLabel>
            <Input id="dNext" value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
          <Button type="submit">{tr("Save")}</Button>
        </form>

        <div className="grid gap-x-6 md:grid-cols-2">
          <div>
            <SectionTitle>{tr("Tasks")}</SectionTitle>
            <ul className="space-y-1 text-sm">
              {tasks.length ? (
                tasks.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      className="rounded-md text-left outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      onClick={() => openModal("t", t.id)}
                    >
                      {t.due ? <b className="font-semibold">{fmtDue(t.due)} </b> : null}
                      {t.title}
                    </button>
                  </li>
                ))
              ) : (
                <li className="text-muted-foreground">{tr("no open ones")}</li>
              )}
            </ul>
            <form
              className="mt-2 flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                void createTask()
              }}
            >
              <Input
                className="min-w-40 flex-[1_1_160px]"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder={tr("New task …")}
                aria-label={tr("New task")}
              />
              <Input
                className="w-40 flex-none"
                type="date"
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
                aria-label={tr("Due on")}
              />
              <Button type="submit" variant="outline">
                {tr("Create")}
              </Button>
            </form>
          </div>
          <LogBlock id={id} />
        </div>

        <LinksBlock id={id} />

        {ideas.length ? (
          <>
            <SectionTitle>{tr("Ideas")}</SectionTitle>
            <ul className="space-y-1 text-sm">
              {ideas.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="rounded-md text-left underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    onClick={() => openModal("i", i.id)}
                  >
                    {i.title}
                  </button>
                  <StatusBadge status={i.status} label={istLabel(i.status)} />
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <SectionTitle>{tr("Stored")}</SectionTitle>
        <KeyValues
          items={[
            ["id", p.id],
            ...(p.paths ? ([[tr("Paths"), p.paths]] as [string, string][]) : []),
            ...(p.tags ? ([[tr("Tags"), p.tags]] as [string, string][]) : []),
            [tr("created"), p.created || ""],
            [tr("changed"), p.updated || ""],
          ]}
        />

        <SectionTitle>{tr("Ask Claude about this project")}</SectionTitle>
        <Textarea
          rows={2}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={tr("e.g. What would be a sensible next step?")}
          aria-label={tr("Ask Claude about this project")}
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <Button onClick={() => void ask()} disabled={!canSample}>
            {tr("Ask")}
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              void copy(`${tr("Context from my AI Memory for the project {name}:", { name: p.name })}\n${context()}`, tr("Context copied"))
            }
          >
            {tr("Copy context")}
          </Button>
        </div>
        {answer != null ? (
          <div className="mt-3 rounded-2xl bg-muted p-3 text-sm whitespace-pre-wrap" aria-live="polite">
            {answer}
          </div>
        ) : null}
      </DetailBody>
    </>
  )
}
