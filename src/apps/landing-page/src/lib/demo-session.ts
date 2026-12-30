import type { IHostBridge, WorkspaceViewModel } from '@rastrokit/application'
import { createBrowserLocalRuntime } from '@rastrokit/ui/local-runtime'

export function createDemoWorkspace(
  template: WorkspaceViewModel,
): WorkspaceViewModel {
  return { ...template, id: crypto.randomUUID() }
}

export function createDemoSession(
  template: WorkspaceViewModel,
  bridge: IHostBridge,
) {
  const workspace = createDemoWorkspace(template)
  const workspaceResult = () => ({
    isSuccess: true,
    statusCode: 200,
    data: workspace,
  })

  const baseBridge: IHostBridge = {
    ...bridge,
    workspaces: {
      ...bridge.workspaces,
      getById: async () => workspaceResult(),
      listAll: async () => ({
        isSuccess: true,
        statusCode: 200,
        data: [workspace],
        totalItems: 1,
        totalPages: 1,
        currentPage: 1,
      }),
      create: async () => workspaceResult(),
      updateIdentity: async () => workspaceResult(),
      linkDataSource: async () => workspaceResult(),
      unlinkDataSource: async () => workspaceResult(),
    },
  }

  const localRuntimeHandle = createBrowserLocalRuntime(
    baseBridge,
    { isDevelopment: false, useMemoryStorage: true },
    { committed: () => {} },
  )

  void localRuntimeHandle.start()

  const sessionBridge: IHostBridge = {
    ...baseBridge,
    localRuntime: {
      request: (command) => localRuntimeHandle.runtime.request(command),
    },
    localPersistence: {
      request: (command) => localRuntimeHandle.requestInternal(command),
    },
    localSync: {
      request: (request) => localRuntimeHandle.requestSync(request),
    },
  }

  return { workspace, bridge: sessionBridge }
}
