import { MangoQuerySelector, MangoQuerySortPart } from 'rxdb'

import { ConnectionScope, isNoneScope } from '@/lib/connection-scope'
import {
  buildMultiConnectionTaskSelector,
  type MultiConnectionFilterItem,
} from '@/lib/multi-connection-task-query'
import { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import { AppDatabase } from '@/stores/syncStore'

type SortDescriptor = {
  id: keyof SyncTaskRxDBDTO
  desc: boolean
}

export interface GetTasksSchema {
  page: number
  perPage: number
  sort: SortDescriptor[]
  title?: string
  status: string[]
  priority: string[]
  createdAt: string[]
  estimatedHours: number[]
}

export interface BacklogMultiConnectionQueryOptions {
  scope?: ConnectionScope
  connectionIds: readonly string[]
  filtersByConnection: Record<string, MultiConnectionFilterItem>
  onlyMyTasks: boolean
  memberIdsByConnection: Record<string, string | null | undefined>
}

export async function getTasks(
  db: AppDatabase,
  input: GetTasksSchema,
  options: BacklogMultiConnectionQueryOptions,
) {
  if (options.scope && isNoneScope(options.scope)) {
    return { data: [], pageCount: 0, total: 0 }
  }

  const scopedConnectionIds =
    options.scope && options.scope.kind === 'subset'
      ? options.connectionIds.filter(
          (id) =>
            options.scope?.kind === 'subset' && options.scope.ids.includes(id),
        )
      : options.connectionIds

  if (scopedConnectionIds.length === 0) {
    return { data: [], pageCount: 0, total: 0 }
  }

  try {
    const baseSelector = buildMultiConnectionTaskSelector({
      connectionIds: scopedConnectionIds,
      filtersByConnection: options.filtersByConnection,
      onlyMyTasks: options.onlyMyTasks,
      memberIdsByConnection: options.memberIdsByConnection,
      searchTerm: input.title,
    })

    if (!baseSelector) {
      return { data: [], pageCount: 0, total: 0 }
    }

    const andConditions: MangoQuerySelector<SyncTaskRxDBDTO>[] = [baseSelector]

    if (input.createdAt?.length === 2) {
      andConditions.push({
        createdAt: {
          $gte: new Date(input.createdAt[0]).toISOString(),
          $lte: new Date(input.createdAt[1]).toISOString(),
        },
      })
    }

    const selector: MangoQuerySelector<SyncTaskRxDBDTO> =
      andConditions.length === 1 ? baseSelector : { $and: andConditions }

    const sort: MangoQuerySortPart<SyncTaskRxDBDTO>[] =
      input.sort.length > 0
        ? input.sort.map((item) => ({
            [item.id]: item.desc ? 'desc' : 'asc',
          }))
        : [{ createdAt: 'desc' }]

    const matchedDocs = await db.tasks
      .find({
        selector,
        sort,
      })
      .exec()

    const total = matchedDocs.length
    const offset = (input.page - 1) * input.perPage
    const pageDocs = matchedDocs.slice(offset, offset + input.perPage)
    const pageCount = Math.ceil(total / input.perPage)
    const data = pageDocs.map((doc) => doc.toJSON() as SyncTaskRxDBDTO)

    return { data, pageCount, total }
  } catch (err) {
    console.error('Error fetching tasks from RxDB:', err)
    return { data: [], pageCount: 0, total: 0 }
  }
}
