import { memo } from 'react'
import { toast } from 'sonner'
import { deletionService } from '@/services/deletionService'

function timeLeft(ms: number): string {
    if (ms <= 0) return 'next time Bindery opens'
    const minutes = Math.ceil(ms / 60_000)
    if (minutes < 60) return `in ${minutes} min`
    const hours = Math.ceil(minutes / 60)
    if (hours < 24) return `in ${hours} hour${hours === 1 ? '' : 's'}`
    const days = Math.ceil(hours / 24)
    return `in ${days} day${days === 1 ? '' : 's'}`
}

// "Deletes in 2 days · Keep", shown on a project with a pending deletion
export const DeletionNotice = memo(({ projectId, msLeft }: { projectId: string; msLeft: number }) => (
    <div
        // Clicking here must not also open the project
        onClick={e => e.stopPropagation()}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 }}
    >
        <span style={{ fontSize: 10.5, color: '#f59e0b' }}>Deletes {timeLeft(msLeft)}</span>
        <button
            className="btn-secondary-hover"
            onClick={() => {
                deletionService.cancel(projectId)
                    .then(() => toast.success('Project kept'))
                    .catch(() => toast.error('Could not cancel the deletion'))
            }}
            style={{
                padding: '2px 8px', borderRadius: 6,
                border: '1px solid var(--border)', background: 'var(--s4)',
                color: 'var(--tx-1)', fontSize: 10.5, fontWeight: 600,
                fontFamily: 'var(--font-sans)', cursor: 'pointer', flexShrink: 0,
            }}
        >
            Keep
        </button>
    </div>
))
DeletionNotice.displayName = 'DeletionNotice'
