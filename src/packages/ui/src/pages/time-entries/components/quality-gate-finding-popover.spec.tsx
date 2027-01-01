import {
  QUALITY_GATE_BLOCKED_ERROR_KEY,
  type QualityGateDayEvaluation,
  type QualityGateEntryEvaluation,
} from '@rastrokit/application'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'
import type { SuggestionRow } from '@/pages/time-entries/lib/time-entries-utils'

vi.mock('@/contexts/DataSourceConnectionsContext', () => ({
  useDataSourceConnections: () => ({
    connections: [],
    dataSourceConnections: [],
  }),
}))

import { buildAutoFixUpdatesForEntry } from '../time-entries-page'
import {
  MAX_OVERRIDE_REASON_LENGTH,
  QualityGateFindingPopover,
} from './quality-gate-finding-popover'
import { SyncStatusCell } from './sync-status-cell'
import { TimeEntriesColumnsProvider } from './time-entries-columns-context'
import { TimeEntriesDayCard } from './time-entries-day-card'
import { TimeEntriesHeader } from './time-entries-header'
import {
  type CreateColumnsOptions,
  createTimeEntriesColumns,
} from './time-entries-table-columns'

function makeEvaluation(
  overrides: Partial<QualityGateEntryEvaluation> = {},
): QualityGateEntryEvaluation {
  return {
    entryId: 'entry-1',
    contentFingerprint: 'qg1_abcd1234_99',
    status: 'blocked',
    isPushBlocked: true,
    findings: [
      {
        ruleId: 'rounding-increment',
        severity: 'error',
        title: 'Duração fora do incremento contratual',
        message: 'Duração de 23m não é múltipla de 15 min.',
        overridden: false,
        quickFixes: [
          {
            kind: 'round_duration',
            label: 'Arredondar para 30m',
            targetSeconds: 1800,
            newEndDate: '2026-12-15T15:30:00.000Z',
          },
        ],
      },
    ],
    activeErrorRuleIds: ['rounding-increment'],
    activeWarningRuleIds: [],
    overrideReceipt: null,
    allowOverrideWithReason: true,
    minOverrideReasonLength: 10,
    ...overrides,
  }
}

function makeRow(overrides: Partial<SuggestionRow> = {}): SuggestionRow {
  return {
    id: 'entry-1',
    dataSourceId: 'redmine',
    connectionInstanceId: 'conn-1',
    syncStatus: 'pending_push',
    syncError: null,
    syncFailure: null,
    remoteId: null,
    lastPulledAt: null,
    lastPushedAt: null,
    task: { id: '76589' },
    activity: { id: '14', name: 'Desenvolvimento' },
    user: { id: 'u-1', name: 'Dev' },
    startDate: '2026-12-15T15:00:00.000Z',
    endDate: '2026-12-15T15:23:00.000Z',
    timeSpent: 0.3833,
    comments: 'Ajuste em regra fiscal',
    timeStatus: 'finished',
    type: 'manual',
    createdAt: '2026-12-15T15:00:00.000Z',
    updatedAt: '2026-12-15T15:23:00.000Z',
    _deleted: false,
    ...overrides,
  } as SuggestionRow
}

describe('QualityGateFindingPopover', () => {
  it('returns null when status is pass and there are no findings', () => {
    const passEval = makeEvaluation({
      status: 'pass',
      isPushBlocked: false,
      findings: [],
      activeErrorRuleIds: [],
      activeWarningRuleIds: [],
    })

    const { container } = render(
      <QualityGateFindingPopover evaluation={passEval} entryId="entry-1" />,
    )

    expect(container.firstChild).toBeNull()
  })

  it('renders blocked badge, opens findings popover, and invokes 1-click quick-fix callback', async () => {
    const onApplyQuickFix = vi.fn().mockResolvedValue(undefined)
    const evaluation = makeEvaluation()

    render(
      <QualityGateFindingPopover
        evaluation={evaluation}
        entryId="entry-1"
        onApplyQuickFix={onApplyQuickFix}
      />,
    )

    const trigger = screen.getByTestId('quality-gate-blocked-badge')
    expect(trigger).toBeInTheDocument()

    fireEvent.click(trigger)

    expect(
      screen.getByText('Retido pelas regras de qualidade'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Duração fora do incremento contratual'),
    ).toBeInTheDocument()
    expect(screen.getByText('Bloqueio')).toBeInTheDocument()

    const quickFixBtn = screen.getByTestId(
      'quality-gate-quickfix-round_duration',
    )
    fireEvent.click(quickFixBtn)

    await waitFor(() => {
      expect(onApplyQuickFix).toHaveBeenCalledTimes(1)
      expect(onApplyQuickFix).toHaveBeenCalledWith(
        'entry-1',
        evaluation.findings[0]?.quickFixes[0],
      )
    })
  })

  it('validates minimum override reason length and submits override receipt', async () => {
    const onApproveOverride = vi.fn().mockResolvedValue(undefined)
    const evaluation = makeEvaluation({
      minOverrideReasonLength: 12,
      allowOverrideWithReason: true,
    })

    render(
      <QualityGateFindingPopover
        evaluation={evaluation}
        entryId="entry-1"
        onApproveOverride={onApproveOverride}
      />,
    )

    fireEvent.click(screen.getByTestId('quality-gate-blocked-badge'))

    const input = screen.getByTestId('quality-gate-override-reason-input')
    const submitBtn = screen.getByTestId('quality-gate-override-submit-btn')

    expect(input).toHaveAttribute(
      'maxlength',
      String(MAX_OVERRIDE_REASON_LENGTH),
    )
    expect(submitBtn).toBeDisabled()

    fireEvent.change(input, { target: { value: 'curto' } })
    expect(submitBtn).toBeDisabled()

    fireEvent.change(input, {
      target: { value: '  Aprovado pelo gestor do projeto  ' },
    })
    expect(submitBtn).not.toBeDisabled()

    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(onApproveOverride).toHaveBeenCalledTimes(1)
      expect(onApproveOverride).toHaveBeenCalledWith({
        entryId: 'entry-1',
        ruleIds: ['rounding-increment'],
        reason: 'Aprovado pelo gestor do projeto',
        contentFingerprint: 'qg1_abcd1234_99',
        approvedAt: expect.any(String),
      })
    })
  })

  it('hides override section when allowOverrideWithReason is false', () => {
    const evaluation = makeEvaluation({
      allowOverrideWithReason: false,
    })

    render(
      <QualityGateFindingPopover
        evaluation={evaluation}
        entryId="entry-1"
        onApproveOverride={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByTestId('quality-gate-blocked-badge'))

    expect(
      screen.queryByTestId('quality-gate-override-reason-input'),
    ).not.toBeInTheDocument()
  })

  it('renders warn badge for warning-only evaluations without override form', () => {
    const warnEval = makeEvaluation({
      status: 'warn',
      isPushBlocked: false,
      activeErrorRuleIds: [],
      activeWarningRuleIds: ['forbidden-vague-terms'],
      findings: [
        {
          ruleId: 'forbidden-vague-terms',
          severity: 'warn',
          title: 'Descrição vaga (risco de glosa)',
          message: 'O comentário "ajustes" é genérico demais.',
          overridden: false,
          quickFixes: [
            {
              kind: 'focus_comment',
              label: 'Substituir por contexto da tarefa',
              suggestedComment: 'Desenvolvimento em Correção de webhook',
            },
          ],
        },
      ],
    })

    render(
      <QualityGateFindingPopover
        evaluation={warnEval}
        entryId="entry-1"
        onApproveOverride={vi.fn()}
      />,
    )

    const trigger = screen.getByTestId('quality-gate-warn-badge')
    expect(trigger).toBeInTheDocument()

    fireEvent.click(trigger)

    expect(screen.getByText('Avisos de qualidade')).toBeInTheDocument()
    expect(screen.getByText('Aviso')).toBeInTheDocument()
    expect(
      screen.queryByTestId('quality-gate-override-reason-input'),
    ).not.toBeInTheDocument()
  })

  it('renders overridden badge and displays saved justification reason', () => {
    const overriddenEval = makeEvaluation({
      status: 'overridden',
      isPushBlocked: false,
      activeErrorRuleIds: [],
      findings: [
        {
          ruleId: 'max-entry-duration',
          severity: 'error',
          title: 'Possível block billing',
          message: 'Bloco único de 5h excede o limite de 4h.',
          overridden: true,
          quickFixes: [],
        },
      ],
      overrideReceipt: {
        entryId: 'entry-1',
        ruleIds: ['max-entry-duration'],
        reason:
          'Sessão contínua de migração autorizada em janela de manutenção',
        contentFingerprint: 'qg1_abcd1234_99',
        approvedAt: '2026-12-15T18:00:00.000Z',
      },
    })

    render(
      <QualityGateFindingPopover
        evaluation={overriddenEval}
        entryId="entry-1"
      />,
    )

    const trigger = screen.getByTestId('quality-gate-overridden-badge')
    expect(trigger).toBeInTheDocument()

    fireEvent.click(trigger)

    expect(screen.getByText('Liberado com justificativa')).toBeInTheDocument()
    expect(screen.getByText('Justificado')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Sessão contínua de migração autorizada em janela de manutenção',
      ),
    ).toBeInTheDocument()
  })
})

describe('Quality Gate Integration in SyncStatusCell, DayCard & Header', () => {
  it('renders retention indicator in SyncStatusCell without mixing Quality Gate popover when syncFailure is QUALITY_GATE_BLOCKED', () => {
    const blockedRow = makeRow({
      syncStatus: 'error',
      syncError:
        'Retido pelas regras de qualidade: Duração fora do incremento.',
      syncFailure: {
        messageKey: QUALITY_GATE_BLOCKED_ERROR_KEY,
        statusCode: 422,
        details: { rules: ['rounding-increment'] },
      },
    })
    const evaluation = makeEvaluation()

    render(
      <TooltipProvider>
        <SyncStatusCell
          original={blockedRow}
          isGroupMaster={false}
          qualityGateEvaluation={evaluation}
        />
      </TooltipProvider>,
    )

    expect(
      screen.getByTestId('sync-status-quality-gate-blocked'),
    ).toBeInTheDocument()
    expect(screen.queryByTestId('sync-status-error')).not.toBeInTheDocument()
    expect(
      screen.queryByTestId('quality-gate-blocked-badge'),
    ).not.toBeInTheDocument()
  })

  it('keeps SyncStatusCell focused on pending_push without inline Quality Gate warn badge', () => {
    const row = makeRow({ syncStatus: 'pending_push' })
    const warnEval = makeEvaluation({
      status: 'warn',
      isPushBlocked: false,
      activeErrorRuleIds: [],
      activeWarningRuleIds: ['min-comment-length'],
      findings: [
        {
          ruleId: 'min-comment-length',
          severity: 'warn',
          title: 'Descrição muito curta',
          message: 'Comentário abaixo do mínimo.',
          overridden: false,
          quickFixes: [],
        },
      ],
    })

    render(
      <TooltipProvider>
        <SyncStatusCell
          original={row}
          isGroupMaster={false}
          qualityGateEvaluation={warnEval}
        />
      </TooltipProvider>,
    )

    expect(screen.getByTestId('sync-status-pending-push')).toBeInTheDocument()
    expect(
      screen.queryByTestId('quality-gate-warn-badge'),
    ).not.toBeInTheDocument()
  })

  it('renders Day Compliance Pill in TimeEntriesDayCard and triggers day auto-fix', async () => {
    const onAutoFixDay = vi.fn().mockResolvedValue(undefined)
    const dayKey = '2026-12-15'
    const dayEvaluation: QualityGateDayEvaluation = {
      dateKey: dayKey,
      entriesById: {
        'entry-1': makeEvaluation(),
      },
      totalBlocked: 1,
      totalWarnings: 2,
      totalOverridden: 0,
      totalAutoFixable: 1,
    }

    render(
      <TooltipProvider>
        <TimeEntriesDayCard
          day={new Date(2026, 11, 15, 12, 0, 0)}
          entries={[]}
          columns={[]}
          expandedRows={{}}
          onExpandedChange={vi.fn()}
          qualityGateDayEvaluation={dayEvaluation}
          onAutoFixDayQualityGate={onAutoFixDay}
        />
      </TooltipProvider>,
    )

    const pill = screen.getByTestId(`day-quality-gate-pill-${dayKey}`)
    expect(pill).toHaveTextContent('1 bloqueio · 2 avisos')

    fireEvent.click(pill)

    const autoFixBtn = screen.getByTestId(
      `day-quality-gate-autofix-btn-${dayKey}`,
    )
    expect(autoFixBtn).toHaveTextContent('Corrigir auto-fixáveis (1)')

    fireEvent.click(autoFixBtn)

    await waitFor(() => {
      expect(onAutoFixDay).toHaveBeenCalledTimes(1)
      expect(onAutoFixDay).toHaveBeenCalledWith(dayKey)
    })
  })

  it('renders Quality Gate settings shortcut in TimeEntriesHeader when not compact', () => {
    const onOpenSettings = vi.fn()

    render(
      <TimeEntriesHeader
        range={{
          from: new Date('2026-12-10T00:00:00.000Z'),
          to: new Date('2026-12-15T23:59:59.000Z'),
        }}
        onRangeChange={vi.fn()}
        hasActiveQualityGate={true}
        onOpenQualityGateSettings={onOpenSettings}
      />,
    )

    const btn = screen.getByTestId('time-entries-quality-gate-btn')
    expect(btn).toBeInTheDocument()
    expect(btn).toHaveTextContent('Qualidade')

    fireEvent.click(btn)
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
  })

  it('renders 1-click Reenviar button instead of dead-end Gate badge when QUALITY_GATE_BLOCKED is resolved externally', async () => {
    const onRetrySync = vi.fn().mockResolvedValue(undefined)
    const previouslyBlockedRow = makeRow({
      syncStatus: 'error',
      syncError: 'Retido pelas regras de qualidade: Teto diário excedido.',
      syncFailure: {
        messageKey: QUALITY_GATE_BLOCKED_ERROR_KEY,
        statusCode: 422,
        details: { rules: ['max-daily-hours'] },
      },
    })
    const resolvedEval = makeEvaluation({
      status: 'pass',
      isPushBlocked: false,
      findings: [],
      activeErrorRuleIds: [],
      activeWarningRuleIds: [],
    })

    render(
      <TooltipProvider>
        <SyncStatusCell
          original={previouslyBlockedRow}
          isGroupMaster={false}
          qualityGateEvaluation={resolvedEval}
          onRetrySync={onRetrySync}
        />
      </TooltipProvider>,
    )

    expect(screen.getByTestId('sync-status-error')).toBeInTheDocument()
    expect(
      screen.queryByTestId('sync-status-quality-gate-blocked'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByTestId('quality-gate-blocked-badge'),
    ).not.toBeInTheDocument()

    const retryBtn = screen.getByTestId('sync-status-retry-button')
    fireEvent.click(retryBtn)

    await waitFor(() => {
      expect(onRetrySync).toHaveBeenCalledTimes(1)
      expect(onRetrySync).toHaveBeenCalledWith('entry-1')
    })

    // Em modo de edição, não exibe o botão de retry antes de salvar
    render(
      <TooltipProvider>
        <SyncStatusCell
          original={previouslyBlockedRow}
          isGroupMaster={false}
          qualityGateEvaluation={resolvedEval}
          isEditing
          onRetrySync={onRetrySync}
        />
      </TooltipProvider>,
    )

    expect(
      screen.getByTestId('sync-status-quality-gate-blocked'),
    ).toBeInTheDocument()
  })

  it('preserves larger targetSeconds and composes sanitized + prefixed comment in buildAutoFixUpdatesForEntry', () => {
    const row = makeRow({
      task: { id: 'conn-1::76589' },
      comments: 'Deploy em https://internal.corp/secret',
      timeSpent: 0.0333,
    })
    const evaluation = makeEvaluation({
      findings: [
        {
          ruleId: 'rounding-increment',
          severity: 'error',
          title: 'Duração fora do incremento contratual',
          message: 'Duração de 2m não é múltipla de 15 min.',
          overridden: false,
          quickFixes: [
            {
              kind: 'round_duration',
              label: 'Arredondar para 15m',
              targetSeconds: 900,
              newEndDate: '2026-12-15T15:15:00.000Z',
            },
          ],
        },
        {
          ruleId: 'min-entry-duration',
          severity: 'error',
          title: 'Micro-apontamento abaixo do mínimo',
          message: 'Entrada de 2m está abaixo do mínimo de 5 min.',
          overridden: false,
          quickFixes: [
            {
              kind: 'adjust_min_duration',
              label: 'Ajustar para 5m',
              targetSeconds: 300,
              newEndDate: '2026-12-15T15:05:00.000Z',
            },
          ],
        },
        {
          ruleId: 'privacy-forbidden-patterns',
          severity: 'error',
          title: 'Dado sensível ou interno detectado',
          message: 'Remova URLs internas.',
          overridden: false,
          quickFixes: [
            {
              kind: 'sanitize_comment',
              label: 'Sanitizar comentário',
              sanitizedComment: 'Deploy em ambiente de homologação',
              matchedTokens: ['https://internal.corp/secret'],
            },
          ],
        },
        {
          ruleId: 'require-task-reference',
          severity: 'error',
          title: 'Referência da tarefa ausente no comentário',
          message: 'Cite o identificador da tarefa.',
          overridden: false,
          quickFixes: [
            {
              kind: 'prefix_task_reference',
              label: 'Inserir referência da tarefa',
              updatedComment: '#76589 — Deploy em https://internal.corp/secret',
            },
          ],
        },
      ],
    })

    const updates = buildAutoFixUpdatesForEntry(row, evaluation)

    expect(updates).not.toBeNull()
    expect(updates?.timeSpent).toBe(0.25)
    expect(updates?.endDate).toBe('2026-12-15T15:15:00.000Z')
    expect(updates?.comments).toBe('#76589 — Deploy em ambiente de homologação')
  })

  it('never renders green pass shield for suggestion or running rows and hides QG column when disabled', () => {
    const suggestionRow = makeRow({
      id: 'sug-1',
      timeStatus: 'suggestion',
      isSuggestion: true,
      timeSpent: 0,
      comments: '',
    })
    const finishedRow = makeRow({
      id: 'fin-1',
      timeStatus: 'finished',
      isSuggestion: false,
      timeSpent: 1,
      comments: 'Implementação concluída com testes',
    })

    const baseOptions: CreateColumnsOptions = {
      activities: [],
      editingRows: {},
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
      qualityGateByEntryId: {
        'sug-1': makeEvaluation({
          entryId: 'sug-1',
          status: 'skipped',
          isPushBlocked: false,
          findings: [],
          activeErrorRuleIds: [],
          activeWarningRuleIds: [],
        }),
        'fin-1': makeEvaluation({
          entryId: 'fin-1',
          status: 'pass',
          isPushBlocked: false,
          findings: [],
          activeErrorRuleIds: [],
          activeWarningRuleIds: [],
        }),
      },
    }

    const hiddenCols = createTimeEntriesColumns({
      ...baseOptions,
      showQualityGateColumn: false,
    })
    expect(hiddenCols.some((col) => col.id === 'qualityGate')).toBe(false)

    const visibleCols = createTimeEntriesColumns({
      ...baseOptions,
      showQualityGateColumn: true,
    })
    expect(visibleCols.some((col) => col.id === 'qualityGate')).toBe(true)

    render(
      <TooltipProvider>
        <TimeEntriesColumnsProvider value={baseOptions}>
          <TimeEntriesDayCard
            day={new Date(2026, 11, 15)}
            entries={[suggestionRow, finishedRow]}
            columns={visibleCols}
            expandedRows={{}}
            onExpandedChange={vi.fn()}
            isGrouped={false}
          />
        </TimeEntriesColumnsProvider>
      </TooltipProvider>,
    )

    expect(screen.getAllByTestId('quality-gate-cell-pass')).toHaveLength(1)
    expect(screen.getAllByTestId('quality-gate-cell-skipped')).toHaveLength(1)
  })
})
