import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { DEFAULT_CORRELATION_CONFIG } from './code-review-correlation'
import { CodeReviewCorrelationDialog } from './code-review-correlation-dialog'
import { DEFAULT_TASKS_CONFIG } from './code-review-tasks'
import { CodeReviewTasksDialog } from './code-review-tasks-dialog'

describe('regras da revisão de código', () => {
  it('salva o padrão de PRs relacionados ao clicar no texto da opção', () => {
    const onSave = vi.fn()
    render(
      <CodeReviewCorrelationDialog
        open
        onOpenChange={vi.fn()}
        config={DEFAULT_CORRELATION_CONFIG}
        sampleItems={[]}
        onSave={onSave}
      />,
    )

    const checkbox = screen.getByRole('checkbox', { name: /PROJ-123/ })
    expect(checkbox.getAttribute('aria-checked')).toBe(
      String(DEFAULT_CORRELATION_CONFIG.enableTicketKey),
    )

    fireEvent.click(screen.getByText('PROJ-123'))
    fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))

    expect(onSave).toHaveBeenCalledWith({
      ...DEFAULT_CORRELATION_CONFIG,
      enableTicketKey: !DEFAULT_CORRELATION_CONFIG.enableTicketKey,
    })
  })

  it('salva o padrão de tarefas relacionadas', () => {
    const onSave = vi.fn()
    render(
      <CodeReviewTasksDialog
        open
        onOpenChange={vi.fn()}
        config={DEFAULT_TASKS_CONFIG}
        sampleItems={[]}
        selectedItem={null}
        selectedDetail={null}
        onSave={onSave}
      />,
    )

    fireEvent.click(screen.getByRole('checkbox', { name: /#12345/ }))
    fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))

    expect(onSave).toHaveBeenCalledWith({
      ...DEFAULT_TASKS_CONFIG,
      enableHashNumber: !DEFAULT_TASKS_CONFIG.enableHashNumber,
    })
  })
})
