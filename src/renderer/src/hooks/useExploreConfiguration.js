import { createContext, useCallback, useContext } from 'react'

export const ExploreConfigurationContext = createContext(null)

export function useExploreConfiguration() {
  return useContext(ExploreConfigurationContext)
}

/** The workspace owns source values; component-specific readouts are derived. */
export function useExploreField(field) {
  const { configuration, update } = useExploreConfiguration()
  const setValue = useCallback(
    (next) => {
      update((previous) => ({
        ...previous,
        [field]: typeof next === 'function' ? next(previous[field]) : next
      }))
    },
    [field, update]
  )
  return [configuration[field], setValue]
}
