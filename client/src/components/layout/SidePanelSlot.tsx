import { memo } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useSettingsStore } from '@/stores/settingsStore'

interface Props {
    open: boolean
    side: 'left' | 'right'
    children: React.ReactNode
}

// Slides a side panel open and closed. Only the wrapper's width changes: the
// panel inside keeps its own width, so its contents don't re-wrap mid-slide.
export const SidePanelSlot = memo(({ open, side, children }: Props) => {
    const appSetting = useSettingsStore(s => s.settings.reducedMotion)
    const systemSetting = useReducedMotion()
    const duration = appSetting || systemSetting ? 0 : 0.24

    return (
        <AnimatePresence initial={false}>
            {open && (
                <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: 'auto' }}
                    exit={{ width: 0 }}
                    transition={{ duration, ease: [0.16, 1, 0.3, 1] }}
                    style={{
                        display: 'flex', flexShrink: 0, overflow: 'hidden',
                        // Keeps the panel's inner edge visible as it slides
                        justifyContent: side === 'left' ? 'flex-end' : 'flex-start',
                    }}
                >
                    {children}
                </motion.div>
            )}
        </AnimatePresence>
    )
})
SidePanelSlot.displayName = 'SidePanelSlot'