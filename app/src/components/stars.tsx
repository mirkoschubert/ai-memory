import * as React from "react"
import { StarIcon } from "lucide-react"
import { cn } from "@/lib/utils"

import { prioOf } from "@/lib/domain"
import { tr } from "@/lib/i18n"
import { useStore } from "@/lib/store"
import type { Project } from "@/lib/types"

/** Priority as stars: 5 stars = P1, 1 star = P5. Clicking the active star removes the priority. */
export function Stars({ project, readOnly, small }: { project: Project; readOnly?: boolean; small?: boolean }) {
  const { call } = useStore()
  const [hover, setHover] = React.useState(0)
  const pr = prioOf(project)
  const active = pr ? 6 - pr : 0
  const shown = hover || active
  const size = small ? "size-3.5" : "size-4"

  if (readOnly) {
    return (
      <span className="inline-flex" role="img" aria-label={tr("Priority: {p}", { p: pr ? "P" + pr : tr("none") })}>
        {[1, 2, 3, 4, 5].map((k) => (
          <StarIcon
            key={k}
            aria-hidden="true"
            className={cn(size, k <= active ? "fill-amber-400 text-amber-500" : "text-muted-foreground/30")}
          />
        ))}
      </span>
    )
  }

  const set = (k: number) => {
    const prio = k === active ? 0 : 6 - k
    void call(
      "save_project",
      { id: project.id, prio, note: prio ? tr("Prio -> {p} (app)", { p: prio }) : tr("Priority removed (app)") },
      `${project.name}: ${prio ? "P" + prio : tr("no priority")}`
    )
  }

  return (
    <span
      role="group"
      aria-label={tr("Priority: {p}", { p: pr ? "P" + pr : tr("none") })}
      className="inline-flex whitespace-nowrap"
      onMouseLeave={() => setHover(0)}
    >
      {[1, 2, 3, 4, 5].map((k) => (
        <button
          key={k}
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            set(k)
          }}
          onKeyDown={(e) => e.stopPropagation()}
          onMouseEnter={() => setHover(k)}
          aria-label={
            tr(k > 1 ? "{k} stars = P{p}" : "{k} star = P{p}", { k, p: 6 - k }) +
            (k === active ? tr(" (active, click removes the priority)") : "")
          }
          aria-pressed={k === active}
          className="grid size-6 place-items-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <StarIcon
            aria-hidden="true"
            className={cn(
              size,
              "transition-colors motion-reduce:transition-none",
              k <= shown ? "fill-amber-400 text-amber-500" : "text-muted-foreground/40"
            )}
          />
        </button>
      ))}
    </span>
  )
}
