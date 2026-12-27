import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { db } from '@/db/schema'

// Pending deletions by project id, with the time they were last read.
// liveQuery re-runs when the table changes, including from another tab.
export function useScheduledDeletions() {
    const [state, setState] = useState({ timers: new Map<string, number>(), now: 0 })

    useEffect(() => {
        const subscription = liveQuery(() => db.scheduledDeletions.toArray()).subscribe({
            next: rows => setState({
                timers: new Map(rows.map(r => [r.projectId, r.deleteAt])),
                now: Date.now(),
            }),
            error: err => console.warn('[AutoDelete] Could not read timers:', err),
        })
        // Keeps the time remaining current
        const tick = setInterval(() => setState(s => ({ ...s, now: Date.now() })), 15_000)

        return () => {
            subscription.unsubscribe()
            clearInterval(tick)
        }
    }, [])

    return state
}
