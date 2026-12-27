import { memo, useEffect, useState } from 'react'

// Shown while overdue projects are cleaned up, before the app itself starts.
// Normally gone in a few milliseconds.
export const StartupScreen = memo(() => {
    const [slow, setSlow] = useState(false)

    useEffect(() => {
        const timer = setTimeout(() => setSlow(true), 4000)
        return () => clearTimeout(timer)
    }, [])

    return (
        <div
            role="status"
            style={{
                height: '100%', display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24,
                textAlign: 'center', background: 'var(--bg-app)', color: 'var(--tx-2)',
                fontFamily: 'var(--font-sans)', fontSize: 13,
            }}
        >
            <p style={{ fontWeight: 600, color: 'var(--tx-1)' }}>Starting Bindery…</p>
            {slow && (
                <p style={{ maxWidth: 360, fontSize: 12, color: 'var(--tx-3)' }}>
                    This is taking longer than usual. Close any other Bindery tabs, then reload this page.
                </p>
            )}
        </div>
    )
})
StartupScreen.displayName = 'StartupScreen'
