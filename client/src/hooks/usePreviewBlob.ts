import { useEffect, useState } from 'react'
import { thumbnailService } from '@/services/thumbnailService'

// Decoding a full-size photo to show it a few hundred pixels wide is what
// makes long views stutter. This makes a smaller copy in a worker, once per
// image and size. The originals are untouched and are still what gets exported.
interface Entry {
    promise: Promise<Blob>
    controller: AbortController
    users: number
    done: boolean
}

const cache = new WeakMap<Blob, Map<number, Entry>>()
let requestId = 0

// Returns the shared request, and a release function to call when done with it
function requestPreview(blob: Blob, maxEdge: number) {
    const sizes = cache.get(blob) ?? new Map<number, Entry>()
    cache.set(blob, sizes)

    let entry = sizes.get(maxEdge)
    if (!entry) {
        const controller = new AbortController()
        const created: Entry = {
            controller,
            users: 0,
            done: false,
            promise: thumbnailService
                .generate(
                    { id: `preview-${requestId++}`, blob, size: maxEdge },
                    { background: true, signal: controller.signal },
                )
                .then(result => result.blob)
                .catch(() => blob) // showing the original beats showing nothing
                .finally(() => { created.done = true }),
        }
        entry = created
        sizes.set(maxEdge, entry)
    }

    const current = entry
    current.users++

    const release = () => {
        current.users--
        // Nobody is waiting any more, so don't leave it in the queue
        if (current.users === 0 && !current.done) {
            sizes.delete(maxEdge)
            current.controller.abort()
        }
    }

    return { promise: current.promise, release }
}

// Returns null until the copy is ready, or if no maxEdge is given
export function usePreviewBlob(blob: Blob, maxEdge?: number): Blob | null {
    const [result, setResult] = useState<{ source: Blob; preview: Blob } | null>(null)

    useEffect(() => {
        if (!maxEdge) return
        let live = true
        const { promise, release } = requestPreview(blob, maxEdge)
        void promise.then(preview => {
            if (live) setResult({ source: blob, preview })
        })
        return () => {
            live = false
            release()
        }
    }, [blob, maxEdge])

    return result?.source === blob ? result.preview : null
}