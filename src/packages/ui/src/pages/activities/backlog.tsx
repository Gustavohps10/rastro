'use client'

import { useQueryStates } from 'nuqs'
import { Suspense, useMemo } from 'react'

import { DataTableSkeleton } from '@/components/data-table/data-table-skeleton'
import { useWorkspaceConnectionsFilter } from '@/hooks/use-workspace-connections-filter'
import type { ConnectionScope } from '@/lib/connection-scope'
import { type AppDatabase, useSyncStore } from '@/stores/syncStore'

import { TasksTable } from './components/tasks-table'
import {
  getAllPriorities,
  getAllstatus,
  getEstimatedHoursRange,
  getTaskPriorityCounts,
  getTasks,
  getTaskStatusCounts,
} from './lib/queries'
import { tasksSearchParamsParsers } from './lib/validations'

interface ClientTasksTableWrapperProps {
  readonly db: AppDatabase
  readonly scope: ConnectionScope
}

function ClientTasksTableWrapper({ db, scope }: ClientTasksTableWrapperProps) {
  const [search] = useQueryStates(tasksSearchParamsParsers)

  const promises = useMemo(
    () =>
      Promise.all([
        getTasks(db, search, scope),
        getTaskStatusCounts(db, scope),
        getTaskPriorityCounts(db, scope),
        getEstimatedHoursRange(db, scope),
        getAllstatus(db, scope),
        getAllPriorities(db, scope),
      ]),
    [db, search, scope],
  )

  return <TasksTable promises={promises} />
}

export function Backlog() {
  const db = useSyncStore((state) => state.db)
  const { scope } = useWorkspaceConnectionsFilter()

  if (!db) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <p className="text-muted-foreground text-sm">Carregando dados...</p>
      </div>
    )
  }

  return (
    <div className="flex h-full w-full min-w-0 flex-col">
      <Suspense
        fallback={
          <DataTableSkeleton
            columnCount={7}
            filterCount={2}
            cellWidths={[
              '7rem',
              '24rem',
              '8rem',
              '7rem',
              '9rem',
              '5rem',
              '6rem',
            ]}
            shrinkZero
          />
        }
      >
        <ClientTasksTableWrapper db={db} scope={scope} />
      </Suspense>
    </div>
  )
}
