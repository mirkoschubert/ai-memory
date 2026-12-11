import * as React from "react"

import { AskBar, Kpis, NoticeBar } from "@/components/header"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { tr } from "@/lib/i18n"
import { useStore, VIEWS, type View } from "@/lib/store"
import { AnalysisView } from "@/views/analysis-view"
import { DetailDialog } from "@/dialogs/detail-dialog"
import { IdeasView, LearningsView, TasksView } from "@/views/lists-views"
import { ProjectsView } from "@/views/projects-view"
import { RelationsView } from "@/views/relations-view"

const LABELS: Record<View, string> = {
  projects: "Projects",
  tasks: "Tasks",
  ideas: "Ideas",
  learnings: "Learnings",
  graph: "Relations",
  analysis: "Analysis",
}

const CONTENT: Record<View, React.ComponentType> = {
  projects: ProjectsView,
  tasks: TasksView,
  ideas: IdeasView,
  learnings: LearningsView,
  graph: RelationsView,
  analysis: AnalysisView,
}

export function App() {
  const { data, view, setView, status } = useStore()
  const Content = CONTENT[view]
  return (
    <div className="mx-auto flex min-h-svh max-w-[1600px] flex-col gap-4 px-[max(3vw,16px)] pt-6 pb-12">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <h1 className="text-sm font-medium text-muted-foreground">
          <b className="font-semibold text-foreground">AI Memory</b> · {tr("Overview of your projects")}
        </h1>
        <Kpis />
      </header>
      <AskBar />
      <Tabs value={view} onValueChange={(v) => setView(v as View)} className="gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <TabsList className="max-w-full justify-start overflow-x-auto [scrollbar-width:none]">
            {VIEWS.map((v) => (
              <TabsTrigger key={v} value={v} className="flex-none px-3">
                {tr(LABELS[v])}
              </TabsTrigger>
            ))}
          </TabsList>
          <span className="ml-auto text-xs text-muted-foreground tabular-nums" role="status" aria-live="polite">
            {status}
          </span>
        </div>
        <NoticeBar />
        {VIEWS.map((v) => (
          <TabsContent key={v} value={v}>
            {data && v === view ? <Content /> : null}
          </TabsContent>
        ))}
      </Tabs>
      {data ? <DetailDialog /> : null}
    </div>
  )
}

export default App
