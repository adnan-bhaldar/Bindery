import { db, type ScheduledDeletion } from '@/db/schema'
import { projectService } from '@/services/projectService'
import { fingerprint } from '@/services/deletionRules'
import { deleteUnlessOpenElsewhere, markProjectSaved, type DeleteResult } from '@/services/projectSession'
import { ifNotOpen, locksSupported } from '@/services/projectLocks'
import { useSettingsStore } from '@/stores/settingsStore'
import { useProjectStore } from '@/stores/projectStore'
import { usePagesStore } from '@/stores/pagesStore'
import { DELETE_AFTER_EXPORT_MS } from '@/constants'
import type { Page, Project } from '@/types'

// 'changed': the project was edited during the export
// 'conflict': another tab has saved a different version
// 'unsupported': this browser cannot tell which projects are open
export type ExportOutcome = ScheduledDeletion | 'changed' | 'conflict' | 'unsupported' | null

// Reads the stored value first: another tab may have just changed it
const isEnabled = () => {
    void useSettingsStore.persist.rehydrate()
    return !!useSettingsStore.getState().settings.autoDeleteAfterExport
}

class DeletionService {
    // Call after the download has started. Returns the new timer, or why
    // none was started.
    async afterExport(project: Project, pages: Page[], skippedPages: number): Promise<ExportOutcome> {
        if (!isEnabled()) return null

        // An incomplete PDF is no reason to delete the originals
        if (skippedPages > 0) {
            await this.cancel(project.id)
            return null
        }

        if (!locksSupported()) return 'unsupported'

        const exported = fingerprint(project, pages)
        const workspace = () => ({
            project: useProjectStore.getState().currentProject,
            pages: usePagesStore.getState().pages,
        })
        const stillAsExported = () => {
            const now = workspace()
            return now.project?.id === project.id && fingerprint(now.project, now.pages) === exported
        }

        // Never save the exported copy over newer edits, from this tab or another
        const now = workspace()
        if (!now.project || !stillAsExported()) return 'changed'
        if (!(await projectService.saveProject(now.project, now.pages, { keepNewer: true }))) {
            return 'conflict'
        }
        markProjectSaved(now.project, now.pages)

        const exportedAt = Date.now()
        const scheduled: ScheduledDeletion = {
            projectId: project.id,
            exportedAt,
            deleteAt: exportedAt + DELETE_AFTER_EXPORT_MS,
            fingerprint: exported,
        }
        await db.scheduledDeletions.put(scheduled)

        // Write first, check after: anything that changed while we were
        // saving is seen here, and later changes cancel the stored timer
        if (!isEnabled()) {
            await this.cancel(project.id)
            return null
        }
        if (!stillAsExported()) {
            await this.cancel(project.id)
            return 'changed'
        }
        return scheduled
    }

    get(projectId: string): Promise<ScheduledDeletion | undefined> {
        return db.scheduledDeletions.get(projectId)
    }

    async cancel(projectId: string): Promise<void> {
        await db.scheduledDeletions.delete(projectId)
    }

    async cancelAll(): Promise<void> {
        await db.scheduledDeletions.clear()
    }

    // The last check before anything is removed. It runs inside the delete
    // transaction, so nothing can change between the check and the delete.
    private async stillDeletable(expected: ScheduledDeletion): Promise<boolean> {
        const id = expected.projectId
        const scheduled = await db.scheduledDeletions.get(id)
        // Cancelled, or replaced by a newer export
        if (!scheduled || scheduled.exportedAt !== expected.exportedAt) return false

        const project = await db.projects.get(id)
        const pages = await db.pages.where('projectId').equals(id).toArray()

        // Delete only what still matches the exported PDF
        if (!project || fingerprint(project, pages) !== scheduled.fingerprint) {
            await this.cancel(id)
            return false
        }
        return true
    }

    deleteNow(scheduled: ScheduledDeletion): Promise<DeleteResult> {
        const id = scheduled.projectId
        return deleteUnlessOpenElsewhere(id, {
            guard: () => this.stillDeletable(scheduled),
            // The workspace may hold an edit that is not in the database yet
            unchanged: () => {
                const project = useProjectStore.getState().currentProject
                return project?.id !== id
                    || fingerprint(project, usePagesStore.getState().pages) === scheduled.fingerprint
            },
        })
    }

    // Returns how many projects were deleted
    async deleteOverdue(): Promise<number> {
        if (!isEnabled()) {
            await this.cancelAll()
            return 0
        }

        const due = await db.scheduledDeletions.where('deleteAt').belowOrEqual(Date.now()).toArray()
        let deleted = 0

        for (const item of due) {
            await ifNotOpen(item.projectId, async () => {
                if (await projectService.deleteProject(item.projectId, () => this.stillDeletable(item))) {
                    deleted += 1
                }
            })
        }

        return deleted
    }
}

export const deletionService = new DeletionService()
