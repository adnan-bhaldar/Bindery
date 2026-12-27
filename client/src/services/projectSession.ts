import { projectService } from '@/services/projectService'
import { releaseProject, whileOpening } from '@/services/projectLocks'
import { useProjectStore } from '@/stores/projectStore'
import { usePagesStore } from '@/stores/pagesStore'
import { suppressNextDirtyFlag } from '@/stores/storeLinks'
import type { Page, Project } from '@/types'

// Loads a saved project into the workspace. Returns null if it no longer
// exists.
export function openProject(projectId: string): Promise<{ project: Project; pages: Page[] } | null> {
    // Locked first, so another tab cannot delete it while it loads
    return whileOpening(projectId, async () => {
        const result = await projectService.loadProject(projectId)
        if (!result) {
            if (useProjectStore.getState().currentProject?.id !== projectId) {
                await releaseProject(projectId)
            }
            return null
        }

        useProjectStore.getState().setCurrentProject(result.project)
        suppressNextDirtyFlag()
        usePagesStore.getState().setPages(result.pages)
        return result
    })
}

// Call after saving. Does nothing if the workspace changed while the save
// was running: it then stays unsaved, and a stale save cannot bring back a
// project that was closed or deleted in the meantime.
export function markProjectSaved(project: Project, pages: Page[]): void {
    const { currentProject, setCurrentProject, markSaved } = useProjectStore.getState()
    if (currentProject !== project || usePagesStore.getState().pages !== pages) return
    setCurrentProject({ ...project, status: 'saved' })
    markSaved()
}
