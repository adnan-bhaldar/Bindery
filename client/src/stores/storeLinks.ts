import { usePagesStore } from './pagesStore'
import { useProjectStore } from './projectStore'
import { useHistoryStore } from './historyStore'
import { db } from '@/db/schema'
import { sameContent, sameDetails } from '@/services/deletionRules'
import { holdProject, releaseOtherProjects } from '@/services/projectLocks'

// ─── Cross-store wiring ───────────────────────────────────────────────────────
// Whenever the pages array reference changes (any mutation: add, remove, rotate,
// reorder, duplicate, set cover, set margin, set fit, set thumbnail, set OCR text),
// mark the current project as dirty so auto-save and the unsaved-changes indicator
// in the TopNav both pick it up.
//
// Loading a project (open/restore/recovery) also replaces the pages array via
// setPages(), which would otherwise immediately flag the freshly-loaded project
// as dirty. To avoid that false positive, callers should call suppressNextDirtyFlag()
// right before setPages() when loading.
//
// The same wiring cancels a pending deletion as soon as the user edits the
// project, and keeps the "open in this tab" lock on the current project.
//
// Imported once from main.tsx so the subscription is established at app startup.

let suppressNext = false

export function suppressNextDirtyFlag() {
  suppressNext = true
}

function cancelDeletion(projectId: string) {
  db.scheduledDeletions.delete(projectId)
    .catch(err => console.warn('[AutoDelete] Could not cancel:', err))
}

usePagesStore.subscribe((state) => state.pages, (pages, previous) => {
  if (suppressNext) {
    suppressNext = false
    return
  }

  const { currentProject, isDirty, setDirty } = useProjectStore.getState()
  if (!currentProject) return
  if (!isDirty) setDirty(true)
  if (!sameContent(previous, pages)) cancelDeletion(currentProject.id)
})

useProjectStore.subscribe((state, previous) => {
  const now = state.currentProject
  const before = previous.currentProject

  if (now?.id !== before?.id) {
    // Undo must never bring another project's pages into this one
    useHistoryStore.getState().clear()
    releaseOtherProjects(now?.id)
    if (now) void holdProject(now.id)
    return
  }

  if (now && before && now !== before && !sameDetails(before, now)) {
    cancelDeletion(now.id)
  }
})
