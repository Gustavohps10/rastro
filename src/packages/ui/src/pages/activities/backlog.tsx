'use client'

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useQueryStates } from 'nuqs'
import { useCallback, useMemo, useState } from 'react'

import { DataTableSkeleton } from '@/components/data-table/data-table-skeleton'
import { getTaskConnectionOption } from '@/components/task-connection-select'
import {
  buildConnectionMetadataBundle,
  type ConnectionFilterState,
  type ConnectionMetadataBundle,
  countActiveTaskLookupFilters,
  getConnectionFilterState,
  type TaskLookupConnectionOption,
} from '@/components/task-lookup/task-lookup-types'
import { useDataSourceConnections } from '@/contexts/DataSourceConnectionsContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useWorkspaceConnectionsFilter } from '@/hooks/use-workspace-connections-filter'
import {
  type ConnectionScope,
  connectionScopeKey,
} from '@/lib/connection-scope'
import {
  type AppDatabase,
  useConnectionsWithSync,
  useSyncStore,
} from '@/stores/syncStore'

import { TasksTable } from './components/tasks-table'
import { getTasks } from './lib/queries'
import { tasksSearchParamsParsers } from './lib/validations'

interface ClientTasksTableWrapperProps {
  readonly db: AppDatabase
  readonly scope: ConnectionScope
}

function ClientTasksTableWrapper({ db, scope }: ClientTasksTableWrapperProps) {
  const [search, setSearch] = useQueryStates(tasksSearchParamsParsers)
  const { workspace } = useWorkspace()
  const syncConnections = useConnectionsWithSync()
  const { dataSourceConnections: dsConnections } = useDataSourceConnections()

  const [onlyMyTasks, setOnlyMyTasks] = useState(false)
  const [filtersByConnection, setFiltersByConnection] = useState<
    Record<string, ConnectionFilterState>
  >({})

  const availableConnections = useMemo<TaskLookupConnectionOption[]>(() => {
    return dsConnections.map((connection) => ({
      ...getTaskConnectionOption({
        id: connection.connectionId,
        addon: connection.addon,
        identityName: connection.identity?.displayName,
        memberName: connection.member?.name,
      }),
      dataSourceId: connection.dataSourceId,
    }))
  }, [dsConnections])

  const memberIdsByConnection = useMemo(() => {
    const map: Record<string, string | null | undefined> = {}

    syncConnections.forEach((conn) => {
      if (conn.member?.id) {
        map[conn.connectionId] = String(conn.member.id)
      }
    })

    workspace?.connections?.forEach((conn) => {
      if (conn.member?.id && !map[conn.id]) {
        map[conn.id] = String(conn.member.id)
      }
    })

    dsConnections.forEach((conn) => {
      if (conn.member?.id && !map[conn.connectionId]) {
        map[conn.connectionId] = String(conn.member.id)
      }
    })

    return map
  }, [syncConnections, workspace?.connections, dsConnections])

  const connectionIds = useMemo(
    () => availableConnections.map((connection) => connection.id),
    [availableConnections],
  )

  const connectionIdsKey = useMemo(
    () => connectionIds.join(':'),
    [connectionIds],
  )

  const { data: metadataByConnection } = useQuery<
    Map<string, ConnectionMetadataBundle>
  >({
    queryKey: ['backlog-metadata-by-connection', db.name, connectionIdsKey],
    queryFn: async () => {
      const resultMap = new Map<string, ConnectionMetadataBundle>()
      if (db.closed || connectionIds.length === 0) return resultMap

      const documents = await db.metadata
        .find({
          selector: { connectionInstanceId: { $in: connectionIds } },
          limit: connectionIds.length,
        })
        .exec()

      for (const document of documents) {
        const json = document.toMutableJSON()
        resultMap.set(
          json.connectionInstanceId,
          buildConnectionMetadataBundle(json),
        )
      }

      return resultMap
    },
  })

  const safeMetadata = useMemo(
    () => metadataByConnection ?? new Map<string, ConnectionMetadataBundle>(),
    [metadataByConnection],
  )

  const filtersSignature = useMemo(() => {
    return availableConnections
      .map((connection) => {
        const f = getConnectionFilterState(filtersByConnection, connection.id)
        return [
          connection.id,
          f.enabled ? '1' : '0',
          f.statusIds.join(','),
          f.priorityIds.join(','),
          f.trackerIds.join(','),
          f.roleIds.join(','),
        ].join('|')
      })
      .join(';')
  }, [availableConnections, filtersByConnection])

  const activeFilterCount = useMemo(
    () =>
      countActiveTaskLookupFilters({
        connections: availableConnections,
        filtersByConnection,
        onlyMyTasks,
      }),
    [availableConnections, filtersByConnection, onlyMyTasks],
  )

  const handleUpdateConnectionFilter = useCallback(
    (
      connectionId: string,
      updater: (prev: ConnectionFilterState) => ConnectionFilterState,
    ) => {
      setFiltersByConnection((prev) => {
        const current = getConnectionFilterState(prev, connectionId)
        return {
          ...prev,
          [connectionId]: updater(current),
        }
      })
      void setSearch({ page: 1 })
    },
    [setSearch],
  )

  const handleOnlyMyTasksChange = useCallback(
    (value: boolean) => {
      setOnlyMyTasks(value)
      void setSearch({ page: 1 })
    },
    [setSearch],
  )

  const handleResetAllFilters = useCallback(() => {
    setOnlyMyTasks(false)
    setFiltersByConnection({})
    void setSearch({ page: 1 })
  }, [setSearch])

  const { data: tasksResult, isLoading } = useQuery({
    queryKey: [
      'backlog-tasks',
      db.name,
      connectionScopeKey(scope),
      connectionIdsKey,
      onlyMyTasks,
      filtersSignature,
      search.page,
      search.perPage,
      search.title,
      search.createdAt.join(','),
      JSON.stringify(search.sort),
    ],
    queryFn: () =>
      getTasks(db, search, {
        scope,
        connectionIds,
        filtersByConnection,
        onlyMyTasks,
        memberIdsByConnection,
      }),
    placeholderData: keepPreviousData,
  })

  if (isLoading && !tasksResult) {
    return (
      <DataTableSkeleton
        columnCount={7}
        filterCount={2}
        cellWidths={['7rem', '24rem', '8rem', '7rem', '9rem', '5rem', '6rem']}
        shrinkZero
      />
    )
  }

  return (
    <TasksTable
      data={tasksResult?.data ?? []}
      pageCount={tasksResult?.pageCount ?? 0}
      connections={availableConnections}
      metadataByConnection={safeMetadata}
      filtersByConnection={filtersByConnection}
      onlyMyTasks={onlyMyTasks}
      activeFilterCount={activeFilterCount}
      onOnlyMyTasksChange={handleOnlyMyTasksChange}
      onUpdateConnectionFilter={handleUpdateConnectionFilter}
      onResetAllFilters={handleResetAllFilters}
    />
  )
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
      <ClientTasksTableWrapper db={db} scope={scope} />
    </div>
  )
}
