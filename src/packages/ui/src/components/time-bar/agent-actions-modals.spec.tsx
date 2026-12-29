import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'

import { AgentActionsConfigDialog } from './agent-actions-modals'
import type { AgentActionDefinition } from './agent-actions-store'

vi.mock('@/hooks/queries', () => ({
  useFastModelsCatalogQuery: () => null,
}))

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
  },
}))

const SAMPLE_ACTIONS: readonly AgentActionDefinition[] = [
  {
    id: 'day-close',
    name: 'Fechar dia',
    description: 'Fechamento',
    command: 'codex',
    prompt: 'Fechar o dia com precisão.',
    isBuiltin: true,
    usePunchConstraints: true,
  },
  {
    id: 'daily-summary',
    name: 'Resumo da Daily',
    description: 'Daily',
    command: 'claude',
    prompt: 'Resumo em Markdown.',
    isBuiltin: true,
    usePunchConstraints: false,
  },
]

function renderConfigDialog(
  props?: Partial<React.ComponentProps<typeof AgentActionsConfigDialog>>,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  let open = true
  if (props?.open !== undefined) {
    open = props.open
  }

  let actions = SAMPLE_ACTIONS
  if (props?.actions !== undefined) {
    actions = props.actions
  }

  let initialActionId: string | null = 'day-close'
  if (props?.initialActionId !== undefined) {
    initialActionId = props.initialActionId
  }

  let createNewInitially = false
  if (props?.createNewInitially !== undefined) {
    createNewInitially = props.createNewInitially
  }

  let onOpenChange: (nextOpen: boolean) => void = vi.fn()
  if (props?.onOpenChange !== undefined) {
    onOpenChange = props.onOpenChange
  }

  let onSaveActions: React.ComponentProps<
    typeof AgentActionsConfigDialog
  >['onSaveActions'] = vi.fn()
  if (props?.onSaveActions !== undefined) {
    onSaveActions = props.onSaveActions
  }

  const view = render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AgentActionsConfigDialog
          open={open}
          onOpenChange={onOpenChange}
          workspaceId="ws-test"
          actions={actions}
          initialActionId={initialActionId}
          createNewInitially={createNewInitially}
          onSaveActions={onSaveActions}
        />
      </TooltipProvider>
    </QueryClientProvider>,
  )

  return { ...view, onOpenChange, onSaveActions }
}

describe('AgentActionsConfigDialog', () => {
  it('mantém Salvar alterações desabilitado quando não há mudanças e reabilita apenas com alteração real', () => {
    renderConfigDialog()

    const saveButton = screen.getByRole('button', {
      name: /Salvar alterações/i,
    })
    expect((saveButton as HTMLButtonElement).disabled).toBe(true)

    const nameInput = screen.getByLabelText('Nome') as HTMLInputElement
    fireEvent.change(nameInput, { target: { value: 'Fechar dia custom' } })
    expect((saveButton as HTMLButtonElement).disabled).toBe(false)

    fireEvent.change(nameInput, { target: { value: 'Fechar dia' } })
    expect((saveButton as HTMLButtonElement).disabled).toBe(true)
  })

  it('mostra spinner e desabilita o botão enquanto salva e volta para desabilitado ao concluir', async () => {
    let resolveSave!: () => void
    const pendingSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve
        }),
    )

    renderConfigDialog({ onSaveActions: pendingSave })

    const commandInput = screen.getByLabelText(
      'Comando CLI',
    ) as HTMLInputElement
    fireEvent.change(commandInput, { target: { value: 'claude' } })

    const saveButton = screen.getByRole('button', {
      name: /Salvar alterações/i,
    })
    expect((saveButton as HTMLButtonElement).disabled).toBe(false)

    fireEvent.click(saveButton)

    await waitFor(() => {
      const savingButton = screen.getByRole('button', { name: /Salvando/i })
      expect((savingButton as HTMLButtonElement).disabled).toBe(true)
      expect(savingButton.querySelector('.animate-spin')).not.toBeNull()
    })

    const cancelButton = screen.getByRole('button', { name: 'Cancelar' })
    expect((cancelButton as HTMLButtonElement).disabled).toBe(true)

    await act(async () => {
      resolveSave()
    })

    await waitFor(() => {
      const resetButton = screen.getByRole('button', {
        name: /Salvar alterações/i,
      })
      expect((resetButton as HTMLButtonElement).disabled).toBe(true)
      expect(resetButton.querySelector('.animate-spin')).toBeNull()
    })
  })

  it('desabilita novamente se um comando recém-adicionado for excluído antes de salvar', () => {
    renderConfigDialog({ createNewInitially: true })

    const saveButton = screen.getByRole('button', {
      name: /Salvar alterações/i,
    })
    expect((saveButton as HTMLButtonElement).disabled).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: /Excluir/i }))
    expect((saveButton as HTMLButtonElement).disabled).toBe(true)
  })

  it('oferece Restaurar padrão para Reconstruir dia na configuração', () => {
    renderConfigDialog({
      actions: [
        ...SAMPLE_ACTIONS,
        {
          id: 'day-rebuild',
          name: 'Reconstruir dia',
          description: 'Reconstrói do zero',
          command: 'codex',
          prompt: 'Prompt customizado pelo usuário',
          isBuiltin: true,
          usePunchConstraints: true,
        },
      ],
      initialActionId: 'day-rebuild',
    })

    const saveButton = screen.getByRole('button', {
      name: /Salvar alterações/i,
    })
    expect((saveButton as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /Restaurar padrão/i }))
    expect((saveButton as HTMLButtonElement).disabled).toBe(false)

    const textarea = screen.getByLabelText(
      'Instruções para o agente',
    ) as HTMLTextAreaElement
    expect(textarea.value).toContain('Reconstrua do zero')
  })
})
