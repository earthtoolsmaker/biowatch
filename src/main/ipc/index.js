/**
 * IPC handlers registration hub
 *
 * Centralizes registration of all IPC handlers for the main process.
 */

import { app, ipcMain } from 'electron'
import log from '../services/logger.js'

import { registerSpeciesIPCHandlers } from './species.js'
import { registerDeploymentsIPCHandlers } from './deployments.js'
import { registerDeploymentsCsvIPCHandlers } from './deploymentsCsv.js'
import { registerMediaIPCHandlers } from './media.js'
import { registerObservationsIPCHandlers } from './observations.js'
import { registerActivityIPCHandlers } from './activity.js'
import { registerStudyIPCHandlers } from './study.js'
import { registerImportIPCHandlers } from './import.js'
import { registerFilesIPCHandlers } from './files.js'
import { registerDialogIPCHandlers } from './dialog.js'
import { registerShellIPCHandlers } from './shell.js'
import { registerMLIPCHandlers } from './ml.js'
import { registerSequencesIPCHandlers } from './sequences.js'
import { registerDiagnosticsIPCHandlers } from './diagnostics.js'
import { registerQueueIPCHandlers } from './queue.js'
import { registerInfoIPCHandlers } from './info.js'
import { registerOverviewIPCHandlers } from './overview.js'
import { registerThemeIPCHandlers } from './theme.js'
import { registerViewsIPCHandlers } from './views.js'

/**
 * Register all IPC handlers
 */
export function registerAllIPCHandlers() {
  // IPC test
  ipcMain.on('ipc:ping', () => log.info('pong'))

  // Register all domain-specific handlers
  registerSpeciesIPCHandlers()
  registerDeploymentsIPCHandlers()
  registerDeploymentsCsvIPCHandlers()
  registerMediaIPCHandlers()
  registerObservationsIPCHandlers()
  registerActivityIPCHandlers()
  registerStudyIPCHandlers()
  registerImportIPCHandlers()
  registerFilesIPCHandlers()
  registerDialogIPCHandlers()
  registerShellIPCHandlers()
  registerMLIPCHandlers()
  registerSequencesIPCHandlers()
  registerDiagnosticsIPCHandlers()
  registerQueueIPCHandlers()
  registerInfoIPCHandlers()
  registerOverviewIPCHandlers()
  registerThemeIPCHandlers()
  registerViewsIPCHandlers({ ipcMain, userDataPath: app.getPath('userData') })

  log.info('All IPC handlers registered')
}

// Re-export individual registration functions for selective use
export {
  registerSpeciesIPCHandlers,
  registerDeploymentsIPCHandlers,
  registerDeploymentsCsvIPCHandlers,
  registerMediaIPCHandlers,
  registerObservationsIPCHandlers,
  registerActivityIPCHandlers,
  registerStudyIPCHandlers,
  registerImportIPCHandlers,
  registerFilesIPCHandlers,
  registerDialogIPCHandlers,
  registerShellIPCHandlers,
  registerMLIPCHandlers,
  registerSequencesIPCHandlers,
  registerDiagnosticsIPCHandlers,
  registerQueueIPCHandlers,
  registerInfoIPCHandlers,
  registerOverviewIPCHandlers,
  registerThemeIPCHandlers,
  registerViewsIPCHandlers
}
