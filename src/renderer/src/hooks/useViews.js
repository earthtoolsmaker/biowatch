import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export const viewsKey = (studyId) => ['views', studyId]
export const exploreWorkspaceKey = (studyId, viewId) => [
  'exploreWorkspace',
  studyId,
  viewId || 'unsaved'
]

export function useViews(studyId, enabled = true) {
  return useQuery({
    queryKey: viewsKey(studyId),
    queryFn: () => window.api.listViews(studyId),
    enabled: enabled && !!studyId,
    staleTime: Infinity
  })
}

export function useViewMutation(studyId) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ action, viewId, configuration, name }) => {
      if (action === 'create') return window.api.createView(studyId, configuration)
      if (action === 'delete') return window.api.deleteView(studyId, viewId)
      return window.api.updateView(
        studyId,
        viewId,
        name === undefined ? { configuration } : { name }
      )
    },
    onSuccess: (result, { action, viewId }) => {
      client.setQueryData(viewsKey(studyId), (current = []) => {
        if (action === 'delete') return current.filter((view) => view.id !== viewId)
        const index = current.findIndex((view) => view.id === result.id)
        return index === -1
          ? [...current, result]
          : current.map((view) => (view.id === result.id ? result : view))
      })
      if (action === 'delete')
        client.removeQueries({ queryKey: exploreWorkspaceKey(studyId, viewId), exact: true })
    }
  })
}
