import type { ThumbnailRequest, ThumbnailResponse } from '@/workers/thumbnail.worker'

// ─── Worker pool ──────────────────────────────────────────────────────────────

interface QueueItem {
    req: ThumbnailRequest
    resolve: (r: ThumbnailResponse) => void
    reject: (e: Error) => void
}

interface GenerateOptions {
    /** Optional work: runs only when nothing else is waiting */
    background?: boolean
    /** Aborting drops a request that hasn't reached a worker yet */
    signal?: AbortSignal
}

// Far longer than even a very large photo takes to resize, so only a worker
// that has stopped responding ever reaches it
const REQUEST_TIMEOUT_MS = 60_000

class ThumbnailService {
    private workers: Worker[] = []
    private queue: QueueItem[] = []
    private backgroundQueue: QueueItem[] = []
    // Ids of background requests currently with a worker
    private backgroundInFlight = new Set<string>()
    // Tracks requests currently dispatched to a worker, awaiting a response —
    // keyed by request id.
    //
    // BUG (fixed): the previous version tracked in-flight requests by simply
    // leaving them in `this.queue` until a response came back. But
    // processQueue() actually calls `this.queue.shift()` the moment a
    // request is dispatched to a worker — BEFORE that worker has responded
    // — so the request was already gone from `queue` by the time
    // handleResponse() went looking for it there. That lookup could never
    // succeed, so resolve/reject were never called for ANY request, ever —
    // every generate() call hung forever regardless of whether the worker
    // actually succeeded or failed. This separate map is populated at
    // dispatch time and is what handleResponse() actually consults.
    private inFlight = new Map<string, {
        resolve: (r: ThumbnailResponse) => void
        reject: (e: Error) => void
    }>()
    // Which request id each worker index is currently processing — lets a
    // fatal worker.onerror (the worker crashing entirely, not a caught
    // in-generation error) reject the correct dangling promise instead of
    // just freeing the slot and leaving that promise hanging too.
    private workerAssignment = new Map<number, string>()
    private busy = new Set<number>()
    private readonly POOL_SIZE = 4
    // Running timeout for each busy worker index
    private timers = new Map<number, ReturnType<typeof setTimeout>>()

    constructor() {
        this.initPool()
    }

    private initPool() {
        for (let i = 0; i < this.POOL_SIZE; i++) {
            this.workers[i] = this.createWorker(i)
        }
    }

    private createWorker(i: number): Worker {
        const worker = new Worker(
            new URL('../workers/thumbnail.worker.ts', import.meta.url),
            { type: 'module' }
        )
        // A replaced worker may still have an event on the way. It must not
        // touch whatever its replacement is doing.
        worker.onmessage = (e: MessageEvent<ThumbnailResponse>) => {
            if (this.workers[i] !== worker) return
            if (e.data.id !== this.workerAssignment.get(i)) return
            const pending = this.release(i)
            if (e.data.error) pending?.reject(new Error(e.data.error))
            else pending?.resolve(e.data)
            this.processQueue()
        }
        worker.onerror = (e) => {
            if (this.workers[i] !== worker) return
            console.error(`[ThumbnailWorker ${i}] error:`, e)
            this.release(i)?.reject(new Error(e.message || 'Thumbnail worker crashed'))
            this.processQueue()
        }
        return worker
    }

    // Frees a worker slot and hands back the promise it was working on
    private release(i: number) {
        clearTimeout(this.timers.get(i))
        this.timers.delete(i)
        this.busy.delete(i)

        const id = this.workerAssignment.get(i)
        if (id === undefined) return undefined
        this.workerAssignment.delete(i)
        this.backgroundInFlight.delete(id)
        const pending = this.inFlight.get(id)
        this.inFlight.delete(id)
        return pending
    }

    private handleTimeout(i: number) {
        console.error(`[ThumbnailWorker ${i}] stopped responding, replacing it`)
        this.workers[i].terminate()
        this.workers[i] = this.createWorker(i)
        this.release(i)?.reject(new Error('Thumbnail worker timed out'))
        this.processQueue()
    }

    private nextItem(): QueueItem | undefined {
        const item = this.queue.shift()
        if (item) return item
        // One worker is always left free, so an edit never waits on previews
        if (this.backgroundInFlight.size >= this.POOL_SIZE - 1) return undefined
        const background = this.backgroundQueue.shift()
        if (background) this.backgroundInFlight.add(background.req.id)
        return background
    }

    private processQueue() {
        for (let i = 0; i < this.POOL_SIZE; i++) {
            if (this.busy.has(i)) continue
            const item = this.nextItem() // now genuinely in-flight
            if (!item) return
            this.busy.add(i)
            this.workerAssignment.set(i, item.req.id)
            this.inFlight.set(item.req.id, { resolve: item.resolve, reject: item.reject })
            this.timers.set(i, setTimeout(() => this.handleTimeout(i), REQUEST_TIMEOUT_MS))
            this.workers[i].postMessage(item.req)
        }
    }

    generate(req: ThumbnailRequest, { background, signal }: GenerateOptions = {}): Promise<ThumbnailResponse> {
        return new Promise((resolve, reject) => {
            const queue = background ? this.backgroundQueue : this.queue
            const item = { req, resolve, reject }
            queue.push(item)
            signal?.addEventListener('abort', () => {
                const index = queue.indexOf(item)
                if (index === -1) return // already with a worker
                queue.splice(index, 1)
                reject(new DOMException('Cancelled', 'AbortError'))
            })
            this.processQueue()
        })
    }

    terminate() {
        this.workers.forEach(w => w.terminate())
        this.timers.forEach(timer => clearTimeout(timer))
        this.timers.clear()
        this.workers = []
        this.inFlight.clear()
        this.workerAssignment.clear()
        this.busy.clear()
        this.queue = []
        this.backgroundQueue = []
        this.backgroundInFlight.clear()
    }
}

// Singleton
export const thumbnailService = new ThumbnailService()