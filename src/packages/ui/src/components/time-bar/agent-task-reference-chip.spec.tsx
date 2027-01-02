import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'

import {
  extractTaskReferenceIds,
  InlineTextWithTaskChips,
  useReferencedTasksQuery,
} from './agent-task-reference-chip'

const mockExec = vi.fn()
const mockFind = vi.fn(() => ({ exec: mockExec }))

vi.mock('@/stores/syncStore', () => ({
  useSyncStore: (
    selector: (state: {
      readonly db: {
        readonly name: string
        readonly tasks: { readonly find: typeof mockFind }
      }
    }) => unknown,
  ) =>
    selector({
      db: {
        name: 'ws-test-db',
        tasks: { find: mockFind },
      },
    }),
}))

vi.mock('@/components/datasource-logo', () => ({
  DataSourceLogo: ({ dataSourceId }: { readonly dataSourceId?: string }) => (
    <span data-testid={`ds-logo-${dataSourceId ? dataSourceId : 'none'}`} />
  ),
}))

const sampleTask: SyncTaskRxDBDTO = {
  id: 'conn-1::81147',
  sourceId: '81147',
  connectionInstanceId: 'conn-1',
  dataSourceId: 'redmine',
  _deleted: false,
  syncStatus: 'synced',
  lastPulledAt: null,
  lastPushedAt: null,
  lastReconciledAt: null,
  title: 'APOIO ENTRE MEMBROS DO TIME',
  status: { id: '2', name: 'Em andamento' },
  assignedTo: { id: '230', name: 'Dev Atual' },
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-23T10:00:00.000Z',
  timeEntryIds: [],
}

function QueryProbe({ ids }: { readonly ids: readonly string[] }) {
  const { data } = useReferencedTasksQuery(ids)
  const map = data ? data : new Map<string, SyncTaskRxDBDTO>()

  return (
    <div>
      <InlineTextWithTaskChips
        text="Agrupar em apoio/suporte (#81147) ou ignorar (#99999)"
        tasksByRef={map}
      />
    </div>
  )
}

describe('agent-task-reference-chip', () => {
  it('extrai e deduplica referências numéricas (#ID) e chaves (PROJ-123)', () => {
    expect(
      extractTaskReferenceIds([
        'Revisar #76616, #81543 e PROJ-42',
        'Agrupar em #81147 e #76616',
      ]),
    ).toEqual(['76616', '81147', '81543', 'PROJ-42'])
  })

  it('consulta RxDB via $in com useQuery e renderiza chip com logo, ID e título truncável mantendo IDs desconhecidos em texto puro', async () => {
    mockExec.mockResolvedValue([
      {
        toMutableJSON: () => sampleTask,
      },
    ])

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <QueryProbe ids={['81147', '99999']} />
        </TooltipProvider>
      </QueryClientProvider>,
    )

    expect(await screen.findByTestId('task-ref-chip-81147')).toBeInTheDocument()
    expect(screen.getByTestId('ds-logo-redmine')).toBeInTheDocument()
    expect(screen.getByText('#81147')).toBeInTheDocument()
    expect(screen.getByText('APOIO ENTRE MEMBROS DO TIME')).toBeInTheDocument()
    expect(screen.getByText(/#99999/)).toBeInTheDocument()
    expect(screen.queryByTestId('task-ref-chip-99999')).not.toBeInTheDocument()

    expect(mockFind).toHaveBeenCalledWith({
      selector: {
        _deleted: false,
        sourceId: { $in: ['81147', '99999'] },
      },
    })
  })

  it('compacta chips inline para apenas logo e #ID quando o texto cita múltiplas tarefas', () => {
    const secondTask: SyncTaskRxDBDTO = {
      ...sampleTask,
      id: 'conn-1::81162',
      sourceId: '81162',
      title: 'FORÇA DE VENDAS - CLIENTES PRIORITÁRIOS',
    }

    const map = new Map<string, SyncTaskRxDBDTO>([
      ['81147', sampleTask],
      ['81162', secondTask],
    ])

    render(
      <TooltipProvider>
        <div>
          <InlineTextWithTaskChips
            text="Revisões em #81147 e #81162 concluídas"
            tasksByRef={map}
          />
        </div>
      </TooltipProvider>,
    )

    expect(screen.getByTestId('task-ref-chip-81147')).toBeInTheDocument()
    expect(screen.getByTestId('task-ref-chip-81162')).toBeInTheDocument()
    expect(screen.getByText('#81147')).toBeInTheDocument()
    expect(screen.getByText('#81162')).toBeInTheDocument()
    expect(
      screen.queryByText('APOIO ENTRE MEMBROS DO TIME'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText('FORÇA DE VENDAS - CLIENTES PRIORITÁRIOS'),
    ).not.toBeInTheDocument()
  })
})
