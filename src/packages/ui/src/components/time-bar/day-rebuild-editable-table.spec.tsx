import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'
import type { SyncMetadataItem } from '@/local-db/schemas/metadata-sync-schema'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'

import {
  buildRebuildQualityGateEntryInputs,
  DayRebuildEditableTable,
  draftsToEditableRebuildRows,
  type EditableRebuildRow,
  evaluateDayClosePostValidation,
  validateAndBuildRebuildDrafts,
} from './day-rebuild-editable-table'

vi.mock('@/hooks', () => ({
  useHostBridge: () => ({
    core: {
      listTasks: vi.fn().mockResolvedValue({
        isSuccess: true,
        statusCode: 200,
        data: { items: [], total: 0, page: 1, pageSize: 20 },
      }),
      getLocalMetadata: vi.fn().mockResolvedValue({
        isSuccess: true,
        statusCode: 200,
        data: { activities: [], taskStatuses: [] },
      }),
      getMetadata: vi.fn().mockResolvedValue({
        isSuccess: true,
        statusCode: 200,
        data: { activities: [], taskStatuses: [] },
      }),
      listTaskReferences: vi.fn().mockResolvedValue({
        isSuccess: true,
        statusCode: 200,
        data: [],
      }),
    },
  }),
}))

vi.mock('@/contexts/WorkspaceContext', () => ({
  useWorkspace: () => ({
    workspace: { id: 'ws-1', name: 'Workspace Teste' },
  }),
}))

vi.mock('@/contexts/DataSourceConnectionsContext', () => ({
  useDataSourceConnections: () => ({
    connections: [],
    dataSourceConnections: [],
  }),
}))

vi.mock('@/stores/syncStore', () => ({
  useSyncStore: (selector: (state: { readonly db: null }) => unknown) =>
    selector({ db: null }),
  useConnectionsWithSync: () => [],
}))

const sampleTask: SyncTaskRxDBDTO = {
  id: 'conn-1::81249',
  sourceId: '81249',
  connectionInstanceId: 'conn-1',
  dataSourceId: 'redmine',
  _deleted: false,
  syncStatus: 'synced',
  lastPulledAt: null,
  lastPushedAt: null,
  lastReconciledAt: null,
  title: 'Ajustar fluxo do ponto',
  status: { id: '1', name: 'Em andamento' },
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  timeEntryIds: [],
}

const sampleActivity: SyncMetadataItem = {
  id: '9',
  name: 'Desenvolvimento',
  icon: 'code',
  colors: {
    badge: '#000',
    background: '#fff',
    text: '#000',
  },
}

function Harness({
  initialRows,
}: {
  readonly initialRows: readonly EditableRebuildRow[]
}) {
  const [rows, setRows] = useState(initialRows)
  const [replacePending, setReplacePending] = useState(true)
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <DayRebuildEditableTable
          date="2026-12-22"
          rows={rows}
          onChangeRows={setRows}
          activitiesByConnection={{
            'conn-1': [sampleActivity],
          }}
          replacePendingSuggestions={replacePending}
          onChangeReplacePendingSuggestions={setReplacePending}
          extraTasks={[sampleTask]}
        />
      </TooltipProvider>
    </QueryClientProvider>
  )
}

describe('DayRebuildEditableTable', () => {
  it('renderiza padrão tabular TimeEntries sem botão Mesclar, calcula total final vs ponto, detecta sobreposição e estende apontamento salvo', () => {
    const initialRows: EditableRebuildRow[] = [
      {
        id: 'entry:e1',
        selected: true,
        task: sampleTask,
        activityId: '9',
        comment: 'Implementação inicial',
        startTime: '08:00',
        endTime: '09:00',
        reason: 'Entrada de tempo já salva no dia.',
        operation: 'keep',
        targetEntryId: 'e1',
        originalStartTime: '08:00',
        originalEndTime: '09:00',
        originalSeconds: 3600,
        originalTaskId: '81249',
        originalActivityId: '9',
        originalComment: 'Implementação inicial',
      },
      {
        id: 'b2',
        selected: true,
        task: sampleTask,
        activityId: '9',
        comment: 'Validação',
        startTime: '09:00',
        endTime: '11:00',
        reason: 'Bloco sequência',
      },
    ]

    render(<Harness initialRows={initialRows} />)

    expect(
      screen.queryByRole('button', { name: /Mesclar/i }),
    ).not.toBeInTheDocument()
    expect(screen.getByText('Já registrado: 1h')).toBeInTheDocument()
    expect(screen.getByText('Ajustes: +2h')).toBeInTheDocument()
    expect(screen.getByText('Total final: 3h')).toBeInTheDocument()
    expect(screen.getByText('2 de 2 selecionada(s)')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Ticket da linha 1' }),
    ).toHaveTextContent('#81249 - Ajustar fluxo do ponto')

    const endInputs = screen.getAllByTestId('time-entry-end-time-input')
    const firstEnd = endInputs[0]
    if (!firstEnd) throw new Error('Expected first end input')
    fireEvent.change(firstEnd, { target: { value: '10:30' } })
    fireEvent.blur(firstEnd)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Estender')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Restaurar linha 1' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Já registrado')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar linha' }))
    expect(screen.getByText('3 de 3 selecionada(s)')).toBeInTheDocument()
  })

  it('valida horários e sanitiza comentários em validateAndBuildRebuildDrafts', () => {
    const result = validateAndBuildRebuildDrafts('2026-12-22', [
      {
        id: 'b1',
        selected: true,
        task: sampleTask,
        activityId: '9',
        comment: 'Ajuste #81249 em tabela dbo.Teste no commit a1b2c3d4e5',
        startTime: '08:00',
        endTime: '09:30',
        reason: 'Ok',
      },
      {
        id: 'b2',
        selected: false,
        task: sampleTask,
        activityId: '9',
        comment: 'Ignorado',
        startTime: '08:30',
        endTime: '09:00',
        reason: 'Desmarcado',
      },
    ])

    expect(result.hasErrors).toBe(false)
    expect(result.totalSeconds).toBe(5400)
    expect(result.drafts).toHaveLength(1)
    expect(result.drafts[0]?.description).toContain('#81249')
    expect(result.drafts[0]?.description).not.toContain('dbo.Teste')
    expect(result.drafts[0]?.description).not.toContain('a1b2c3d4e5')
  })

  it('não acusa sobreposição entre lançamentos Já apontado com horário sintético 12:00', () => {
    const validation = validateAndBuildRebuildDrafts('2026-12-24', [
      {
        id: 'entry:e1',
        selected: true,
        task: sampleTask,
        activityId: '9',
        comment: 'Apoio',
        startTime: '12:00',
        endTime: '12:25',
        reason: 'Entrada de tempo já salva no dia.',
        operation: 'keep',
        targetEntryId: 'e1',
        originalStartTime: '12:00',
        originalEndTime: '12:25',
        originalSeconds: 1500,
        originalTaskId: '81249',
        originalActivityId: '9',
        originalComment: 'Apoio',
      },
      {
        id: 'entry:e2',
        selected: true,
        task: sampleTask,
        activityId: '9',
        comment: 'Revisão',
        startTime: '12:00',
        endTime: '13:33',
        reason: 'Entrada de tempo já salva no dia.',
        operation: 'keep',
        targetEntryId: 'e2',
        originalStartTime: '12:00',
        originalEndTime: '13:33',
        originalSeconds: 5580,
        originalTaskId: '81249',
        originalActivityId: '9',
        originalComment: 'Revisão',
      },
    ])

    expect(validation.overlapRowIds.size).toBe(0)
    expect(validation.actionableCount).toBe(0)
  })

  it('valida sugestões sem tarefa (task null), sinaliza conflito ao aplicar direto e calcula pós-validação do ponto', () => {
    const tasklessRows: EditableRebuildRow[] = [
      {
        id: 'taskless-1',
        selected: true,
        task: null,
        activityId: '',
        comment: 'Apoio técnico no Discord sem tarefa aberta',
        startTime: '09:00',
        endTime: '10:00',
        reason: 'Tarefa habitual de apoio concluída.',
        operation: 'create',
      },
    ]

    const validation = validateAndBuildRebuildDrafts('2026-12-28', tasklessRows)
    expect(validation.hasErrors).toBe(false)
    expect(validation.hasTasklessSelectedRows).toBe(true)
    expect(validation.tasklessSelectedCount).toBe(1)
    expect(validation.drafts[0]?.task).toBeNull()

    const postUnder = evaluateDayClosePostValidation({
      rows: tasklessRows,
      validation,
      punchGoalSeconds: 30600,
      dayQualityGateEval: {
        dateKey: '2026-12-28',
        totalBlocked: 0,
        totalWarnings: 0,
        totalOverridden: 0,
        totalAutoFixable: 0,
        entriesById: {},
      },
    })
    expect(postUnder.punchStatus).toBe('under_goal')
    expect(postUnder.tasklessSelectedCount).toBe(1)

    const onChangeApplyDirectly = vi.fn()
    const testQueryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={testQueryClient}>
        <TooltipProvider>
          <DayRebuildEditableTable
            date="2026-12-28"
            rows={tasklessRows}
            onChangeRows={vi.fn()}
            activitiesByConnection={{}}
            replacePendingSuggestions={true}
            onChangeReplacePendingSuggestions={vi.fn()}
            applyDirectly={true}
            onChangeApplyDirectly={onChangeApplyDirectly}
            punchGoalSeconds={30600}
          />
        </TooltipProvider>
      </QueryClientProvider>,
    )

    expect(screen.getByText('Selecione uma tarefa (pendente)')).toBeTruthy()
    expect(screen.getByTestId('day-rebuild-punch-divergence')).toBeTruthy()
    expect(screen.getByTestId('day-rebuild-taskless-alert')).toBeTruthy()

    fireEvent.click(
      screen.getByRole('button', { name: 'Salvar como sugestões pendentes' }),
    )
    expect(onChangeApplyDirectly).toHaveBeenCalledWith(false)
  })

  it('exibe prova factual da entrada (blocos, eventos e faixa do ponto) no popover de evidências', () => {
    const rowsWithEvidence = draftsToEditableRebuildRows([
      {
        block: {
          id: 'b-ev-1',
          title: '#81249 - Reunião e codificação',
          source: 'Discord Presence',
          start: new Date('2026-12-28T09:00:00').toISOString(),
          end: new Date('2026-12-28T10:15:00').toISOString(),
          seconds: 4500,
        },
        task: sampleTask,
        activityId: '9',
        description: 'Implementação do fluxo de ponto #81249',
        reason: 'Bloco consolidado com chamada e MR associado.',
        operation: 'create',
        evidence: {
          blocks: [
            {
              id: 'b-ev-1',
              source: 'Discord Presence',
              title: '#Voz 1 — Alinhamento #81249',
              startTime: '09:00',
              endTime: '10:15',
              seconds: 4500,
            },
          ],
          events: [
            {
              source: 'GitLab',
              title: 'MR !204 Ajustar fluxo do ponto',
              time: '10:10',
              key: '81249',
            },
          ],
          punch: {
            status: 'within',
            matchedWindows: ['08:05–11:59'],
          },
        },
      },
    ])

    const testQueryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={testQueryClient}>
        <TooltipProvider>
          <DayRebuildEditableTable
            date="2026-12-28"
            rows={rowsWithEvidence}
            onChangeRows={vi.fn()}
            activitiesByConnection={{ 'conn-1': [sampleActivity] }}
            replacePendingSuggestions={true}
            onChangeReplacePendingSuggestions={vi.fn()}
            applyDirectly={true}
            onChangeApplyDirectly={vi.fn()}
          />
        </TooltipProvider>
      </QueryClientProvider>,
    )

    const trigger = screen.getByTestId('rebuild-evidence-trigger-b-ev-1')
    expect(trigger.textContent).toContain('2')

    fireEvent.click(trigger)

    expect(screen.getByText('Origem factual')).toBeTruthy()
    expect(screen.getByText('Dentro do ponto')).toBeTruthy()
    expect(screen.getByText('Faixa: 08:05–11:59')).toBeTruthy()
    expect(screen.getByText('Discord Presence')).toBeTruthy()
    expect(screen.getByText('#Voz 1 — Alinhamento #81249')).toBeTruthy()
    expect(screen.getByText('GitLab')).toBeTruthy()
    expect(screen.getByText('MR !204 Ajustar fluxo do ponto')).toBeTruthy()
  })

  it('inclui linhas sem tarefa (task null) no Quality Gate e detecta sobreposições entre blocos acionáveis', () => {
    const rows: EditableRebuildRow[] = [
      {
        id: 'taskless-short',
        selected: true,
        task: null,
        activityId: '',
        comment: 'https://internal.corp/secret',
        startTime: '09:00',
        endTime: '09:02',
        reason: 'Sem tarefa',
        operation: 'create',
      },
      {
        id: 'overlap-a',
        selected: true,
        task: sampleTask,
        activityId: '9',
        comment: 'Bloco A',
        startTime: '10:00',
        endTime: '10:30',
        reason: 'A',
        operation: 'create',
      },
      {
        id: 'overlap-b',
        selected: true,
        task: sampleTask,
        activityId: '9',
        comment: 'Bloco B',
        startTime: '10:15',
        endTime: '11:00',
        reason: 'B',
        operation: 'create',
      },
    ]

    const qgInputs = buildRebuildQualityGateEntryInputs('2026-12-28', rows, {
      'conn-1': [sampleActivity],
    })
    expect(qgInputs.map((item) => item.id)).toContain('taskless-short')
    const tasklessInput = qgInputs.find((item) => item.id === 'taskless-short')
    expect(tasklessInput?.connectionInstanceId).toBe('')
    expect(tasklessInput?.taskId).toBe('')
    expect(tasklessInput?.durationSeconds).toBe(120)

    const validation = validateAndBuildRebuildDrafts('2026-12-28', rows)
    expect(validation.overlapRowIds.has('overlap-a')).toBe(true)
    expect(validation.overlapRowIds.has('overlap-b')).toBe(true)
    expect(validation.overlapRowIds.has('taskless-short')).toBe(false)
  })
})
