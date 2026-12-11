import * as React from "react"
import { cn } from "@/lib/utils"

import { AreaDot, RelationList } from "@/components/common"
import { useSize } from "@/hooks/use-size"
import { areasOf, linkLabel, netNodes, nodeName, type NetNode } from "@/lib/domain"
import { locale, tr } from "@/lib/i18n"
import { useData } from "@/lib/store"

const MUTED = "var(--muted-foreground)"

function EgoGraph({ focus, onFocus }: { focus: string; onFocus: (id: string) => void }) {
  const data = useData()
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>()
  const colorOf = new Map(areasOf(data).map((a) => [a.id, a.color]))
  const nodes = netNodes(data)
  const byId = new Map(nodes.map((n) => [n.id, { ...n, x: 0, y: 0 }]))
  const c = byId.get(focus)
  const links = data.links.filter((l) => l.a === focus || l.b === focus)
  const nb = [...new Set(links.map((l) => (l.a === focus ? l.b : l.a)))].map((id) => byId.get(id)).filter((n) => !!n)

  let content: React.ReactNode = null
  if (W && c) {
    const cx = W / 2
    const cy = H / 2 - 6
    const R = Math.max(90, Math.min(W / 2 - 110, H / 2 - 60))
    const max = W < 520 ? 16 : 26
    const cut = (s: string) => (s.length > max ? s.slice(0, max - 1) + "…" : s)
    nb.forEach((n, k) => {
      const a = nb.length <= 2 ? k * Math.PI : -Math.PI / 2 + (k * 2 * Math.PI) / nb.length
      n.x = cx + R * Math.cos(a)
      n.y = cy + R * Math.sin(a)
    })
    c.x = cx
    c.y = cy
    const col = (n: NetNode) => colorOf.get(n.area) || MUTED

    const edges = links.map((l) => {
      const from = l.a === focus ? c : byId.get(l.a)!
      const to = l.a === focus ? byId.get(l.b)! : c
      const dx = to.x - from.x
      const dy = to.y - from.y
      const len = Math.hypot(dx, dy) || 1
      const ux = dx / len
      const uy = dy / len
      const lab = linkLabel(l.kind)
      const mx = from.x + dx / 2
      const my = from.y + dy / 2
      const w = lab.length * 6.6 + 16
      return (
        <g key={`${l.a}|${l.b}|${l.kind}`}>
          <line
            x1={from.x + ux * 14}
            y1={from.y + uy * 14}
            x2={to.x - ux * 16}
            y2={to.y - uy * 16}
            stroke={MUTED}
            strokeWidth={1.5}
            markerEnd="url(#arr)"
          />
          <rect x={mx - w / 2} y={my - 11} width={w} height={22} rx={11} className="fill-muted stroke-border" />
          <text x={mx} y={my + 4} textAnchor="middle" className="fill-muted-foreground text-xs">
            {lab}
          </text>
        </g>
      )
    })

    const node = (n: NetNode & { x: number; y: number }, center: boolean) => (
      <g
        key={n.id}
        {...(center
          ? {}
          : {
              tabIndex: 0,
              role: "button",
              "aria-label": tr("Move {name} to the centre", { name: n.label }),
              onClick: () => onFocus(n.id),
              onKeyDown: (e: React.KeyboardEvent) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault()
                  onFocus(n.id)
                }
              },
            })}
        className={cn("outline-none", !center && "group cursor-pointer")}
      >
        <title>{n.label}</title>
        <rect x={n.x - 70} y={n.y - 14} width={140} height={center ? 54 : 48} fill="transparent" />
        <circle
          cx={n.x}
          cy={n.y}
          r={center ? 11 : 8}
          fill={n.idea ? "var(--card)" : col(n)}
          stroke={col(n)}
          strokeWidth={2}
          className="group-hover:[stroke-width:4] group-focus-visible:[stroke-width:5]"
        />
        {/* Card-coloured plate behind the label so edges never run through it (width estimated from the text). */}
        <rect
          x={n.x - (cut(n.label).length * (center ? 8.6 : 7.2) + 8) / 2}
          y={n.y + (center ? 17 : 13)}
          width={cut(n.label).length * (center ? 8.6 : 7.2) + 8}
          height={center ? 21 : 18}
          rx={4}
          className="fill-card"
        />
        <text
          x={n.x}
          y={n.y + (center ? 32 : 26)}
          textAnchor="middle"
          className={cn("fill-foreground stroke-card [paint-order:stroke] [stroke-linejoin:round] [stroke-width:8px]", center ? "text-[15px] font-semibold" : "text-[13px] group-focus-visible:underline")}
        >
          {cut(n.label)}
        </text>
      </g>
    )

    content = (
      <>
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
            <path d="M0,0L10,5L0,10z" fill={MUTED} />
          </marker>
        </defs>
        {edges}
        {nb.map((n) => node(n, false))}
        {node(c, true)}
      </>
    )
  }

  return (
    <div ref={ref} className="relative h-[520px] rounded-2xl border bg-card max-md:h-[420px]">
      <svg className="absolute inset-0 size-full" role="img" aria-label={tr("Relations of the selected entry")}>
        {content}
      </svg>
    </div>
  )
}

export function RelationsView() {
  const data = useData()
  const nodes = netNodes(data)
  const [picked, setPicked] = React.useState<string | null>(null)
  if (!nodes.length) return <p className="text-muted-foreground">{tr("No relations yet.")}</p>
  const focus = picked && nodes.some((n) => n.id === picked) ? picked : [...nodes].sort((a, b) => b.n - a.n)[0].id

  const areas = areasOf(data)
  const known = new Set(areas.map((a) => a.id))
  const groups = [
    ...areas.map((a) => ({ id: a.id, label: a.label, color: a.color, list: nodes.filter((n) => n.area === a.id) })),
    { id: "", label: "-", color: MUTED, list: nodes.filter((n) => !known.has(n.area)) },
  ].filter((g) => g.list.length)

  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground">
        {tr("Pick a project on the left or click a neighbour in the picture - it moves to the centre. ● project · ○ idea")}
      </p>
      <div className="grid gap-3 md:grid-cols-[250px_minmax(0,1fr)]">
        <aside aria-label={tr("Entries with relations")} className="max-h-[520px] overflow-auto rounded-2xl border bg-card p-2 max-md:max-h-56">
          {groups.map((g) => (
            <div key={g.id || "none"}>
              <h4 className="mx-1 mt-2 mb-1 flex items-center gap-1.5 text-xs font-semibold first:mt-0.5">
                <AreaDot color={g.color} />
                {g.label}
              </h4>
              {g.list
                .sort((x, y) => y.n - x.n || x.label.localeCompare(y.label, locale()))
                .map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    aria-pressed={n.id === focus}
                    onClick={() => setPicked(n.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:bg-muted aria-pressed:shadow-[inset_2px_0_var(--primary)]"
                  >
                    <span className="truncate">
                      {n.idea ? "○ " : ""}
                      {n.label}
                    </span>
                    <small className="text-muted-foreground tabular-nums">{n.n}</small>
                  </button>
                ))}
            </div>
          ))}
        </aside>
        <div>
          <EgoGraph focus={focus} onFocus={setPicked} />
          <div className="mt-3 text-sm">
            <b>{nodeName(data, focus)}</b>
            <div className="mt-1 pl-4">
              <RelationList id={focus} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
