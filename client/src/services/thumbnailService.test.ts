import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ThumbnailRequest, ThumbnailResponse } from '@/workers/thumbnail.worker'

// Stands in for a real worker: it records what it's sent and only answers when
// a test tells it to
class FakeWorker {
    static all: FakeWorker[] = []
    onmessage: ((e: { data: ThumbnailResponse }) => void) | null = null
    onerror: ((e: { message: string }) => void) | null = null
    received: ThumbnailRequest[] = []
    terminated = false

    constructor() { FakeWorker.all.push(this) }
    postMessage(req: ThumbnailRequest) { this.received.push(req) }
    terminate() { this.terminated = true }

    reply(id: string, error?: string) {
        this.onmessage?.({ data: { id, blob: new Blob(), width: 1, height: 1, error } })
    }
}

const TIMEOUT = 60_000
const request = (id: string) => ({ id, blob: new Blob(), size: 100 })
const sentIds = () => FakeWorker.all.flatMap(w => w.received.map(r => r.id))

let service: typeof import('./thumbnailService').thumbnailService

beforeEach(async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('Worker', FakeWorker)
    vi.resetModules()
    FakeWorker.all = []
    service = (await import('./thumbnailService')).thumbnailService
})

afterEach(() => {
    service.terminate()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
})

describe('thumbnailService', () => {
    it('resolves a normal response and clears its timeout', async () => {
        const result = service.generate(request('a'))
        FakeWorker.all[0].reply('a')

        await expect(result).resolves.toMatchObject({ id: 'a' })
        expect(vi.getTimerCount()).toBe(0)
    })

    it('rejects a failed response and clears its timeout', async () => {
        const result = service.generate(request('a'))
        FakeWorker.all[0].reply('a', 'bad image')

        await expect(result).rejects.toThrow('bad image')
        expect(vi.getTimerCount()).toBe(0)
    })

    it('rejects on a worker error and carries on', async () => {
        const result = service.generate(request('a'))
        FakeWorker.all[0].onerror?.({ message: 'crashed' })

        await expect(result).rejects.toThrow('crashed')
        expect(vi.getTimerCount()).toBe(0)
        const next = service.generate(request('b'))
        FakeWorker.all[0].reply('b')
        await expect(next).resolves.toMatchObject({ id: 'b' })
    })

    it('replaces a worker that never responds and rejects its request', async () => {
        const result = service.generate(request('a'))
        const assertion = expect(result).rejects.toThrow('timed out')
        await vi.advanceTimersByTimeAsync(TIMEOUT)

        await assertion
        expect(FakeWorker.all[0].terminated).toBe(true)
        expect(FakeWorker.all).toHaveLength(5)
    })

    it('runs waiting work on the replacement and ignores late events', async () => {
        const stuck = [0, 1, 2, 3].map(i => service.generate(request(`stuck-${i}`)).catch(() => 'rejected'))
        const next = service.generate(request('next'))
        const [old] = FakeWorker.all
        await vi.advanceTimersByTimeAsync(TIMEOUT)
        await Promise.all(stuck)

        const replacement = FakeWorker.all.find(w => w.received.some(r => r.id === 'next'))!
        expect(FakeWorker.all.indexOf(replacement)).toBeGreaterThanOrEqual(4)

        let settled = false
        void next.finally(() => { settled = true })
        old.reply('next')
        old.onerror?.({ message: 'late' })
        await vi.advanceTimersByTimeAsync(0)
        expect(settled).toBe(false)

        replacement.reply('next')
        await expect(next).resolves.toMatchObject({ id: 'next' })
    })

    it('keeps the background limit after timeouts', async () => {
        const jobs = Array.from({ length: 8 }, (_, i) =>
            service.generate(request(`bg-${i}`), { background: true }).catch(() => 'rejected'))
        expect(sentIds()).toHaveLength(3)

        await vi.advanceTimersByTimeAsync(TIMEOUT)
        expect(sentIds()).toHaveLength(6)

        // The fourth worker is still free for editing work
        const edit = service.generate(request('edit')).catch(() => 'rejected')
        expect(sentIds()).toContain('edit')

        await vi.advanceTimersByTimeAsync(TIMEOUT * 2)
        await Promise.all([...jobs, edit])
        expect(vi.getTimerCount()).toBe(0)
    })
})