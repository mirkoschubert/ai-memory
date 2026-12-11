import * as React from "react"

import { KeyValues } from "@/components/common"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { branchOf, commitMsgOf } from "@/lib/domain"
import { asHostError } from "@/lib/host"
import { tr } from "@/lib/i18n"
import { useStore } from "@/lib/store"
import type { Learning, Task } from "@/lib/types"

/** Keeps the silent reload paused while a confirmation is open. */
function usePauseWhile(open: boolean) {
  const { setPaused } = useStore()
  React.useEffect(() => {
    setPaused("confirm", open)
    return () => setPaused("confirm", false)
  }, [open, setPaused])
}

/** Squash merge of a runner result; the error stays in the dialog so it can be read and retried. */
export function MergeDialog({ task, open, onOpenChange }: { task: Task | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { callRaw, load, setStatus, setReply, stamp, closeModal } = useStore()
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  usePauseWhile(open)

  const merge = async () => {
    if (!task) return
    setBusy(true)
    setError("")
    setStatus(tr("Merging …"))
    try {
      const out = await callRaw("save_task", { id: task.id, merge: true })
      onOpenChange(false)
      closeModal()
      setReply({ text: out, acts: [] })
      await load()
      setStatus(stamp() + " · " + tr("Merged"))
    } catch (err) {
      const e = asHostError(err)
      setError(e.message || e.code || String(err))
      setStatus(tr("Merge failed"))
    }
    setBusy(false)
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (busy) return
        if (!o) setError("")
        onOpenChange(o)
      }}
    >
      <AlertDialogContent className="sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>{tr("Merge the result?")}</AlertDialogTitle>
        </AlertDialogHeader>
        {task ? (
          <KeyValues
            items={[
              [tr("Task"), `${task.id} ${task.title}`],
              [tr("Branch"), <code key="b" className="rounded bg-muted px-1.5">{branchOf(task)}</code>],
              [tr("Repo"), task.location || ""],
              [tr("Commit"), commitMsgOf(task)],
            ]}
          />
        ) : null}
        <AlertDialogDescription>
          {tr(
            "Squash merge into the base branch, hooks run. Afterwards the task is done, worktree and branch are removed. The main repo has to be on the base branch with an empty index."
          )}
        </AlertDialogDescription>
        {error ? (
          <div role="alert" className="max-h-64 overflow-auto rounded-xl border-l-4 border-l-destructive bg-muted p-3 text-xs whitespace-pre-wrap">
            {error}
          </div>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{tr("Cancel")}</AlertDialogCancel>
          <Button onClick={() => void merge()} disabled={busy}>
            {tr("Merge")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Deletes a learning for good (save_learning with delete); only reachable through this explicit button. */
export function DeleteLearningDialog({
  learning,
  onOpenChange,
}: {
  learning: Learning | null
  onOpenChange: (o: boolean) => void
}) {
  const { call, data, setStatus } = useStore()
  const open = !!learning
  usePauseWhile(open)
  const pending = React.useRef<string | null>(null)

  // After the reload: if the learning is still there, the server does not know "delete" yet.
  React.useEffect(() => {
    const id = pending.current
    if (!id || !data) return
    pending.current = null
    if (data.learnings.some((l) => l.id === id)) {
      setStatus(tr("Not deleted") + " - " + tr("The server does not support deleting yet. Update the ai-memory server and restart the desktop app."))
    }
  }, [data, setStatus])

  const remove = async () => {
    if (!learning) return
    const id = learning.id
    onOpenChange(false)
    pending.current = id
    if (!(await call("save_learning", { id, delete: true }, tr("Learning deleted")))) pending.current = null
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>{tr("Delete learning?")}</AlertDialogTitle>
        </AlertDialogHeader>
        {learning ? <blockquote className="rounded-xl bg-muted p-3 text-sm">{learning.text}</blockquote> : null}
        <AlertDialogDescription>
          {tr("Removed from the memory for good. Older backups (backups/, up to 30 days) still contain it.")}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>{tr("Cancel")}</AlertDialogCancel>
          <Button variant="destructive" onClick={() => void remove()}>
            {tr("Delete")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
