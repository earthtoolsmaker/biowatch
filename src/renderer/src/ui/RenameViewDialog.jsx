import { useState } from 'react'
import { Dialog, DialogPanel, DialogTitle, Description } from '@headlessui/react'
import { toast } from 'sonner'
import { useViewMutation } from '../hooks/useViews'

export default function RenameViewDialog({ studyId, view, onClose, creating = false }) {
  const [name, setName] = useState(view.name)
  const mutation = useViewMutation(studyId)
  const submit = async (event) => {
    event.preventDefault()
    try {
      await mutation.mutateAsync({ action: 'rename', viewId: view.id, name: name.trim() })
      onClose()
    } catch (error) {
      toast.error(`Unable to ${creating ? 'save' : 'rename'} view: ${error.message}`)
    }
  }
  return (
    <Dialog
      open
      onClose={() => {
        if (!mutation.isPending) onClose()
      }}
      className="relative z-[10000]"
    >
      <div className="fixed inset-0 bg-black/40" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel className="w-full max-w-sm rounded-lg border border-border bg-card p-5 shadow-xl">
          <DialogTitle className="text-base font-medium">
            {creating ? 'Create view' : 'Rename view'}
          </DialogTitle>
          <Description className="mt-1 text-sm text-muted-foreground">
            A saved view remembers your current species selection, filters, analysis settings, and
            layout so you can return to them from the sidebar.
          </Description>
          <form onSubmit={submit}>
            <label className="mt-4 block text-sm" htmlFor="view-name">
              Name
            </label>
            <input
              id="view-name"
              data-autofocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              required
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            />
            <div className="mt-5 flex justify-end gap-2 text-sm">
              <button
                type="button"
                disabled={mutation.isPending}
                onClick={onClose}
                className="rounded-md px-3 py-2 hover:bg-accent"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!name.trim() || mutation.isPending}
                className="rounded-md bg-blue-600 px-3 py-2 text-white disabled:opacity-50"
              >
                {mutation.isPending ? 'Saving…' : creating ? 'Create' : 'Rename'}
              </button>
            </div>
          </form>
        </DialogPanel>
      </div>
    </Dialog>
  )
}
