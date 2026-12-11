import { locale, tr } from "./i18n"

// Dates are local calendar days in YYYY-MM-DD, as the server stores them.

const pad = (n: number) => String(n).padStart(2, "0")

export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const todayStr = () => ymd(new Date())

export function addDays(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return ymd(d)
}

/** Parses the date part of YYYY-MM-DD[...] as a local date. */
export function parseD(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number)
  return new Date(y, m - 1, d)
}

/** Whole days from s until today (positive = in the past); null without a date. */
export function days(s?: string | null): number | null {
  if (!s) return null
  const t = new Date()
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate())
  return Math.round((today.getTime() - parseD(s).getTime()) / 864e5)
}

/** Human due date: today, tomorrow, overdue, weekday within a week, else dd.mm. */
export function fmtDue(s: string): string {
  const d = -(days(s) ?? 0)
  if (d === 0) return tr("today")
  if (d === 1) return tr("tomorrow")
  if (d < 0) return tr("{n} d overdue", { n: -d })
  const date = parseD(s)
  return d < 7
    ? date.toLocaleDateString(locale(), { weekday: "long" })
    : date.toLocaleDateString(locale(), { day: "2-digit", month: "2-digit" })
}

/** Monday of the week of d. */
export function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return x
}

export const fmtDate = (s: string) => parseD(s).toLocaleDateString(locale())
