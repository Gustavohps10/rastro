'use client'

import { SlidersHorizontal } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'

import type { QueryKeys } from '@/@types/data-table'
import { DataTable } from '@/components/data-table/data-table'
import { DataTableSortList } from '@/components/data-table/data-table-sort-list'
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar'
import { TaskLookupFiltersSidebar } from '@/components/task-lookup/task-lookup-filters-sidebar'
import type {
  ConnectionFilterState,
  ConnectionMetadataById,
  TaskLookupConnectionOption,
} from '@/components/task-lookup/task-lookup-types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useDataTable } from '@/hooks/use-data-table'
import { useProviderLogos } from '@/hooks/use-provider-logos'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'

import { TaskDetailDialog } from './task-detail-dialog'
import { getTasksTableColumns } from './tasks-table-columns'

interface TasksTableProps {
  readonly data: SyncTaskRxDBDTO[]
  readonly pageCount: number
  readonly connections: readonly TaskLookupConnectionOption[]
  readonly metadataByConnection: ConnectionMetadataById
  readonly filtersByConnection: Record<string, ConnectionFilterState>
  readonly onlyMyTasks: boolean
  readonly activeFilterCount: number
  readonly onOnlyMyTasksChange: (value: boolean) => void
  readonly onUpdateConnectionFilter: (
    connectionId: string,
    updater: (prev: ConnectionFilterState) => ConnectionFilterState,
  ) => void
  readonly onResetAllFilters: () => void
  readonly queryKeys?: Partial<QueryKeys>
}

export function TasksTable({
  data,
  pageCount,
  connections,
  metadataByConnection,
  filtersByConnection,
  onlyMyTasks,
  activeFilterCount,
  onOnlyMyTasksChange,
  onUpdateConnectionFilter,
  onResetAllFilters,
  queryKeys,
}: TasksTableProps) {
  const providerLogoByDataSourceId = useProviderLogos()
  const [selectedTask, setSelectedTask] = useState<SyncTaskRxDBDTO | null>(null)
  const [filtersSidebarOpen, setFiltersSidebarOpen] = useState(false)

  const handleInspectTask = useCallback((task: SyncTaskRxDBDTO) => {
    setSelectedTask(task)
  }, [])

  const columns = useMemo(
    () =>
      getTasksTableColumns({
        providerLogoByDataSourceId,
        onInspectTask: handleInspectTask,
      }),
    [providerLogoByDataSourceId, handleInspectTask],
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
    <div className="flex w-full min-w-0 flex-1 items-stretch gap-3">
      <div className="flex min-w-0 flex-1 flex-col">
        <DataTable table={table}>
          <DataTableToolbar table={table}>
            <DataTableSortList table={table} align="end" />

            <Button
              type="button"
              variant={filtersSidebarOpen ? 'secondary' : 'outline'}
              size="sm"
              data-testid="backlog-filters-toggle-btn"
              onClick={() => setFiltersSidebarOpen((prev) => !prev)}
              className="h-8 gap-1.5 px-2.5 text-xs font-medium"
            >
              <SlidersHorizontal className="size-3.5" />
              <span>Filtros</span>
              {activeFilterCount > 0 && (
                <Badge
                  variant="secondary"
                  data-testid="backlog-filters-badge"
                  className="bg-primary text-primary-foreground h-4.5 min-w-4.5 rounded-full px-1 font-mono text-[10px] font-bold tabular-nums"
                >
                  {activeFilterCount}
                </Badge>
              )}
            </Button>
          </DataTableToolbar>
        </DataTable>
      </div>

      {/* Docked Right Filter Sidebar (beside Backlog table, never overlaying) */}
      <TaskLookupFiltersSidebar
        open={filtersSidebarOpen}
        showSort={false}
        connections={connections}
        metadataByConnection={metadataByConnection}
        filtersByConnection={filtersByConnection}
        onlyMyTasks={onlyMyTasks}
        activeFilterCount={activeFilterCount}
        onOnlyMyTasksChange={onOnlyMyTasksChange}
        onUpdateConnectionFilter={onUpdateConnectionFilter}
        onResetAll={onResetAllFilters}
        className={
          filtersSidebarOpen
            ? 'border-border/50 bg-card/60 rounded-lg border'
            : undefined
        }
      />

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
