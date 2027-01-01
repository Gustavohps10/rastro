import {
  type BillingBlueprint,
  getBlueprintPresetById,
  resolveEffectiveBlueprint,
  serializeBillingBlueprint,
} from '@rastrokit/application'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import React from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AddonConnectionView } from '@/contexts/DataSourceConnectionsContext'
import type { SaveQualityGatePolicyResult } from '@/hooks/use-quality-gate'
import type { QualityGateCustomPreset } from '@/lib/quality-gate-custom-presets'

interface MockQualityGateState {
  workspaceBlueprint: BillingBlueprint | null
  connectionBlueprints: Record<string, BillingBlueprint>
  customPresets: QualityGateCustomPreset[]
  isLoading: boolean
}

const mockState: MockQualityGateState = {
  workspaceBlueprint: null,
  connectionBlueprints: {},
  customPresets: [],
  isLoading: false,
}

let mockDataSourceConnections: AddonConnectionView[] = []

const savePolicyMock =
  vi.fn<
    (input: {
      readonly scope: 'workspace' | 'connection'
      readonly connectionInstanceId: string | null
      readonly blueprint: BillingBlueprint
    }) => Promise<SaveQualityGatePolicyResult>
  >()

const removeConnectionPolicyMock =
  vi.fn<(connectionInstanceId: string) => Promise<void>>()

const saveCustomPresetMock =
  vi.fn<
    (input: {
      readonly name: string
      readonly description: string
      readonly blueprint: BillingBlueprint
    }) => QualityGateCustomPreset
  >()

const deleteCustomPresetMock = vi.fn<(presetId: string) => void>()

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}))

vi.mock('@/hooks/use-quality-gate', () => ({
  useQualityGate: () => ({
    workspaceBlueprint: mockState.workspaceBlueprint,
    connectionBlueprints: mockState.connectionBlueprints,
    customPresets: mockState.customPresets,
    overridesByEntryId: {},
    resolveBlueprintForConnection: (connectionInstanceId: string) => {
      const override = mockState.connectionBlueprints[connectionInstanceId]
      return resolveEffectiveBlueprint(
        mockState.workspaceBlueprint,
        override !== undefined ? override : null,
      )
    },
    hasAnyActiveBlueprint: Boolean(mockState.workspaceBlueprint?.enabled),
    savePolicy: savePolicyMock,
    removeConnectionPolicy: removeConnectionPolicyMock,
    saveCustomPreset: saveCustomPresetMock,
    deleteCustomPreset: deleteCustomPresetMock,
    approveEntryOverride: vi.fn(),
    isLoading: mockState.isLoading,
  }),
  useQualityGateMetadataOptions: () => ({
    activities: ['Desenvolvimento', 'Reunião', 'Daily', 'Design'],
    statuses: ['Nova', 'Em andamento', 'Fechada', 'Cancelada'],
    projects: ['ERP Core', 'Interno'],
  }),
}))

vi.mock('@/hooks', () => ({
  useDataSourceConnections: () => ({
    dataSourceConnections: mockDataSourceConnections,
  }),
}))

vi.mock('@/contexts/WorkspaceContext', () => ({
  useWorkspace: () => ({
    workspace: {
      id: 'ws-qg-1',
      name: 'Consultoria Alpha',
      description: 'Workspace principal',
      avatarUrl: undefined,
      status: 'configured',
      connections: [],
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    },
    isLoading: false,
    updateIdentity: vi.fn(),
    isUpdatingIdentity: false,
    remove: vi.fn(),
    isRemoving: false,
  }),
}))

vi.mock('@/stores/syncStore', () => ({
  useSyncDrop: () => vi.fn().mockResolvedValue(true),
}))

vi.mock('@/components/settings/local-metadata-settings', () => ({
  LocalMetadataSettings: () => <div data-testid="local-metadata-mock" />,
}))

import { toast } from 'sonner'

import { QualityGateSettings } from '@/components/settings/quality-gate-settings'
import { Quality } from '@/pages/quality'
import { WorkspaceSettings } from '@/pages/workspace-settings'

beforeAll(() => {
  window.HTMLElement.prototype.hasPointerCapture = () => false
  window.HTMLElement.prototype.setPointerCapture = () => {}
  window.HTMLElement.prototype.releasePointerCapture = () => {}
  window.HTMLElement.prototype.scrollIntoView = () => {}
})

function createMockConnection(
  connectionId: string,
  addonName: string,
  displayName: string,
): AddonConnectionView {
  return {
    connectionId,
    dataSourceId: addonName.toLowerCase(),
    status: 'connected',
    identity: {
      kind: 'human',
      providerId: addonName.toLowerCase(),
      tenantId: 'tenant-1',
      providerSubjectId: 'subj-1',
      displayName,
    },
    addon: {
      id: addonName.toLowerCase(),
      name: addonName,
    } as unknown as AddonConnectionView['addon'],
  }
}

function openRadixSelectOption(triggerTestId: string, optionLabel: RegExp) {
  const trigger = screen.getByTestId(triggerTestId)
  fireEvent.keyDown(trigger, { key: 'ArrowDown' })
  const option = screen.getByRole('option', { name: optionLabel })
  fireEvent.click(option)
}

describe('QualityGateSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockState.workspaceBlueprint = null
    mockState.connectionBlueprints = {}
    mockState.customPresets = []
    mockState.isLoading = false
    mockDataSourceConnections = [
      createMockConnection('conn-redmine', 'Redmine', 'Cliente Acme'),
      createMockConnection('conn-jira', 'Jira', 'Squad Pagamentos'),
    ]
    savePolicyMock.mockImplementation(async ({ blueprint }) => ({
      ok: true,
      blueprint,
      releasedCount: 0,
    }))
    removeConnectionPolicyMock.mockResolvedValue(undefined)
    saveCustomPresetMock.mockImplementation(
      ({ name, description, blueprint }) => ({
        id: 'custom-time-produto-1',
        name,
        description,
        blueprint: { ...blueprint, id: 'custom-time-produto-1', name },
      }),
    )
  })

  it('exibe skeleton estruturado enquanto políticas estão carregando', () => {
    mockState.isLoading = true

    render(<QualityGateSettings />)

    expect(screen.getByTestId('quality-gate-loading-skeleton')).toBeTruthy()
    expect(screen.queryByTestId('quality-gate-settings')).toBeNull()
  })

  it('seleciona modelo no topo, salva no escopo workspace e reporta releasedCount no toast', async () => {
    savePolicyMock.mockResolvedValueOnce({
      ok: true,
      blueprint: getBlueprintPresetById('consulting-tm-strict'),
      releasedCount: 2,
    })

    render(<QualityGateSettings />)

    const saveBtn = screen.getByTestId('quality-gate-save-btn')
    expect(saveBtn).toBeDisabled()

    openRadixSelectOption('quality-gate-model-select', /Rigoroso/)

    expect(saveBtn).not.toBeDisabled()
    expect(screen.getByTestId('quality-gate-enabled-switch')).toHaveAttribute(
      'data-state',
      'checked',
    )

    fireEvent.click(saveBtn)

    await waitFor(() => {
      expect(savePolicyMock).toHaveBeenCalledTimes(1)
    })

    expect(savePolicyMock).toHaveBeenCalledWith({
      scope: 'workspace',
      connectionInstanceId: null,
      blueprint: expect.objectContaining({
        id: 'consulting-tm-strict',
        enabled: true,
      }),
    })

    expect(toast.success).toHaveBeenCalledWith(
      expect.stringContaining('2 conexão(ões)'),
    )
  })

  it('exibe erro retornado pelo savePolicy via toast sem descartar o rascunho', async () => {
    savePolicyMock.mockResolvedValueOnce({
      ok: false,
      error: 'Falha ao persistir regras no banco local.',
    })

    render(<QualityGateSettings />)

    openRadixSelectOption('quality-gate-model-select', /Moderado/)
    fireEvent.click(screen.getByTestId('quality-gate-save-btn'))

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        'Falha ao persistir regras no banco local.',
      )
    })

    expect(screen.getByTestId('quality-gate-save-btn')).not.toBeDisabled()
  })

  it('gerencia herança por DataSource na barra lateral: herdar do workspace, personalizar e voltar a herdar', async () => {
    mockState.workspaceBlueprint = getBlueprintPresetById(
      'consulting-tm-moderate',
    )
    mockState.connectionBlueprints = {
      'conn-jira': getBlueprintPresetById('consulting-tm-strict'),
    }

    render(<QualityGateSettings />)

    // Seleciona DataSource sem personalização -> herda do Espaço de Trabalho
    fireEvent.click(
      screen.getByTestId('quality-gate-scope-connection-conn-redmine'),
    )

    expect(
      screen.getByTestId('quality-gate-inheriting-badge'),
    ).toHaveTextContent('Herdando regras do espaço de trabalho')
    expect(screen.getByTestId('quality-gate-inherit-switch')).toHaveAttribute(
      'data-state',
      'checked',
    )
    expect(screen.getByTestId('quality-gate-enabled-switch')).toBeDisabled()

    // Desativa herança clonando regras efetivas do espaço de trabalho
    fireEvent.click(screen.getByTestId('quality-gate-inherit-switch'))

    expect(screen.queryByTestId('quality-gate-inheriting-badge')).toBeNull()
    expect(screen.getByTestId('quality-gate-enabled-switch')).not.toBeDisabled()

    fireEvent.click(screen.getByTestId('quality-gate-save-btn'))

    await waitFor(() => {
      expect(savePolicyMock).toHaveBeenCalledWith({
        scope: 'connection',
        connectionInstanceId: 'conn-redmine',
        blueprint: expect.objectContaining({
          id: 'consulting-tm-moderate',
          enabled: true,
        }),
      })
    })

    // Seleciona DataSource com regras próprias -> volta a herdar pelo switch unificado (sem botão duplicado)
    fireEvent.click(
      screen.getByTestId('quality-gate-scope-connection-conn-jira'),
    )

    expect(screen.queryByTestId('quality-gate-remove-override-btn')).toBeNull()
    const inheritSwitch = screen.getByTestId('quality-gate-inherit-switch')
    expect(inheritSwitch).toHaveAttribute('data-state', 'unchecked')

    fireEvent.click(inheritSwitch)

    await waitFor(() => {
      expect(removeConnectionPolicyMock).toHaveBeenCalledWith('conn-jira')
    })
  })

  it('cria modelo próprio via diálogo (+ Novo modelo)', () => {
    render(<QualityGateSettings />)

    fireEvent.click(screen.getByTestId('quality-gate-new-model-btn'))
    fireEvent.change(screen.getByTestId('quality-gate-new-model-name-input'), {
      target: { value: 'Time Produto' },
    })
    fireEvent.click(screen.getByTestId('quality-gate-confirm-new-model-btn'))

    expect(saveCustomPresetMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Time Produto',
      }),
    )
  })

  it('navega pelas categorias e gerencia isenções com multi-select e qualquer regra', () => {
    const moderate = getBlueprintPresetById('consulting-tm-moderate')
    mockState.workspaceBlueprint = {
      ...moderate,
      overrides: [
        {
          id: 'short-meetings-exemption',
          name: 'Rituais curtos (<= 30 min)',
          match: {
            activityNames: ['Reunião'],
            maxDurationMinutes: 30,
          },
          rules: {
            'min-comment-length': { severity: 'off' },
            'forbidden-vague-terms': { severity: 'off' },
          },
        },
      ],
    }

    render(<QualityGateSettings />)

    // Categoria inicial: Descrição e privacidade (6 regras)
    const privacyRules = [
      'privacy-forbidden-patterns',
      'require-comment',
      'min-comment-length',
      'forbidden-vague-terms',
      'require-task-reference',
      'multi-task-narrative',
    ]

    for (const ruleId of privacyRules) {
      expect(screen.getByTestId(`quality-gate-rule-${ruleId}`)).toBeTruthy()
    }

    // Categoria Tempo e blocos (6 regras)
    fireEvent.click(screen.getByTestId('quality-gate-category-time'))
    const timeRules = [
      'min-entry-duration',
      'max-entry-duration',
      'rounding-increment',
      'max-daily-hours',
      'duplicate-entry-detection',
      'weekend-work-guard',
    ]

    for (const ruleId of timeRules) {
      expect(screen.getByTestId(`quality-gate-rule-${ruleId}`)).toBeTruthy()
    }

    // Categoria Tarefas e prazos (3 regras)
    fireEvent.click(screen.getByTestId('quality-gate-category-tasks'))
    const taskRules = [
      'disallow-task-statuses',
      'retroactive-window',
      'task-budget-threshold',
    ]

    for (const ruleId of taskRules) {
      expect(screen.getByTestId(`quality-gate-rule-${ruleId}`)).toBeTruthy()
    }

    // Categoria Comportamento e IA + Isenções
    fireEvent.click(screen.getByTestId('quality-gate-category-behavior'))

    expect(
      screen.getByTestId('quality-gate-override-short-meetings-exemption'),
    ).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Nome da isenção'), {
      target: { value: 'Daily da squad' },
    })
    fireEvent.click(screen.getByLabelText('Atividades'))
    fireEvent.click(screen.getByRole('button', { name: 'Daily' }))
    fireEvent.change(screen.getByLabelText('Buscar em Atividades'), {
      target: { value: 'Standup' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Adicionar "Standup"/ }))
    fireEvent.change(
      screen.getByLabelText('Duração máxima (minutos, opcional)'),
      {
        target: { value: '15' },
      },
    )
    fireEvent.click(
      screen.getByTestId('quality-gate-override-rule-require-comment'),
    )
    fireEvent.click(screen.getByTestId('quality-gate-add-override-btn'))

    expect(screen.getByText('Daily da squad')).toBeTruthy()
    expect(screen.getByText('Atividades: Daily, Standup')).toBeTruthy()
    expect(
      screen.getByText(/Regras ajustadas:.*Comentário obrigatório/),
    ).toBeTruthy()

    fireEvent.click(
      screen.getByLabelText('Remover isenção Rituais curtos (<= 30 min)'),
    )

    expect(
      screen.queryByTestId('quality-gate-override-short-meetings-exemption'),
    ).toBeNull()

    fireEvent.click(screen.getByTestId('quality-gate-discard-btn'))

    expect(
      screen.getByTestId('quality-gate-override-short-meetings-exemption'),
    ).toBeTruthy()
    expect(screen.queryByText('Daily da squad')).toBeNull()
  })

  it('valida JSON ao vivo na categoria Configuração em JSON, importa arquivo e exporta .json', async () => {
    render(<QualityGateSettings />)

    fireEvent.click(screen.getByTestId('quality-gate-category-json'))

    const textarea = screen.getByTestId('quality-gate-json-textarea')
    const applyBtn = screen.getByTestId('quality-gate-apply-json-btn')

    // JSON inválido -> mostra erros e desabilita aplicar
    fireEvent.change(textarea, {
      target: { value: '{"schemaVersion": 99, "id": ""}' },
    })

    expect(screen.getByTestId('quality-gate-json-errors')).toBeTruthy()
    expect(screen.getByTestId('quality-gate-apply-json-btn')).toBeDisabled()

    // JSON válido -> habilita e aplica no rascunho
    const customStrict = {
      ...getBlueprintPresetById('consulting-tm-strict'),
      id: 'contrato-custom',
      name: 'Contrato Cliente Custom',
    }
    fireEvent.change(textarea, {
      target: { value: serializeBillingBlueprint(customStrict) },
    })

    expect(screen.queryByTestId('quality-gate-json-errors')).toBeNull()
    expect(applyBtn).not.toBeDisabled()

    fireEvent.click(screen.getByTestId('quality-gate-apply-json-btn'))

    expect(toast.success).toHaveBeenCalledWith(
      expect.stringContaining('JSON aplicado no rascunho'),
    )
    expect(screen.getByTestId('quality-gate-save-btn')).not.toBeDisabled()

    // Exportar .json aciona download
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:mock-blueprint')
    const revokeObjectUrlSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {})
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})

    fireEvent.click(screen.getByTestId('quality-gate-export-json-btn'))

    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1)
    expect(anchorClickSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-blueprint')

    createObjectUrlSpy.mockRestore()
    revokeObjectUrlSpy.mockRestore()
    anchorClickSpy.mockRestore()

    // Importar arquivo .json válido aplica no rascunho
    const importedBlueprint = {
      ...getBlueprintPresetById('personal-hygiene'),
      id: 'imported-policy',
      name: 'Política Importada',
    }
    const jsonFile = new File(
      [serializeBillingBlueprint(importedBlueprint)],
      'rastro-quality-gate-imported.json',
      { type: 'application/json' },
    )

    fireEvent.change(screen.getByTestId('quality-gate-import-json-input'), {
      target: { files: [jsonFile] },
    })

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining('Configuração JSON importada'),
      )
    })

    expect(
      (screen.getByTestId('quality-gate-json-textarea') as HTMLTextAreaElement)
        .value,
    ).toContain('Política Importada')

    // Importar arquivo .json inválido mantém conteúdo bruto e exibe erros de validação
    const brokenFile = new File(
      ['{"schemaVersion": 2, "enabled": "sim"}'],
      'broken.json',
      { type: 'application/json' },
    )

    fireEvent.change(screen.getByTestId('quality-gate-import-json-input'), {
      target: { files: [brokenFile] },
    })

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        'O arquivo JSON contém erros de validação.',
      )
    })

    expect(screen.getByTestId('quality-gate-json-errors')).toBeTruthy()
  })

  it('simula Entradas de tempo em tempo real na categoria Testar regras sem salvar', () => {
    render(<QualityGateSettings />)

    // Aplica modelo Rigoroso apenas no rascunho (sem salvar)
    openRadixSelectOption('quality-gate-model-select', /Rigoroso/)

    fireEvent.click(screen.getByTestId('quality-gate-category-simulator'))

    // Entrada padrão do simulador ("Ajustes", 67 min) dispara achados e correções clicáveis (sem jargão Quick-Fix)
    const findingsBox = screen.getByTestId('quality-gate-sim-findings')
    expect(findingsBox.textContent).toContain('Descrição vaga')
    expect(findingsBox.textContent).toContain('Duração fora do incremento')
    expect(findingsBox.textContent).not.toContain('Quick-Fix:')

    const roundFixBtn = screen.getByTestId(
      'quality-gate-sim-quickfix-round_duration',
    )
    fireEvent.click(roundFixBtn)
    expect(
      (screen.getByTestId('quality-gate-sim-duration') as HTMLInputElement)
        .value,
    ).toBe('75')
    expect(screen.queryByText(/Duração fora do incremento/)).toBeNull()

    // Corrige comentário e duração no simulador -> achados desaparecem
    fireEvent.change(screen.getByTestId('quality-gate-sim-comments'), {
      target: {
        value:
          'Implementação completa do fluxo de auditoria e validação pré-envio de Entradas de tempo',
      },
    })
    fireEvent.change(screen.getByTestId('quality-gate-sim-duration'), {
      target: { value: '60' },
    })

    // Testa simulação de limite diário, orçamento da tarefa e duplicidade
    fireEvent.change(screen.getByTestId('quality-gate-sim-existing-hours'), {
      target: { value: '10' },
    })
    expect(
      screen.getByTestId('quality-gate-sim-findings').textContent,
    ).toContain('Limite diário')

    fireEvent.change(screen.getByTestId('quality-gate-sim-existing-hours'), {
      target: { value: '0' },
    })
    fireEvent.change(screen.getByTestId('quality-gate-sim-task-spent'), {
      target: { value: '9.5' },
    })
    expect(
      screen.getByTestId('quality-gate-sim-findings').textContent,
    ).toContain('Estimativa da tarefa atingida')

    fireEvent.change(screen.getByTestId('quality-gate-sim-task-spent'), {
      target: { value: '4' },
    })
    fireEvent.click(screen.getByTestId('quality-gate-sim-duplicate-switch'))
    expect(
      screen.getByTestId('quality-gate-sim-findings').textContent,
    ).toContain('duplicada')
    fireEvent.click(screen.getByTestId('quality-gate-sim-duplicate-switch'))

    // Seleciona Atividade e Status via MetadataSingleSelect (sem texto solto)
    fireEvent.click(screen.getByTestId('quality-gate-sim-activity'))
    fireEvent.click(screen.getByRole('button', { name: 'Desenvolvimento' }))

    // Clica em Retestar e confirma marcação de execução (Teste #1 foi ao aplicar correção, Teste #2 ao clicar Retestar)
    fireEvent.click(screen.getByTestId('quality-gate-sim-retest-btn'))
    expect(
      screen.getByTestId('quality-gate-sim-retest-timestamp'),
    ).toHaveTextContent('Teste #2')

    expect(screen.queryByText(/Descrição vaga/)).toBeNull()
    expect(screen.queryByText(/Duração fora do incremento/)).toBeNull()

    // Clica em Limpar e verifica retorno para campo vazio
    fireEvent.click(screen.getByTestId('quality-gate-sim-reset-btn'))
    expect(
      (screen.getByTestId('quality-gate-sim-comments') as HTMLInputElement)
        .value,
    ).toBe('')
  })

  it('indica quando um modelo do sistema foi modificado pelo usuário', () => {
    const hygiene = getBlueprintPresetById('personal-hygiene')
    mockState.workspaceBlueprint = {
      ...hygiene,
      rules: {
        ...hygiene.rules,
        'require-comment': { severity: 'error', exemptActivities: [] },
      },
    }

    render(<QualityGateSettings />)

    expect(
      screen.getByTestId('quality-gate-model-modified-badge'),
    ).toHaveTextContent('Modificado')
  })

  it('gera exemplo com erro compatível quando apenas termos vagos estão ativos (privacidade desligada)', () => {
    const moderate = getBlueprintPresetById('consulting-tm-moderate')
    mockState.workspaceBlueprint = {
      ...moderate,
      rules: {
        ...moderate.rules,
        'privacy-forbidden-patterns': {
          ...moderate.rules['privacy-forbidden-patterns'],
          severity: 'off',
        },
        'require-comment': {
          ...moderate.rules['require-comment'],
          severity: 'off',
        },
        'min-comment-length': {
          ...moderate.rules['min-comment-length'],
          severity: 'off',
        },
        'forbidden-vague-terms': {
          severity: 'error',
          exactTerms: ['ajustes', 'suporte'],
          minContextWords: 3,
          exemptActivities: [],
        },
      },
    }

    render(<QualityGateSettings />)

    fireEvent.click(screen.getByTestId('quality-gate-category-simulator'))
    fireEvent.click(screen.getByRole('button', { name: 'Exemplo com erro' }))

    expect(
      (screen.getByTestId('quality-gate-sim-comments') as HTMLInputElement)
        .value,
    ).toBe('ajustes')
    expect(
      screen.getByTestId('quality-gate-sim-findings').textContent,
    ).toContain('Descrição vaga')
  })

  it('abre as regras na página Qualidade e não mais nas configurações do espaço', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/quality']}>
        <Routes>
          <Route
            path="/workspaces/:workspaceId/quality"
            element={<Quality />}
          />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByTestId('quality-gate-settings')).toBeTruthy()
    unmount()

    render(
      <MemoryRouter>
        <WorkspaceSettings />
      </MemoryRouter>,
    )
    expect(screen.getByText('Metadados locais')).toBeTruthy()
    expect(screen.queryByTestId('quality-gate-settings')).toBeNull()
    expect(screen.queryByText('Quality Gate')).toBeNull()
  })

  it('pede confirmação antes de descartar rascunho ao trocar de escopo com alterações pendentes', () => {
    render(<QualityGateSettings />)

    openRadixSelectOption('quality-gate-model-select', /Moderado/)
    expect(screen.getByTestId('quality-gate-save-btn')).not.toBeDisabled()

    fireEvent.click(
      screen.getByTestId('quality-gate-scope-connection-conn-redmine'),
    )

    expect(
      screen.getByText('Descartar alterações não salvas?'),
    ).toBeInTheDocument()

    fireEvent.click(
      screen.getByTestId('quality-gate-confirm-discard-scope-btn'),
    )

    expect(
      screen.getByTestId('quality-gate-inheriting-badge'),
    ).toBeInTheDocument()
  })
})
