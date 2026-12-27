import { db } from '@/db/schema'
import { generateId, formatRelativeTime } from '@/lib/utils'
import type { Project, Page } from '@/types'
import { STORAGE_KEYS } from '@/constants'
import { cancelIfChanged, fingerprint } from '@/services/deletionRules'

// ─── Project service ──────────────────────────────────────────────────────────

class ProjectService {
    // The updatedAt this tab last read or wrote, per project. Only a save
    // changes it, so a different stored value means another tab has saved.
    private lastSeen = new Map<string, number>()

    // ── Create ──────────────────────────────────────────────────────────────────

    async createProject(name = 'Untitled Project'): Promise<Project> {
        const project: Project = {
            id: generateId(),
            name,
            status: 'new',
            pageCount: 0,
            metadata: {
                title: '',
                author: '',
                subject: '',
                keywords: '',
                creator: 'Bindery',
                producer: 'Bindery PDF Engine',
                copyright: '',
            },
            createdAt: Date.now(),
            updatedAt: Date.now(),
            lastOpenedAt: Date.now(),
        }

        await db.projects.add(project)
        this.lastSeen.set(project.id, project.updatedAt)
        localStorage.setItem(STORAGE_KEYS.LAST_PROJECT_ID, project.id)
        return project
    }

    // Registers a project that was constructed elsewhere (e.g. useImport's
    // ensureProject, which creates a project object in local state the moment
    // the user drops in their first images, before any explicit "New Project"
    // action). Without this, such projects aren't written to IndexedDB or
    // tracked as the active project until the first autosave tick — so a
    // refresh shortly after import would find nothing to recover.
    async persistProject(project: Project): Promise<void> {
        const saved = await db.transaction('rw', [db.projects, db.deletedProjects], async () => {
            if (await db.deletedProjects.get(project.id)) return false
            await db.projects.put(project)
            return true
        })
        if (!saved) return
        this.lastSeen.set(project.id, project.updatedAt)
        localStorage.setItem(STORAGE_KEYS.LAST_PROJECT_ID, project.id)
    }

    // ── Save ────────────────────────────────────────────────────────────────────

    // Returns false if nothing was saved: the project has been deleted, or
    // keepNewer is set and another tab has saved changes this tab has not seen
    async saveProject(project: Project, pages: Page[], { keepNewer = false } = {}): Promise<boolean> {
        const now = Date.now()
        const updated: Project = { ...project, pageCount: pages.length, updatedAt: now, status: 'saved' }

        const saved = await db.transaction('rw', [db.projects, db.pages, db.thumbnails, db.deletedProjects], async () => {
            // Inside the transaction, so no delete can slip in between
            if (await db.deletedProjects.get(project.id)) return false
            if (keepNewer && await this.changedElsewhere(project, pages)) return false

            // Always later than the stored value, so that two saves can never
            // share a time, even within the same millisecond
            const stored = await db.projects.get(project.id)
            updated.updatedAt = Math.max(now, (stored?.updatedAt ?? 0) + 1)

            // Upsert project
            await db.projects.put(updated)

            // Delete old pages for this project
            const existingIds = await db.pages
                .where('projectId').equals(project.id)
                .primaryKeys()
            await db.pages.bulkDelete(existingIds as string[])

            // Save new pages (without blob data for index — blobs stored separately)
            await db.pages.bulkPut(pages.map(p => ({ ...p, projectId: project.id })))

            // Update thumbnails
            const thumbEntries = pages
                .filter(p => p.thumbnailBlob)
                .map(p => ({ pageId: p.id, blob: p.thumbnailBlob!, updatedAt: now }))
            if (thumbEntries.length > 0) {
                await db.thumbnails.bulkPut(thumbEntries)
            }
            return true
        })
        if (!saved) return false

        this.lastSeen.set(project.id, updated.updatedAt)
        localStorage.setItem(STORAGE_KEYS.LAST_PROJECT_ID, project.id)

        // An edit cancels a pending deletion until the next export
        await cancelIfChanged(updated, pages)

        return true
    }

    // Call inside a transaction that covers projects and pages
    private async changedElsewhere(project: Project, pages: Page[]): Promise<boolean> {
        const stored = await db.projects.get(project.id)
        if (!stored || stored.updatedAt === this.lastSeen.get(project.id)) return false
        // Saved elsewhere, but that only matters if the content differs
        const storedPages = await db.pages.where('projectId').equals(project.id).toArray()
        return fingerprint(stored, storedPages) !== fingerprint(project, pages)
    }

    // ── Load ────────────────────────────────────────────────────────────────────

    async loadProject(projectId: string): Promise<{ project: Project; pages: Page[] } | null> {
        const project = await db.projects.get(projectId)
        if (!project) return null

        const pages = await db.pages
            .where('projectId').equals(projectId)
            .sortBy('order')

        // Restore thumbnail URLs
        const thumbMap = new Map<string, Blob>()
        const thumbRecords = await db.thumbnails
            .where('pageId').anyOf(pages.map(p => p.id))
            .toArray()
        thumbRecords.forEach(t => thumbMap.set(t.pageId, t.blob))

        const hydratedPages = pages.map(p => ({
            ...p,
            thumbnailBlob: thumbMap.get(p.id),
            thumbnailUrl: thumbMap.has(p.id)
                ? URL.createObjectURL(thumbMap.get(p.id)!)
                : undefined,
        }))

        // Update lastOpenedAt
        await db.projects.update(projectId, { lastOpenedAt: Date.now() })
        localStorage.setItem(STORAGE_KEYS.LAST_PROJECT_ID, projectId)

        this.lastSeen.set(projectId, project.updatedAt)

        return { project: { ...project, lastOpenedAt: Date.now() }, pages: hydratedPages }
    }

    // ── Delete ──────────────────────────────────────────────────────────────────

    // The guard runs inside the transaction: if it returns false, nothing is
    // deleted and the method returns false
    async deleteProject(projectId: string, guard?: () => Promise<boolean>): Promise<boolean> {
        const deleted = await db.transaction(
            'rw',
            [db.projects, db.pages, db.thumbnails, db.recovery, db.exports, db.pdfSources, db.scheduledDeletions, db.deletedProjects],
            async () => {
                if (guard && !(await guard())) return false

                // Read pageIds INSIDE the transaction, not before it. If a
                // saveProject() commit landed between an outside read and
                // this transaction starting, an outside-read list would be
                // stale — deleting the project with old IDs and orphaning
                // any pages/thumbnails written by that concurrent save.
                // Reading here guarantees we see whatever the DB actually
                // holds at the moment this transaction runs.
                const pageIds = await db.pages
                    .where('projectId').equals(projectId)
                    .primaryKeys()

                await db.projects.delete(projectId)
                await db.pages.bulkDelete(pageIds as string[])
                await db.thumbnails.where('pageId').anyOf(pageIds as string[]).delete()
                // Recovery snapshots and export-history records both carry
                // a projectId but were previously never cleaned up here —
                // they'd silently keep accumulating in IndexedDB forever,
                // even for a project the user explicitly deleted.
                await db.recovery.where('projectId').equals(projectId).delete()
                await db.exports.where('projectId').equals(projectId).delete()
                await db.pdfSources.where('projectId').equals(projectId).delete()
                await db.scheduledDeletions.delete(projectId)
                await db.deletedProjects.put({ projectId })
                return true
            }
        )
        if (!deleted) return false

        const lastId = localStorage.getItem(STORAGE_KEYS.LAST_PROJECT_ID)
        if (lastId === projectId) {
            localStorage.removeItem(STORAGE_KEYS.LAST_PROJECT_ID)
        }
        return true
    }

    // ── Recent projects ─────────────────────────────────────────────────────────

    async getProject(projectId: string): Promise<Project | null> {
        const project = await db.projects.get(projectId)
        return project ?? null
    }

    async getRecentProjects(limit = 10, keepId?: string): Promise<Project[]> {
        const all = await db.projects
            .orderBy('lastOpenedAt')
            .reverse()
            .toArray()

        // Empty projects are almost always abandoned — created (explicitly,
        // or implicitly via dragging in files that were then removed) but
        // never actually used. Don't let them accumulate in the recents
        // list forever. The currently active project is exempt even if it
        // has 0 pages, since that's just a brand-new project the user is
        // about to start filling in.
        // The last project is exempt too: its page count stays 0 until its
        // first save, and deleting it would strand the PDFs stored for it
        const lastId = localStorage.getItem(STORAGE_KEYS.LAST_PROJECT_ID)
        const empties = all.filter(p => p.pageCount === 0 && p.id !== keepId && p.id !== lastId)
        if (empties.length > 0) {
            const ids = empties.map(p => p.id)
            await db.projects.bulkDelete(ids)
            await db.pdfSources.where('projectId').anyOf(ids).delete()
        }

        return all
            .filter(p => p.pageCount > 0 || p.id === keepId)
            .slice(0, limit)
    }

    // ── Restore last session ────────────────────────────────────────────────────

    async getLastProjectId(): Promise<string | null> {
        return localStorage.getItem(STORAGE_KEYS.LAST_PROJECT_ID)
    }

    // ── Recovery snapshot ───────────────────────────────────────────────────────

    async saveRecoverySnapshot(
        projectId: string,
        pageCount: number,
        maxSnapshots = 10
    ): Promise<void> {
        await db.transaction('rw', [db.recovery, db.deletedProjects], async () => {
            if (await db.deletedProjects.get(projectId)) return

            const snapshot = {
                id: generateId(),
                projectId,
                timestamp: Date.now(),
                pageCount,
                description: `Auto-saved at ${new Date().toLocaleTimeString()}`,
            }

            await db.recovery.add(snapshot)

            // Prune old snapshots
            const all = await db.recovery
                .where('projectId').equals(projectId)
                .sortBy('timestamp')

            if (all.length > maxSnapshots) {
                const toDelete = all.slice(0, all.length - maxSnapshots)
                await db.recovery.bulkDelete(toDelete.map(s => s.id))
            }
        })
    }

    async getRecoverySnapshots(projectId: string) {
        return db.recovery
            .where('projectId').equals(projectId)
            .reverse()
            .sortBy('timestamp')
    }

}

export const projectService = new ProjectService()

// ─── Format helpers ───────────────────────────────────────────────────────────

export function formatProjectDate(project: Project): string {
    return formatRelativeTime(project.lastOpenedAt)
}