import { toast } from 'sonner'
import { db } from '@/db/schema'
import { projectService } from '@/services/projectService'
import { holdProject, ifNotOpen, locksSupported, releaseProject, whileOpening } from '@/services/projectLocks'
import { useProjectStore } from '@/stores/projectStore'
import { usePagesStore } from '@/stores/pagesStore'
import { useHistoryStore } from '@/stores/historyStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { suppressNextDirtyFlag } from '@/stores/storeLinks'
import type { Page, Project } from '@/types'

const isCurrent = (projectId: string) =>
    useProjectStore.getState().currentProject?.id === projectId

// ─── Open ─────────────────────────────────────────────────────────────────────

// Loads a saved project into the workspace. Returns null if it no longer
// exists.
export function openProject(projectId: string): Promise<{ project: Project; pages: Page[] } | null> {
    // Locked first, so another tab cannot delete it while it loads
    return whileOpening(projectId, async () => {
        // Nothing to protect if the project did not load
        const unlock = async () => {
            if (!isCurrent(projectId)) await releaseProject(projectId)
        }

        let result: { project: Project; pages: Page[] } | null
        try {
            result = await projectService.loadProject(projectId)
        } catch (err) {
            await unlock()
            throw err
        }
        if (!result) {
            await unlock()
            return null
        }

        useProjectStore.getState().setCurrentProject(result.project)
        suppressNextDirtyFlag()
        usePagesStore.getState().setPages(result.pages)
        return result
    })
}

// ─── Save ─────────────────────────────────────────────────────────────────────

// Call after saving. Does nothing if the workspace changed while the save
// was running: it then stays unsaved, and a stale save cannot bring back a
// project that was closed or deleted in the meantime.
export function markProjectSaved(project: Project, pages: Page[]): void {
    const { currentProject, setCurrentProject, markSaved } = useProjectStore.getState()
    if (currentProject !== project || usePagesStore.getState().pages !== pages) return
    setCurrentProject({ ...project, status: 'saved' })
    markSaved()
}

// Saves the workspace. Returns false, and says so, if the project has been
// deleted.
export async function saveWorkspace(project: Project, pages: Page[]): Promise<boolean> {
    if (await projectService.saveProject(project, pages)) {
        markProjectSaved(project, pages)
        return true
    }
    if (isCurrent(project.id)) {
        // The id stops auto-save from stacking up copies of this message
        toast.error('This project was deleted, so it cannot be saved', { id: 'project-deleted' })
    }
    return false
}

// ─── Delete ───────────────────────────────────────────────────────────────────

export type DeleteResult = 'deleted' | 'open-elsewhere' | 'kept'

// Empties the workspace, so auto-save cannot write the project back and undo
// cannot bring its pages back
function closeWorkspace(projectId: string): void {
    if (!isCurrent(projectId)) return
    useProjectStore.getState().setCurrentProject(null)
    suppressNextDirtyFlag()
    usePagesStore.getState().clearPages()
    useHistoryStore.getState().clear()
    useSelectionStore.getState().deselectAll()
}

// Deletes a project unless another tab has it open. 'kept' means a check
// refused. guard reads the database; unchanged looks at the workspace, and
// when given, the workspace is emptied before the delete starts, so that no
// edit can arrive halfway through and be lost with it.
export async function deleteUnlessOpenElsewhere(
    projectId: string,
    { guard, unchanged }: { guard?: () => Promise<boolean>; unchanged?: () => boolean } = {},
): Promise<DeleteResult> {
    // (the cast stops TypeScript assuming it can never change below)
    let result = 'open-elsewhere' as DeleteResult
    let closedEarly = false

    const remove = async () => {
        if (unchanged) {
            if (!unchanged()) {
                result = 'kept'
                return
            }
            // No await between the check and this, so nothing can run between
            closedEarly = isCurrent(projectId)
            closeWorkspace(projectId)
        }
        result = (await projectService.deleteProject(projectId, guard)) ? 'deleted' : 'kept'
    }

    // Undoes the early steps if nothing was deleted
    const restore = async () => {
        if (result === 'deleted') return
        if (closedEarly) {
            // Unless another project was opened in the meantime
            if (!useProjectStore.getState().currentProject) await openProject(projectId)
        } else if (isCurrent(projectId)) {
            await holdProject(projectId)
        }
    }

    if (!locksSupported()) {
        // Other tabs cannot be detected, and the user asked for this delete
        try {
            await remove()
        } finally {
            await restore()
        }
    } else {
        // Give up this tab's own lock, then ask for the project exclusively.
        // That only succeeds if no other tab has it open.
        await releaseProject(projectId)
        try {
            await ifNotOpen(projectId, remove)
        } finally {
            await restore()
        }
    }

    if (result === 'deleted') closeWorkspace(projectId)
    return result
}

// Frees up storage without touching the current project, or any project open
// in another tab. Without Web Locks nothing is deleted, because open projects
// cannot be told apart.
export async function deleteOtherProjects(keepProjectId: string): Promise<{ deleted: number; skipped: number }> {
    const others = (await db.projects.toArray()).filter(p => p.id !== keepProjectId)
    let deleted = 0
    for (const project of others) {
        await ifNotOpen(project.id, async () => {
            if (await projectService.deleteProject(project.id)) deleted += 1
        })
    }
    return { deleted, skipped: others.length - deleted }
}
