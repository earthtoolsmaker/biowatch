import { useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router'
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react'
import { Bookmark, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useViewMutation, useViews } from '../hooks/useViews'
import RenameViewDialog from './RenameViewDialog'

export default function ExploreViewsSidebar({ studyId }) {
  const { data: views, isError, refetch } = useViews(studyId)
  const mutation = useViewMutation(studyId)
  const [renaming, setRenaming] = useState(null)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const remove = async (view) => {
    if (!window.confirm(`Delete “${view.name}”? This only deletes the saved view, not study data.`))
      return
    try {
      await mutation.mutateAsync({ action: 'delete', viewId: view.id })
      if (pathname === `/study/${studyId}/explore/${view.id}`) navigate(`/study/${studyId}/explore`)
      toast.success('View deleted')
    } catch (error) {
      toast.error(`Unable to delete view: ${error.message}`)
    }
  }
  if (isError)
    return (
      <button className="ml-8 py-2 text-xs text-red-600" onClick={() => refetch()}>
        Unable to load views. Retry
      </button>
    )
  return (
    <>
      {views?.length > 0 && (
        <ul
          aria-label="Saved Explore views"
          className="ml-5 mt-1 space-y-0.5 border-l border-border pl-2"
        >
          {views.map((view) => (
            <li key={view.id} className="group/view relative">
              <NavLink
                end
                to={`/study/${studyId}/explore/${view.id}`}
                title={view.name}
                className={({ isActive }) =>
                  `flex min-w-0 items-center gap-2 rounded-md py-2 pl-2 pr-9 text-xs ${isActive ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`
                }
              >
                <Bookmark size={13} className="shrink-0" />
                <span className="truncate">{view.name}</span>
              </NavLink>
              <Menu>
                <MenuButton
                  aria-label={`Actions for ${view.name}`}
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded opacity-0 hover:bg-accent group-hover/view:opacity-100 group-focus-within/view:opacity-100 data-open:opacity-100"
                >
                  <MoreHorizontal size={14} />
                </MenuButton>
                <MenuItems
                  anchor="bottom end"
                  portal
                  className="z-[10000] min-w-36 rounded-md border border-border bg-popover p-1 text-sm text-popover-foreground shadow-lg focus:outline-none"
                >
                  <MenuItem>
                    <button
                      onClick={() => setRenaming(view)}
                      className="flex w-full items-center gap-2 rounded px-2 py-2 data-focus:bg-accent"
                    >
                      <Pencil size={14} />
                      Rename
                    </button>
                  </MenuItem>
                  <MenuItem>
                    <button
                      disabled={mutation.isPending}
                      onClick={() => remove(view)}
                      className="flex w-full items-center gap-2 rounded px-2 py-2 text-red-600 data-focus:bg-accent"
                    >
                      <Trash2 size={14} />
                      Delete
                    </button>
                  </MenuItem>
                </MenuItems>
              </Menu>
            </li>
          ))}
        </ul>
      )}
      {renaming && (
        <RenameViewDialog
          key={renaming.id}
          studyId={studyId}
          view={renaming}
          onClose={() => setRenaming(null)}
        />
      )}
    </>
  )
}
