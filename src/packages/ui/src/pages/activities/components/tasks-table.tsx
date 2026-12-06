'use client'

import { use, useCallback, useMemo, useState } from 'react'

import type { QueryKeys } from '@/@types/data-table'
import { DataTable } from '@/components/data-table/data-table'
import { DataTableSortList } from '@/components/data-table/data-table-sort-list'
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar'
import { useDataTable } from '@/hooks/use-data-table'
import { useProviderLogos } from '@/hooks/use-provider-logos'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'

import type {
  getAllPriorities,
  getAllstatus,
  getEstimatedHoursRange,
  getTaskPriorityCounts,
  getTasks,
  getTaskStatusCounts,
} from '../lib/queries'
import { TaskDetailDialog } from './task-detail-dialog'
import { getTasksTableColumns } from './tasks-table-columns'

interface TasksTableProps {
  readonly promises: Promise<
    [
      Awaited<ReturnType<typeof getTasks>>,
      Awaited<ReturnType<typeof getTaskStatusCounts>>,
      Awaited<ReturnType<typeof getTaskPriorityCounts>>,
      Awaited<ReturnType<typeof getEstimatedHoursRange>>,
      Awaited<ReturnType<typeof getAllstatus>>,
      Awaited<ReturnType<typeof getAllPriorities>>,
    ]
  >
  readonly queryKeys?: Partial<QueryKeys>
}

export function TasksTable({ promises, queryKeys }: TasksTableProps) {
  const [
    { data, pageCount },
    statusCounts,
    priorityCounts,
    estimatedHoursRange,
    allstatus,
    allPriorities,
  ] = use(promises)

  const providerLogoByDataSourceId = useProviderLogos()
  const [selectedTask, setSelectedTask] = useState<SyncTaskRxDBDTO | null>(null)

  const handleInspectTask = useCallback((task: SyncTaskRxDBDTO) => {
    setSelectedTask(task)
  }, [])

  const columns = useMemo(
    () =>
      getTasksTableColumns({
        statusCounts,
        priorityCounts,
        estimatedHoursRange,
        allstatus,
        allPriorities,
        providerLogoByDataSourceId,
        onInspectTask: handleInspectTask,
      }),
    [
      statusCounts,
      priorityCounts,
      estimatedHoursRange,
      allstatus,
      allPriorities,
      providerLogoByDataSourceId,
      handleInspectTask,
    ],
  )

  const { table } = useDataTable({
    data,
    columns,
    pageCount,
    initialState: {
      sorting: [{ id: 'createdAt', desc: true }],
      columnPinning: { right: ['actions'] },
    },
    queryKeys,
    getRowId: (originalRow) => originalRow.id,
    shallow: false,
    clearOnDefault: true,
  })

  return (
    <div className="flex w-full min-w-0 flex-col">
      <DataTable table={table}>
        <DataTableToolbar table={table}>
          <DataTableSortList table={table} align="end" />
        </DataTableToolbar>
      </DataTable>

      <TaskDetailDialog
        task={selectedTask}
        timeEntries={selectedTask?.timeEntries ?? []}
        providerLogoUrl={
          selectedTask
            ? providerLogoByDataSourceId.get(selectedTask.dataSourceId)
            : undefined
        }
        open={selectedTask !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTask(null)
        }}
      />
    </div>
  )
}
