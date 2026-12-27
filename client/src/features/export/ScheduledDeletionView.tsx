import { memo } from 'react'
import { CheckCircle2 } from 'lucide-react'

interface Props {
    deleteAt: number
    onKeep: () => void
    onDeleteNow: () => void
    onDone: () => void
}

const buttonStyle = {
    padding: '8px 18px', borderRadius: 'var(--r-md)',
    border: '1px solid var(--border)', background: 'var(--s3)',
    color: 'var(--tx-1)', fontSize: 12.5, fontWeight: 600,
    fontFamily: 'var(--font-sans)', cursor: 'pointer',
} as const

// Shown after an export that started a deletion timer
export const ScheduledDeletionView = memo(({ deleteAt, onKeep, onDeleteNow, onDone }: Props) => {
    const when = new Date(deleteAt).toLocaleString(undefined, {
        weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
    })

    return (
        <div style={{
            position: 'absolute', inset: 0, zIndex: 10,
            background: 'var(--bg-overlay)',
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center',
            gap: 18, padding: 24, textAlign: 'center',
        }}>
            <CheckCircle2 size={40} color="#22c55e" />
            <div role="status">
                <p style={{ fontSize: 16, fontWeight: 700, color: 'var(--tx-1)', marginBottom: 8 }}>
                    Export complete
                </p>
                <p style={{ fontSize: 13, color: 'var(--tx-2)', marginBottom: 6 }}>
                    This project will be deleted after <strong>{when}</strong>.
                </p>
                <p style={{ fontSize: 12, color: 'var(--tx-3)', maxWidth: 380, lineHeight: 1.6 }}>
                    Check that the PDF was saved. Deletion happens when Bindery next opens
                    after that time. Editing the project cancels it until you export again.
                </p>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button onClick={onDeleteNow} style={{ ...buttonStyle, color: '#f87171' }}>Delete now</button>
                <button onClick={onKeep} style={buttonStyle}>Keep project</button>
                <button onClick={onDone} style={{ ...buttonStyle, background: 'var(--gradient-accent)', color: '#fff', border: 'none' }}>
                    Done
                </button>
            </div>
        </div>
    )
})
ScheduledDeletionView.displayName = 'ScheduledDeletionView'