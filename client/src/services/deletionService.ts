import { db, type ScheduledDeletion } from '@/db/schema'
import { projectService } from '@/services/projectService'
import { fingerprint } from '@/services/deletionRules'
import { markProjectSaved } from '@/services/projectSession'
import { holdProject, ifNotOpen, locksSupported, releaseProject } from '@/services/projectLocks'
import { useSettingsStore } from '@/stores/settingsStore'
import { useProjectStore } from '@/stores/projectStore'
import { usePagesStore } from '@/stores/pagesStore'
import { DELETE_AFTER_EXPORT_MS } from '@/constants'
import type { Page, Project } from '@/types'

// 'changed': the project was edited during the export
// 'unsupported': this browser cannot tell which projects are open
export type ExportOutcome = ScheduledDeletion | 'changed' | 'unsupported' | null

export type DeleteNowResult = 'deleted' | 'open-elsewhere' | 'changed'

const isEnabled = () => !!useSettingsStore.getState().settings.autoDeleteAfterExport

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

        // Never save the exported copy over newer edits
        const now = workspace()
        if (!now.project || !stillAsExported()) return 'changed'
        if (!(await projectService.saveProject(now.project, now.pages))) return 'changed'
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

    async deleteNow(scheduled: ScheduledDeletion): Promise<DeleteNowResult> {
        const id = scheduled.projectId
        // (the cast stops TypeScript assuming it can never change below)
        let result = 'open-elsewhere' as DeleteNowResult

        // Give up this tab's own lock, then ask for the project exclusively.
        // That only succeeds if no other tab has it open.
        await releaseProject(id)
        try {
            await ifNotOpen(id, async () => {
                const deleted = await projectService.deleteProject(id, () => this.stillDeletable(scheduled))
                result = deleted ? 'deleted' : 'changed'
            })
        } finally {
            if (result !== 'deleted' && useProjectStore.getState().currentProject?.id === id) {
                await holdProject(id)
            }
        }
        return result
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
