import type { ICoreBridgeAPI } from '@rastrokit/application'

import { IpcInvoker } from '@/main/adapters/IpcInvoker'

export const coreInvoker: ICoreBridgeAPI = {
  listTaskReferences: (req) => IpcInvoker.invoke('CORE_TASK_REFERENCES', req),
  getLocalMetadata: (req) => IpcInvoker.invoke('CORE_LOCAL_METADATA_GET', req),
  saveLocalMetadata: (req) =>
    IpcInvoker.invoke('CORE_LOCAL_METADATA_SAVE', req),
  listConnections: (req) => IpcInvoker.invoke('CORE_CONNECTIONS_LIST', req),
  listTasks: (req) => IpcInvoker.invoke('CORE_TASKS_LIST', req),
  getTask: (req) => IpcInvoker.invoke('CORE_TASK_GET', req),
  getMetadata: (req) => IpcInvoker.invoke('CORE_METADATA_GET', req),
  punchGetDay: (req) => IpcInvoker.invoke('CORE_PUNCH_GET_DAY', req),
  punchListDays: (req) => IpcInvoker.invoke('CORE_PUNCH_LIST_DAYS', req),
  punchRecordMark: (req) => IpcInvoker.invoke('CORE_PUNCH_RECORD_MARK', req),
  punchDeleteMark: (req) => IpcInvoker.invoke('CORE_PUNCH_DELETE_MARK', req),
  punchListProviders: () => IpcInvoker.invoke('CORE_PUNCH_LIST_PROVIDERS'),
  punchSyncRange: (req) => IpcInvoker.invoke('CORE_PUNCH_SYNC_RANGE', req),
  punchGetBalance: (req) => IpcInvoker.invoke('CORE_PUNCH_GET_BALANCE', req),
  punchTriggerRemote: (req) =>
    IpcInvoker.invoke('CORE_PUNCH_TRIGGER_REMOTE', req),
}
