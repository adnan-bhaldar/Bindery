import { db } from '@/db/schema'
import type { Page, Project } from '@/types'

// Everything that changes what an export would contain. Timestamps and
// thumbnails are left out on purpose: saving or opening a project is not
// an edit.
function detailsKey(project: Project): unknown[] {
    const m = project.metadata
    return [project.name, [m.title, m.author, m.subject, m.keywords, m.copyright]]
}

function pageKey(p: Page): unknown[] {
    return [
        p.id,
        p.rotation,
        p.imageFit,
        p.margin,
        p.customMargin ? Object.values(p.customMargin) : null,
        p.isCover,
        p.ocrText ?? '',
        p.imageBlob.size,
        // Two different images can have the same size
        p.imageRevision ?? 0,
    ]
}

export function fingerprint(project: Project, pages: Page[]): string {
    return JSON.stringify([
        ...detailsKey(project),
        [...pages].sort((a, b) => a.order - b.order).map(pageKey),
    ])
}

export function sameDetails(a: Project, b: Project): boolean {
    return JSON.stringify(detailsKey(a)) === JSON.stringify(detailsKey(b))
}

export function sameContent(a: Page[], b: Page[]): boolean {
    return a.length === b.length && a.every((page, i) =>
        page === b[i] || JSON.stringify(pageKey(page)) === JSON.stringify(pageKey(b[i])))
}

export async function cancelIfChanged(project: Project, pages: Page[]): Promise<void> {
    const scheduled = await db.scheduledDeletions.get(project.id)
    if (scheduled && scheduled.fingerprint !== fingerprint(project, pages)) {
        await db.scheduledDeletions.delete(project.id)
    }
}
