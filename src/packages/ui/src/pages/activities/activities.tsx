'use client'

import { WorkspaceViewModel } from '@rastrokit/shared/view-models'
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query'
import {
  CopyIcon,
  CopyPlusIcon,
  MoveRightIcon,
  PencilIcon,
  SlidersHorizontal,
  TrashIcon,
} from 'lucide-react'
import { Suspense, useCallback, useMemo, useState } from 'react'
import { DeepReadonly, MangoQuerySelector } from 'rxdb'
import { toast } from 'sonner'

import { Loader } from '@/components'
import { Board } from '@/components/dnd/board'
import { TBoard, TCard, TColumn } from '@/components/dnd/data'
import { TaskLookup } from '@/components/task-lookup'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useDataSourceConnections } from '@/contexts/DataSourceConnectionsContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useProviderLogos } from '@/hooks/use-provider-logos'
import { useWorkspaceConnectionsFilter } from '@/hooks/use-workspace-connections-filter'
import { connectionScopeKey, isNoneScope } from '@/lib/connection-scope'
import { buildMultiConnectionTaskSelector } from '@/lib/multi-connection-task-query'
import { KanbanColumnRxDBDTO } from '@/local-db/schemas/kanban-column-schema'
import { TaskKanbanColumnRxDBDTO } from '@/local-db/schemas/kanban-task-columns-schema'
import {
  SyncMetadataItem,
  SyncMetadataRxDBDTO,
} from '@/local-db/schemas/metadata-sync-schema'
import { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import {
  KanbanColumnRuleDialog,
  type KanbanColumnRuleSavePayload,
} from '@/pages/activities/components/kanban-column-rule-dialog'
import { TaskDetailDialog } from '@/pages/activities/components/task-detail-dialog'
import {
  AppDatabase,
  useConnectionsWithSync,
  useSyncStore,
} from '@/stores/syncStore'

type TaskWithTimeEntries = SyncTaskRxDBDTO & {
  timeEntries: SyncTimeEntryRxDBDTO[]
}

const getRandomInt = (min: number, max: number) => {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

function KanbanSkeleton() {
  const skeletonData = useMemo(() => {
    const numCols = getRandomInt(3, 5)
    return Array.from({ length: numCols }).map((_, i) => ({
      id: i,
      numCards: getRandomInt(1, 4),
    }))
  }, [])

  return (
    <div className="grid h-full w-full auto-cols-[300px] grid-flow-col gap-4 p-4">
      {skeletonData.map((col) => (
        <Card key={col.id} className="flex flex-col rounded-md border-0">
          <CardHeader>
            <Skeleton className="h-6 w-3/4 rounded-md" />
          </CardHeader>
          <CardContent className="space-y-3">
            {Array.from({ length: col.numCards }).map((_, j) => (
              <Skeleton key={j} className="h-20 w-full rounded-md" />
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

type ColumnMutationContext = {
  previousColumns?: DeepReadonly<KanbanColumnRxDBDTO[]>
}

function useInsertColumnMutation(db: AppDatabase) {
  const queryClient = useQueryClient()

  return useMutation<void, Error, KanbanColumnRxDBDTO, ColumnMutationContext>({
    mutationFn: async (newColumn) => {
      await db.kanbanColumns.insert(newColumn)
    },
    onMutate: async (newColumn) => {
      let previousColumns: DeepReadonly<KanbanColumnRxDBDTO[]> = []
      queryClient.setQueryData(
        ['kanbanColumns'],
        (prev: DeepReadonly<KanbanColumnRxDBDTO[]> | undefined) => {
          previousColumns = prev ?? []
          return [...previousColumns, newColumn]
        },
      )
      return { previousColumns }
    },
    onError: (err, _newColumn, ctx) => {
      toast.error('Falha ao adicionar nova coluna.')
      if (ctx?.previousColumns) {
        queryClient.setQueryData(['kanbanColumns'], ctx.previousColumns)
      }
    },
    onSuccess: () => {
      toast.success('Coluna adicionada com sucesso!')
    },
  })
}

function useDeleteColumnMutation(db: AppDatabase) {
  const queryClient = useQueryClient()

  return useMutation<void, Error, string, ColumnMutationContext>({
    mutationFn: async (columnId) => {
      const doc = await db.kanbanColumns.findOne(columnId).exec()
      if (!doc) return
      await doc.patch({
        _deleted: true,
        isActive: false,
        updatedAt: new Date().toISOString(),
      })
    },
    onMutate: async (columnId) => {
      let previousColumns: DeepReadonly<KanbanColumnRxDBDTO[]> = []
      queryClient.setQueryData(
        ['kanbanColumns'],
        (prev: DeepReadonly<KanbanColumnRxDBDTO[]> | undefined) => {
          previousColumns = prev ?? []
          return previousColumns.filter((c) => c.id !== columnId)
        },
      )
      return { previousColumns }
    },
    onError: (_err, _columnId, ctx) => {
      toast.error('Falha ao remover coluna.')
      if (ctx?.previousColumns) {
        queryClient.setQueryData(['kanbanColumns'], ctx.previousColumns)
      }
    },
    onSuccess: () => {
      toast.success('Coluna removida!')
    },
  })
}

function useReorderColumnsMutation(db: AppDatabase) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (updatedColumns: TColumn[]) => {
      const promises = updatedColumns.map(async (col, index) => {
        const doc = await db.kanbanColumns.findOne(col.id).exec()
        if (doc && doc.order !== index) {
          return doc.patch({
            order: index,
            updatedAt: new Date().toISOString(),
          })
        }
      })
      await Promise.all(promises)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['kanbanColumns'] })
      toast.success('Ordem das colunas sincronizada!')
    },
    onError: () => {
      toast.error('Falha ao sincronizar ordem das colunas.')
    },
  })
}

function useOptimizedBoard({
  kanbanColumns,
  kanbanRelations,
  tasks,
  autoTaskIdsByColumn,
  metadata,
  providerLogoByDataSourceId,
}: {
  kanbanColumns: DeepReadonly<KanbanColumnRxDBDTO[]>
  kanbanRelations: DeepReadonly<TaskKanbanColumnRxDBDTO[]>
  tasks: TaskWithTimeEntries[]
  autoTaskIdsByColumn: ReadonlyMap<string, string[]>
  metadata: DeepReadonly<SyncMetadataRxDBDTO> | null
  providerLogoByDataSourceId: ReadonlyMap<string, string>
}): TBoard {
  return useMemo(() => {
    const tasksMap = new Map<string, TaskWithTimeEntries>()
    tasks.forEach((t) => tasksMap.set(t.id, t))

    const relationsMap = new Map<
      string,
      DeepReadonly<TaskKanbanColumnRxDBDTO>
    >()
    kanbanRelations.forEach((r) => relationsMap.set(r.taskId, r))

    const columnTasksMap = new Map<string, TCard[]>()
    kanbanColumns.forEach((col) => columnTasksMap.set(col.id, []))

    const automaticColumnIds = new Set(
      kanbanColumns
        .filter((col) => col.mode === 'automatic')
        .map((col) => col.id),
    )

    kanbanRelations.forEach((rel) => {
      if (automaticColumnIds.has(rel.columnId)) return
      const task = tasksMap.get(rel.taskId)
      if (!task) return
      const list = columnTasksMap.get(rel.columnId)
      if (!list) return

      list.push({
        task: task as SyncTaskRxDBDTO,
        metadata: (metadata ?? {}) as SyncMetadataRxDBDTO,
        providerLogoUrl: providerLogoByDataSourceId.get(task.dataSourceId),
      })
    })

    const columns: TColumn[] = kanbanColumns.map((col) => {
      const isAutomatic = col.mode === 'automatic'

      if (isAutomatic) {
        const autoIds = autoTaskIdsByColumn.get(col.id) ?? []
        const autoCards: TCard[] = []

        for (const taskId of autoIds) {
          const task = tasksMap.get(taskId)
          if (!task) continue
          autoCards.push({
            task: task as SyncTaskRxDBDTO,
            metadata: (metadata ?? {}) as SyncMetadataRxDBDTO,
            providerLogoUrl: providerLogoByDataSourceId.get(task.dataSourceId),
          })
        }

        return {
          id: col.id,
          title: col.name,
          position: col.order,
          cards: autoCards,
          isLoading: false,
          isAutomatic: true,
        }
      }

      const cards = columnTasksMap.get(col.id) ?? []
      cards.sort((a, b) => {
        const pa = relationsMap.get(a.task.id)?.position ?? 0
        const pb = relationsMap.get(b.task.id)?.position ?? 0
        return pa - pb
      })

      return {
        id: col.id,
        title: col.name,
        position: col.order,
        cards,
        isLoading: false,
        isAutomatic: false,
      }
    })

    return { columns }
  }, [
    kanbanColumns,
    kanbanRelations,
    tasks,
    autoTaskIdsByColumn,
    metadata,
    providerLogoByDataSourceId,
  ])
}

function KanbanBoard({
  db,
  workspace,
}: {
  db: AppDatabase
  workspace: WorkspaceViewModel
}) {
  const queryClient = useQueryClient()
  const { mutate: addColumn } = useInsertColumnMutation(db)
  const deleteColumnMutation = useDeleteColumnMutation(db)
  const reorderColumnsMutation = useReorderColumnsMutation(db)
  const providerLogoByDataSourceId = useProviderLogos()
  const syncConnections = useConnectionsWithSync()
  const { dataSourceConnections: dsConnections } = useDataSourceConnections()

  // Estados para gerenciar o Modal de Regra por Coluna, TaskLookup e Modal de Detalhes da Tarefa (Portal único)
  const [ruleDialogColumnId, setRuleDialogColumnId] = useState<string | null>(
    null,
  )
  const [addTaskColumnId, setAddTaskColumnId] = useState<string | null>(null)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)

  const handleOpenColumnRule = useCallback((columnId: string) => {
    setRuleDialogColumnId(columnId)
  }, [])

  const memberIdsByConnection = useMemo(() => {
    const map: Record<string, string | null | undefined> = {}

    syncConnections.forEach((conn) => {
      if (conn.member?.id) {
        map[conn.connectionId] = String(conn.member.id)
      }
    })

    workspace.connections?.forEach((conn) => {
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
  }, [syncConnections, workspace.connections, dsConnections])

  const allWorkspaceConnectionIds = useMemo(
    () => dsConnections.map((conn) => conn.connectionId),
    [dsConnections],
  )

  const handleOpenAddTask = useCallback((columnId: string) => {
    setAddTaskColumnId(columnId)
  }, [])

  const handleTaskClick = useCallback((task: SyncTaskRxDBDTO) => {
    setSelectedTaskId(task.id)
  }, [])

  const { data: kanbanColumns } = useSuspenseQuery({
    queryKey: ['kanbanColumns'],
    queryFn: async () => {
      const col = db.collections?.kanbanColumns ?? db.kanbanColumns
      if (!col || db.closed) return []
      const docs = await col
        .find({
          selector: { _deleted: { $ne: true }, isActive: { $eq: true } },
          sort: [{ order: 'asc' }],
        })
        .exec()
      return docs.map((d) => d.toJSON() as KanbanColumnRxDBDTO)
    },
  })

  const { data: kanbanRelations } = useSuspenseQuery({
    queryKey: ['kanbanRelations'],
    queryFn: async () => {
      const col = db.collections?.kanbanTaskColumns ?? db.kanbanTaskColumns
      if (!col || db.closed) return []
      const docs = await col
        .find({
          selector: { _deleted: { $ne: true }, inWorkspace: { $eq: true } },
        })
        .exec()
      return docs.map((d) => d.toJSON() as TaskKanbanColumnRxDBDTO)
    },
  })

  const { scope } = useWorkspaceConnectionsFilter()
  const dbName = db?.name ? db.name : 'no-db'
  const isNone = isNoneScope(scope)

  const relationTaskIds = useMemo(
    () => Array.from(new Set(kanbanRelations.map((rel) => rel.taskId))),
    [kanbanRelations],
  )

  const autoColumns = useMemo(
    () =>
      kanbanColumns.filter(
        (col) => col.mode === 'automatic' && col.autoRule !== undefined,
      ),
    [kanbanColumns],
  )

  const autoColumnsSignature = useMemo(
    () => autoColumns.map((col) => `${col.id}:${col.updatedAt}`).join('|'),
    [autoColumns],
  )

  const { data: kanbanTasksBundle } = useSuspenseQuery({
    queryKey: [
      'tasks',
      'kanban',
      dbName,
      connectionScopeKey(scope),
      relationTaskIds,
      autoColumnsSignature,
      allWorkspaceConnectionIds.join(','),
    ],
    queryFn: async (): Promise<{
      tasks: TaskWithTimeEntries[]
      autoTaskIdsByColumn: Map<string, string[]>
    }> => {
      const emptyResult = {
        tasks: [] as TaskWithTimeEntries[],
        autoTaskIdsByColumn: new Map<string, string[]>(),
      }

      if (isNone) return emptyResult
      if (relationTaskIds.length === 0 && autoColumns.length === 0) {
        return emptyResult
      }

      const tasksCol = db.collections?.tasks ?? db.tasks
      if (!tasksCol || db.closed) return emptyResult

      const taskMap = new Map<string, SyncTaskRxDBDTO>()

      if (relationTaskIds.length > 0) {
        const selector: MangoQuerySelector<SyncTaskRxDBDTO> = {
          _deleted: { $ne: true },
          id: { $in: relationTaskIds },
        }

        if (scope.kind === 'subset') {
          selector.connectionInstanceId = { $in: scope.ids }
        }

        const manualDocs = await tasksCol.find({ selector }).exec()
        for (const doc of manualDocs) {
          const taskObj = doc.toJSON() as SyncTaskRxDBDTO
          taskMap.set(taskObj.id, taskObj)
        }
      }

      const autoTaskIdsByColumn = new Map<string, string[]>()
      const scopedConnectionIds =
        scope.kind === 'subset'
          ? allWorkspaceConnectionIds.filter((id) => scope.ids.includes(id))
          : allWorkspaceConnectionIds

      for (const col of autoColumns) {
        const rule = col.autoRule
        if (!rule) continue

        const selector = buildMultiConnectionTaskSelector({
          connectionIds: scopedConnectionIds,
          filtersByConnection: rule.connections,
          onlyMyTasks: rule.onlyMyTasks,
          memberIdsByConnection,
        })

        if (!selector) {
          autoTaskIdsByColumn.set(col.id, [])
          continue
        }

        const autoDocs = await tasksCol
          .find({
            selector,
            sort: [{ updatedAt: rule.sortOrder }],
          })
          .exec()

        const ids: string[] = []
        for (const doc of autoDocs) {
          const taskObj = doc.toJSON() as SyncTaskRxDBDTO
          ids.push(taskObj.id)
          taskMap.set(taskObj.id, taskObj)
        }

        autoTaskIdsByColumn.set(col.id, ids)
      }

      const allTaskIds = Array.from(taskMap.keys())
      if (allTaskIds.length === 0) {
        return { tasks: [], autoTaskIdsByColumn }
      }

      const timeEntriesCol = db.collections?.timeEntries ?? db.timeEntries
      const timeEntriesByTaskId = new Map<string, SyncTimeEntryRxDBDTO[]>()

      if (timeEntriesCol) {
        const timeDocs = await timeEntriesCol
          .find({
            selector: {
              _deleted: { $ne: true },
              'task.id': { $in: allTaskIds },
            },
          })
          .exec()

        for (const doc of timeDocs) {
          const entry = doc.toJSON() as SyncTimeEntryRxDBDTO
          const taskId = entry.task?.id
          if (!taskId) continue

          const list = timeEntriesByTaskId.get(taskId)
          if (list) {
            list.push(entry)
            continue
          }

          timeEntriesByTaskId.set(taskId, [entry])
        }
      }

      const tasks: TaskWithTimeEntries[] = Array.from(taskMap.values()).map(
        (taskObj) => ({
          ...taskObj,
          timeEntries: timeEntriesByTaskId.get(taskObj.id) ?? [],
        }),
      )

      return { tasks, autoTaskIdsByColumn }
    },
  })

  const tasks = kanbanTasksBundle.tasks
  const autoTaskIdsByColumn = kanbanTasksBundle.autoTaskIdsByColumn

  const { data: metadata } = useSuspenseQuery({
    queryKey: ['metadata', dbName, connectionScopeKey(scope)],
    queryFn: async () => {
      if (isNone) return null
      const metadataCol = db.collections?.metadata ?? db.metadata
      if (!metadataCol || db.closed) return null

      let selector: MangoQuerySelector<SyncMetadataRxDBDTO> | undefined

      if (scope.kind === 'subset') {
        selector = { connectionInstanceId: { $in: scope.ids } }
      }

      const docs = selector
        ? await metadataCol.find({ selector }).exec()
        : await metadataCol.find().exec()

      if (!docs || docs.length === 0) return null

      const plainDocs = docs.map((d) => d.toJSON() as SyncMetadataRxDBDTO)
      const mergedStatuses: SyncMetadataItem[] = []
      const seenStatusIds = new Set<string>()

      for (const d of plainDocs) {
        for (const s of d.taskStatuses ?? []) {
          if (!seenStatusIds.has(s.id)) {
            seenStatusIds.add(s.id)
            mergedStatuses.push(s)
          }
        }
      }

      return {
        ...plainDocs[0],
        taskStatuses: mergedStatuses,
      } as SyncMetadataRxDBDTO
    },
  })

  const [columnForDeletion, setColumnForDeletion] = useState<TColumn | null>(
    null,
  )
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [loadingColumnId, setLoadingColumnId] = useState<string | null>(null)
  const [isReordering, setIsReordering] = useState(false)

  const handleAddColumn = useCallback(
    (name: string) => {
      const currentColumns =
        queryClient.getQueryData<DeepReadonly<KanbanColumnRxDBDTO[]>>([
          'kanbanColumns',
        ]) ?? []
      const maxOrder =
        currentColumns.length > 0
          ? currentColumns[currentColumns.length - 1].order
          : -1
      const id = crypto.randomUUID()
      const now = new Date().toISOString()

      addColumn({
        _id: id,
        _deleted: false,
        id,
        name,
        order: maxOrder + 1,
        workspaceId: workspace.id,
        isActive: true,
        mode: 'manual',
        createdAt: now,
        updatedAt: now,
      })
    },
    [addColumn, workspace.id, queryClient],
  )

  const handleReorderColumns = useCallback(
    async (oldCols: TColumn[], newCols: TColumn[]) => {
      setIsReordering(true)
      try {
        await reorderColumnsMutation.mutateAsync(newCols)
      } finally {
        setIsReordering(false)
      }
    },
    [reorderColumnsMutation],
  )

  const confirmDeleteColumn = useCallback(async () => {
    if (!columnForDeletion) return
    try {
      setIsDeleting(true)
      setLoadingColumnId(columnForDeletion.id)
      await deleteColumnMutation.mutateAsync(columnForDeletion.id)
      setIsDeleteAlertOpen(false)
    } catch {
      toast.error('Erro ao deletar coluna.')
    } finally {
      setIsDeleting(false)
      setLoadingColumnId(null)
    }
  }, [columnForDeletion, deleteColumnMutation])

  const selectedTask = useMemo(() => {
    if (!selectedTaskId) return null
    return tasks.find((task) => task.id === selectedTaskId) ?? null
  }, [tasks, selectedTaskId])

  const handleSelectTaskForColumn = useCallback(
    async (task: SyncTaskRxDBDTO) => {
      if (!addTaskColumnId || db.closed) return

      const relCol = db.collections?.kanbanTaskColumns ?? db.kanbanTaskColumns
      if (!relCol) return

      const now = new Date().toISOString()
      const columnCardsCount = kanbanRelations.filter(
        (rel) => rel.columnId === addTaskColumnId,
      ).length

      const existing = await relCol
        .findOne({ selector: { taskId: task.id } })
        .exec()

      if (existing) {
        await existing.patch({
          _deleted: false,
          columnId: addTaskColumnId,
          inWorkspace: true,
          position: columnCardsCount,
          updatedAt: now,
        })
      }

      if (!existing) {
        await relCol.insert({
          _id: crypto.randomUUID(),
          _deleted: false,
          taskId: task.id,
          columnId: addTaskColumnId,
          inWorkspace: true,
          position: columnCardsCount,
          createdAt: now,
          updatedAt: now,
        })
      }

      setAddTaskColumnId(null)
      await queryClient.invalidateQueries({ queryKey: ['kanbanRelations'] })
      await queryClient.invalidateQueries({ queryKey: ['tasks', 'kanban'] })
      toast.success(`Tarefa #${task.sourceId} adicionada à coluna!`)
    },
    [addTaskColumnId, db, kanbanRelations, queryClient],
  )

  const selectedRuleColumn = useMemo(() => {
    if (!ruleDialogColumnId) return null
    return kanbanColumns.find((col) => col.id === ruleDialogColumnId) ?? null
  }, [kanbanColumns, ruleDialogColumnId])

  const handleSaveColumnRule = useCallback(
    async ({ columnId, mode, autoRule }: KanbanColumnRuleSavePayload) => {
      if (db.closed) return
      const doc = await db.kanbanColumns.findOne(columnId).exec()
      if (!doc) return

      await doc.patch({
        mode,
        autoRule: mode === 'automatic' ? autoRule : undefined,
        updatedAt: new Date().toISOString(),
      })

      await queryClient.invalidateQueries({ queryKey: ['kanbanColumns'] })
      await queryClient.invalidateQueries({ queryKey: ['tasks', 'kanban'] })
      toast.success(
        mode === 'automatic'
          ? 'Configuração da coluna automática salva!'
          : 'Coluna alterada para modo manual!',
      )
    },
    [db, queryClient],
  )

  const board = useOptimizedBoard({
    kanbanColumns,
    kanbanRelations,
    tasks,
    autoTaskIdsByColumn,
    metadata,
    providerLogoByDataSourceId,
  })

  const boardWithActions: TBoard = useMemo(() => {
    return {
      onReorder: handleReorderColumns,
      columns: board.columns.map((col) => ({
        ...col,
        isLoading: col.id === loadingColumnId || isReordering,
        onConfigureRule: handleOpenColumnRule,
        actions: [
          {
            title: 'Gerenciar Coluna',
            items: [
              {
                label: 'Configurar coluna',
                icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
                onClick: (column: TColumn) => handleOpenColumnRule(column.id),
              },
              {
                label: 'Renomear',
                icon: <PencilIcon className="h-3.5 w-3.5" />,
                onClick: () => {},
              },
              {
                label: 'Duplicar',
                icon: <CopyIcon className="h-3.5 w-3.5" />,
                onClick: () => {},
              },
              {
                label: 'Excluir Coluna',
                icon: <TrashIcon className="h-3.5 w-3.5" />,
                onClick: (column: TColumn) => {
                  setColumnForDeletion(column)
                  setIsDeleteAlertOpen(true)
                },
              },
            ],
          },
          ...(col.isAutomatic
            ? []
            : [
                {
                  title: 'Cards',
                  items: [
                    {
                      label: 'Adicionar Tarefa',
                      icon: <CopyPlusIcon className="h-3.5 w-3.5" />,
                      onClick: (column: TColumn) =>
                        handleOpenAddTask(column.id),
                    },
                    {
                      label: 'Mover Todos os Cards',
                      icon: <MoveRightIcon className="h-3.5 w-3.5" />,
                      onClick: () => {},
                    },
                  ],
                },
              ]),
        ],
        onChange: async (changedColumn: TColumn) => {
          const { id, title } = changedColumn
          if (title === col.title) return

          try {
            setLoadingColumnId(id)
            const doc = await db.kanbanColumns.findOne(id).exec()
            if (doc) {
              await doc.patch({
                name: title,
                updatedAt: new Date().toISOString(),
              })
            }
            await queryClient.invalidateQueries({ queryKey: ['kanbanColumns'] })
            toast.success('Nome da coluna atualizado!')
          } catch {
            toast.error('Falha ao atualizar nome.')
          } finally {
            setLoadingColumnId(null)
          }
        },
      })),
    }
  }, [
    board,
    db,
    queryClient,
    loadingColumnId,
    isReordering,
    handleReorderColumns,
    handleOpenColumnRule,
    handleOpenAddTask,
  ])

  return (
    <div className="flex h-full min-w-0 flex-col">
      {/* Modal único em Portal para configurar coluna manual ou automática */}
      <KanbanColumnRuleDialog
        column={selectedRuleColumn}
        open={selectedRuleColumn !== null}
        onOpenChange={(open) => {
          if (!open) setRuleDialogColumnId(null)
        }}
        onSave={handleSaveColumnRule}
      />

      {/* Modal único em Portal para buscar/adicionar tarefa na coluna */}
      <TaskLookup
        open={addTaskColumnId !== null}
        onOpenChange={(open) => {
          if (!open) setAddTaskColumnId(null)
        }}
        onSelect={(task) => {
          void handleSelectTaskForColumn(task)
        }}
      />

      {/* Modal único em Portal para detalhes completos e journals da tarefa */}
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
          if (!open) setSelectedTaskId(null)
        }}
      />

      <div
        data-testid="kanban-canvas"
        className="border-border/60 bg-muted/15 min-h-[calc(100vh-14rem)] w-full min-w-0 flex-1 cursor-grab overflow-hidden rounded-lg border select-none active:cursor-grabbing"
        style={{
          backgroundImage:
            'radial-gradient(color-mix(in oklab, var(--muted-foreground) 24%, transparent) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }}
      >
        <Board
          board={boardWithActions}
          enableAddColumns
          onAddColumn={handleAddColumn}
          onTaskClick={handleTaskClick}
          onAddTask={handleOpenAddTask}
        />
      </div>

      <AlertDialog
        open={isDeleteAlertOpen}
        onOpenChange={(open) => !isDeleting && setIsDeleteAlertOpen(open)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Excluir coluna "{columnForDeletion?.title}"?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não poderá ser desfeita. Todos os cartões dentro desta
              coluna continuarão existindo, porém sem coluna atribuída.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button
                variant="destructive"
                onClick={() => !isDeleting && void confirmDeleteColumn()}
                disabled={isDeleting}
              >
                {isDeleting ? <Loader /> : 'Excluir'}
              </Button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function KanbanBoardContent() {
  const db = useSyncStore((s) => s.db)
  const { workspace } = useWorkspace()
  if (!db || !workspace) return null
  return <KanbanBoard db={db} workspace={workspace} />
}

export function Activities() {
  return (
    <Suspense fallback={<KanbanSkeleton />}>
      <KanbanBoardContent />
    </Suspense>
  )
}
