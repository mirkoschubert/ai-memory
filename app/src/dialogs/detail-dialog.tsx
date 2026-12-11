import * as React from "react"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { tr } from "@/lib/i18n"
import { useStore } from "@/lib/store"
import { IdeaDialog } from "./idea-dialog"
import { ProjectDialog } from "./project-dialog"
import { TaskDialog } from "./task-dialog"

/** The one detail modal; its content follows store.modal (project, task or idea). */
export function DetailDialog() {
  const { modal, closeModal, data } = useStore()
  const exists =
    !!modal &&
    !!data &&
    (modal.id == null ||
      (modal.k === "p" ? data.projects : modal.k === "t" ? data.tasks : data.ideas).some((x) => x.id === modal.id))

  // An entry that disappeared after a reload closes the dialog.
  React.useEffect(() => {
    if (modal && data && !exists) closeModal()
  }, [modal, data, exists, closeModal])

  return (
    <Dialog open={exists} onOpenChange={(open) => !open && closeModal()}>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[min(90vh,940px)] flex-col gap-0 overflow-hidden p-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:max-w-full max-sm:rounded-none sm:max-w-3xl"
      >
        {exists && modal ? (
          // key: switching entries starts with fresh form state
          <div key={`${modal.k}:${modal.id}`} className="contents">
            {modal.k === "p" ? (
              <ProjectDialog id={modal.id!} />
            ) : modal.k === "t" ? (
              <TaskDialog id={modal.id} />
            ) : (
              <IdeaDialog id={modal.id} />
            )}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/** Sticky header with title, close button and a row of meta pills. */
export function DetailHeader({ title, meta }: { title: string; meta?: React.ReactNode }) {
  return (
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 border-b px-6 pt-5 pb-3">
      <DialogTitle className="text-xl leading-tight font-semibold text-balance">{title}</DialogTitle>
      <DialogClose render={<Button variant="ghost" size="icon-sm" aria-label={tr("Close")} />}>
        <XIcon />
      </DialogClose>
      {meta ? <div className="col-span-full flex flex-wrap items-center gap-1.5">{meta}</div> : null}
    </header>
  )
}

export function DetailBody({ children }: { children: React.ReactNode }) {
  return <div className="overflow-y-auto px-6 pt-3 pb-6">{children}</div>
}
