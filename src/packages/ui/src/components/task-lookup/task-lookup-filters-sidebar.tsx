'use client'

import { Clock, Filter, Plug, RotateCcw, User } from 'lucide-react'
import React from 'react'

import type {
  ConnectionFilterState,
  ConnectionMetadataById,
  TaskLookupConnectionOption,
  TaskLookupSortOrder,
} from '@/components/task-lookup/task-lookup-types'
import { getConnectionFilterState } from '@/components/task-lookup/task-lookup-types'
import { Checkbox } from '@/components/ui/checkbox'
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
import { cn } from '@/lib/utils'
import type { SyncMetadataItem } from '@/local-db/schemas/metadata-sync-schema'

interface MetadataMultiSelectProps {
  label: string
  placeholder: string
  items: readonly SyncMetadataItem[]
  selectedIds: string[]
  onChange: (nextIds: string[]) => void
  testId?: string
}

function MetadataMultiSelect({
  label,
  placeholder,
  items,
  selectedIds,
  onChange,
  testId,
}: MetadataMultiSelectProps) {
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
        <FacetedContent className="z-50 w-[256px]" align="end">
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

interface TaskLookupFiltersSidebarProps {
  open: boolean
  connections: readonly TaskLookupConnectionOption[]
  metadataByConnection: ConnectionMetadataById
  filtersByConnection: Record<string, ConnectionFilterState>
  sortOrder?: TaskLookupSortOrder
  onlyMyTasks: boolean
  activeFilterCount: number
  showSort?: boolean
  onSortOrderChange?: (order: TaskLookupSortOrder) => void
  onOnlyMyTasksChange: (value: boolean) => void
  onUpdateConnectionFilter: (
    connectionId: string,
    updater: (prev: ConnectionFilterState) => ConnectionFilterState,
  ) => void
  onResetAll: () => void
  className?: string
}

export function TaskLookupFiltersSidebar({
  open,
  connections,
  metadataByConnection,
  filtersByConnection,
  sortOrder = 'desc',
  onlyMyTasks,
  activeFilterCount,
  showSort = true,
  onSortOrderChange,
  onOnlyMyTasksChange,
  onUpdateConnectionFilter,
  onResetAll,
  className,
}: TaskLookupFiltersSidebarProps) {
  const enabledCount = connections.filter(
    (connection) =>
      getConnectionFilterState(filtersByConnection, connection.id).enabled,
  ).length

  return (
    <aside
      data-testid="task-lookup-filters-sidebar"
      aria-hidden={!open}
      className={cn(
        'bg-muted/20 flex shrink-0 flex-col overflow-hidden transition-[width,opacity] duration-200 ease-out',
        open
          ? 'border-border/40 w-[300px] border-l opacity-100'
          : 'pointer-events-none w-0 border-l-0 opacity-0',
        className,
      )}
    >
      {/* Sidebar Header */}
      <div className="border-border/30 flex shrink-0 items-center justify-between border-b px-3.5 py-3">
        <div className="flex items-center gap-2">
          <Filter className="text-muted-foreground size-3.5" />
          <span className="text-foreground text-xs font-semibold">Filtros</span>
        </div>

        {activeFilterCount > 0 && (
          <button
            type="button"
            data-testid="task-lookup-clear-filters-btn"
            onClick={onResetAll}
            className="text-muted-foreground hover:text-foreground inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors"
          >
            <RotateCcw className="size-3" />
            Limpar
          </button>
        )}
      </div>

      {/* Sidebar Scrollable Body */}
      <div className="min-h-0 flex-1 scrollbar-thin space-y-4 overflow-y-auto overscroll-contain p-3.5">
        {/* Global Section */}
        <section className="space-y-2.5">
          <h3 className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
            Geral
          </h3>

          {showSort && onSortOrderChange && (
            <div className="space-y-1">
              <span className="text-muted-foreground block text-[11px] font-medium">
                Ordenação
              </span>
              <Select
                value={sortOrder}
                onValueChange={(value) => {
                  if (value === 'desc' || value === 'asc') {
                    onSortOrderChange(value)
                  }
                }}
              >
                <SelectTrigger
                  data-testid="task-lookup-sort-select"
                  className="bg-background border-border/60 h-8 w-full text-xs font-medium shadow-none focus:ring-0"
                >
                  <div className="flex items-center gap-1.5">
                    <Clock className="text-muted-foreground size-3.5 shrink-0" />
                    <SelectValue placeholder="Ordenar por" />
                  </div>
                </SelectTrigger>
                <SelectContent align="end">
                  <SelectItem value="desc" className="text-xs">
                    Mais recentes primeiro
                  </SelectItem>
                  <SelectItem value="asc" className="text-xs">
                    Mais antigas primeiro
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <label className="border-border/60 bg-background hover:bg-accent/30 flex cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 py-2 transition-colors">
            <span className="text-foreground flex items-center gap-2 text-xs font-medium">
              <User className="text-muted-foreground size-3.5" />
              Somente minhas tarefas
            </span>
            <Checkbox
              data-testid="task-lookup-only-my-tasks-btn"
              checked={onlyMyTasks}
              onCheckedChange={(checked) => {
                onOnlyMyTasksChange(checked === true)
              }}
            />
          </label>
        </section>

        <div className="border-border/40 border-t" />

        {/* Per-Connection Isolated Sections */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
              Conexões
            </h3>
            <span className="text-muted-foreground text-[11px] tabular-nums">
              {enabledCount}/{connections.length} ativas
            </span>
          </div>

          {connections.length === 0 && (
            <p className="text-muted-foreground text-xs">
              Nenhuma conexão de tarefas disponível.
            </p>
          )}

          <div className="space-y-2.5">
            {connections.map((connection) => {
              const filter = getConnectionFilterState(
                filtersByConnection,
                connection.id,
              )
              const bundle = metadataByConnection.get(connection.id)
              const hasAnyMetadata =
                bundle !== undefined &&
                (bundle.statuses.length > 0 ||
                  bundle.priorities.length > 0 ||
                  bundle.trackers.length > 0 ||
                  bundle.roles.length > 0)

              return (
                <div
                  key={connection.id}
                  data-testid={`task-lookup-connection-section-${connection.id}`}
                  className={cn(
                    'border-border/50 bg-card/70 space-y-2.5 rounded-lg border p-2.5 transition-opacity',
                    !filter.enabled && 'opacity-60',
                  )}
                >
                  <label className="flex cursor-pointer items-start justify-between gap-2">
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
                      data-testid={`task-lookup-connection-toggle-${connection.id}`}
                      checked={filter.enabled}
                      disabled={connection.disabled}
                      onCheckedChange={(checked) => {
                        onUpdateConnectionFilter(connection.id, (prev) => ({
                          ...prev,
                          enabled: checked === true,
                        }))
                      }}
                      className="mt-0.5 shrink-0"
                    />
                  </label>

                  {!filter.enabled && (
                    <p className="border-border/40 text-muted-foreground border-t pt-2 text-[11px]">
                      Ocultada dos resultados
                    </p>
                  )}

                  {filter.enabled && hasAnyMetadata && bundle && (
                    <div className="border-border/40 space-y-2 border-t pt-2">
                      <MetadataMultiSelect
                        label="Status"
                        placeholder="Todos os status"
                        items={bundle.statuses}
                        selectedIds={filter.statusIds}
                        testId="task-lookup-status-filter"
                        onChange={(statusIds) => {
                          onUpdateConnectionFilter(connection.id, (prev) => ({
                            ...prev,
                            statusIds,
                          }))
                        }}
                      />

                      <MetadataMultiSelect
                        label="Prioridade"
                        placeholder="Todas as prioridades"
                        items={bundle.priorities}
                        selectedIds={filter.priorityIds}
                        testId={`task-lookup-priority-filter-${connection.id}`}
                        onChange={(priorityIds) => {
                          onUpdateConnectionFilter(connection.id, (prev) => ({
                            ...prev,
                            priorityIds,
                          }))
                        }}
                      />

                      <MetadataMultiSelect
                        label="Tipo"
                        placeholder="Todos os tipos"
                        items={bundle.trackers}
                        selectedIds={filter.trackerIds}
                        testId={`task-lookup-tracker-filter-${connection.id}`}
                        onChange={(trackerIds) => {
                          onUpdateConnectionFilter(connection.id, (prev) => ({
                            ...prev,
                            trackerIds,
                          }))
                        }}
                      />

                      <MetadataMultiSelect
                        label="Papel"
                        placeholder="Todos os papéis"
                        items={bundle.roles}
                        selectedIds={filter.roleIds}
                        testId={`task-lookup-role-filter-${connection.id}`}
                        onChange={(roleIds) => {
                          onUpdateConnectionFilter(connection.id, (prev) => ({
                            ...prev,
                            roleIds,
                          }))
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
    </aside>
  )
}
