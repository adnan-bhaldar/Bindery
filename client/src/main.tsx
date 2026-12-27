import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from 'sonner'
import { App } from './App'
import { StartupScreen } from '@/components/common/StartupScreen'
import { initCursorRefresh } from '@/lib/cursorRefresh'
import { deletionService } from '@/services/deletionService'
import { useSettingsStore } from '@/stores/settingsStore'
import { STORAGE_KEYS } from '@/constants'
import '@/stores/storeLinks'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Root element not found')

// Disable the browser's right-click menu app-wide (custom menus still work)
document.addEventListener('contextmenu', (e) => e.preventDefault())


// Disable browser context menu globally except for interactive elements (inputs, textareas, links)
// document.addEventListener('contextmenu', (e) => {
//   if (
//     e.target instanceof Element &&
//     e.target.closest('input, textarea, [contenteditable="true"], a')
//   ) {
//     return
//   }
//   e.preventDefault()
// })

initCursorRefresh()

// Picks up settings changed in another tab. Without this, a later change here
// would write this tab's old values back over them.
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEYS.SETTINGS) void useSettingsStore.persist.rehydrate()
})

// Turning the setting off, including by resetting all settings, cancels
// every pending deletion
useSettingsStore.subscribe((state, previous) => {
  if (previous.settings.autoDeleteAfterExport && !state.settings.autoDeleteAfterExport) {
    void deletionService.cancelAll()
  }
})

const app = createRoot(root)

function renderApp() {
  app.render(
    <StrictMode>
      <App />
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            background: 'var(--bg-overlay)',
            border: '1px solid var(--border)',
            color: 'var(--tx-1)',
            fontSize: '12.5px',
            fontFamily: 'var(--font-sans)',
            borderRadius: '10px',
            boxShadow: 'var(--sh-lg)',
          },
        }}
        richColors
      />
    </StrictMode>
  )
}

// Overdue projects are deleted before the app starts, so one can never be
// restored and then saved again
app.render(<StartupScreen />)

deletionService.deleteOverdue()
  .catch(err => console.warn('[AutoDelete] Cleanup failed:', err))
  .finally(renderApp)
