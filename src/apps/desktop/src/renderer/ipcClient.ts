import { IHostBridge } from '@rastrokit/application'

const ipcClient: IHostBridge = {
  localCommands: window.api.localCommands,
  diagnostics: window.api.diagnostics,
  localPersistence: window.api.localPersistence,
  localSync: window.api.localSync,
  localRuntime: window.api.localRuntime,
  workspaces: window.api.workspaces,
  tasks: window.api.tasks,
  timeEntries: window.api.timeEntries,
  metadata: window.api.metadata,
  vault: window.api.vault,
  headers: window.api.headers,
  system: window.api.system,
  updater: window.api.updater,
  addons: window.api.addons,
  licensing: window.api.licensing,
  core: window.api.core,
  events: window.api.events,
}

export { ipcClient }
