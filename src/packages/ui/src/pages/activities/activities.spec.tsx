import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const mountedModals = vi.hoisted(() => ({
  taskLookup: 0,
  columnRule: 0,
  taskDetail: 0,
}))

let kanbanColumnsGate: (() => void) | null = null
const queryStarts: string[] = []

const mockDb = {
  name: 'test-activities-db',
  closed: false,
  collections: {
    kanbanColumns: {
      find: vi.fn(() => ({
        exec: vi.fn(
          () =>
            new Promise((resolve) => {
              queryStarts.push('kanbanColumns')
              kanbanColumnsGate = () => resolve([])
            }),
        ),
      })),
    },
    kanbanTaskColumns: {
      find: vi.fn(() => ({
        exec: vi.fn(async () => {
          queryStarts.push('kanbanRelations')
          return []
        }),
      })),
    },
    tasks: {
      find: vi.fn(() => ({ exec: vi.fn(async () => []) })),
    },
    timeEntries: {
      find: vi.fn(() => ({ exec: vi.fn(async () => []) })),
    },
    metadata: {
      find: vi.fn(() => ({
        exec: vi.fn(async () => {
          queryStarts.push('metadata')
          return []
        }),
      })),
    },
  },
}

vi.mock('@/stores/syncStore', () => ({
  useSyncStore: (selector: (state: { db: typeof mockDb }) => unknown) =>
    selector({ db: mockDb }),
  useConnectionsWithSync: () => [],
}))

vi.mock('@/contexts/WorkspaceContext', () => ({
  useWorkspace: () => ({
    workspace: { id: 'ws-1', name: 'Test', connections: [] },
  }),
}))

vi.mock('@/contexts/DataSourceConnectionsContext', () => ({
  useDataSourceConnections: () => ({ dataSourceConnections: [] }),
}))

vi.mock('@/hooks/use-provider-logos', () => ({
  useProviderLogos: () => new Map<string, string>(),
}))

vi.mock('@/hooks/use-workspace-connections-filter', () => ({
  useWorkspaceConnectionsFilter: () => ({
    scope: { kind: 'all' },
  }),
}))

vi.mock('@/components/dnd/board', () => ({
  Board: () => <div data-testid="mock-kanban-board" />,
}))

vi.mock('@/components/ui/dotted-canvas', () => ({
  DottedCanvas: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}))

vi.mock('@/components/task-lookup', () => ({
  TaskLookup: () => {
    mountedModals.taskLookup += 1
    return <div data-testid="task-lookup-modal" />
  },
}))

vi.mock('@/pages/activities/components/kanban-column-rule-dialog', () => ({
  KanbanColumnRuleDialog: () => {
    mountedModals.columnRule += 1
    return <div data-testid="column-rule-modal" />
  },
}))

vi.mock('@/pages/activities/components/task-detail-dialog', () => ({
  TaskDetailDialog: () => {
    mountedModals.taskDetail += 1
    return <div data-testid="task-detail-modal" />
  },
}))

import { Activities } from './activities'

describe('Activities mount performance and Suspense parallelism', () => {
  it('starts independent metadata and relation queries in parallel with columns and defers mounting closed modals', async () => {
    mountedModals.taskLookup = 0
    mountedModals.columnRule = 0
    mountedModals.taskDetail = 0
    queryStarts.length = 0
    kanbanColumnsGate = null

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <Activities />
      </QueryClientProvider>,
    )

    // While kanbanColumns is still in-flight, kanbanRelations and metadata MUST already have started in parallel
    await waitFor(() => {
      expect(queryStarts).toContain('kanbanColumns')
    })
    expect(queryStarts).toContain('kanbanRelations')
    expect(queryStarts).toContain('metadata')

    act(() => {
      kanbanColumnsGate?.()
    })

    expect(await screen.findByTestId('mock-kanban-board')).toBeInTheDocument()

    // Closed modals must not mount eagerly on board open
    expect(mountedModals.taskLookup).toBe(0)
    expect(mountedModals.columnRule).toBe(0)
    expect(mountedModals.taskDetail).toBe(0)
  })
})
