'use client'

import {
  ColumnDef,
  ExpandedState,
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  OnChangeFn,
  Row,
  useReactTable,
} from '@tanstack/react-table'
import React from 'react'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { SuggestionRow } from '@/pages/time-entries/lib/time-entries-utils'

interface DataTableProps {
  columns: ColumnDef<SuggestionRow>[]
  data: SuggestionRow[]
  expanded?: ExpandedState
  onExpandedChange?: OnChangeFn<ExpandedState>
  getRowClassName?: (row: SuggestionRow, depth: number) => string
  onRowClick?: (row: SuggestionRow) => void
  onRowDoubleClick?: (row: SuggestionRow) => void
  focusedRowId?: string | null
  editingRowIds?: Record<string, boolean>
  compact?: boolean
}

function isInteractiveElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false

  return Boolean(
    target.closest(
      'button, a, input, textarea, select, [role="button"], [role="combobox"], [role="menuitem"]',
    ),
  )
}

function areSuggestionRowsEqual(
  prev: SuggestionRow,
  next: SuggestionRow,
): boolean {
  if (prev === next) return true
  if (prev.id !== next.id) return false
  if (prev.updatedAt !== next.updatedAt) return false
  if (prev.task?.id !== next.task?.id) return false
  if (prev.taskData?.id !== next.taskData?.id) return false
  if (prev.activity?.id !== next.activity?.id) return false
  if (prev.activity?.name !== next.activity?.name) return false
  if (prev.comments !== next.comments) return false
  if (prev.startDate !== next.startDate) return false
  if (prev.endDate !== next.endDate) return false
  if (prev.timeSpent !== next.timeSpent) return false
  if (prev.timeStatus !== next.timeStatus) return false
  if (prev.syncStatus !== next.syncStatus) return false
  if (prev.syncError !== next.syncError) return false
  if (prev.lastPulledAt !== next.lastPulledAt) return false
  if (prev.lastPushedAt !== next.lastPushedAt) return false
  if (prev.isDraft !== next.isDraft) return false
  if (prev.isSuggestion !== next.isSuggestion) return false
  if (prev.connectionInstanceId !== next.connectionInstanceId) return false

  const prevSubs = prev.subRows
  const nextSubs = next.subRows
  const prevLen = prevSubs ? prevSubs.length : 0
  const nextLen = nextSubs ? nextSubs.length : 0
  if (prevLen !== nextLen) return false

  if (prevSubs && nextSubs) {
    for (let i = 0; i < prevLen; i++) {
      const pSub = prevSubs[i]
      const nSub = nextSubs[i]
      if (pSub.id !== nSub.id) return false
      if (pSub.timeSpent !== nSub.timeSpent) return false
      if (pSub.timeStatus !== nSub.timeStatus) return false
      if (pSub.activity?.id !== nSub.activity?.id) return false
    }
  }

  return true
}

interface MemoizedTableRowProps {
  row: Row<SuggestionRow>
  original: SuggestionRow
  depth: number
  isGroupMaster: boolean
  isFocused: boolean
  isEditingRow: boolean
  isExpanded: boolean
  compact: boolean
  rowClassName: string
  onRowClick?: (row: SuggestionRow) => void
  onRowDoubleClick?: (row: SuggestionRow) => void
}

const MemoizedTableRow = React.memo(
  function MemoizedTableRow({
    row,
    original,
    depth,
    isGroupMaster,
    isFocused,
    isEditingRow,
    isExpanded,
    compact,
    rowClassName,
    onRowClick,
    onRowDoubleClick,
  }: MemoizedTableRowProps) {
    return (
      <TableRow
        data-testid="time-entry-row"
        data-entry-id={original.id}
        data-focused={isFocused ? 'true' : 'false'}
        data-editing={isEditingRow ? 'true' : 'false'}
        data-is-suggestion={
          original.isSuggestion || original.timeStatus === 'suggestion'
            ? 'true'
            : 'false'
        }
        data-state={isExpanded ? 'expanded' : 'collapsed'}
        onClick={(event) => {
          if (isGroupMaster) return
          if (isInteractiveElement(event.target)) return
          onRowClick?.(original)
        }}
        onDoubleClick={(event) => {
          if (isGroupMaster) return
          if (isInteractiveElement(event.target)) return
          onRowDoubleClick?.(original)
        }}
        className={cn(
          'group transition-colors select-none',
          isExpanded && 'bg-muted/10',
          depth > 0 && 'italic',
          rowClassName,
          isEditingRow &&
            'bg-primary/[0.04] hover:bg-primary/[0.06] dark:bg-primary/[0.08] border-l-primary/70 border-l-2 not-italic',
          isFocused && 'ring-primary/35 bg-muted/45 ring-1 ring-inset',
        )}
      >
        {row.getVisibleCells().map((cell) => {
          const isHiddenOnCompact = compact && cell.column.id === 'createdAt'

          return (
            <TableCell
              key={cell.id}
              style={{ width: cell.column.getSize() }}
              className={cn(
                'border-border/40 border-b',
                compact ? 'py-1 text-[11px]' : 'py-2 text-sm',
                cell.column.id === 'actions' && 'px-0 pr-1',
                cell.column.id === 'syncStatus' &&
                  (compact ? 'px-2' : 'px-2.5'),
                cell.column.id !== 'actions' &&
                  cell.column.id !== 'syncStatus' &&
                  'px-1.5',
                isHiddenOnCompact && 'hidden',
                !compact &&
                  cell.column.id === 'createdAt' &&
                  'hidden md:table-cell',
                !compact &&
                  cell.column.id === 'syncStatus' &&
                  'hidden sm:table-cell',
                cell.column.id === 'comments' && 'min-w-0 overflow-hidden',
                cell.column.id === 'hours' && 'shrink-0 whitespace-nowrap',
              )}
            >
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </TableCell>
          )
        })}
      </TableRow>
    )
  },
  (prev, next) => {
    if (prev.depth !== next.depth) return false
    if (prev.isGroupMaster !== next.isGroupMaster) return false
    if (prev.isFocused !== next.isFocused) return false
    if (prev.isEditingRow !== next.isEditingRow) return false
    if (prev.isExpanded !== next.isExpanded) return false
    if (prev.compact !== next.compact) return false
    if (prev.rowClassName !== next.rowClassName) return false
    if (prev.onRowClick !== next.onRowClick) return false
    if (prev.onRowDoubleClick !== next.onRowDoubleClick) return false
    return areSuggestionRowsEqual(prev.original, next.original)
  },
)

export const DataTable = React.memo(function DataTable({
  columns,
  data,
  expanded = {},
  onExpandedChange,
  getRowClassName,
  onRowClick,
  onRowDoubleClick,
  focusedRowId,
  editingRowIds,
  compact = false,
}: DataTableProps) {
  const onRowClickRef = React.useRef(onRowClick)
  onRowClickRef.current = onRowClick

  const onRowDoubleClickRef = React.useRef(onRowDoubleClick)
  onRowDoubleClickRef.current = onRowDoubleClick

  const stableOnRowClick = React.useCallback((row: SuggestionRow) => {
    onRowClickRef.current?.(row)
  }, [])

  const stableOnRowDoubleClick = React.useCallback((row: SuggestionRow) => {
    onRowDoubleClickRef.current?.(row)
  }, [])

  const table = useReactTable({
    data,
    columns,
    state: {
      expanded,
    },
    onExpandedChange,
    autoResetExpanded: false,
    getCoreRowModel: getCoreRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    getSubRows: (row) => row.subRows,
    getRowId: (row) => row.id,
  })

  return (
    <div
      className={cn(
        'bg-background w-full rounded-md border shadow-sm',
        compact ? 'overflow-x-hidden' : 'overflow-x-auto overscroll-x-contain',
      )}
    >
      <Table
        className={cn(
          'w-full table-fixed',
          compact ? 'w-full' : 'min-w-[820px]',
        )}
      >
        <TableHeader className="bg-muted/30">
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id} className="hover:bg-transparent">
              {headerGroup.headers.map((header) => {
                const isHiddenOnCompact = compact && header.id === 'createdAt'

                return (
                  <TableHead
                    key={header.id}
                    style={{ width: header.getSize() }}
                    className={cn(
                      'text-muted-foreground font-bold tracking-wider uppercase',
                      header.id === 'actions' && 'px-0 pr-1',
                      header.id === 'syncStatus' &&
                        (compact
                          ? 'px-2 py-1 text-[10px]'
                          : 'px-2.5 py-3 text-[10px]'),
                      header.id !== 'actions' &&
                        header.id !== 'syncStatus' &&
                        (compact
                          ? 'px-1.5 py-1 text-[10px]'
                          : 'px-2 py-3 text-[10px]'),
                      isHiddenOnCompact && 'hidden',
                      !compact &&
                        header.id === 'createdAt' &&
                        'hidden md:table-cell',
                      !compact &&
                        header.id === 'syncStatus' &&
                        'hidden sm:table-cell',
                    )}
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                  </TableHead>
                )
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => {
              const isGroupMaster =
                (row.original.subRows?.length ?? 0) > 1 && !row.getParentRow()
              const isFocused =
                !isGroupMaster &&
                Boolean(focusedRowId && focusedRowId === row.original.id)
              const isEditingRow =
                !isGroupMaster &&
                Boolean(
                  row.original.isDraft ||
                  (editingRowIds && editingRowIds[row.original.id]),
                )
              const isExpanded = row.getIsExpanded()
              const rowClassName = getRowClassName
                ? getRowClassName(row.original, row.depth)
                : ''

              return (
                <MemoizedTableRow
                  key={row.id}
                  row={row}
                  original={row.original}
                  depth={row.depth}
                  isGroupMaster={isGroupMaster}
                  isFocused={isFocused}
                  isEditingRow={isEditingRow}
                  isExpanded={isExpanded}
                  compact={compact}
                  rowClassName={rowClassName}
                  onRowClick={stableOnRowClick}
                  onRowDoubleClick={stableOnRowDoubleClick}
                />
              )
            })
          ) : (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                className="text-muted-foreground h-24 text-center text-sm"
              >
                Nenhum registro para exibir.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
})
