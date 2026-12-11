import * as React from "react"
import { cn } from "@/lib/utils"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ACTION_LABEL, buildTools } from "@/lib/claude-tools"
import { addDays, days, todayStr } from "@/lib/dates"
import { ACTIVE, IDEA_OPEN, userName } from "@/lib/domain"
import { errText, asHostError } from "@/lib/host"
import { replyLang, tr } from "@/lib/i18n"
import { useStore } from "@/lib/store"

export function Kpis() {
  const { data } = useStore()
  if (!data) return null
  const p = data.projects
  const idle = p.filter((x) => ACTIVE.includes(x.status) && (days(x.last_activity) ?? 0) > 60).length
  const due = data.tasks.filter((x) => x.status === "open" && x.due && x.due <= addDays(7))
  const over = due.filter((x) => x.due! < todayStr()).length
  const items: [string, number, string][] = [
    ["", p.length, tr("total")],
    ["", p.filter((x) => x.status === "active").length, tr("active")],
    [idle ? "warn" : "", idle, tr("idle > 60 d")],
    [over ? "warn" : due.length ? "due" : "", due.length, over ? tr("due, {n} overdue", { n: over }) : tr("due ≤ 7 d")],
    ["", data.ideas.filter((i) => IDEA_OPEN.includes(i.status)).length, tr("open ideas")],
  ]
  return (
    <dl className="flex flex-wrap gap-1.5">
      {items.map(([c, n, l]) => (
        <div key={l} className="flex min-w-24 flex-col-reverse rounded-2xl border bg-card px-3.5 py-2">
          <dt className="text-xs text-muted-foreground">{l}</dt>
          <dd
            className={cn(
              "text-2xl leading-tight font-semibold tabular-nums",
              c === "warn" && "text-red-600 dark:text-red-400",
              c === "due" && "text-amber-700 dark:text-amber-400"
            )}
          >
            {n}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** Free-text instruction for Claude, recorded through the ai-memory tools. */
export function AskBar() {
  const { data, mcp, sample, canSample, setPaused, askBusy, reply, setReply, load } = useStore()
  const [text, setText] = React.useState("")

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const instruction = text.trim()
    if (!instruction) return
    if (!canSample || !sample || !mcp || !data) {
      setReply({ text: tr("For this, the app has to run in the Claude desktop app, connected to ai-memory."), acts: [] })
      return
    }
    setReply({ text: tr("Thinking …"), acts: [] })
    setPaused("ask", true)
    const acts: string[] = []
    const tools = buildTools(data, mcp, (tool, out) => {
      acts.push(`${tr(ACTION_LABEL[tool])}: ${out}`)
      setReply((r) => ({ text: r?.text ?? "", acts: [...acts] }))
    })
    const list = data.projects
      .filter((p) => p.status !== "archived")
      .map((p) => `${p.id} | ${p.name} | ${p.area} | ${p.status}`)
      .join("\n")
    const who = userName(data)
    const lang = replyLang(data.config?.language)
    try {
      await sample(
        `You maintain the local memory (AI Memory) of ${who} through the provided tools. Today is ${todayStr()} (${new Date().toLocaleDateString("en", { weekday: "long" })}).
Rules: Carry out the instruction directly, without asking back, when it is clear. Assign ideas and tasks to a matching project when that is obvious (only existing ids, otherwise without project). Convert relative dates ("Friday", "next week") to YYYY-MM-DD. Invent nothing, delete nothing. If something is ambiguous, ask in one sentence instead of guessing. Afterwards reply in 1-3 short sentences in ${lang} with what you recorded.
Projects (id | name | area | status):
${list}

Instruction from ${who}: ${instruction}`,
        { tools, modelTier: "default", onText: ({ text: t }) => setReply({ text: t, acts: [...acts] }) }
      )
      setText("")
    } catch (err) {
      const e = asHostError(err)
      setReply({ text: e.text || errText(e), acts: [...acts] })
    }
    setPaused("ask", false)
    if (acts.length) void load()
  }

  return (
    <div className="space-y-2">
      <form
        onSubmit={submit}
        className="flex items-center gap-2 rounded-4xl border bg-card p-1.5 pl-4 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50"
      >
        <Input
          id="ask"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoComplete="off"
          aria-label={tr("Instruction for Claude")}
          placeholder={tr('Tell Claude what to remember - e.g. "New idea: ..." or "Check the staging site on Friday"')}
          className="h-10 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
        <Button type="submit" disabled={askBusy} className="h-10 px-5">
          {tr("Add")}
        </Button>
      </form>
      {reply ? (
        <div className="rounded-2xl border-l-4 border-l-primary bg-card px-4 py-3 text-sm whitespace-pre-wrap" aria-live="polite">
          {reply.text}
          {reply.acts.length ? (
            <div className="mt-2 flex flex-wrap gap-1 text-xs whitespace-normal text-muted-foreground">
              {reply.acts.map((a, i) => (
                <span key={i} className="rounded-full bg-muted px-2.5 py-0.5">
                  {a}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/** Connection problems and server errors, with "Reconnect" and the read-only file fallback. */
export function NoticeBar() {
  const { notice, load, mcp, openFile } = useStore()
  if (!notice) return null
  const retry = (notice.kind === "nohost" ? !!mcp : notice.retry) ? (
    <Button size="sm" variant="outline" className="mt-2" onClick={() => void load()}>
      {tr("Reconnect")}
    </Button>
  ) : null
  return (
    <Alert className="border-l-4 border-l-destructive">
      <AlertDescription className="space-y-1 text-foreground">
        {notice.kind === "nohost" ? (
          <>
            <p>
              <b>{tr("ai-memory cannot be reached from here.")}</b>{" "}
              {/* Static translation with a <code> tag; no user data involved. */}
              <span
                dangerouslySetInnerHTML={{
                  __html: tr(
                    "This view runs in the Claude desktop app on your computer (server <code>ai-memory</code>, see the README of the ai-memory repo)."
                  ),
                }}
              />
            </p>
            <p className="flex flex-wrap items-center gap-2">
              {tr("To view without a connection:")}
              <label className="inline-flex cursor-pointer items-center gap-2">
                <span className="underline underline-offset-4">{tr("open export/memory.json")}</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  className="max-w-56 text-xs"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void openFile(f)
                  }}
                />
              </label>
            </p>
          </>
        ) : (
          <>
            <p>{notice.text}</p>
            {notice.hint ? <p className="text-muted-foreground">{notice.hint}</p> : null}
          </>
        )}
        {retry}
      </AlertDescription>
    </Alert>
  )
}
