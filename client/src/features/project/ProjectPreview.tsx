import { memo, useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { FileText } from 'lucide-react'
import { db } from '@/db/schema'
import { usePagesStore } from '@/stores/pagesStore'
import { useProjectStore } from '@/stores/projectStore'

interface Preview {
    src: string
    rotation: number
}

// The first page as saved in the database, for projects that aren't open
function useStoredPreview(projectId: string, skip: boolean): Preview | null {
    const [preview, setPreview] = useState<Preview | null>(null)

    useEffect(() => {
        if (skip) return
        let url: string | undefined

        const subscription = liveQuery(async () => {
            const [first] = await db.pages.where('projectId').equals(projectId).sortBy('order')
            if (!first) return null
            const thumbnail = await db.thumbnails.get(first.id)
            // The full image is the fallback while there is no thumbnail
            return { blob: thumbnail?.blob ?? first.imageBlob, rotation: first.rotation }
        }).subscribe({
            next: row => {
                if (url) URL.revokeObjectURL(url)
                url = row ? URL.createObjectURL(row.blob) : undefined
                setPreview(row && url ? { src: url, rotation: row.rotation } : null)
            },
            error: err => console.warn('[ProjectPreview] Could not read the first page:', err),
        })

        return () => {
            subscription.unsubscribe()
            if (url) URL.revokeObjectURL(url)
        }
    }, [projectId, skip])

    return preview
}

// A small picture of a project's first page, or a file icon if it has none
export const ProjectPreview = memo(({ projectId, size, accent = false }: {
    projectId: string
    size: number
    accent?: boolean
}) => {
    const isOpen = useProjectStore(s => s.currentProject?.id === projectId)
    // The open project is read from memory, so changes show at once
    const firstOpenPage = usePagesStore(s => (isOpen ? s.pages[0] : undefined))
    const stored = useStoredPreview(projectId, isOpen)

    const preview = isOpen
        ? (firstOpenPage?.thumbnailUrl
            ? { src: firstOpenPage.thumbnailUrl, rotation: firstOpenPage.rotation }
            : null)
        : stored

    return (
        <div style={{
            width: size, height: size, borderRadius: 9, flexShrink: 0, overflow: 'hidden',
            background: accent ? 'var(--accent-dim)' : 'var(--s4)',
            border: `1px solid ${accent ? 'var(--accent-border)' : 'var(--border)'}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
            {preview ? (
                // The box is square, so a rotated page still fits inside it
                <img
                    src={preview.src}
                    alt=""
                    draggable={false}
                    style={{
                        width: '100%', height: '100%', objectFit: 'contain',
                        transform: `rotate(${preview.rotation}deg)`,
                    }}
                />
            ) : (
                <FileText size={Math.round(size * 0.44)} color={accent ? 'var(--accent)' : 'var(--tx-3)'} strokeWidth={1.5} />
            )}
        </div>
    )
})
ProjectPreview.displayName = 'ProjectPreview'
