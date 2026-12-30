import { render, screen } from '@testing-library/react'
import React from 'react'
import { describe, expect, it, vi } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'
import type { SuggestionRow } from '@/pages/time-entries/lib/time-entries-utils'

import { TimeEntriesColumnsProvider } from './time-entries-columns-context'
import { createTimeEntriesColumns } from './time-entries-table-columns'

function buildRow(overrides: Partial<SuggestionRow> = {}): SuggestionRow {
  return {
    id: '550e8400-e29b-41d4-a716-446655440000',
    correlationId: 'R7K2M9W4',
    connectionInstanceId: 'conn-1',
    dataSourceId: 'redmine',
    _deleted: false,
    syncStatus: 'synced',
    syncError: null,
    syncFailure: null,
    remoteId: '501',
    lastPulledAt: null,
    lastPushedAt: null,
    task: { id: 'conn-1::101' },
    activity: { id: '9', name: 'Desenvolvimento' },
    user: { id: '1', name: 'Dev' },
    startDate: '2026-12-29T09:00:00.000Z',
    endDate: '2026-12-29T10:00:00.000Z',
    timeSpent: 1,
    comments: 'Implementação de login',
    timeStatus: 'finished',
    type: 'manual',
    source: 'manual',
    createdAt: '2026-12-29T09:00:00.000Z',
    updatedAt: '2026-12-29T10:00:00.000Z',
    ...overrides,
  }
}

function renderCommentCell(row: SuggestionRow, isEditing: boolean) {
  const options = {
    activities: [],
    activitiesByConnection: {},
    tasksById: {},
    mappings: {},
    editingRows: isEditing ? { [row.id]: true } : {},
    tempData: {},
    getRowData: () => undefined,
    setEditingRows: vi.fn(),
    setTempData: vi.fn(),
    setRowBeingEdited: vi.fn(),
    setTaskLookupOpen: vi.fn(),
    onSaveRow: vi.fn(),
    onCancelEdit: vi.fn(),
    onDeleteRow: vi.fn(),
    onDuplicateRow: vi.fn(),
    onAcceptSuggestion: vi.fn(),
    onDismissSuggestion: vi.fn(),
    isGrouped: false,
  }
  const columns = createTimeEntriesColumns(options)
  const commentColumn = columns.find((col) => col.id === 'comments')

  if (!commentColumn || typeof commentColumn.cell !== 'function') {
    throw new Error('Comments column cell not found')
  }

  const Cell = commentColumn.cell as unknown as React.FC<{
    row: { original: SuggestionRow }
  }>

  return render(
    <TooltipProvider>
      <TimeEntriesColumnsProvider value={options}>
        <Cell row={{ original: row }} />
      </TimeEntriesColumnsProvider>
    </TooltipProvider>,
  )
}

describe('TimeEntries comment cell short correlation code display', () => {
  it('displays the 8-char Base32 code visibly alongside the comment in read mode without truncating', () => {
    renderCommentCell(buildRow(), false)

    const cell = screen.getByTestId('time-entry-comment-cell')
    expect(cell).toHaveTextContent('Implementação de login - R7K2M9W4')
    expect(cell).toHaveAttribute('title', 'Implementação de login - R7K2M9W4')
    expect(cell.className).not.toContain('truncate')
    expect(screen.getByTestId('time-entry-correlation-code')).toHaveTextContent(
      'R7K2M9W4',
    )
  })

  it('keeps the short code visible in edit mode without incorporating it into the editable input value', () => {
    renderCommentCell(buildRow(), true)

    const input = screen.getByTestId(
      'time-entry-comment-input',
    ) as HTMLInputElement
    expect(input.value).toBe('Implementação de login')
    expect(input.value).not.toContain('R7K2M9W4')
    expect(screen.getByTestId('time-entry-correlation-code')).toHaveTextContent(
      'R7K2M9W4',
    )
  })

  it('displays the short code even when the comment is empty', () => {
    renderCommentCell(buildRow({ comments: '' }), false)

    expect(screen.getByTestId('time-entry-correlation-code')).toHaveTextContent(
      'R7K2M9W4',
    )
  })

  it('does not render any correlation code badge for external entries without correlationId', () => {
    renderCommentCell(
      buildRow({
        correlationId: null,
        comments: 'Comentário externo sem código',
      }),
      false,
    )

    expect(screen.getByTestId('time-entry-comment-cell')).toHaveTextContent(
      'Comentário externo sem código',
    )
    expect(
      screen.queryByTestId('time-entry-correlation-code'),
    ).not.toBeInTheDocument()
  })

  it('preserves explicitly cleared comment in edit mode instead of snapping back to original', () => {
    const row = buildRow({ comments: 'Texto antigo' })
    const options = {
      activities: [],
      activitiesByConnection: {},
      tasksById: {},
      mappings: {},
      editingRows: { [row.id]: true },
      tempData: { [row.id]: { comments: '' } },
      getRowData: () => ({ comments: '' }),
      setEditingRows: vi.fn(),
      setTempData: vi.fn(),
      setRowBeingEdited: vi.fn(),
      setTaskLookupOpen: vi.fn(),
      onSaveRow: vi.fn(),
      onCancelEdit: vi.fn(),
      onDeleteRow: vi.fn(),
      onDuplicateRow: vi.fn(),
      onAcceptSuggestion: vi.fn(),
      onDismissSuggestion: vi.fn(),
      isGrouped: false,
    }
    const columns = createTimeEntriesColumns(options)
    const commentColumn = columns.find((col) => col.id === 'comments')

    if (!commentColumn || typeof commentColumn.cell !== 'function') {
      throw new Error('Comments column cell not found')
    }

    const Cell = commentColumn.cell as unknown as React.FC<{
      row: { original: SuggestionRow }
    }>

    render(
      <TooltipProvider>
        <TimeEntriesColumnsProvider value={options}>
          <Cell row={{ original: row }} />
        </TimeEntriesColumnsProvider>
      </TooltipProvider>,
    )

    const input = screen.getByTestId(
      'time-entry-comment-input',
    ) as HTMLInputElement
    expect(input.value).toBe('')
  })
})
