import { useSettingsStore } from '@/stores/settingsStore'

const DURATION_MS = 750
const FEATHER_PX = 180 // width of the soft edge between the old and new theme

// Lives here, not in index.css, so the whole effect is in one file.
const style = document.createElement('style')
style.textContent = `
  /* Registering the property tells the browser it is a length, so it can be animated */
  @property --theme-reveal {
    syntax: '<length>';
    inherits: false;
    initial-value: 0px;
  }

  /* While a transition runs, the pointer is over <html>, not <body>, so the
     custom cursor has to be set here too or the system arrow flashes */
  html,
  ::view-transition {
    cursor: var(--cursor-app, auto);
  }

  /* Replace the default cross-fade: the old theme stays still underneath... */
  ::view-transition-old(root),
  ::view-transition-new(root) {
    animation: none;
    mix-blend-mode: normal;
  }

  /* ...and the new one is uncovered by a growing circle with a feathered edge */
  ::view-transition-new(root) {
    mask-image: radial-gradient(
      circle at var(--theme-x) var(--theme-y),
      #000 calc(var(--theme-reveal) - ${FEATHER_PX}px),
      transparent var(--theme-reveal)
    );
    animation: theme-reveal ${DURATION_MS}ms var(--ease-std) both;
  }

  @keyframes theme-reveal {
    from { --theme-reveal: 0px; }
    to   { --theme-reveal: var(--theme-radius); }
  }
`
document.head.appendChild(style)

// Where the last click/tap happened, so the new theme can grow out of the
// button that was pressed. Keyboard use clears it (we start from the centre).
let origin: { x: number; y: number } | null = null

window.addEventListener('pointerdown', (e) => { origin = { x: e.clientX, y: e.clientY } }, true)
window.addEventListener('keydown', () => { origin = null }, true)

function prefersNoMotion() {
  return (
    // Bindery's own setting. Read from the store: the <html> attribute is updated
    // by a later effect, so it can still hold the previous value at this point
    useSettingsStore.getState().settings.reducedMotion ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches // operating system setting
  )
}

/** Runs `applyTheme`, revealing the result with a soft expanding circle where possible. */
export function transitionTheme(applyTheme: () => void) {
  // Older browsers without the View Transitions API just switch instantly.
  if (!document.startViewTransition || prefersNoMotion()) {
    applyTheme()
    return
  }

  const x = origin?.x ?? window.innerWidth / 2
  const y = origin?.y ?? window.innerHeight / 2
  // Distance to the farthest corner, plus the soft edge so it clears the screen.
  const radius =
    Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) + FEATHER_PX

  // The CSS above reads these.
  const { style: vars } = document.documentElement
  vars.setProperty('--theme-x', `${x}px`)
  vars.setProperty('--theme-y', `${y}px`)
  vars.setProperty('--theme-radius', `${radius}px`)

  // The browser screenshots the old page, runs applyTheme, then plays the CSS animation.
  // `ready` rejects if the animation is skipped (e.g. themes toggled rapidly).
  // The theme is still applied, so there is nothing to recover.
  document.startViewTransition(applyTheme).ready.catch(() => { })
}