import { electronAPI } from '@electron-toolkit/preload'
import type { IHostBridge } from '@rastrokit/application'
import { isWorkspaceScoped } from '@rastrokit/shared/helpers'
import { contextBridge, ipcRenderer } from 'electron'

import {
  addonsInvoker,
  coreInvoker,
  credentialsVaultInvoker,
  diagnosticsInvoker,
  headersInvoker,
  licensingInvoker,
  metadataInvoker,
  systemInvoker,
  tasksInvoker,
  timeEntriesInvoker,
  updaterInvoker,
  workspacesInvoker,
} from '@/main/invokers'

const api: IHostBridge = {
  localCommands: {
    available: true,
    run: (input) => ipcRenderer.invoke('LOCAL_COMMAND_RUN', input),
    cancel: (runId) => ipcRenderer.invoke('LOCAL_COMMAND_CANCEL', runId),
  },
  diagnostics: diagnosticsInvoker,
  localPersistence: {
    request: (input) => ipcRenderer.invoke('local-runtime:persistence', input),
  },
  localSync: {
    request: (input) => ipcRenderer.invoke('local-runtime:sync', input),
  },
  localRuntime: {
    request: (input) => ipcRenderer.invoke('local-runtime:request', input),
  },
  workspaces: workspacesInvoker,
  tasks: tasksInvoker,
  timeEntries: timeEntriesInvoker,
  metadata: metadataInvoker,
  vault: credentialsVaultInvoker,
  headers: headersInvoker,
  system: systemInvoker,
  updater: updaterInvoker,
  addons: addonsInvoker,
  licensing: licensingInvoker,
  core: coreInvoker,

  events: {
    on: <T = void>(channel: string, handler: (data: T) => void) => {
      const unsubscribe = electronAPI.ipcRenderer.on(
        channel,
        (event, data: T) => {
          if (event) {
            handler(data)
            return
          }
          handler(data)
        },
      )

      return unsubscribe
    },
    emit: <T = void>(channel: string, data?: T) => {
      let workspaceId: string | undefined
      if (typeof window !== 'undefined') {
        const match = window.location.hash.match(/#\/workspaces\/([^\/]+)/)
        if (match) workspaceId = match[1]
      }
      if (isWorkspaceScoped(data)) workspaceId = data.workspaceId
      ipcRenderer.send('events:broadcast', { channel, data, workspaceId })
    },
  },
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error('Error while exposing API:', error)
  }
}
if (!process.contextIsolated) {
  window.electron = electronAPI
  window.api = api
}
