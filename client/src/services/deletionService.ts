import { db, type ScheduledDeletion } from '@/db/schema'
import { projectService } from '@/services/projectService'
import { fingerprint } from '@/services/deletionRules'
import { useSettingsStore } from '@/stores/settingsStore'
import { DELETE_AFTER_EXPORT_MS } from '@/constants'
import type { Page, Project } from '@/types'

// Every open tab holds a shared lock on its project (see useProjectLock)
export const projectLockName = (projectId: string) => `bindery:project:${projectId}`

// Runs the task only if no tab has this project open
async function ifNotOpen(projectId: string, task: () => Promise<void>): Promise<void> {
    // Web Locks are missing on insecure (plain http) addresses
    if (!navigator.locks) return task()
    await navigator.locks.request(projectLockName(projectId), { ifAvailable: true }, async lock => {
        if (lock) await task()
    })
}

class DeletionService {
    // Call after the download has started
    async afterExport(project: Project, pages: Page[], skippedPages: number): Promise<void> {
        if (!useSettingsStore.getState().settings.autoDeleteAfterExport) return

        // An incomplete PDF is no reason to delete the originals
        if (skippedPages > 0) {
            await this.cancel(project.id)
            return
        }

        // Save first, so what is stored is what was exported
        await projectService.saveProject(project, pages)

        const now = Date.now()
        await db.scheduledDeletions.put({
            projectId: project.id,
            exportedAt: now,
            deleteAt: now + DELETE_AFTER_EXPORT_MS,
            fingerprint: fingerprint(project, pages),
        })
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

    // Returns how many projects were deleted
    async deleteOverdue(): Promise<number> {
        if (!useSettingsStore.getState().settings.autoDeleteAfterExport) {
            await this.cancelAll()
            return 0
        }

        const due = await db.scheduledDeletions.where('deleteAt').belowOrEqual(Date.now()).toArray()
        let deleted = 0

        for (const item of due) {
            await ifNotOpen(item.projectId, async () => {
                const project = await db.projects.get(item.projectId)
                const pages = await db.pages.where('projectId').equals(item.projectId).toArray()

                // Last check before anything is removed: delete only what
                // still matches the exported PDF
                if (!project || fingerprint(project, pages) !== item.fingerprint) {
                    await this.cancel(item.projectId)
                    return
                }

                await projectService.deleteProject(item.projectId)
                deleted += 1
            })
        }

        return deleted
    }
}

export const deletionService = new DeletionService()
