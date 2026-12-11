import * as React from "react"
import { Bar, BarChart, CartesianGrid, LabelList, Scatter, ScatterChart, XAxis, YAxis, ZAxis } from "recharts"
import { cn } from "@/lib/utils"

import { Stars } from "@/components/stars"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { addDays, days, parseD, todayStr, weekStart, ymd } from "@/lib/dates"
import { ACTIVE, areasOf, IDEA_OPEN, IST, IST_COL, istLabel, KINDS, kindLabel, prioOf, PST, PST_COL, pstLabel, TST_ACTIVE, tstLabel } from "@/lib/domain"
import { locale, tr } from "@/lib/i18n"
import { useData } from "@/lib/store"
import type { Idea } from "@/lib/types"
import { useSize } from "@/hooks/use-size"

function Box({ title, sub, wide, children }: { title?: string; sub?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  return (
    <section className={cn("rounded-2xl border bg-card p-4", wide && "col-span-full")}>
      {title ? <h2 className="font-semibold">{title}</h2> : null}
      {sub ? <p className="mt-0.5 mb-3 text-xs text-muted-foreground">{sub}</p> : null}
      {children}
    </section>
  )
}

/** One labelled horizontal bar; segments allow stacked bars. */
function BarRow({ label, value, segments }: { label: string; value: React.ReactNode; segments: { pct: number; color: string; title?: string }[] }) {
  return (
    <div className="my-1.5 grid grid-cols-[minmax(0,170px)_minmax(0,1fr)_44px] items-center gap-2 text-xs">
      <span className="truncate" title={label}>
        {label}
      </span>
      <span className="flex h-2.5 overflow-hidden rounded bg-muted">
        {segments.map((s, i) => (
          <b key={i} className="block h-full" title={s.title} style={{ width: `${s.pct}%`, background: s.color }} />
        ))}
      </span>
      <em className="text-right text-muted-foreground not-italic tabular-nums">{value}</em>
    </div>
  )
}

const bar = (label: string, n: number, max: number, color: string) => (
  <BarRow key={label} label={label} value={n} segments={[{ pct: max ? (n / max) * 100 : 0, color }]} />
)

const MINT = "var(--color-emerald-500)"
const RED = "var(--color-red-500)"
const GREY = "var(--color-zinc-500)"
const AMBER = "var(--color-amber-500)"
const VIOLET = "var(--color-violet-500)"

const GAP = 3
const MIN_CELL = 13
const MAX_WEEKS = 53
const MAX_CELL = 28

function Heatmap() {
  const data = useData()
  const [ref, { w }] = useSize<HTMLDivElement>()
  // As many weeks as fit at the minimum cell size (up to a year); leftover width makes the cells grow.
  const weeks = w ? Math.max(8, Math.min(MAX_WEEKS, Math.floor((w + GAP) / (MIN_CELL + GAP)))) : 26
  const cell = w ? Math.max(MIN_CELL, Math.min(MAX_CELL, (w - GAP * (weeks - 1)) / weeks)) : MIN_CELL

  const dayCount: Record<string, number> = {}
  for (const l of data.log) dayCount[l.date] = (dayCount[l.date] || 0) + 1
  const start = weekStart(new Date())
  start.setDate(start.getDate() - 7 * (weeks - 1))
  const today = todayStr()
  const cells: [string, number][] = []
  let max = 1
  for (const d = new Date(start); ymd(d) <= today; d.setDate(d.getDate() + 1)) {
    const k = ymd(d)
    cells.push([k, dayCount[k] || 0])
    max = Math.max(max, dayCount[k] || 0)
  }
  const LEVELS = ["bg-muted", "bg-primary/25", "bg-primary/50", "bg-primary/75", "bg-primary"]
  const lvl = (n: number) => (!n ? 0 : n <= max * 0.25 ? 1 : n <= max * 0.5 ? 2 : n <= max * 0.75 ? 3 : 4)
  const first = data.log.map((l) => l.date).sort()[0]
  return (
    <Box
      wide
      title={tr("Activity")}
      sub={tr("Log entries per day, last {n} weeks", { n: weeks }) + (first ? tr(" - the memory has kept a log since {d}", { d: parseD(first).toLocaleDateString(locale()) }) : "") + "."}
    >
      <div ref={ref}>
        <div
          role="img"
          aria-label={tr("Activity calendar")}
          className="grid grid-flow-col"
          style={{ gap: GAP, gridTemplateRows: `repeat(7, ${cell}px)`, gridAutoColumns: `${cell}px` }}
        >
          {cells.map(([k, n]) => (
            <i key={k} className={cn("rounded-[3px]", LEVELS[lvl(n)])} title={tr("{d}: {n} entries", { d: parseD(k).toLocaleDateString(locale()), n })} />
          ))}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {tr("less")}
        {LEVELS.map((c) => (
          <i key={c} className={cn("inline-block size-2.5 rounded-[2px]", c)} />
        ))}
        {tr("more (max. {n})", { n: max })}
      </div>
    </Box>
  )
}

function Throughput() {
  const data = useData()
  const T = data.tasks
  const wOf = (s?: string | null) => (s ? ymd(weekStart(parseD(s))) : null)
  const rows = [...Array(8)].map((_, k) => {
    const s = weekStart(new Date())
    s.setDate(s.getDate() - 7 * (7 - k))
    const w = ymd(s)
    return {
      week: parseD(w).toLocaleDateString(locale(), { day: "2-digit", month: "2-digit" }),
      created: T.filter((t) => wOf(t.created) === w).length,
      done: T.filter((t) => t.status === "done" && wOf(t.updated) === w).length,
    }
  })
  const open = T.filter((t) => TST_ACTIVE.includes(t.status))
  const over = open.filter((t) => t.due && t.due < todayStr()).length
  const durs = T.filter((t) => t.status === "done" && t.created && t.updated).map(
    (t) => (parseD(t.updated!).getTime() - parseD(t.created!).getTime()) / 864e5
  )
  const avg = durs.length ? (durs.reduce((a, b) => a + b, 0) / durs.length).toLocaleString(locale(), { maximumFractionDigits: 1 }) : "-"
  const config: ChartConfig = {
    created: { label: tr("created"), color: "var(--color-blue-500)" },
    done: { label: tr("done"), color: MINT },
  }
  return (
    <Box
      title={tr("Task throughput")}
      sub={
        <>
          {tr("Per week")} <span className="text-blue-600 dark:text-blue-400">{tr("created")}</span> /{" "}
          <span className="text-emerald-600 dark:text-emerald-400">{tr("done")}</span>.{" "}
          {tr("Open: {o}, overdue: {v}, avg. time to done: {d} d.", { o: open.length, v: over, d: avg })}
        </>
      }
    >
      <ChartContainer config={config} className="aspect-auto h-40 w-full">
        <BarChart data={rows} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="week" tickLine={false} axisLine={false} tickMargin={6} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={24} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Bar dataKey="created" fill="var(--color-created)" radius={3} />
          <Bar dataKey="done" fill="var(--color-done)" radius={3} />
        </BarChart>
      </ChartContainer>
    </Box>
  )
}

type Point = { effort: number; gain: number; cost: number; label: string; idea: Idea }

function IdeaMatrix() {
  const data = useData()
  const [ref, { w }] = useSize<HTMLDivElement>()
  const narrow = w > 0 && w < 560
  const pts = data.ideas.filter((i) => i.gain != null && i.effort != null)
  // Ideas on the same spot are spread a little along the gain axis.
  const total: Record<string, number> = {}
  for (const i of pts) total[`${i.effort}:${i.gain}`] = (total[`${i.effort}:${i.gain}`] || 0) + 1
  const seen: Record<string, number> = {}
  const step = 0.3
  const points: Point[] = pts.map((i) => {
    const key = `${i.effort}:${i.gain}`
    const n = (seen[key] = (seen[key] || 0) + 1)
    return {
      effort: i.effort!,
      gain: i.gain! - (n - 1) * step + ((total[key] - 1) * step) / 2,
      cost: i.cost ?? 1,
      label: i.title.length > 22 ? i.title.slice(0, 21) + "…" : i.title,
      idea: i,
    }
  })
  const unrated = data.ideas.filter((i) => IDEA_OPEN.includes(i.status) && (i.gain == null || i.effort == null)).length
  const config: ChartConfig = Object.fromEntries(IST.map((s) => [s, { label: istLabel(s), color: IST_COL[s] }]))
  return (
    <Box
      wide
      title={tr("Ideas: gain vs. effort")}
      sub={tr("Dot size = cost, colour = status. Top left pays off most.") + (unrated ? tr(" {n} open ideas are not rated yet.", { n: unrated }) : "")}
    >
      <div ref={ref}>
        <ChartContainer config={config} className="aspect-auto h-80 w-full" aria-label={tr("Idea matrix")} role="img">
          <ScatterChart margin={{ top: 8, right: 24, bottom: 16, left: 4 }}>
            <CartesianGrid />
            <XAxis
              type="number"
              dataKey="effort"
              domain={[0.5, 5.5]}
              ticks={[1, 2, 3, 4, 5]}
              tickLine={false}
              label={{ value: tr("Effort ->"), position: "insideBottom", offset: -10, className: "fill-muted-foreground" }}
            />
            <YAxis
              type="number"
              dataKey="gain"
              domain={[0.5, 5.5]}
              ticks={[1, 2, 3, 4, 5]}
              tickLine={false}
              width={40}
              label={{ value: tr("Gain ->"), angle: -90, position: "insideLeft", className: "fill-muted-foreground" }}
            />
            <ZAxis type="number" dataKey="cost" domain={[1, 5]} range={[60, 260]} />
            <ChartTooltip
              cursor={false}
              content={({ active, payload }) => {
                const p = active && payload?.[0]?.payload as Point | undefined
                if (!p) return null
                const i = p.idea
                return (
                  <div className="rounded-lg border bg-popover px-2.5 py-1.5 text-xs shadow-md">
                    {tr("{t} - gain {g}, effort {e}, cost {c}, {s}", { t: i.title, g: i.gain ?? "-", e: i.effort ?? "-", c: i.cost ?? "-", s: istLabel(i.status) })}
                  </div>
                )
              }}
            />
            {IST.map((s) => (
              <Scatter key={s} name={istLabel(s)} data={points.filter((p) => p.idea.status === s)} fill={`var(--color-${s})`} fillOpacity={0.8}>
                {narrow ? null : <LabelList dataKey="label" position="right" offset={10} className="fill-foreground text-xs" />}
              </Scatter>
            ))}
          </ScatterChart>
        </ChartContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
        {IST.map((s) => (
          <span key={s} className="inline-flex items-center gap-1">
            <i className="inline-block size-2.5 rounded-[2px]" style={{ background: IST_COL[s] }} />
            {istLabel(s)}
          </span>
        ))}
      </div>
    </Box>
  )
}

export function AnalysisView() {
  const data = useData()
  const P = data.projects
  const T = data.tasks
  const I = data.ideas
  const L = data.learnings
  const since = addDays(-30)
  const act = P.filter((p) => ACTIVE.includes(p.status))
  const log30 = data.log.filter((l) => l.date >= since && l.source !== "moves")
  const cnt = (id: string) => log30.filter((l) => l.ref === id).length
  const done30 = T.filter((t) => t.status === "done" && (t.updated || "").slice(0, 10) >= since).length
  const closedIdeas = I.filter((i) => ["implemented", "discarded"].includes(i.status))
  const impl = I.filter((i) => i.status === "implemented").length
  const code = T.filter((t) => t.assignee === "code")
  const runs = code.reduce((s, t) => s + (Number(t.attempts) || 0), 0)

  // 1 key figures
  const kp: [string | number, string][] = [
    [act.length, tr("active or planned")],
    [`${act.filter((p) => prioOf(p)).length} / ${act.length}`, tr("with priority")],
    [log30.length, tr("log entries in 30 d")],
    [done30, tr("tasks done in 30 d")],
    [closedIdeas.length ? Math.round((impl / closedIdeas.length) * 100) + " %" : "-", tr("ideas implemented rather than discarded")],
    [runs, tr("runner runs total")],
  ]

  // 2 attention vs. priority
  const attRows = [...act]
    .sort((a, b) => (prioOf(a) ?? 9) - (prioOf(b) ?? 9) || cnt(b.id) - cnt(a.id))
    .filter((p) => prioOf(p) || cnt(p.id))
  const amax = Math.max(1, ...attRows.map((p) => cnt(p.id)))

  // 4 portfolio
  const areas = areasOf(data)

  // 5 idle time
  const buckets: [string, (d: number | null) => boolean][] = [
    [tr("up to 7 days"), (d) => d != null && d <= 7],
    [tr("8-30 days"), (d) => d != null && d > 7 && d <= 30],
    [tr("31-60 days"), (d) => d != null && d > 30 && d <= 60],
    [tr("61-180 days"), (d) => d != null && d > 60 && d <= 180],
    [tr("over 180 days"), (d) => d != null && d > 180],
    [tr("unknown"), (d) => d == null],
  ]
  const rest = buckets.map(([l, f]) => [l, act.filter((p) => f(days(p.last_activity))).length] as const)
  const rmax = Math.max(1, ...rest.map((r) => r[1]))

  // 7 runner
  const merged = code.filter((t) => /Merged as [0-9a-f]+$/.test(t.result || "")).length
  const rst = [...TST_ACTIVE, "done", "discarded"].map((s) => [tstLabel(s), code.filter((t) => t.status === s).length] as const).filter((r) => r[1])
  const rmx = Math.max(1, ...rst.map((r) => r[1]))

  // 9 learnings
  const lk = Object.keys(KINDS).map((k) => [kindLabel(k), L.filter((x) => (x.kind || "tech") === k).length] as const)
  const lmax = Math.max(1, ...lk.map((r) => r[1]))
  const lm: Record<string, number> = {}
  for (const x of L) {
    const m = (x.created || "").slice(0, 7)
    if (m) lm[m] = (lm[m] || 0) + 1
  }
  const lmMax = Math.max(1, ...Object.values(lm))

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] gap-3">
      <Box wide>
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2">
          {kp.map(([n, l]) => (
            <div key={l} className="flex flex-col-reverse rounded-xl bg-muted px-3 py-2.5">
              <dt className="text-xs text-muted-foreground">{l}</dt>
              <dd className="text-2xl leading-tight font-semibold tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
      </Box>

      <Box
        wide
        title={tr("Attention vs. priority")}
        sub={tr("Log entries of the last 30 days per active project (without folder moves), sorted by priority. Red: high priority, but no movement.")}
      >
        {attRows.length ? (
          attRows.map((p) => {
            const n = cnt(p.id)
            const pr = prioOf(p)
            const d = days(p.last_activity)
            const flag =
              pr && pr <= 2 && !n ? (
                <span className="text-red-600 dark:text-red-400">
                  {tr("P{p} without movement", { p: pr }) + (d != null ? tr(", {n} d quiet", { n: d }) : "")}
                </span>
              ) : !pr && n >= 5 ? (
                <span className="text-amber-700 dark:text-amber-400">{tr("busy, no priority")}</span>
              ) : (
                <span className="text-muted-foreground">{d == null ? "" : d === 0 ? tr("active today") : tr("active {n} d ago", { n: d })}</span>
              )
            return (
              <div key={p.id} className="grid grid-cols-[minmax(0,1fr)_96px_minmax(0,1.2fr)_40px] items-center gap-2 border-t py-1.5 text-xs first:border-t-0">
                <span className="truncate" title={p.name}>
                  {p.name}
                </span>
                <Stars project={p} readOnly small />
                <span className="flex flex-col gap-0.5">
                  <i className="h-2 overflow-hidden rounded bg-muted">
                    <b className="block h-full bg-emerald-500" style={{ width: `${(n / amax) * 100}%` }} />
                  </i>
                  <small>{flag}</small>
                </span>
                <em className="text-right not-italic tabular-nums">{n}</em>
              </div>
            )
          })
        ) : (
          <p className="text-muted-foreground">{tr("No data yet.")}</p>
        )}
      </Box>

      <Heatmap />

      <Box title={tr("Portfolio")} sub={tr("Projects per area by status.")}>
        {areas.map((a) => {
          const list = P.filter((p) => p.area === a.id)
          if (!list.length) return null
          return (
            <BarRow
              key={a.id}
              label={a.label}
              value={list.length}
              segments={PST.map((s) => {
                const n = list.filter((p) => p.status === s).length
                return { pct: (n / list.length) * 100, color: PST_COL[s], title: `${pstLabel(s)}: ${n}` }
              }).filter((s) => s.pct)}
            />
          )
        })}
        <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
          {PST.map((s) => (
            <span key={s} className="inline-flex items-center gap-1">
              <i className="inline-block size-2.5 rounded-[2px]" style={{ background: PST_COL[s] }} />
              {pstLabel(s)} {P.filter((p) => p.status === s).length}
            </span>
          ))}
        </div>
      </Box>

      <Box title={tr("How long have active projects been idle?")} sub={tr("Days since last activity, only active or planned.")}>
        {rest.map(([l, n], k) => bar(l, n, rmax, k < 3 ? MINT : k < 5 ? RED : GREY))}
      </Box>

      <Throughput />

      <Box
        title={tr("Code runner")}
        sub={tr("{c} code tasks, {r} runs (avg. {a} per task), {m} merged via button.", {
          c: code.length,
          r: runs,
          a: code.length ? (runs / code.length).toLocaleString(locale(), { maximumFractionDigits: 1 }) : "-",
          m: merged,
        })}
      >
        {rst.length ? rst.map(([l, n]) => bar(l, n, rmx, AMBER)) : <p className="text-muted-foreground">{tr("None yet.")}</p>}
      </Box>

      <IdeaMatrix />

      <Box title={tr("Learnings by kind")} sub={tr("{n} in total.", { n: L.length })}>
        {lk.map(([l, n]) => bar(l, n, lmax, VIOLET))}
      </Box>

      <Box title={tr("Learnings per month")} sub={tr("Newly recorded.")}>
        {Object.keys(lm).length ? (
          Object.entries(lm)
            .sort()
            .slice(-8)
            .map(([m, n]) => bar(new Date(m + "-01T12:00").toLocaleDateString(locale(), { month: "long", year: "numeric" }), n, lmMax, VIOLET))
        ) : (
          <p className="text-muted-foreground">-</p>
        )}
      </Box>
    </div>
  )
}
