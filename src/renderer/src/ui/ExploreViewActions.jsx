import { useNavigate, useSearchParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react'
import { ChevronDown, Save } from 'lucide-react'
import { toast } from 'sonner'
import { useExploreConfiguration } from '../hooks/useExploreConfiguration'
import { exploreWorkspaceKey, useViewMutation } from '../hooks/useViews'
import { configurationsEqual } from '../../../shared/exploreView'
import RenameViewDialog from './RenameViewDialog'

const buttonClass =
  'inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-card px-2.5 text-xs hover:bg-accent disabled:opacity-50 disabled:cursor-default'
const menuItemClass =
  'flex w-full items-center rounded px-2 py-2 data-focus:bg-accent disabled:opacity-50 disabled:cursor-default'

export default function ExploreViewActions({ ready }) {
  const { configuration, update, view, studyId } = useExploreConfiguration()
  const mutation = useViewMutation(studyId)
  const navigate = useNavigate()
  const client = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const creating = searchParams.get('create') === '1'
  const modified = view && !configurationsEqual(configuration, view.configuration)
  const save = async (asNew) => {
    try {
      const saved = await mutation.mutateAsync({
        action: asNew ? 'create' : 'update',
        viewId: view?.id,
        configuration
      })
      if (asNew) {
        client.setQueryData(exploreWorkspaceKey(studyId, saved.id), saved.configuration)
        navigate(`/study/${studyId}/explore/${saved.id}?create=1`)
        return
      }
      toast.success('View updated', {
        action: {
          label: 'Rename',
          onClick: () => navigate(`/study/${studyId}/explore/${saved.id}?rename=1`)
        }
      })
    } catch (error) {
      toast.error(`Unable to save view: ${error.message}`)
    }
  }
  return (
    <>
      <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
        {modified && (
          <Menu>
            <MenuButton className={buttonClass} disabled={mutation.isPending}>
              <Save size={13} />
              View
              <ChevronDown size={13} />
            </MenuButton>
            <MenuItems
              anchor="bottom end"
              portal
              className="z-[10000] min-w-36 rounded-md border border-border bg-popover p-1 text-sm text-popover-foreground shadow-lg focus:outline-none"
            >
              <MenuItem>
                <button
                  className={menuItemClass}
                  disabled={!ready || mutation.isPending}
                  onClick={() => save(false)}
                >
                  Save
                </button>
              </MenuItem>
              <MenuItem>
                <button
                  className={menuItemClass}
                  disabled={!ready || mutation.isPending}
                  onClick={() => save(true)}
                >
                  Save as new
                </button>
              </MenuItem>
              <MenuItem>
                <button
                  className={menuItemClass}
                  disabled={mutation.isPending}
                  onClick={() => update(view.configuration)}
                >
                  Discard changes
                </button>
              </MenuItem>
            </MenuItems>
          </Menu>
        )}
        {!view && (
          <button
            className={buttonClass}
            disabled={!ready || mutation.isPending}
            onClick={() => save(true)}
          >
            <Save size={13} />
            Save view
          </button>
        )}
      </div>
      {view && (creating || searchParams.get('rename') === '1') && (
        <RenameViewDialog
          key={view.id}
          studyId={studyId}
          view={view}
          creating={creating}
          onClose={() => setSearchParams({}, { replace: true })}
        />
      )}
    </>
  )
}
