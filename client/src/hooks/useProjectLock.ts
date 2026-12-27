import { useEffect } from 'react'
import { projectLockName } from '@/services/deletionService'

// Marks the project as "open in a tab" for as long as it stays open here.
// The browser releases the lock by itself when the tab closes.
export function useProjectLock(projectId: string | undefined) {
    useEffect(() => {
        if (!projectId || !navigator.locks) return

        let release = () => { }
        const held = new Promise<void>(resolve => { release = resolve })
        void navigator.locks.request(projectLockName(projectId), { mode: 'shared' }, () => held)

        return () => release()
    }, [projectId])
}
