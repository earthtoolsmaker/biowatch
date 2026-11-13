import { ArrowLeft, ChevronRight } from 'lucide-react'
import { ErrorBoundary } from 'react-error-boundary'
import { HashRouter, Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { Toaster, toast } from 'sonner'
import * as Tooltip from '@radix-ui/react-tooltip'
import Import from './import'
import Study from './study'
import Dashboard from './Dashboard'
import SettingsPage from './settings'
import { useEffect } from 'react'
import { useTheme } from './hooks/useTheme'

// Create a client outside the component to avoid recreation
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false
    }
  }
})

function ErrorFallback({ error, resetErrorBoundary }) {
  console.log('ErrorFallback', error.stack)
  const navigate = useNavigate()

  const copyErrorToClipboard = () => {
    const errorDetails = `
      Error: ${error.message}
      Stack: ${error.stack}
      Time: ${new Date().toISOString()}
    `.trim()

    navigator.clipboard.writeText(errorDetails).catch((err) => {
      console.error('Failed to copy error details:', err)
    })
  }

  return (
    <div className="p-4 bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300 rounded-md m-4">
      <h3 className="font-semibold mb-2">Something went wrong</h3>
      <p className="text-sm mb-2">There was an error loading this content.</p>
      <details className="text-xs bg-card p-2 rounded border border-red-200">
        <summary>Error details</summary>
        <pre className="mt-2 whitespace-pre-wrap">{error.message}</pre>
      </details>
      <div className="flex gap-2 mt-3">
        <button
          onClick={() => {
            navigate('/')
            resetErrorBoundary()
          }}
          className="px-3 py-1 bg-red-100 hover:bg-red-200 text-red-800 rounded text-sm dark:bg-red-500/20 dark:hover:bg-red-500/30 dark:text-red-300"
        >
          Back to dashboard
        </button>
        <button
          onClick={resetErrorBoundary}
          className="px-3 py-1 bg-red-100 hover:bg-red-200 text-red-800 rounded text-sm dark:bg-red-500/20 dark:hover:bg-red-500/30 dark:text-red-300"
        >
          Try again
        </button>
        <button
          onClick={copyErrorToClipboard}
          className="px-3 py-1 bg-red-100 hover:bg-red-200 text-red-800 rounded text-sm dark:bg-red-500/20 dark:hover:bg-red-500/30 dark:text-red-300"
        >
          Copy error
        </button>
        <button
          onClick={() => {
            localStorage.clear()
            navigate('/')
            resetErrorBoundary()
          }}
          className="px-3 py-1 bg-red-100 hover:bg-red-200 text-red-800 rounded text-sm dark:bg-red-500/20 dark:hover:bg-red-500/30 dark:text-red-300"
        >
          Clear all Data
        </button>
      </div>
    </div>
  )
}

function AppContent() {
  // Keeps <html class="dark"> in sync with main-process theme state
  useTheme()

  const navigate = useNavigate()
  const location = useLocation()
  const {
    data: studies = [],
    isLoading,
    error
  } = useQuery({
    queryKey: ['studies'],
    queryFn: async () => {
      const studies = await window.api.getStudies()
      return studies.sort((a, b) => {
        if (!a.createdAt && !b.createdAt) return 0
        if (!a.createdAt) return -1
        if (!b.createdAt) return 1
        return new Date(a.createdAt) - new Date(b.createdAt)
      })
    }
  })

  // Deleting the open study returns to the project dashboard.
  useEffect(() => {
    const handleDeleteStudy = (event, studyId) => {
      queryClient.invalidateQueries({ queryKey: ['studies'] })
      if (
        location.pathname === `/study/${studyId}` ||
        location.pathname.startsWith(`/study/${studyId}/`)
      ) {
        navigate('/')
      }
    }
    window.electron.ipcRenderer.on('study:delete', handleDeleteStudy)
    return () => {
      window.electron.ipcRenderer.removeListener('study:delete', handleDeleteStudy)
    }
  }, [location.pathname, navigate])

  useEffect(() => {
    const handleImporterError = (event, { message, studyId }) => {
      toast.error('Unable to process images', {
        id: `importer-error-${studyId}`,
        description: message,
        duration: 8000
      })
      if (studyId) {
        queryClient.invalidateQueries({ queryKey: ['importStatus', studyId] })
      }
    }
    window.electron.ipcRenderer.on('importer:error', handleImporterError)
    return () => {
      window.electron.ipcRenderer.removeListener('importer:error', handleImporterError)
    }
  }, [])

  const studyId = location.pathname.match(/^\/study\/([^/]+)/)?.[1]
  const studyName = studies.find((study) => study.id === studyId)?.name

  useEffect(() => {
    document.title = studyName ? `Biowatch - ${studyName}` : 'Biowatch'
  }, [studyName])

  return (
    <main className="flex h-svh min-w-0 flex-col bg-card overflow-hidden">
      {location.pathname === '/import' && (
        <header className="flex shrink-0 items-center gap-3 px-5 py-3 border-b border-border">
          <Link
            to="/"
            className="inline-flex shrink-0 items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft size={16} />
            Dashboard
          </Link>
          <ChevronRight size={14} className="shrink-0 text-muted-foreground" />
          <span className="truncate text-sm font-medium">Add project</span>
        </header>
      )}
      <div className="flex-1 min-h-0 min-w-0 overflow-hidden">
        <Routes>
          <Route
            path="/"
            element={<Dashboard studies={studies} isLoading={isLoading} error={error} />}
          />
          <Route path="/import" element={<Import studiesCount={studies.length} />} />
          <Route path="/study/:id/*" element={<Study />} />
          <Route path="/settings/*" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </main>
  )
}

function ThemedToaster() {
  const { resolved } = useTheme()
  return <Toaster position="top-right" richColors theme={resolved} />
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Tooltip.Provider delayDuration={200} skipDelayDuration={0} disableHoverableContent>
        <ThemedToaster />
        <HashRouter>
          <ErrorBoundary FallbackComponent={ErrorFallback}>
            <AppContent />
          </ErrorBoundary>
        </HashRouter>
      </Tooltip.Provider>
    </QueryClientProvider>
  )
}
