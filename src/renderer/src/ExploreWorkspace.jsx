import { useCallback, useLayoutEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams, useSearchParams } from 'react-router'
import { ExploreConfigurationContext } from './hooks/useExploreConfiguration'
import { exploreWorkspaceKey, useViews } from './hooks/useViews'
import {
  defaultExploreConfiguration,
  exploreConfigurationSchema,
  savedViewConfigurationSchema
} from '../../shared/exploreView'

function readWorkspace(studyId, defaults) {
  try {
    const stored = localStorage.getItem(`exploreWorkspace:${studyId}`)
    return stored ? exploreConfigurationSchema.parse(JSON.parse(stored)) : defaults
  } catch {
    return defaults
  }
}

export default function ExploreWorkspace({ studyId, children }) {
  const { viewId } = useParams()
  const views = useViews(studyId)
  const defaults = useQuery({
    queryKey: ['exploreDefaults', studyId],
    queryFn: async () => {
      const response = await window.api.getSequenceGap(studyId)
      if (response.error) throw new Error(response.error)
      return defaultExploreConfiguration(
        response.data ?? null,
        window.matchMedia('(min-width: 1024px)').matches
      )
    },
    staleTime: Infinity
  })
  if (views.isError || defaults.isError) {
    return (
      <div role="alert" className="p-4 text-red-600">
        Unable to load Explore.{' '}
        <button
          onClick={() => {
            views.refetch()
            defaults.refetch()
          }}
          className="underline"
        >
          Retry
        </button>
      </div>
    )
  }
  if (!views.data || !defaults.data)
    return (
      <p role="status" className="p-4 text-muted-foreground">
        Loading Explore…
      </p>
    )
  const view = viewId ? views.data.find((entry) => entry.id === viewId) : null
  if (viewId && !view)
    return (
      <p className="p-4">
        View not found.{' '}
        <Link className="underline" to={`/study/${studyId}/explore`}>
          Open Explore
        </Link>
      </p>
    )
  const parsed = view
    ? savedViewConfigurationSchema.safeParse(view.configuration)
    : exploreConfigurationSchema.safeParse(defaults.data)
  if (!parsed.success)
    return (
      <p role="alert" className="p-4">
        This view uses an unsupported configuration. Update Biowatch to open it.
      </p>
    )
  return (
    <WorkspaceSession
      key={`${studyId}:${viewId || 'unsaved'}`}
      studyId={studyId}
      view={view}
      defaults={parsed.data}
    >
      {children}
    </WorkspaceSession>
  )
}

function WorkspaceSession({ studyId, view, defaults, children }) {
  const client = useQueryClient()
  const queryKey = useMemo(() => exploreWorkspaceKey(studyId, view?.id), [studyId, view?.id])
  const [searchParams, setSearchParams] = useSearchParams()
  // Query cache retains each view's working edits across navigation for this session.
  // Only the ordinary workspace survives app restarts; named views require Save.
  const { data: configuration } = useQuery({
    queryKey,
    queryFn: () => client.getQueryData(queryKey),
    initialData: () => (view ? defaults : readWorkspace(studyId, defaults)),
    staleTime: Infinity,
    gcTime: Infinity
  })
  const update = useCallback(
    (next) => {
      const previous = client.getQueryData(queryKey)
      const value = typeof next === 'function' ? next(previous) : next
      client.setQueryData(queryKey, value)
      if (!view) {
        try {
          localStorage.setItem(`exploreWorkspace:${studyId}`, JSON.stringify(value))
        } catch {
          /* Session state still works without storage. */
        }
      }
    },
    [client, queryKey, studyId, view]
  )
  const deepSpecies = !view && searchParams.get('species')
  const deepLayout = !view && searchParams.get('view')
  useLayoutEffect(() => {
    if (!deepSpecies && !deepLayout) return
    update((previous) => ({
      ...previous,
      ...(deepSpecies ? { species: [deepSpecies], railVisible: false } : {}),
      ...(['map', 'gallery', 'both'].includes(deepLayout) ? { viewMode: deepLayout } : {})
    }))
    setSearchParams({}, { replace: true })
  }, [deepSpecies, deepLayout, update, setSearchParams])
  const value = useMemo(
    () => ({ configuration, update, view, studyId }),
    [configuration, update, view, studyId]
  )
  if (deepSpecies || deepLayout) return null
  return (
    <ExploreConfigurationContext.Provider value={value}>
      {children}
    </ExploreConfigurationContext.Provider>
  )
}
