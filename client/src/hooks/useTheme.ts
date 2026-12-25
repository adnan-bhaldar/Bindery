import { useEffect } from 'react'
import { useThemeStore } from '@/stores/themeStore'
import { transitionTheme } from '@/lib/themeTransition'

export function useTheme() {
    const { theme, resolvedTheme, setResolvedTheme } = useThemeStore()

    // Resolve system preference
    useEffect(() => {
        if (theme !== 'system') { setResolvedTheme(theme); return }
        const mq = window.matchMedia('(prefers-color-scheme: dark)')
        setResolvedTheme(mq.matches ? 'dark' : 'light')
        const handler = (e: MediaQueryListEvent) => setResolvedTheme(e.matches ? 'dark' : 'light')
        mq.addEventListener('change', handler)
        return () => mq.removeEventListener('change', handler)
    }, [theme, setResolvedTheme])

    // Apply theme class, animating only when the theme actually changes
    useEffect(() => {
        const html = document.documentElement
        const applyTheme = () => {
            // This can run a moment later, after the theme has changed again, so
            // read the latest value from the store instead of the one captured here
            const nextClass = `theme-${useThemeStore.getState().resolvedTheme}`
            if (html.classList.contains(nextClass)) return

            // 1. Block CSS transitions so individual elements don't fade at different speeds
            html.classList.add('theme-switching')

            // 2. Swap theme class
            html.classList.remove('theme-light', 'theme-dark')
            html.classList.add(nextClass)

            // 3. Force a reflow so the new CSS variables apply before transitions return
            // eslint-disable-next-line @typescript-eslint/no-unused-expressions
            html.offsetHeight

            // 4. Re-enable transitions on the next animation frame
            requestAnimationFrame(() => {
                html.classList.remove('theme-switching')
            })
        }

        // Nothing to animate if the page already shows this theme
        if (html.classList.contains(`theme-${resolvedTheme}`)) return

        // On first load there is no old theme to animate from
        const isFirstApply = !html.classList.contains('theme-light') && !html.classList.contains('theme-dark')
        if (isFirstApply) applyTheme()
        else transitionTheme(applyTheme)
    }, [resolvedTheme])

    return {
        theme,
        resolvedTheme,
        isDark: resolvedTheme === 'dark',
        isLight: resolvedTheme === 'light',
    }
}
