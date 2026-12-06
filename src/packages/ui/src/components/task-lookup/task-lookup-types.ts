import type { MetadataDTO } from '@rastrokit/application'

import type { TaskConnectionOption } from '@/components/task-connection-select'
import type { SyncMetadataItem } from '@/local-db/schemas/metadata-sync-schema'

export type TaskLookupSortOrder = 'desc' | 'asc'

export interface TaskLookupConnectionOption extends TaskConnectionOption {
  dataSourceId?: string
}

export interface ConnectionFilterState {
  enabled: boolean
  statusIds: string[]
  priorityIds: string[]
  trackerIds: string[]
  roleIds: string[]
}

export interface ConnectionMetadataBundle {
  statuses: SyncMetadataItem[]
  priorities: SyncMetadataItem[]
  trackers: SyncMetadataItem[]
  roles: SyncMetadataItem[]
}

export type ConnectionMetadataById = ReadonlyMap<
  string,
  ConnectionMetadataBundle
>

export function createDefaultConnectionFilter(): ConnectionFilterState {
  return {
    enabled: true,
    statusIds: [],
    priorityIds: [],
    trackerIds: [],
    roleIds: [],
  }
}

export function getConnectionFilterState(
  filtersByConnection: Record<string, ConnectionFilterState>,
  connectionId: string,
): ConnectionFilterState {
  const existing = filtersByConnection[connectionId]
  if (existing) return existing
  return createDefaultConnectionFilter()
}

export function countActiveTaskLookupFilters({
  connections,
  filtersByConnection,
  onlyMyTasks,
}: {
  connections: readonly TaskLookupConnectionOption[]
  filtersByConnection: Record<string, ConnectionFilterState>
  onlyMyTasks: boolean
}): number {
  let count = 0
  if (onlyMyTasks) count += 1

  for (const connection of connections) {
    const filter = getConnectionFilterState(filtersByConnection, connection.id)

    if (!filter.enabled) {
      count += 1
      continue
    }

    count += filter.statusIds.length
    count += filter.priorityIds.length
    count += filter.trackerIds.length
    count += filter.roleIds.length
  }

  return count
}

function toSyncMetadataItems(
  items:
    | ReadonlyArray<{
        id: string
        name: string
        icon?: string
        colors?: {
          badge?: string
          background?: string
          text?: string
          border?: string
        }
      }>
    | undefined,
): SyncMetadataItem[] {
  if (!items || items.length === 0) return []

  const seen = new Set<string>()
  const result: SyncMetadataItem[] = []

  for (const item of items) {
    if (!item.id || seen.has(item.id)) continue
    seen.add(item.id)
    result.push({
      id: item.id,
      name: item.name,
      icon: item.icon ? item.icon : '',
      colors: {
        badge: item.colors?.badge ? item.colors.badge : '',
        background: item.colors?.background ? item.colors.background : '',
        text: item.colors?.text ? item.colors.text : '',
        border: item.colors?.border,
      },
    })
  }

  return result
}

export function buildConnectionMetadataBundle(
  doc: MetadataDTO | undefined,
): ConnectionMetadataBundle {
  if (!doc) {
    return {
      statuses: [],
      priorities: [],
      trackers: [],
      roles: [],
    }
  }

  return {
    statuses: toSyncMetadataItems(doc.taskStatuses),
    priorities: toSyncMetadataItems(doc.taskPriorities),
    trackers: toSyncMetadataItems(doc.trackStatuses),
    roles: toSyncMetadataItems(doc.participantRoles),
  }
}
