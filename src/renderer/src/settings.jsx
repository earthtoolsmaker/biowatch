import { useState } from 'react'
import { Navigate, Route, Routes, useNavigate } from 'react-router'
import { ErrorBoundary } from 'react-error-boundary'
import { useQuery } from '@tanstack/react-query'
import { BrainCircuit, Info, Loader2, Settings, Settings2 } from 'lucide-react'
import MlZoo from './models'
import { modelZoo } from '../../shared/mlmodels'
import { Sidebar, SidebarLink } from './ui/Sidebar'
import Diagnostics from './Diagnostics'
import SettingsInfo from './SettingsInfo'
import Appearance from './settings/Appearance'

function SettingsFooter({ className, onRevealAdvanced }) {
  const handleLogoClick = (e) => {
    if (e.shiftKey) {
      e.preventDefault()
      onRevealAdvanced()
    }
  }

  return (
    <div className={`flex justify-center py-8 ${className || ''}`}>
      <div className="flex flex-col items-center">
        {/* TODO: serve and display our own icon of ETM */}
        <img
          className="w-14 mb-4 transition-transform duration-700 ease-in-out hover:rotate-[360deg]"
          src="https://avatars.githubusercontent.com/u/165696201?s=200&v=4"
          onClick={handleLogoClick}
        />
        <span>
          Made with 💙 by{' '}
          <a
            href="https://www.earthtoolsmaker.org/tools/biowatch/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 hover:underline dark:text-blue-400"
          >
            EarthToolsMaker
          </a>
        </span>
      </div>
    </div>
  )
}

function ErrorFallback({ error, resetErrorBoundary }) {
  console.log('ErrorFallback', error.stack)

  const copyErrorToClipboard = () => {
    const errorDetails = `
      Error: ${error.message}
      Stack: ${error.stack}
      Time: ${new Date().toISOString()}
    `.trim()

    navigator.clipboard
      .writeText(errorDetails)

      .catch((err) => {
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
      </div>
    </div>
  )
}

export default function SettingsPage() {
  const navigate = useNavigate()
  const version = import.meta.env.VITE_APP_VERSION
  const platform = window.electron.process.platform

  // Track if Advanced tab should be visible (only for current session)
  const [showAdvanced, setShowAdvanced] = useState(false)

  const handleRevealAdvanced = () => {
    setShowAdvanced(true)
    navigate('/settings/advanced')
  }

  // Poll model download status to show a spinner in the AI Models navigation item
  const { data: modelDownloadStatus } = useQuery({
    queryKey: ['modelGlobalDownloadStatus'],
    queryFn: () => window.api.getGlobalModelDownloadStatus(),
    refetchInterval: 2000
  })
  const isModelDownloading = modelDownloadStatus?.isDownloading

  return (
    <div className="flex h-full min-w-0 overflow-hidden">
      <Sidebar>
        <nav
          aria-label="Settings navigation"
          className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1"
        >
          <SidebarLink
            to="/settings/ml_zoo"
            icon={BrainCircuit}
            indicator={
              isModelDownloading ? (
                <Loader2 size={16} className="animate-spin text-blue-600 dark:text-blue-400" />
              ) : null
            }
          >
            AI Models
          </SidebarLink>
          <SidebarLink to="/settings/general" icon={Settings}>
            General
          </SidebarLink>
          <SidebarLink to="/settings/info" icon={Info}>
            Info
          </SidebarLink>
          {showAdvanced && (
            <SidebarLink to="/settings/advanced" icon={Settings2}>
              Advanced
            </SidebarLink>
          )}
        </nav>
      </Sidebar>
      <div className="flex-1 min-w-0 overflow-y-auto h-full pb-4">
        <Routes>
          <Route
            path="general"
            element={
              <ErrorBoundary FallbackComponent={ErrorFallback} key={'general'}>
                <div className="min-h-full flex flex-col">
                  <Appearance />
                  <SettingsFooter className="mt-auto" onRevealAdvanced={handleRevealAdvanced} />
                </div>
              </ErrorBoundary>
            }
          />
          <Route
            path="ml_zoo"
            element={
              <ErrorBoundary FallbackComponent={ErrorFallback} key={'ml_zoo'}>
                <div className="min-h-full flex flex-col">
                  <MlZoo modelZoo={modelZoo} />
                </div>
              </ErrorBoundary>
            }
          />
          <Route
            path="info"
            element={
              <ErrorBoundary FallbackComponent={ErrorFallback} key={'info'}>
                <div className="min-h-full flex flex-col">
                  <SettingsInfo version={version} platform={platform} />
                  <SettingsFooter className="mt-auto" onRevealAdvanced={handleRevealAdvanced} />
                </div>
              </ErrorBoundary>
            }
          />
          {/* Advanced tab - visible after Shift+click on ETM logo */}
          <Route
            path="advanced"
            element={
              <ErrorBoundary FallbackComponent={ErrorFallback} key={'advanced'}>
                <div className="min-h-full flex flex-col">
                  <Diagnostics />
                  <SettingsFooter className="mt-auto" onRevealAdvanced={handleRevealAdvanced} />
                </div>
              </ErrorBoundary>
            }
          />
          {/* Default route */}
          <Route path="*" element={<Navigate to="/settings/ml_zoo" replace />} />
        </Routes>
      </div>
    </div>
  )
}
