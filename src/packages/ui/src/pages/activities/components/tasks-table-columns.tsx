'use client'

import type { ColumnDef, Row } from '@tanstack/react-table'
import {
  ArrowUpDown,
  CalendarIcon,
  CircleDashed,
  Clock,
  Ellipsis,
  ExternalLink,
  Eye,
  Text,
} from 'lucide-react'
import * as React from 'react'

import { SafeAddonLogo } from '@/components/addons-manager/addons-manager-view'
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatDate } from '@/lib/format'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'

interface StatusOption {
  readonly id: string
  readonly name: string
}

interface PriorityOption {
  readonly id: string
  readonly name: string
}

interface GetTasksTableColumnsProps {
  readonly allstatus: readonly StatusOption[]
  readonly allPriorities: readonly PriorityOption[]
  readonly statusCounts: Record<string, number>
  readonly priorityCounts: Record<string, number>
  readonly estimatedHoursRange: { readonly min: number; readonly max: number }
  readonly providerLogoByDataSourceId: ReadonlyMap<string, string>
  readonly onInspectTask: (task: SyncTaskRxDBDTO) => void
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function getTasksTableColumns({
  allstatus,
  allPriorities,
  statusCounts,
  priorityCounts,
  estimatedHoursRange,
  providerLogoByDataSourceId,
  onInspectTask,
}: GetTasksTableColumnsProps): ColumnDef<SyncTaskRxDBDTO>[] {
  return [
    {
      id: 'select',
      header: ({ table }) => (
        <Checkbox
          aria-label="Selecionar todos"
          className="translate-y-0.5"
          checked={
            table.getIsAllPageRowsSelected() ||
            (table.getIsSomePageRowsSelected() && 'indeterminate')
          }
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          aria-label="Selecionar linha"
          className="translate-y-0.5"
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
        />
      ),
      enableSorting: false,
      enableHiding: false,
      size: 36,
    },
    {
      id: 'sourceId',
      accessorKey: 'sourceId',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Tarefa" />
      ),
      cell: ({ row }) => {
        const task = row.original
        const logoUrl = providerLogoByDataSourceId.get(task.dataSourceId)

        return (
          <button
            type="button"
            data-testid={`backlog-task-id-${task.sourceId}`}
            onClick={() => onInspectTask(task)}
            className="hover:text-primary flex cursor-pointer items-center gap-1.5 text-left transition-colors"
          >
            <span
              data-testid={`backlog-task-provider-icon-${task.sourceId}`}
              className="bg-muted/60 border-border/60 flex size-4.5 shrink-0 items-center justify-center overflow-hidden rounded-sm border p-0.5"
              title={task.dataSourceId}
            >
              <SafeAddonLogo
                src={logoUrl}
                alt={task.dataSourceId}
                className="size-full object-contain"
                fallbackIconClassName="size-2.5 text-muted-foreground"
              />
            </span>
            <span className="text-muted-foreground font-mono text-xs font-medium tabular-nums">
              #{task.sourceId}
            </span>
          </button>
        )
      },
      meta: {
        label: 'Tarefa',
      },
      enableSorting: true,
      enableHiding: false,
      size: 112,
    },
    {
      id: 'title',
      accessorKey: 'title',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Título" />
      ),
      cell: ({ row }) => {
        const task = row.original

        return (
          <button
            type="button"
            onClick={() => onInspectTask(task)}
            className="group/title flex w-full min-w-0 cursor-pointer items-center gap-2 text-left"
          >
            {task.projectName && (
              <Badge
                variant="outline"
                className="bg-muted/40 text-muted-foreground border-border/60 max-w-[180px] shrink-0 truncate rounded-sm px-1.5 py-0 text-[10px] font-normal"
              >
                {task.projectName}
              </Badge>
            )}
            <span className="text-foreground group-hover/title:text-primary max-w-[460px] truncate text-[13px] font-medium transition-colors">
              {task.title}
            </span>
          </button>
        )
      },
      meta: {
        label: 'Título',
        placeholder: 'Buscar por #ID ou título...',
        variant: 'text',
        icon: Text,
      },
      enableColumnFilter: true,
    },
    {
      id: 'status',
      accessorFn: (row) => row.status?.name ?? '',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Status" />
      ),
      cell: ({ row }) => {
        const statusName = row.original.status?.name
        if (!statusName) return null

        return (
          <Badge
            variant="secondary"
            className="bg-muted/70 text-foreground/90 border-border/60 h-5 max-w-[150px] truncate rounded-sm border px-2 text-[11px] font-medium"
          >
            {statusName}
          </Badge>
        )
      },
      meta: {
        label: 'Status',
        variant: 'multiSelect',
        options: allstatus.map((status) => ({
          label: status.name,
          value: status.name,
          count: statusCounts[status.name] || 0,
        })),
        icon: CircleDashed,
      },
      enableColumnFilter: true,
      enableSorting: true,
    },
    {
      id: 'priority',
      accessorFn: (row) => row.priority?.name ?? '',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Prioridade" />
      ),
      cell: ({ row }) => {
        const priorityName = row.original.priority?.name
        if (!priorityName) return null

        return (
          <Badge
            variant="outline"
            className="bg-muted/40 text-muted-foreground border-border/60 h-5 max-w-[110px] truncate rounded-sm px-2 text-[11px] font-normal"
          >
            {priorityName}
          </Badge>
        )
      },
      meta: {
        label: 'Prioridade',
        variant: 'multiSelect',
        options: allPriorities.map((priority) => ({
          label: priority.name,
          value: priority.name,
          count: priorityCounts[priority.name] || 0,
        })),
        icon: ArrowUpDown,
      },
      enableColumnFilter: true,
      enableSorting: true,
    },
    {
      id: 'assignedTo',
      accessorFn: (row) => row.assignedTo?.name ?? '',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Responsável" />
      ),
      cell: ({ row }) => {
        const assigneeName = row.original.assignedTo?.name
        if (!assigneeName) {
          return (
            <span className="text-muted-foreground/60 text-xs italic">
              Sem responsável
            </span>
          )
        }

        return (
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="bg-primary/15 text-primary flex size-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold">
              {getInitials(assigneeName)}
            </span>
            <span className="text-muted-foreground max-w-[140px] truncate text-xs">
              {assigneeName}
            </span>
          </div>
        )
      },
      meta: {
        label: 'Responsável',
      },
      enableSorting: true,
      enableColumnFilter: false,
    },
    {
      id: 'estimatedHours',
      accessorFn: (row) =>
        row.estimatedTimes?.reduce((acc, curr) => acc + curr.hours, 0) || 0,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Estimado" />
      ),
      cell: ({ cell }) => {
        const estimatedHours = cell.getValue<number>()
        return (
          <div className="text-muted-foreground w-16 text-right font-mono text-xs tabular-nums">
            {estimatedHours.toFixed(2)}h
          </div>
        )
      },
      meta: {
        label: 'Horas estimadas',
        variant: 'range',
        range: [estimatedHoursRange.min, estimatedHoursRange.max],
        unit: 'h',
        icon: Clock,
      },
      enableColumnFilter: true,
      enableSorting: true,
    },
    {
      id: 'spentHours',
      accessorKey: 'spentHours',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Gasto" />
      ),
      cell: ({ cell }) => {
        const spentHours = cell.getValue<number>() || 0
        return (
          <div className="text-muted-foreground w-16 text-right font-mono text-xs tabular-nums">
            {spentHours.toFixed(2)}h
          </div>
        )
      },
      meta: {
        label: 'Horas gastas',
        variant: 'range',
      },
      enableSorting: true,
      enableColumnFilter: false,
    },
    {
      id: 'createdAt',
      accessorKey: 'createdAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Criada em" />
      ),
      cell: ({ cell }) => (
        <span className="text-muted-foreground font-mono text-xs tabular-nums">
          {formatDate(cell.getValue<string>())}
        </span>
      ),
      meta: {
        label: 'Criada em',
        variant: 'dateRange',
        icon: CalendarIcon,
      },
      enableColumnFilter: true,
      enableSorting: true,
    },
    {
      id: 'actions',
      cell: function Cell({ row }: { row: Row<SyncTaskRxDBDTO> }) {
        const task = row.original

        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                aria-label="Abrir menu da tarefa"
                variant="ghost"
                className="data-[state=open]:bg-muted flex size-8 cursor-pointer p-0"
              >
                <Ellipsis className="size-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem
                className="cursor-pointer gap-2"
                onSelect={() => onInspectTask(task)}
              >
                <Eye className="size-3.5" />
                Ver detalhes
              </DropdownMenuItem>

              {task.url && (
                <DropdownMenuItem asChild className="cursor-pointer gap-2">
                  <a href={task.url} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-3.5" />
                    Abrir no provedor
                  </a>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )
      },
      size: 40,
    },
  ]
}
