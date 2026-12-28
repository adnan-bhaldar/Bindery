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

    constructor() {
        this.initPool()
    }

    private initPool() {
        for (let i = 0; i < this.POOL_SIZE; i++) {
            const worker = new Worker(
                new URL('../workers/thumbnail.worker.ts', import.meta.url),
                { type: 'module' }
            )
            worker.onmessage = (e: MessageEvent<ThumbnailResponse>) => {
                this.handleResponse(i, e.data)
            }
            worker.onerror = (e) => {
                console.error(`[ThumbnailWorker ${i}] error:`, e)
                const reqId = this.workerAssignment.get(i)
                if (reqId) {
                    this.backgroundInFlight.delete(reqId)
                    const pending = this.inFlight.get(reqId)
                    if (pending) {
                        this.inFlight.delete(reqId)
                        pending.reject(new Error(e.message || 'Thumbnail worker crashed'))
                    }
                    this.workerAssignment.delete(i)
                }
                this.busy.delete(i)
                this.processQueue()
            }
            this.workers.push(worker)
        }
    }

    private handleResponse(workerIdx: number, response: ThumbnailResponse) {
        const pending = this.inFlight.get(response.id)
        if (pending) {
            this.inFlight.delete(response.id)
            if (response.error) {
                pending.reject(new Error(response.error))
            } else {
                pending.resolve(response)
            }
        }
        this.backgroundInFlight.delete(response.id)
        this.workerAssignment.delete(workerIdx)
        this.busy.delete(workerIdx)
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