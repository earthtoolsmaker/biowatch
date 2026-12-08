import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { FolderPlus, Mail, Pencil, Plus, Search, Settings, Trash2 } from 'lucide-react'
import * as Popover from '@radix-ui/react-popover'
import DeleteStudyModal from './DeleteStudyModal'
import ProjectCard from './dashboard/ProjectCard'
import { deleteStudyWithConfirm } from './utils/deleteStudyWithConfirm.js'

export default function Dashboard({ studies, isLoading, error }) {
  const queryClient = useQueryClient()
  const [searchQuery, setSearchQuery] = useState('')
  const [contextMenu, setContextMenu] = useState(null)
  const [renamingStudyId, setRenamingStudyId] = useState(null)
  const [renameValue, setRenameValue] = useState('')
  const [deleteModalStudy, setDeleteModalStudy] = useState(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const renameInputRef = useRef(null)
  const filteredStudies = studies.filter((study) =>
    study.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
  )

  useEffect(() => {
    if (!contextMenu) return
    const close = () => setContextMenu(null)
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('click', close)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('click', close)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [contextMenu])

  useEffect(() => {
    if (!renamingStudyId) return
    renameInputRef.current?.focus()
    renameInputRef.current?.select()
  }, [renamingStudyId])

  const openContextMenu = (event, study) => {
    event.preventDefault()
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    setContextMenu({
      study,
      x: Math.max(8, Math.min(event.clientX || rect.right, window.innerWidth - 168)),
      y: Math.max(8, Math.min(event.clientY || rect.bottom, window.innerHeight - 100))
    })
  }

  const cancelRename = () => {
    setRenamingStudyId(null)
    setRenameValue('')
  }

  const saveRename = async () => {
    const study = studies.find((entry) => entry.id === renamingStudyId)
    try {
      if (study && renameValue.trim() && renameValue.trim() !== study.name) {
        await window.api.updateStudy(study.id, { name: renameValue.trim() })
        await queryClient.invalidateQueries({ queryKey: ['studies'] })
      }
      cancelRename()
    } catch (error) {
      alert('Failed to rename study: ' + error.message)
    }
  }

  const confirmDelete = async () => {
    if (!deleteModalStudy) return
    try {
      await deleteStudyWithConfirm(deleteModalStudy.id, deleteModalStudy.name)
      await queryClient.invalidateQueries({ queryKey: ['studies'] })
      setDeleteModalStudy(null)
    } catch (error) {
      alert('Failed to delete study: ' + error.message)
    }
  }

  return (
    <div
      data-testid="dashboard"
      className="h-full overflow-y-auto"
      onScroll={() => setContextMenu(null)}
    >
      <div className="w-full px-6 py-8 text-left">
        <header className="flex items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Projects</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Open a project to explore your wildlife data.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/import"
              data-testid="add-study-btn"
              aria-label="Add project"
              title="Add project"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-blue-600 text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 transition-colors"
            >
              <Plus size={20} />
            </Link>
            <Link
              to="/settings/ml_zoo"
              aria-label="Settings"
              title="Settings"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border hover:bg-accent transition-colors"
            >
              <Settings size={20} />
            </Link>
            <Popover.Root open={helpOpen} onOpenChange={setHelpOpen}>
              <Popover.Trigger asChild>
                <button
                  type="button"
                  aria-label="Help and contact"
                  title="Help and contact"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border hover:bg-accent transition-colors"
                >
                  <Mail size={20} />
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  side="bottom"
                  align="end"
                  sideOffset={8}
                  collisionPadding={12}
                  aria-label="Help and contact"
                  className="w-80 max-w-[calc(100vw-24px)] bg-card border border-border rounded-xl shadow-xl z-[1100] p-5"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                      <Mail size={20} />
                    </span>
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">We’re here to help</h2>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Questions or ideas? Get in touch.
                      </p>
                    </div>
                  </div>
                  <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                    Reach out for feature requests, bug reports or partnership. We would be happy to
                    adapt the tools to your needs.
                  </p>
                  <a
                    href="mailto:earthtoolsmaker@gmail.com"
                    className="mt-3 inline-block select-text text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    earthtoolsmaker@gmail.com
                  </a>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          </div>
        </header>

        {studies.length > 0 && (
          <div className="relative mb-5 w-72 max-w-full">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <input
              type="search"
              aria-label="Search projects"
              placeholder="Search projects…"
              data-testid="search-studies"
              className="w-full pl-9 pr-3 h-9 rounded-md border border-border text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>
        )}

        {error ? (
          <p role="alert" className="p-4 text-red-600 dark:text-red-400">
            Failed to load projects: {error.message}
          </p>
        ) : isLoading ? (
          <div
            role="status"
            aria-label="Loading projects"
            className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3"
          >
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <div key={index} className="overflow-hidden rounded-xl border border-border">
                <div className="h-44 bg-muted animate-pulse" />
                <div className="space-y-4 p-5">
                  <div className="h-5 w-2/3 rounded bg-muted animate-pulse" />
                  <div className="h-16 rounded bg-muted animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : studies.length === 0 ? (
          <div className="flex flex-col items-center text-center rounded-xl border border-dashed border-border px-6 py-20">
            <div className="p-4 rounded-full bg-blue-50 dark:bg-blue-500/15 mb-4">
              <FolderPlus className="h-8 w-8 text-blue-600 dark:text-blue-400" />
            </div>
            <h2 className="text-lg font-medium">No projects yet</h2>
            <p className="mt-2 mb-6 text-sm text-muted-foreground">
              Import camera-trap images or a dataset to create your first project.
            </p>
            <Link
              to="/import"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm bg-blue-600 text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
            >
              <Plus size={16} />
              Add project
            </Link>
          </div>
        ) : (
          <div
            data-testid="studies-list"
            className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3"
          >
            {filteredStudies.length === 0 && (
              <p className="col-span-full py-12 text-center text-sm text-muted-foreground">
                No projects match “{searchQuery}”.
              </p>
            )}
            {filteredStudies.map((study) => (
              <ProjectCard
                key={study.id}
                study={study}
                onContextMenu={(event) => openContextMenu(event, study)}
                onMenuClick={(event) => openContextMenu(event, study)}
                menuOpen={contextMenu?.study.id === study.id}
                titleEditor={
                  renamingStudyId === study.id ? (
                    <input
                      ref={renameInputRef}
                      aria-label="Project name"
                      value={renameValue}
                      onChange={(event) => setRenameValue(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.currentTarget.blur()
                        else if (event.key === 'Escape') cancelRename()
                      }}
                      onBlur={saveRename}
                      className="w-full px-3 py-2 rounded-md text-sm border border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  ) : null
                }
              />
            ))}
          </div>
        )}
      </div>

      {contextMenu && (
        <div
          role="menu"
          aria-label="Project actions"
          data-testid="study-context-menu"
          className="fixed z-50 bg-card rounded-md shadow-lg border border-border py-1 w-40"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(event) => event.stopPropagation()}
        >
          <button
            role="menuitem"
            data-testid="context-menu-rename"
            disabled={contextMenu.study.database.status !== 'ready'}
            onClick={() => {
              setRenamingStudyId(contextMenu.study.id)
              setRenameValue(contextMenu.study.name)
              setContextMenu(null)
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-accent text-left disabled:opacity-50"
          >
            <Pencil size={14} />
            Rename
          </button>
          <button
            role="menuitem"
            data-testid="context-menu-delete"
            onClick={() => {
              setDeleteModalStudy(contextMenu.study)
              setContextMenu(null)
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-accent text-left dark:text-red-400"
          >
            <Trash2 size={14} />
            Delete
          </button>
        </div>
      )}
      <DeleteStudyModal
        isOpen={deleteModalStudy !== null}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteModalStudy(null)}
        studyName={deleteModalStudy?.name}
      />
    </div>
  )
}
