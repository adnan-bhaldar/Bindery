import { useEffect, useState } from 'react'
import { thumbnailService } from '@/services/thumbnailService'

// Decoding a full-size photo to show it a few hundred pixels wide is what
// makes long views stutter. This makes a smaller copy in a worker, once per
// image and size. The originals are untouched and are still what gets exported.
const cache = new WeakMap<Blob, Map<number, Promise<Blob>>>()
let requestId = 0

function getPreview(blob: Blob, maxEdge: number): Promise<Blob> {
    const sizes = cache.get(blob) ?? new Map<number, Promise<Blob>>()
    cache.set(blob, sizes)

    let preview = sizes.get(maxEdge)
    if (!preview) {
        preview = thumbnailService
            .generate({ id: `preview-${requestId++}`, blob, size: maxEdge })
            .then(result => result.blob)
            .catch(() => blob) // showing the original beats showing nothing
        sizes.set(maxEdge, preview)
    }
    return preview
}

// Returns null until the copy is ready, or if no maxEdge is given
export function usePreviewBlob(blob: Blob, maxEdge?: number): Blob | null {
    const [result, setResult] = useState<{ source: Blob; preview: Blob } | null>(null)

    useEffect(() => {
        if (!maxEdge) return
        let live = true
        void getPreview(blob, maxEdge).then(preview => {
            if (live) setResult({ source: blob, preview })
        })
        return () => { live = false }
    }, [blob, maxEdge])

    return result?.source === blob ? result.preview : null
}