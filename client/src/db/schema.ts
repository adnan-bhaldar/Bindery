import Dexie, { type Table } from 'dexie'
import { DB_NAME, DB_VERSION } from '@/constants'
import type {
    Page,
    Project,
    AppSettings,
    HistoryEntry,
    ExportPreset,
    RecoverySnapshot,
} from '@/types'

// ─── Table row types ──────────────────────────────────────────────────────────

export interface ThumbnailRecord {
    pageId: string
    blob: Blob
    updatedAt: number
}

export interface CacheRecord {
    key: string
    blob: Blob
    size: number
    createdAt: number
    lastAccessedAt: number
}

export interface ExportRecord {
    id: string
    projectId: string
    filename: string
    pageCount: number
    fileSize: number
    exportedAt: number
}

// The original PDF file, stored once and shared by all pages imported from it.
export interface PdfSourceRecord {
    id: string
    projectId: string
    blob: Blob
}

// A project waiting to be deleted because it was exported. Kept apart from
// the project row, so saving a project can't overwrite or revive a timer.
export interface ScheduledDeletion {
    projectId: string
    exportedAt: number
    deleteAt: number
    // Describes the exported content; a different value means it was edited
    fingerprint: string
}

// Ids of deleted projects, so a tab still showing one cannot write it back
export interface DeletedProject {
    projectId: string
}

// ─── Database class ───────────────────────────────────────────────────────────

export class BinderyDatabase extends Dexie {
    projects!: Table<Project>
    pages!: Table<Page>
    thumbnails!: Table<ThumbnailRecord>
    settings!: Table<AppSettings & { id: string }>
    history!: Table<HistoryEntry>
    presets!: Table<ExportPreset>
    cache!: Table<CacheRecord>
    recovery!: Table<RecoverySnapshot>
    exports!: Table<ExportRecord>
    pdfSources!: Table<PdfSourceRecord>
    scheduledDeletions!: Table<ScheduledDeletion>
    deletedProjects!: Table<DeletedProject>

    constructor() {
        super(DB_NAME)

        this.version(1).stores({
            projects: 'id, name, status, updatedAt, lastOpenedAt',
            pages: 'id, projectId, order, ocrStatus, createdAt',
            thumbnails: 'pageId, updatedAt',
            settings: 'id',
            history: 'id, type, timestamp',
            presets: 'id, name, isBuiltIn',
            cache: 'key, size, createdAt, lastAccessedAt',
            recovery: 'id, projectId, timestamp',
            exports: 'id, projectId, exportedAt',
        })

        // Only the new table is listed: Dexie carries the others over, and
        // existing projects are left as they are.
        this.version(2).stores({
            pdfSources: 'id, projectId',
        })

        this.version(3).stores({
            scheduledDeletions: 'projectId, deleteAt',
        })

        this.version(DB_VERSION).stores({
            deletedProjects: 'projectId',
        })
    }
}

// ─── Singleton instance ───────────────────────────────────────────────────────

export const db = new BinderyDatabase()

// ─── DB version helpers ───────────────────────────────────────────────────────

export async function clearDatabase(): Promise<void> {
    await db.transaction(
        'rw',
        [
            db.projects,
            db.pages,
            db.thumbnails,
            db.settings,
            db.history,
            db.presets,
            db.cache,
            db.recovery,
            db.exports,
            db.pdfSources,
            db.scheduledDeletions,
            db.deletedProjects,
        ],
        async () => {
            // Recorded, so other open tabs cannot write these projects back
            const ids = await db.projects.toCollection().primaryKeys()
            await db.deletedProjects.bulkPut(ids.map(id => ({ projectId: String(id) })))

            await Promise.all([
                db.projects.clear(),
                db.pages.clear(),
                db.thumbnails.clear(),
                db.history.clear(),
                db.cache.clear(),
                db.recovery.clear(),
                db.exports.clear(),
                db.pdfSources.clear(),
                db.scheduledDeletions.clear(),
            ])
        }
    )
}

export interface StorageStats {
    projectCount: number
    pageCount: number
    pagesBytes: number
    thumbnailBytes: number
    exportCount: number
    totalUsageBytes: number // from the Storage API estimate, includes browser overhead
    quotaBytes: number
}

// Lightweight alternative to getStorageStats() for callers that only need
// the overall usage/quota ratio (e.g. periodic background polling) —
// unlike getStorageStats, this never loads every page/thumbnail Blob
// record via toArray(), just to compute a percentage. Use this for
// anything that runs repeatedly/in the background; reserve the full
// getStorageStats() for one-off, on-demand reads (e.g. the Settings page).
export async function getQuotaUsage(): Promise<{ usageBytes: number; quotaBytes: number }> {
    const estimate = await navigator.storage?.estimate()
    return {
        usageBytes: estimate?.usage ?? 0,
        quotaBytes: estimate?.quota ?? 0,
    }
}

export async function getStorageStats(): Promise<StorageStats> {
    const [projectCount, pages, thumbnails, exportCount, estimate, pdfSources] = await Promise.all([
        db.projects.count(),
        db.pages.toArray(),
        db.thumbnails.toArray(),
        db.exports.count(),
        navigator.storage?.estimate(),
        db.pdfSources.toArray(),
    ])

    const pagesBytes = pages.reduce((sum, p) => sum + (p.imageBlob?.size ?? 0), 0)
        + pdfSources.reduce((sum, s) => sum + s.blob.size, 0)
    const thumbnailBytes = thumbnails.reduce((sum, t) => sum + (t.blob?.size ?? 0), 0)

    return {
        projectCount,
        pageCount: pages.length,
        pagesBytes,
        thumbnailBytes,
        exportCount,
        totalUsageBytes: estimate?.usage ?? (pagesBytes + thumbnailBytes),
        quotaBytes: estimate?.quota ?? 0,
    }
}