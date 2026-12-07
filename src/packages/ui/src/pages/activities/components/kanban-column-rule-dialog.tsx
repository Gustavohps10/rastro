'use client'

import { useQuery } from '@tanstack/react-query'
import { Clock, Hand, Lock, Plug, Sparkles, User } from 'lucide-react'
import React, { useEffect, useMemo, useState } from 'react'

import { getTaskConnectionOption } from '@/components/task-connection-select'
import {
  buildConnectionMetadataBundle,
  type ConnectionFilterState,
  type ConnectionMetadataBundle,
  getConnectionFilterState,
  type TaskLookupConnectionOption,
} from '@/components/task-lookup/task-lookup-types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Faceted,
  FacetedBadgeList,
  FacetedContent,
  FacetedEmpty,
  FacetedGroup,
  FacetedInput,
  FacetedItem,
  FacetedList,
  FacetedTrigger,
} from '@/components/ui/faceted'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useDataSourceConnections } from '@/contexts/DataSourceConnectionsContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { buildMultiConnectionTaskSelector } from '@/lib/multi-connection-task-query'
import { cn } from '@/lib/utils'
import type {
  KanbanColumnAutoRule,
  KanbanColumnMode,
  KanbanColumnRxDBDTO,
} from '@/local-db/schemas/kanban-column-schema'
import type { SyncMetadataItem } from '@/local-db/schemas/metadata-sync-schema'
import { useConnectionsWithSync, useSyncStore } from '@/stores/syncStore'

interface RuleMetadataMultiSelectProps {
  label: string
  placeholder: string
  items: readonly SyncMetadataItem[]
  selectedIds: string[]
  onChange: (nextIds: string[]) => void
  testId?: string
}

function RuleMetadataMultiSelect({
  label,
  placeholder,
  items,
  selectedIds,
  onChange,
  testId,
}: RuleMetadataMultiSelectProps) {
  if (items.length === 0) return null

  const options = items.map((item) => ({
    value: item.id,
    label: item.name,
  }))

  return (
    <div className="space-y-1">
      <span className="text-muted-foreground block text-[11px] font-medium">
        {label}
      </span>
      <Faceted
        multiple
        value={selectedIds}
        onValueChange={(nextValue) => {
          onChange(Array.isArray(nextValue) ? nextValue : [])
        }}
      >
        <FacetedTrigger
          data-testid={testId}
          className="border-border/60 bg-background hover:bg-accent/40 flex min-h-8 w-full cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-normal transition-colors"
        >
          <FacetedBadgeList
            options={options}
            max={2}
            placeholder={placeholder}
            badgeClassName="text-[11px] px-1.5 py-0"
          />
        </FacetedTrigger>
        <FacetedContent className="z-50 w-[260px]" align="start">
          <FacetedInput placeholder={`Buscar ${label.toLowerCase()}...`} />
          <FacetedList className="max-h-52">
            <FacetedEmpty>Nenhuma opção encontrada.</FacetedEmpty>
            <FacetedGroup>
              {options.map((option) => (
                <FacetedItem
                  key={option.value}
                  value={option.value}
                  keywords={[option.label]}
                  className="text-xs"
                >
                  <span className="truncate">{option.label}</span>
                </FacetedItem>
              ))}
            </FacetedGroup>
          </FacetedList>
        </FacetedContent>
      </Faceted>
    </div>
  )
}

export interface KanbanColumnRuleSavePayload {
  columnId: string
  mode: KanbanColumnMode
  autoRule?: KanbanColumnAutoRule
}

interface KanbanColumnRuleDialogProps {
  column: KanbanColumnRxDBDTO | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSave: (payload: KanbanColumnRuleSavePayload) => Promise<void>
}

export function KanbanColumnRuleDialog({
  column,
  open,
  onOpenChange,
  onSave,
}: KanbanColumnRuleDialogProps) {
  const db = useSyncStore((s) => s.db)
  const { workspace } = useWorkspace()
  const syncConnections = useConnectionsWithSync()
  const { dataSourceConnections: dsConnections } = useDataSourceConnections()

  const [mode, setMode] = useState<KanbanColumnMode>('manual')
  const [onlyMyTasks, setOnlyMyTasks] = useState(false)
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc')
  const [filtersByConnection, setFiltersByConnection] = useState<
    Record<string, ConnectionFilterState>
  >({})
  const [isSaving, setIsSaving] = useState(false)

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

  useEffect(() => {
    if (!open || !column) return

    const nextMode: KanbanColumnMode =
      column.mode === 'automatic' ? 'automatic' : 'manual'
    setMode(nextMode)

    if (column.autoRule) {
      setOnlyMyTasks(column.autoRule.onlyMyTasks)
      setSortOrder(column.autoRule.sortOrder)
      setFiltersByConnection(column.autoRule.connections)
      return
    }

    setOnlyMyTasks(false)
    setSortOrder('desc')
    setFiltersByConnection({})
  }, [open, column])

  const connectionIdsKey = useMemo(
    () => availableConnections.map((connection) => connection.id).join(':'),
    [availableConnections],
  )

  const { data: metadataByConnection } = useQuery<
    Map<string, ConnectionMetadataBundle>
  >({
    queryKey: ['kanban-rule-metadata', db?.name, connectionIdsKey],
    queryFn: async () => {
      const resultMap = new Map<string, ConnectionMetadataBundle>()
      if (!db || db.closed || availableConnections.length === 0) {
        return resultMap
      }

      const ids = availableConnections.map((connection) => connection.id)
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
    },
    enabled: open && Boolean(db),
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

  const { data: previewMatchCount = 0 } = useQuery<number>({
    queryKey: [
      'kanban-rule-preview-count',
      db?.name,
      mode,
      onlyMyTasks,
      filtersSignature,
    ],
    queryFn: async () => {
      if (!db || db.closed || mode !== 'automatic') return 0

      const selector = buildMultiConnectionTaskSelector({
        connectionIds: availableConnections.map((connection) => connection.id),
        filtersByConnection,
        onlyMyTasks,
        memberIdsByConnection,
      })

      if (!selector) return 0

      const matchedDocs = await db.tasks.find({ selector }).exec()
      return matchedDocs.length
    },
    enabled: open && mode === 'automatic' && Boolean(db),
  })

  const handleUpdateConnection = (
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
  }

  const handleSaveClick = async () => {
    if (!column || isSaving) return

    setIsSaving(true)
    try {
      const normalizedConnections: Record<string, ConnectionFilterState> = {}
      for (const connection of availableConnections) {
        normalizedConnections[connection.id] = getConnectionFilterState(
          filtersByConnection,
          connection.id,
        )
      }

      if (mode === 'automatic') {
        await onSave({
          columnId: column.id,
          mode: 'automatic',
          autoRule: {
            onlyMyTasks,
            sortOrder,
            connections: normalizedConnections,
          },
        })
        onOpenChange(false)
        return
      }

      await onSave({
        columnId: column.id,
        mode: 'manual',
      })
      onOpenChange(false)
    } finally {
      setIsSaving(false)
    }
  }

  const enabledConnectionsCount = availableConnections.filter(
    (connection) =>
      getConnectionFilterState(filtersByConnection, connection.id).enabled,
  ).length

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="kanban-column-rule-dialog"
        className="flex max-h-[85vh] w-[min(94vw,40rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
      >
        <DialogHeader className="border-border/40 shrink-0 border-b px-5 py-4">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Sparkles className="text-primary size-4" />
            <span>Configurar coluna: {column?.name}</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Escolha entre gerenciar cards manualmente ou transformar esta coluna
            em uma visão automática e bloqueada alimentada por filtros.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4">
          {/* Mode selector */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              data-testid="kanban-rule-mode-manual"
              onClick={() => setMode('manual')}
              className={cn(
                'flex cursor-pointer flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors',
                mode === 'manual'
                  ? 'border-primary bg-primary/8 text-foreground'
                  : 'border-border/60 bg-card/50 text-muted-foreground hover:border-border hover:text-foreground',
              )}
            >
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Hand className="size-3.5" />
                <span>Manual</span>
              </div>
              <p className="text-muted-foreground text-[11px] leading-relaxed">
                Adicione e arraste cards livremente entre colunas manuais.
              </p>
            </button>

            <button
              type="button"
              data-testid="kanban-rule-mode-automatic"
              onClick={() => setMode('automatic')}
              className={cn(
                'flex cursor-pointer flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors',
                mode === 'automatic'
                  ? 'border-primary bg-primary/8 text-foreground'
                  : 'border-border/60 bg-card/50 text-muted-foreground hover:border-border hover:text-foreground',
              )}
            >
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Lock className="size-3.5" />
                <span>Automática (Bloqueada)</span>
              </div>
              <p className="text-muted-foreground text-[11px] leading-relaxed">
                Populada automaticamente por filtros; bloqueada para entrada e
                saída manual.
              </p>
            </button>
          </div>

          {mode === 'automatic' && (
            <div className="space-y-4">
              {/* Global section */}
              <section className="border-border/50 bg-muted/20 space-y-3 rounded-lg border p-3.5">
                <h3 className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
                  Geral
                </h3>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <span className="text-muted-foreground block text-[11px] font-medium">
                      Ordenação
                    </span>
                    <Select
                      value={sortOrder}
                      onValueChange={(value) => {
                        if (value === 'desc' || value === 'asc') {
                          setSortOrder(value)
                        }
                      }}
                    >
                      <SelectTrigger className="bg-background border-border/60 h-8 w-full text-xs shadow-none">
                        <div className="flex items-center gap-1.5">
                          <Clock className="text-muted-foreground size-3.5 shrink-0" />
                          <SelectValue />
                        </div>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="desc" className="text-xs">
                          Mais recentes primeiro
                        </SelectItem>
                        <SelectItem value="asc" className="text-xs">
                          Mais antigas primeiro
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-end">
                    <label className="border-border/60 bg-background hover:bg-accent/30 flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 transition-colors">
                      <span className="text-foreground flex items-center gap-1.5 text-xs font-medium">
                        <User className="text-muted-foreground size-3.5" />
                        Somente minhas tarefas
                      </span>
                      <Checkbox
                        data-testid="kanban-rule-only-my-tasks"
                        checked={onlyMyTasks}
                        onCheckedChange={(checked) =>
                          setOnlyMyTasks(checked === true)
                        }
                      />
                    </label>
                  </div>
                </div>
              </section>

              {/* Per-connection isolated sections */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
                    Filtros por conexão
                  </h3>
                  <span className="text-muted-foreground text-[11px] tabular-nums">
                    {enabledConnectionsCount}/{availableConnections.length}{' '}
                    ativas
                  </span>
                </div>

                {availableConnections.length === 0 && (
                  <p className="text-muted-foreground text-xs">
                    Nenhuma conexão de tarefas configurada neste workspace.
                  </p>
                )}

                <div className="space-y-3">
                  {availableConnections.map((connection) => {
                    const filter = getConnectionFilterState(
                      filtersByConnection,
                      connection.id,
                    )
                    const bundle = safeMetadata.get(connection.id)
                    const hasMetadata =
                      bundle !== undefined &&
                      (bundle.statuses.length > 0 ||
                        bundle.priorities.length > 0 ||
                        bundle.trackers.length > 0 ||
                        bundle.roles.length > 0)

                    return (
                      <div
                        key={connection.id}
                        data-testid={`kanban-rule-connection-${connection.id}`}
                        className={cn(
                          'border-border/60 bg-card/70 space-y-3 rounded-lg border p-3 transition-opacity',
                          !filter.enabled && 'opacity-60',
                        )}
                      >
                        <label className="flex cursor-pointer items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            {connection.logo ? (
                              <img
                                src={connection.logo}
                                alt=""
                                className="size-4 shrink-0 rounded-xs object-contain"
                              />
                            ) : (
                              <Plug className="text-muted-foreground size-4 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="text-foreground truncate text-xs font-semibold">
                                {connection.label}
                              </div>
                              {connection.description && (
                                <div className="text-muted-foreground truncate text-[11px]">
                                  {connection.description}
                                </div>
                              )}
                            </div>
                          </div>

                          <Checkbox
                            data-testid={`kanban-rule-connection-toggle-${connection.id}`}
                            checked={filter.enabled}
                            onCheckedChange={(checked) => {
                              handleUpdateConnection(connection.id, (prev) => ({
                                ...prev,
                                enabled: checked === true,
                              }))
                            }}
                          />
                        </label>

                        {!filter.enabled && (
                          <p className="border-border/40 text-muted-foreground border-t pt-2 text-[11px]">
                            Conexão desativada para esta coluna
                          </p>
                        )}

                        {filter.enabled && hasMetadata && bundle && (
                          <div className="border-border/40 grid grid-cols-1 gap-2.5 border-t pt-2.5 sm:grid-cols-2">
                            <RuleMetadataMultiSelect
                              label="Status"
                              placeholder="Todos os status"
                              items={bundle.statuses}
                              selectedIds={filter.statusIds}
                              testId={`kanban-rule-status-${connection.id}`}
                              onChange={(statusIds) => {
                                handleUpdateConnection(
                                  connection.id,
                                  (prev) => ({
                                    ...prev,
                                    statusIds,
                                  }),
                                )
                              }}
                            />

                            <RuleMetadataMultiSelect
                              label="Prioridade"
                              placeholder="Todas as prioridades"
                              items={bundle.priorities}
                              selectedIds={filter.priorityIds}
                              testId={`kanban-rule-priority-${connection.id}`}
                              onChange={(priorityIds) => {
                                handleUpdateConnection(
                                  connection.id,
                                  (prev) => ({
                                    ...prev,
                                    priorityIds,
                                  }),
                                )
                              }}
                            />

                            <RuleMetadataMultiSelect
                              label="Tipo"
                              placeholder="Todos os tipos"
                              items={bundle.trackers}
                              selectedIds={filter.trackerIds}
                              testId={`kanban-rule-tracker-${connection.id}`}
                              onChange={(trackerIds) => {
                                handleUpdateConnection(
                                  connection.id,
                                  (prev) => ({
                                    ...prev,
                                    trackerIds,
                                  }),
                                )
                              }}
                            />

                            <RuleMetadataMultiSelect
                              label="Papel"
                              placeholder="Todos os papéis"
                              items={bundle.roles}
                              selectedIds={filter.roleIds}
                              testId={`kanban-rule-role-${connection.id}`}
                              onChange={(roleIds) => {
                                handleUpdateConnection(
                                  connection.id,
                                  (prev) => ({
                                    ...prev,
                                    roleIds,
                                  }),
                                )
                              }}
                            />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>
            </div>
          )}
        </div>

        <DialogFooter className="border-border/40 bg-muted/20 flex shrink-0 flex-row items-center justify-between border-t px-5 py-3 sm:justify-between">
          <div>
            {mode === 'automatic' && (
              <Badge
                variant="secondary"
                data-testid="kanban-rule-preview-count"
                className="font-mono text-xs tabular-nums"
              >
                {previewMatchCount}{' '}
                {previewMatchCount === 1
                  ? 'tarefa corresponde'
                  : 'tarefas correspondem'}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              data-testid="kanban-rule-save-btn"
              onClick={() => void handleSaveClick()}
              disabled={isSaving}
            >
              {isSaving ? 'Salvando...' : 'Salvar configuração'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
