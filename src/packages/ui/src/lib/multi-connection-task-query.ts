import type { MangoQuerySelector } from 'rxdb'

import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'

export interface MultiConnectionFilterItem {
  enabled: boolean
  statusIds: string[]
  priorityIds: string[]
  trackerIds: string[]
  roleIds: string[]
}

export interface BuildMultiConnectionTaskSelectorParams {
  connectionIds: readonly string[]
  filtersByConnection: Record<string, MultiConnectionFilterItem>
  onlyMyTasks: boolean
  memberIdsByConnection: Record<string, string | null | undefined>
  currentUserId?: string | null
  searchTerm?: string
}

export function buildMultiConnectionTaskSelector({
  connectionIds,
  filtersByConnection,
  onlyMyTasks,
  memberIdsByConnection,
  currentUserId,
  searchTerm,
}: BuildMultiConnectionTaskSelectorParams): MangoQuerySelector<SyncTaskRxDBDTO> | null {
  const andConditions: MangoQuerySelector<SyncTaskRxDBDTO>[] = [
    { _deleted: { $ne: true } },
  ]

  const trimmedSearch = searchTerm ? searchTerm.trim() : ''
  if (trimmedSearch.length > 0) {
    const literal = trimmedSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    andConditions.push({
      $or: [
        { title: { $regex: literal, $options: 'i' } },
        { sourceId: { $regex: literal, $options: 'i' } },
      ],
    })
  }

  const connectionBranches: MangoQuerySelector<SyncTaskRxDBDTO>[] = []

  for (const connectionId of connectionIds) {
    const filter = filtersByConnection[connectionId]
    if (filter && !filter.enabled) continue

    const branchConditions: MangoQuerySelector<SyncTaskRxDBDTO>[] = [
      { connectionInstanceId: connectionId },
    ]

    if (filter && filter.statusIds.length > 0) {
      branchConditions.push({
        'status.id': { $in: filter.statusIds },
      })
    }

    if (filter && filter.priorityIds.length > 0) {
      branchConditions.push({
        'priority.id': { $in: filter.priorityIds },
      })
    }

    if (filter && filter.trackerIds.length > 0) {
      branchConditions.push({
        'tracker.id': { $in: filter.trackerIds },
      })
    }

    if (filter && filter.roleIds.length > 0) {
      branchConditions.push({
        participants: {
          $elemMatch: { 'role.id': { $in: filter.roleIds } },
        },
      })
    }

    if (onlyMyTasks) {
      let memberId = memberIdsByConnection[connectionId]
      if (!memberId && currentUserId && currentUserId !== 'me') {
        memberId = currentUserId
      }

      if (!memberId) continue

      branchConditions.push({
        $or: [
          { participants: { $elemMatch: { id: memberId } } },
          { 'assignedTo.id': memberId },
        ],
      })
    }

    if (branchConditions.length === 1) {
      connectionBranches.push(branchConditions[0])
      continue
    }

    connectionBranches.push({ $and: branchConditions })
  }

  if (connectionBranches.length === 0) return null

  if (connectionBranches.length === 1) {
    andConditions.push(connectionBranches[0])
  }

  if (connectionBranches.length > 1) {
    andConditions.push({ $or: connectionBranches })
  }

  return { $and: andConditions }
}
