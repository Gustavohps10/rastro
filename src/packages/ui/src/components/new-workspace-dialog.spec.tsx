import type { WorkspaceViewModel } from '@rastrokit/shared/view-models'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { NewWorkspaceDialog } from '@/components/new-workspace-dialog'
import {
  WorkspaceContext,
  type WorkspaceContextType,
} from '@/contexts/WorkspaceContext'

const create = vi.fn<WorkspaceContextType['create']>()
const onWorkspaceCreated = vi.fn<(id: string) => void>()

const existingWorkspace: WorkspaceViewModel = {
  id: 'ws-existing',
  name: 'Workspace existente',
  description: 'Descrição existente',
  status: 'configured',
  connections: [],
  createdAt: new Date(),
  updatedAt: new Date(),
}

const newWorkspace: WorkspaceViewModel = {
  id: 'ws-new',
  name: 'Novo projeto',
  status: 'configured',
  connections: [],
  createdAt: new Date(),
  updatedAt: new Date(),
}

const context: WorkspaceContextType = {
  workspace: existingWorkspace,
  workspaces: [existingWorkspace],
  isLoading: false,
  isLoadingWorkspaces: false,
  create,
  updateIdentity: async () => undefined,
  remove: async () => undefined,
  isCreating: false,
  isUpdatingIdentity: false,
  isRemoving: false,
}

function TestDialog() {
  const [isOpen, setIsOpen] = useState(true)

  return (
    <WorkspaceContext.Provider value={context}>
      <button onClick={() => setIsOpen(true)}>Reabrir formulário</button>
      <NewWorkspaceDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        onWorkspaceCreated={onWorkspaceCreated}
      />
    </WorkspaceContext.Provider>
  )
}

describe('NewWorkspaceDialog', () => {
  beforeEach(() => {
    create.mockReset()
    create.mockResolvedValue(newWorkspace)
    onWorkspaceCreated.mockClear()
  })

  it('creates and opens a workspace with just a name', async () => {
    render(<TestDialog />)

    const name = screen.getByRole('textbox', { name: 'Nome' })
    expect(name).toHaveValue('')
    expect(screen.getByRole('textbox', { name: /Descrição/ })).toHaveValue('')

    fireEvent.change(name, { target: { value: '  Novo projeto  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar workspace' }))

    await waitFor(() => {
      expect(onWorkspaceCreated).toHaveBeenCalledWith(newWorkspace.id)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(create).toHaveBeenCalledExactlyOnceWith({
      name: 'Novo projeto',
      description: undefined,
      avatarFile: undefined,
    })
  })

  it('validates the name and keeps the form open when creation fails', async () => {
    create.mockResolvedValue(undefined)
    render(<TestDialog />)

    const submit = screen.getByRole('button', { name: 'Criar workspace' })
    fireEvent.click(submit)
    expect(
      await screen.findByText('Use pelo menos 3 caracteres.'),
    ).toBeVisible()
    expect(create).not.toHaveBeenCalled()

    const name = screen.getByRole('textbox', { name: 'Nome' })
    fireEvent.change(name, { target: { value: 'Novo projeto' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Descrição/ }), {
      target: { value: 'Descrição opcional' },
    })
    fireEvent.click(submit)

    await waitFor(() =>
      expect(create).toHaveBeenCalledExactlyOnceWith({
        name: 'Novo projeto',
        description: 'Descrição opcional',
        avatarFile: undefined,
      }),
    )
    expect(screen.getByRole('dialog')).toBeVisible()
    expect(name).toHaveValue('Novo projeto')
    expect(onWorkspaceCreated).not.toHaveBeenCalled()
  })

  it('clears unsaved data on cancel', () => {
    render(<TestDialog />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Nome' }), {
      target: { value: 'Nome descartado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir formulário' }))

    expect(screen.getByRole('textbox', { name: 'Nome' })).toHaveValue('')
    expect(create).not.toHaveBeenCalled()
  })
})
