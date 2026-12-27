// Cross-tab coordination with the Web Locks API. Every tab that has a project
// open holds its lock (shared). Deleting it needs the lock exclusively.
const openLockName = (projectId: string) => `bindery:project:${projectId}`

// Web Locks are missing on insecure (plain http) addresses
export const locksSupported = () => !!navigator.locks

interface Held {
    granted: Promise<void>
    release: () => Promise<void>
}

// The shared locks this tab holds
const held = new Map<string, Held>()
// Projects being loaded: locked already, but not the current project yet
const opening = new Set<string>()

export function holdProject(projectId: string): Promise<void> {
    if (!locksSupported()) return Promise.resolve()

    let lock = held.get(projectId)
    if (!lock) {
        let grant = () => { }
        let done = () => { }
        const granted = new Promise<void>(resolve => { grant = resolve })
        const until = new Promise<void>(resolve => { done = resolve })
        const finished = navigator.locks.request(openLockName(projectId), { mode: 'shared' }, () => {
            grant()
            return until
        })
        lock = { granted, release: async () => { done(); await finished } }
        held.set(projectId, lock)
    }
    return lock.granted
}

export async function releaseProject(projectId: string): Promise<void> {
    const lock = held.get(projectId)
    if (!lock) return
    held.delete(projectId)
    await lock.release()
}

export function releaseOtherProjects(currentId: string | undefined): void {
    for (const id of held.keys()) {
        if (id !== currentId && !opening.has(id)) void releaseProject(id)
    }
}

// Locks a project before it is loaded, and keeps it locked while the
// task runs
export async function whileOpening<T>(projectId: string, task: () => Promise<T>): Promise<T> {
    opening.add(projectId)
    try {
        await holdProject(projectId)
        return await task()
    } finally {
        opening.delete(projectId)
    }
}

// Runs the task only if no tab has the project open. Returns false if it
// did not run.
export async function ifNotOpen(projectId: string, task: () => Promise<void>): Promise<boolean> {
    if (!locksSupported()) return false
    let ran = false
    await navigator.locks.request(openLockName(projectId), { ifAvailable: true }, async lock => {
        if (!lock) return
        ran = true
        await task()
    })
    return ran
}
