'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'
import type { MetadataDTO } from '@rastrokit/application'
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  AlertCircle,
  Loader2,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MangoQuerySelector } from 'rxdb'

import type { TaskConnectionOption } from '@/components/task-connection-select'
import { getTaskConnectionOption } from '@/components/task-connection-select'
import { TaskLookupFiltersSidebar } from '@/components/task-lookup/task-lookup-filters-sidebar'
import { TaskLookupRow } from '@/components/task-lookup/task-lookup-row'
import {
  buildConnectionMetadataBundle,
  type ConnectionFilterState,
  type ConnectionMetadataBundle,
  countActiveTaskLookupFilters,
  createDefaultConnectionFilter,
  getConnectionFilterState,
  type TaskLookupConnectionOption,
  type TaskLookupSortOrder,
} from '@/components/task-lookup/task-lookup-types'
import { TaskSearchStatus } from '@/components/task-search-status'
import {
  Dialog,
  DialogClose,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useDataSourceConnections } from '@/contexts/DataSourceConnectionsContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useHostBridge } from '@/hooks'
import { useRemoteTaskSearch } from '@/hooks/use-remote-task-search'
import { mapCoreTaskToRxDB } from '@/lib/tasks-enrichment'
import { cn } from '@/lib/utils'
import { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import { useConnectionsWithSync, useSyncStore } from '@/stores/syncStore'

interface TaskLookupModalProps {
  connections?: readonly TaskConnectionOption[]
  workspaceId?: string
  initialSearch?: string
  initialConnectionId?: string
  onSelectReference?: (taskId: string, connectionInstanceId: string) => void
  trigger?: React.ReactNode
  onSelect: (task: SyncTaskRxDBDTO) => void
  open?: boolean
  onOpenChange?: (open: boolean) => void
  currentUserId?: string | null
  memberIdsByConnection?: Record<string, string | null | undefined>
}

interface TaskLookupPage {
  tasks: SyncTaskRxDBDTO[]
  errors: string[]
}

function emptyLookupPage(): TaskLookupPage {
  return { tasks: [], errors: [] }
}

const PAGE_SIZE = 50
const ESTIMATED_ROW_HEIGHT = 76

function matchesConnectionFilterInMemory(
  task: SyncTaskRxDBDTO,
  filter: ConnectionFilterState,
): boolean {
  if (
    filter.statusIds.length > 0 &&
    !filter.statusIds.includes(task.status.id)
  ) {
    return false
  }

  if (
    filter.priorityIds.length > 0 &&
    (!task.priority?.id || !filter.priorityIds.includes(task.priority.id))
  ) {
    return false
  }

  if (
    filter.trackerIds.length > 0 &&
    (!task.tracker?.id || !filter.trackerIds.includes(task.tracker.id))
  ) {
    return false
  }

  if (filter.roleIds.length > 0) {
    const hasRole = task.participants?.some((participant) =>
      filter.roleIds.includes(participant.role.id),
    )
    if (!hasRole) return false
  }

  return true
}

export function TaskLookup({
  trigger,
  connections: explicitConnections,
  workspaceId: explicitWorkspaceId,
  initialSearch,
  initialConnectionId,
  onSelectReference,
  onSelect,
  open,
  onOpenChange,
  currentUserId = 'me',
  memberIdsByConnection: propMemberIdsByConnection,
}: TaskLookupModalProps) {
  const db = useSyncStore((s) => s.db)
  const syncConnections = useConnectionsWithSync()
  const { workspace } = useWorkspace()
  const hostBridge = useHostBridge()

  let targetWorkspaceId = ''
  if (workspace) targetWorkspaceId = workspace.id
  if (explicitWorkspaceId !== undefined) targetWorkspaceId = explicitWorkspaceId

  const isCurrentWorkspace =
    workspace !== null &&
    workspace !== undefined &&
    workspace.id === targetWorkspaceId

  const { dataSourceConnections: dsConnections } = useDataSourceConnections()

  const memberIdsByConnection = useMemo(() => {
    if (propMemberIdsByConnection) return propMemberIdsByConnection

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
  }, [
    propMemberIdsByConnection,
    syncConnections,
    workspace?.connections,
    dsConnections,
  ])

  const availableConnections = useMemo<TaskLookupConnectionOption[]>(() => {
    if (explicitConnections !== undefined) {
      return [...explicitConnections]
    }

    return dsConnections.map((connection) => ({
      ...getTaskConnectionOption({
        id: connection.connectionId,
        addon: connection.addon,
        identityName: connection.identity?.displayName,
        memberName: connection.member?.name,
      }),
      dataSourceId: connection.dataSourceId,
    }))
  }, [dsConnections, explicitConnections])

  const connectionById = useMemo(() => {
    const map = new Map<string, TaskLookupConnectionOption>()
    for (const connection of availableConnections) {
      map.set(connection.id, connection)
    }

    return map
  }, [availableConnections])

  const [searchTerm, setSearchTerm] = useState('')
  const debouncedSearch = searchTerm.trim()

  const [filtersSidebarOpen, setFiltersSidebarOpen] = useState(false)
  const [onlyMyTasks, setOnlyMyTasks] = useState(false)
  const [sortOrder, setSortOrder] = useState<TaskLookupSortOrder>('desc')
  const [filtersByConnection, setFiltersByConnection] = useState<
    Record<string, ConnectionFilterState>
  >({})

  const [selectedKey, setSelectedKey] = useState<string | undefined>()
  const [internalOpen, setInternalOpen] = useState(false)
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(
    null,
  )

  const isModalOpen = open ?? internalOpen
  const setIsModalOpen = onOpenChange ?? setInternalOpen

  const availableConnectionIdsKey = useMemo(
    () => availableConnections.map((connection) => connection.id).join(':'),
    [availableConnections],
  )

  const { data: metadataByConnection } = useQuery<
    Map<string, ConnectionMetadataBundle>
  >({
    queryKey: [
      'sync-metadata-by-connection',
      targetWorkspaceId,
      availableConnectionIdsKey,
    ],
    queryFn: async () => {
      const ids = availableConnections.map((connection) => connection.id)
      const resultMap = new Map<string, ConnectionMetadataBundle>()
      if (ids.length === 0) return resultMap

      if (isCurrentWorkspace && db) {
        const documents = await db.metadata
          .find({
            selector: { connectionInstanceId: { $in: ids } },
            limit: ids.length,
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
      }

      for (const connectionInstanceId of ids) {
        let doc: MetadataDTO | undefined

        if (!connectionInstanceId) {
          const response = await hostBridge.core.getLocalMetadata({
            body: { workspaceId: targetWorkspaceId },
          })
          if (response.isSuccess && response.data) {
            doc = response.data.values
          }
        }

        if (connectionInstanceId) {
          const response = await hostBridge.core.getMetadata({
            body: { workspaceId: targetWorkspaceId, connectionInstanceId },
          })
          if (response.isSuccess && response.data) {
            doc = response.data.values
          }
        }

        resultMap.set(connectionInstanceId, buildConnectionMetadataBundle(doc))
      }

      return resultMap
    },
    enabled: isModalOpen && targetWorkspaceId.length > 0,
  })

  const safeMetadataByConnection = useMemo(
    () => metadataByConnection ?? new Map<string, ConnectionMetadataBundle>(),
    [metadataByConnection],
  )

  const enabledConnections = useMemo(
    () =>
      availableConnections.filter(
        (connection) =>
          getConnectionFilterState(filtersByConnection, connection.id).enabled,
      ),
    [availableConnections, filtersByConnection],
  )

  const singleEnabledConnection = useMemo(() => {
    if (enabledConnections.length !== 1) return undefined
    return enabledConnections[0]
  }, [enabledConnections])

  const filtersQuerySignature = useMemo(() => {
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
    },
    [],
  )

  const handleResetAllFilters = useCallback(() => {
    setOnlyMyTasks(false)
    setSortOrder('desc')
    setFiltersByConnection({})
  }, [])

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } =
    useInfiniteQuery({
      queryKey: [
        'task-lookup',
        targetWorkspaceId,
        db?.name,
        debouncedSearch,
        onlyMyTasks,
        sortOrder,
        filtersQuerySignature,
      ],
      initialPageParam: 0,
      queryFn: async ({ pageParam = 0 }): Promise<TaskLookupPage> => {
        if (enabledConnections.length === 0) return emptyLookupPage()

        if (!isCurrentWorkspace) {
          const pages = await Promise.all(
            enabledConnections
              .filter((connection) => connection.id.length > 0)
              .map(async (connection): Promise<TaskLookupPage> => {
                const filter = getConnectionFilterState(
                  filtersByConnection,
                  connection.id,
                )
                const memberId = memberIdsByConnection[connection.id]
                if (onlyMyTasks && !memberId) return emptyLookupPage()

                const response = await hostBridge.core.listTasks({
                  body: {
                    workspaceId: targetWorkspaceId,
                    connectionInstanceId: connection.id,
                    limit: PAGE_SIZE,
                    offset: pageParam * PAGE_SIZE,
                    search: debouncedSearch,
                    sortByUpdatedAt: sortOrder,
                    statusId:
                      filter.statusIds.length === 1
                        ? filter.statusIds[0]
                        : undefined,
                    priorityId:
                      filter.priorityIds.length === 1
                        ? filter.priorityIds[0]
                        : undefined,
                    assignedMemberId:
                      onlyMyTasks && memberId ? memberId : undefined,
                  },
                })

                if (!response.isSuccess || !response.data) {
                  const failed = emptyLookupPage()
                  if (response.error) failed.errors.push(response.error)
                  return failed
                }

                const mappedTasks = response.data.tasks
                  .map(mapCoreTaskToRxDB)
                  .filter((task) =>
                    matchesConnectionFilterInMemory(task, filter),
                  )

                return {
                  tasks: mappedTasks,
                  errors: [],
                }
              }),
          )

          const tasks = pages
            .flatMap((page) => page.tasks)
            .sort((left, right) => {
              const comparison = left.updatedAt.localeCompare(right.updatedAt)
              if (sortOrder === 'asc') return comparison
              return -comparison
            })

          return { tasks, errors: pages.flatMap((page) => page.errors) }
        }

        if (!db) return emptyLookupPage()

        const andConditions: MangoQuerySelector<SyncTaskRxDBDTO>[] = [
          { _deleted: { $ne: true } },
        ]

        if (debouncedSearch) {
          const literal = debouncedSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          andConditions.push({
            $or: [
              { title: { $regex: literal, $options: 'i' } },
              { sourceId: { $regex: literal, $options: 'i' } },
            ],
          })
        }

        const connectionBranches: MangoQuerySelector<SyncTaskRxDBDTO>[] = []

        for (const connection of enabledConnections) {
          const filter = getConnectionFilterState(
            filtersByConnection,
            connection.id,
          )
          const branchConditions: MangoQuerySelector<SyncTaskRxDBDTO>[] = [
            { connectionInstanceId: connection.id },
          ]

          if (filter.statusIds.length > 0) {
            branchConditions.push({
              'status.id': { $in: filter.statusIds },
            })
          }

          if (filter.priorityIds.length > 0) {
            branchConditions.push({
              'priority.id': { $in: filter.priorityIds },
            })
          }

          if (filter.trackerIds.length > 0) {
            branchConditions.push({
              'tracker.id': { $in: filter.trackerIds },
            })
          }

          if (filter.roleIds.length > 0) {
            branchConditions.push({
              participants: {
                $elemMatch: { 'role.id': { $in: filter.roleIds } },
              },
            })
          }

          if (onlyMyTasks) {
            let memberId = memberIdsByConnection[connection.id]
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

        if (connectionBranches.length === 0) return emptyLookupPage()

        if (connectionBranches.length === 1) {
          andConditions.push(connectionBranches[0])
        }

        if (connectionBranches.length > 1) {
          andConditions.push({ $or: connectionBranches })
        }

        const selector: MangoQuerySelector<SyncTaskRxDBDTO> = {
          $and: andConditions,
        }

        const docs = await db.tasks
          .find({
            selector,
            limit: PAGE_SIZE,
            skip: pageParam * PAGE_SIZE,
            sort: [{ updatedAt: sortOrder }],
          })
          .exec()

        return {
          tasks: docs.map((document) => document.toMutableJSON()),
          errors: [],
        }
      },
      getNextPageParam: (lastPage, allPages) => {
        return lastPage.tasks.length >= PAGE_SIZE ? allPages.length : undefined
      },
      enabled: isModalOpen && targetWorkspaceId.length > 0,
    })

  const allTasks = useMemo(() => {
    if (!data) return []
    return data.pages.flatMap((page) => page.tasks)
  }, [data])

  const readFailures = useMemo(() => {
    if (!data) return []
    return data.pages.flatMap((page) => page.errors)
  }, [data])

  const remoteOrigins = useMemo(
    () => enabledConnections.filter((connection) => connection.id.length > 0),
    [enabledConnections],
  )

  const remoteSearch = useRemoteTaskSearch(
    targetWorkspaceId,
    remoteOrigins,
    searchTerm,
    isModalOpen,
  )

  const isSearchingRemote = remoteSearch.states.some(
    (state) => state.phase === 'searching' || state.phase === 'waiting',
  )

  const remoteRevision = remoteSearch.queries
    .map((query) => query.dataUpdatedAt)
    .join(':')

  const queryClient = useQueryClient()

  const wasModalOpenRef = useRef(false)
  const closedBySelectionRef = useRef(false)

  useEffect(() => {
    if (!isModalOpen) {
      wasModalOpenRef.current = false
      return
    }

    if (wasModalOpenRef.current) return
    wasModalOpenRef.current = true
    closedBySelectionRef.current = false

    let text = ''
    if (initialSearch !== undefined) text = initialSearch
    setSearchTerm(text)

    if (initialConnectionId !== undefined) {
      const initialMap: Record<string, ConnectionFilterState> = {}
      for (const connection of availableConnections) {
        initialMap[connection.id] = {
          ...createDefaultConnectionFilter(),
          enabled: connection.id === initialConnectionId,
        }
      }

      setFiltersByConnection(initialMap)
    }
  }, [isModalOpen, initialSearch, initialConnectionId, availableConnections])

  useEffect(() => {
    if (!remoteRevision) return
    void queryClient.invalidateQueries({ queryKey: ['task-lookup'] })
  }, [remoteRevision, queryClient])

  const rowVirtualizer = useVirtualizer({
    count: hasNextPage ? allTasks.length + 1 : allTasks.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: 8,
  })

  const virtualItems = rowVirtualizer.getVirtualItems()
  const firstVirtualStart = virtualItems.length > 0 ? virtualItems[0].start : 0

  useEffect(() => {
    if (isModalOpen && scrollElement) {
      rowVirtualizer.measure()
    }
  }, [isModalOpen, scrollElement, filtersSidebarOpen, rowVirtualizer])

  useEffect(() => {
    if (!scrollElement) return
    rowVirtualizer.scrollToOffset(0)
    setSelectedKey(undefined)
  }, [
    debouncedSearch,
    onlyMyTasks,
    sortOrder,
    filtersQuerySignature,
    scrollElement,
    rowVirtualizer,
  ])

  useEffect(() => {
    const lastItem = virtualItems[virtualItems.length - 1]
    if (!lastItem || !hasNextPage || isFetchingNextPage) return
    if (lastItem.index >= allTasks.length - 1) {
      void fetchNextPage()
    }
  }, [
    virtualItems,
    hasNextPage,
    isFetchingNextPage,
    allTasks.length,
    fetchNextPage,
  ])

  const handleSelect = useCallback(
    (task: SyncTaskRxDBDTO) => {
      if (!task) return
      closedBySelectionRef.current = true
      setIsModalOpen(false)
      onSelect(task)
    },
    [onSelect, setIsModalOpen],
  )

  const handleHoverRow = useCallback((taskId: string) => {
    setSelectedKey(taskId)
  }, [])

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (allTasks.length === 0) return

      const position = allTasks.findIndex((task) => task.id === selectedKey)
      let next = position + 1
      if (event.key === 'ArrowUp') next = position - 1
      if (next < 0) next = allTasks.length - 1
      if (next >= allTasks.length) next = 0

      const task = allTasks[next]
      if (task) {
        setSelectedKey(task.id)
        rowVirtualizer.scrollToIndex(next, { align: 'auto' })
      }

      return
    }

    if (event.key !== 'Enter') return
    event.preventDefault()
    event.stopPropagation()

    const task = allTasks.find((item) => item.id === selectedKey)
    if (task) {
      handleSelect(task)
      return
    }

    if (onSelectReference && singleEnabledConnection && searchTerm.trim()) {
      closedBySelectionRef.current = true
      setIsModalOpen(false)
      onSelectReference(searchTerm.trim(), singleEnabledConnection.id)
    }
  }

  return (
    <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}

      <DialogPortal>
        <DialogOverlay
          onClick={(event) => event.stopPropagation()}
          className="pointer-events-auto bg-black/50 backdrop-blur-md transition-all"
        />

        <DialogPrimitive.Content
          aria-describedby={undefined}
          onClick={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
          onCloseAutoFocus={(event) => {
            if (closedBySelectionRef.current) {
              event.preventDefault()
            }
          }}
          className={cn(
            'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 pointer-events-auto fixed top-1/2 left-1/2 z-50 flex h-[min(42rem,85vh)] max-h-[85vh] -translate-x-1/2 -translate-y-1/2 items-stretch bg-transparent p-0 transition-[width] duration-200 ease-out outline-none',
            filtersSidebarOpen ? 'w-[min(95vw,66rem)]' : 'w-[min(92vw,48rem)]',
          )}
        >
          <DialogTitle className="sr-only">Buscar tarefas</DialogTitle>

          {/* Main Modal Card: Left List + Docked Right Sidebar */}
          <div className="bg-card/95 border-border/50 flex min-w-0 flex-1 overflow-hidden rounded-lg border shadow-2xl backdrop-blur-xl">
            {/* Left Column: Clean Search + Virtualized List + Footer */}
            <div className="flex min-w-0 flex-1 flex-col">
              {/* Clean Search Header */}
              <div className="border-border/30 flex shrink-0 items-center gap-2 border-b px-4 py-3">
                {isLoading || isSearchingRemote ? (
                  <Loader2 className="text-primary size-4 shrink-0 animate-spin" />
                ) : singleEnabledConnection?.logo ? (
                  <img
                    src={singleEnabledConnection.logo}
                    alt={singleEnabledConnection.label}
                    className="size-4 shrink-0 rounded-xs object-contain"
                  />
                ) : (
                  <Search className="text-muted-foreground/70 size-4 shrink-0" />
                )}

                <Input
                  onKeyDown={handleKeyDown}
                  data-testid="task-lookup-modal-search-input"
                  autoFocus
                  placeholder={
                    singleEnabledConnection
                      ? `Pesquisar em ${singleEnabledConnection.label}...`
                      : 'Pesquisar por ID, título ou palavra-chave...'
                  }
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  className="placeholder:text-muted-foreground/50 h-8 border-none bg-transparent px-1 text-sm font-medium shadow-none outline-none focus-visible:ring-0 focus-visible:ring-offset-0 [&::-webkit-search-cancel-button]:appearance-none"
                />

                {searchTerm && (
                  <button
                    type="button"
                    aria-label="Limpar busca"
                    onClick={() => setSearchTerm('')}
                    className="text-muted-foreground hover:text-foreground cursor-pointer rounded-sm p-1 transition-colors"
                  >
                    <X className="size-3.5" />
                  </button>
                )}

                <DialogClose
                  aria-label="Fechar"
                  className="text-muted-foreground hover:text-foreground cursor-pointer rounded-sm p-1 transition-colors"
                >
                  <X className="size-4" />
                </DialogClose>
              </div>

              <TaskSearchStatus states={remoteSearch.states} />

              {readFailures.map((message, index) => (
                <p
                  key={`${index}:${message}`}
                  role="alert"
                  className="text-destructive px-4 py-1 text-xs"
                >
                  {message}
                </p>
              ))}

              {onSelectReference &&
                singleEnabledConnection &&
                searchTerm.trim() && (
                  <button
                    type="button"
                    className="text-primary border-border/25 hover:bg-muted/30 border-b px-4 py-2 text-left text-xs font-medium transition-colors"
                    data-testid="task-use-manual-id"
                    onClick={() => {
                      onSelectReference(
                        searchTerm.trim(),
                        singleEnabledConnection.id,
                      )
                      setIsModalOpen(false)
                    }}
                  >
                    Usar ID “{searchTerm.trim()}” nesta origem
                  </button>
                )}

              {/* Dynamic-Height Virtualized Task List */}
              <div
                ref={setScrollElement}
                data-testid="task-lookup-scroll-container"
                className="min-h-0 flex-1 scrollbar-thin overflow-y-auto overscroll-contain"
              >
                {allTasks.length > 0 ? (
                  <div
                    style={{
                      height: `${rowVirtualizer.getTotalSize()}px`,
                      width: '100%',
                      position: 'relative',
                    }}
                  >
                    <div
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        transform: `translateY(${firstVirtualStart}px)`,
                      }}
                    >
                      {virtualItems.map((virtualRow) => {
                        const isLoaderRow =
                          virtualRow.index > allTasks.length - 1
                        const task = allTasks[virtualRow.index]

                        if (isLoaderRow) {
                          return (
                            <div
                              key={virtualRow.key}
                              data-index={virtualRow.index}
                              ref={rowVirtualizer.measureElement}
                              className="flex w-full items-center justify-center py-4"
                            >
                              <Loader2 className="size-4 animate-spin opacity-40" />
                            </div>
                          )
                        }

                        if (!task) return null

                        const connection = connectionById.get(
                          task.connectionInstanceId,
                        )
                        const metadataBundle = safeMetadataByConnection.get(
                          task.connectionInstanceId,
                        )
                        const myMemberId =
                          memberIdsByConnection[task.connectionInstanceId] ??
                          (currentUserId !== 'me' ? currentUserId : undefined)

                        return (
                          <TaskLookupRow
                            key={virtualRow.key}
                            index={virtualRow.index}
                            task={task}
                            connection={connection}
                            metadataBundle={metadataBundle}
                            myMemberId={myMemberId}
                            isSelected={selectedKey === task.id}
                            measureRef={rowVirtualizer.measureElement}
                            onSelect={handleSelect}
                            onHover={handleHoverRow}
                          />
                        )
                      })}
                    </div>
                  </div>
                ) : !isLoading ? (
                  <div className="text-muted-foreground/60 flex flex-col items-center justify-center px-6 py-20 text-center">
                    <AlertCircle className="mb-3 size-9 stroke-1" />
                    <p className="text-xs font-semibold tracking-wider uppercase">
                      Nenhuma tarefa encontrada
                    </p>
                    <p className="mt-1 text-xs opacity-80">
                      Tente ajustar a busca ou os filtros na sidebar lateral
                    </p>
                  </div>
                ) : null}
              </div>

              {/* Footer */}
              <div className="bg-muted/30 text-muted-foreground border-border/30 flex shrink-0 items-center justify-between border-t px-4 py-2 text-[11px] font-medium">
                <div className="flex items-center gap-1.5">
                  <span className="text-foreground font-semibold tabular-nums">
                    {allTasks.length}
                  </span>
                  <span className="opacity-80">tarefas encontradas</span>
                </div>

                <div className="flex items-center gap-3 text-[10px] opacity-80">
                  <span className="flex items-center gap-1">
                    <kbd className="bg-muted text-foreground border-border/50 rounded border px-1 py-0.5 font-mono text-[9px]">
                      ↑↓
                    </kbd>
                    Navegar
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="bg-muted text-foreground border-border/50 rounded border px-1 py-0.5 font-mono text-[9px]">
                      ↵
                    </kbd>
                    Escolher
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="bg-muted text-foreground border-border/50 rounded border px-1 py-0.5 font-mono text-[9px]">
                      ESC
                    </kbd>
                    Fechar
                  </span>
                </div>
              </div>
            </div>

            {/* Docked Right Filter Sidebar (beside list, never overlaying) */}
            <TaskLookupFiltersSidebar
              open={filtersSidebarOpen}
              connections={availableConnections}
              metadataByConnection={safeMetadataByConnection}
              filtersByConnection={filtersByConnection}
              sortOrder={sortOrder}
              onlyMyTasks={onlyMyTasks}
              activeFilterCount={activeFilterCount}
              onSortOrderChange={setSortOrder}
              onOnlyMyTasksChange={setOnlyMyTasks}
              onUpdateConnectionFilter={handleUpdateConnectionFilter}
              onResetAll={handleResetAllFilters}
            />
          </div>

          {/* Right-Edge Docked Tab ("Etiqueta à direita do modal") */}
          <div className="-ml-px flex shrink-0 items-start pt-14">
            <button
              type="button"
              data-testid="task-lookup-filters-tab"
              aria-expanded={filtersSidebarOpen}
              onClick={() => setFiltersSidebarOpen((prev) => !prev)}
              title="Expandir ou recolher filtros por conexão"
              className={cn(
                'border-border/50 bg-card/95 hover:bg-accent/70 text-foreground flex cursor-pointer flex-col items-center gap-2 rounded-r-lg border border-l-0 px-2 py-3 text-xs font-semibold shadow-lg backdrop-blur-xl transition-colors select-none',
                filtersSidebarOpen && 'bg-accent/50',
              )}
            >
              <SlidersHorizontal className="text-muted-foreground size-3.5 shrink-0" />
              <span className="tracking-wide [writing-mode:vertical-rl]">
                Filtros
              </span>
              {activeFilterCount > 0 && (
                <span
                  data-testid="task-lookup-filters-badge"
                  className="bg-primary text-primary-foreground inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums"
                >
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  )
}
