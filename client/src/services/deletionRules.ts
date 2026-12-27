import { db } from '@/db/schema'
import type { Page, Project } from '@/types'

// Everything that changes what an export would contain. Timestamps and
// thumbnails are left out on purpose: saving or opening a project is not
// an edit.
export function fingerprint(project: Project, pages: Page[]): string {
    const m = project.metadata
    return JSON.stringify([
        project.name,
        [m.title, m.author, m.subject, m.keywords, m.copyright],
        [...pages]
            .sort((a, b) => a.order - b.order)
            .map(p => [
                p.id,
                p.rotation,
                p.imageFit,
                p.margin,
                p.customMargin ? Object.values(p.customMargin) : null,
                p.isCover,
                p.ocrText ?? '',
                p.imageBlob.size,
            ]),
    ])
}

export async function cancelIfChanged(project: Project, pages: Page[]): Promise<void> {
    const scheduled = await db.scheduledDeletions.get(project.id)
    if (scheduled && scheduled.fingerprint !== fingerprint(project, pages)) {
        await db.scheduledDeletions.delete(project.id)
    }
}
