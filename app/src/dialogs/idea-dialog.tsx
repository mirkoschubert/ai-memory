import * as React from "react"

import { KeyValues, LinksBlock, LogBlock, MetaPill, SectionTitle, StatusBadge, ValueBar } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { areasOf, IST, istLabel, TST_ACTIVE, tstLabel } from "@/lib/domain"
import { tr } from "@/lib/i18n"
import { useData, useStore } from "@/lib/store"
import type { IdeaStatus } from "@/lib/types"
import { DetailBody, DetailHeader } from "./detail-dialog"
import { ProjectOptions } from "./task-dialog"

const RATINGS = [
  ["gain", "Gain"],
  ["effort", "Effort"],
  ["cost", "Cost"],
  ["fit", "Fit"],
] as const
type RatingKey = (typeof RATINGS)[number][0]

export function IdeaDialog({ id }: { id: string | null }) {
  const data = useData()
  const { call, closeModal, setStatus } = useStore()
  const i = id ? data.ideas.find((x) => x.id === id) || null : null
  const areas = areasOf(data)
  const [f, setF] = React.useState({
    title: i?.title || "",
    pitch: i?.pitch || "",
    status: (i?.status || "new") as IdeaStatus,
    area: i?.area || areas[0]?.id || "",
    project: i?.project || "",
    verdict: i?.verdict || "",
  })
  const [rating, setRating] = React.useState<Record<RatingKey, string>>({
    gain: i?.gain != null ? String(i.gain) : "",
    effort: i?.effort != null ? String(i.effort) : "",
    cost: i?.cost != null ? String(i.cost) : "",
    fit: i?.fit != null ? String(i.fit) : "",
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const tasks = i?.project ? data.tasks.filter((t) => t.project === i.project && TST_ACTIVE.includes(t.status)) : []

  const save = async () => {
    const title = f.title.trim()
    if (!title) return setStatus(tr("Title missing"))
    const args: Record<string, unknown> = {
      title,
      pitch: f.pitch.trim(),
      status: f.status,
      area: f.area,
      verdict: f.verdict.trim(),
    }
    if (i) args.id = i.id
    if (f.project) args.project = f.project
    for (const [k] of RATINGS) if (rating[k]) args[k] = Number(rating[k])
    if ((await call("save_idea", args, tr(i ? "Idea saved" : "Idea created"))) && !i) closeModal()
  }

  return (
    <>
      <DetailHeader
        title={i ? i.title : tr("New idea")}
        meta={
          i ? (
            <>
              <StatusBadge status={i.status} label={istLabel(i.status)} />
              <ValueBar idea={i} className="max-w-52" />
              <MetaPill>{i.id}</MetaPill>
            </>
          ) : null
        }
      />
      <DetailBody>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,200px),1fr))] gap-3">
            <Field className="col-span-full">
              <FieldLabel htmlFor="iTitle">{tr("Title")}</FieldLabel>
              <Input id="iTitle" autoFocus={!i} value={f.title} onChange={(e) => set("title", e.target.value)} />
            </Field>
            <Field className="col-span-full">
              <FieldLabel htmlFor="iPitch">{tr("Pitch")}</FieldLabel>
              <Textarea id="iPitch" rows={3} value={f.pitch} onChange={(e) => set("pitch", e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="iSt">{tr("Status")}</FieldLabel>
              <NativeSelect id="iSt" className="w-full" value={f.status} onChange={(e) => set("status", e.target.value as IdeaStatus)}>
                {IST.map((s) => (
                  <NativeSelectOption key={s} value={s}>
                    {istLabel(s)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="iArea">{tr("Area")}</FieldLabel>
              <NativeSelect id="iArea" className="w-full" value={f.area} onChange={(e) => set("area", e.target.value)}>
                {areas.map((a) => (
                  <NativeSelectOption key={a.id} value={a.id}>
                    {a.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field className="col-span-full">
              <FieldLabel htmlFor="iProj">{tr("Project")}</FieldLabel>
              <NativeSelect id="iProj" className="w-full" value={f.project} onChange={(e) => set("project", e.target.value)}>
                <ProjectOptions data={data} current={f.project} />
              </NativeSelect>
            </Field>
          </div>

          <SectionTitle>{tr("Rating (1-5)")}</SectionTitle>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-3">
            {RATINGS.map(([k, label]) => (
              <Field key={k}>
                <FieldLabel htmlFor={`r-${k}`}>{tr(label)}</FieldLabel>
                <NativeSelect
                  id={`r-${k}`}
                  className="w-full"
                  value={rating[k]}
                  onChange={(e) => setRating((r) => ({ ...r, [k]: e.target.value }))}
                >
                  <NativeSelectOption value="">-</NativeSelectOption>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <NativeSelectOption key={n} value={String(n)}>
                      {n}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            ))}
          </div>
          <FieldDescription>{tr("Value = gain and fit counted twice, minus effort and cost, scaled to 0-10.")}</FieldDescription>

          <Field>
            <FieldLabel htmlFor="iVer">{tr("Verdict")}</FieldLabel>
            <Textarea id="iVer" rows={2} value={f.verdict} onChange={(e) => set("verdict", e.target.value)} />
          </Field>
          <Button type="submit">{tr(i ? "Save" : "Create")}</Button>
        </form>

        {i ? (
          <>
            {tasks.length ? (
              <>
                <SectionTitle>{tr("Open tasks in the project")}</SectionTitle>
                <ul className="space-y-1 text-sm">
                  {tasks.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center gap-2">
                      {t.title} <StatusBadge status={t.status} label={tstLabel(t.status)} />
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            <LinksBlock id={i.id} />
            <LogBlock id={i.id} />
            <SectionTitle>{tr("Stored")}</SectionTitle>
            <KeyValues
              items={[
                [tr("created"), i.created || ""],
                [tr("changed"), i.updated || ""],
              ]}
            />
          </>
        ) : null}
      </DetailBody>
    </>
  )
}
