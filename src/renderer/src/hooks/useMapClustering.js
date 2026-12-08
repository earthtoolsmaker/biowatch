import { useCallback, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

const storageKey = (studyId) => `mapClustering:${studyId}`

function readFromStorage(studyId) {
  try {
    return localStorage.getItem(storageKey(studyId)) !== 'false'
  } catch {
    return true
  }
}

/** Per-study Explore map preference, enabled by default. */
export function useMapClustering(studyId) {
  const queryClient = useQueryClient()
  const queryKey = useMemo(() => ['mapClustering', studyId], [studyId])
  const { data: mapClustering = true } = useQuery({
    queryKey,
    queryFn: () => readFromStorage(studyId),
    enabled: !!studyId,
    staleTime: Infinity,
    initialData: () => (studyId ? readFromStorage(studyId) : true)
  })

  const setMapClustering = useCallback(
    (value) => {
      queryClient.setQueryData(queryKey, value)
      try {
        if (studyId) localStorage.setItem(storageKey(studyId), JSON.stringify(value))
      } catch {
        // Keep the preference for this session if storage is unavailable.
      }
    },
    [queryClient, queryKey, studyId]
  )

  return { mapClustering, setMapClustering }
}
