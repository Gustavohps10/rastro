import type {
  LicensingStatusViewModel,
  ViewModel,
} from '@rastrokit/shared/view-models'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getStatus: vi.fn(),
  activate: vi.fn(),
  refresh: vi.fn(),
  deactivate: vi.fn(),
  eventsOn: vi.fn(),
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}))

vi.mock('sonner', () => ({ toast: mocks.toast }))

const bridge = {
  licensing: {
    getStatus: mocks.getStatus,
    activate: mocks.activate,
    refresh: mocks.refresh,
    deactivate: mocks.deactivate,
  },
  events: { on: mocks.eventsOn },
}

vi.mock('@/hooks/use-host-bridge', () => ({
  useHostBridge: () => bridge,
}))

import { LicenseSettingsTab } from './license-settings-tab'

const MASKED_KEY = 'rastro_-****-****-1234'
const active: LicensingStatusViewModel = {
  state: 'active',
  tier: 'plus',
  isPlusActive: true,
  licenseKeyMasked: MASKED_KEY,
  currentPeriodEnd: '2027-02-10T12:00:00.000Z',
  entitlements: ['plus_addons'],
}
const expired: LicensingStatusViewModel = {
  ...active,
  state: 'expired',
  tier: 'free',
  isPlusActive: false,
  entitlements: [],
}
const inactive: LicensingStatusViewModel = {
  state: 'inactive',
  tier: 'free',
  isPlusActive: false,
  entitlements: [],
}

function succeed(
  data: LicensingStatusViewModel,
): ViewModel<LicensingStatusViewModel> {
  return { isSuccess: true, statusCode: 200, data }
}

function renderTab() {
  const queryClient = new QueryClient()
  return render(
    <QueryClientProvider client={queryClient}>
      <LicenseSettingsTab />
    </QueryClientProvider>,
  )
}

describe('LicenseSettingsTab', () => {
  let pushStatus: (status: LicensingStatusViewModel) => void

  beforeEach(() => {
    vi.clearAllMocks()
    pushStatus = () => {}
    mocks.eventsOn.mockImplementation(
      (channel: string, handler: typeof pushStatus) => {
        if (channel === 'licensing:updated') pushStatus = handler
        return () => {}
      },
    )
  })

  it('mantém chave, Sincronizar e assinatura à mão quando a licença vence', async () => {
    mocks.getStatus.mockResolvedValue(succeed(expired))
    renderTab()

    expect(await screen.findByText(MASKED_KEY)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Sincronizar' })).toBeTruthy()
    const manageLink = screen.getByRole('link', {
      name: 'Gerenciar assinatura',
    })
    expect(manageLink.getAttribute('href')).toBe(
      'https://www.rastrokit.dev/license',
    )
    expect(screen.getByLabelText('Chave de Ativação')).toBeTruthy()
  })

  it('não mostra sucesso ao sincronizar sem internet', async () => {
    mocks.getStatus.mockResolvedValue(succeed(active))
    mocks.refresh.mockResolvedValue(
      succeed({ ...active, lastRefreshOutcome: 'offline' }),
    )
    renderTab()

    fireEvent.click(await screen.findByRole('button', { name: 'Sincronizar' }))

    await waitFor(() => expect(mocks.toast.warning).toHaveBeenCalledTimes(1))
    expect(mocks.toast.warning).toHaveBeenCalledWith(
      expect.stringContaining('Não foi possível conectar'),
    )
    expect(mocks.toast.success).not.toHaveBeenCalled()
  })

  it('mostra sucesso somente quando o servidor renovou a licença', async () => {
    mocks.getStatus.mockResolvedValue(succeed(active))
    mocks.refresh.mockResolvedValue(
      succeed({ ...active, lastRefreshOutcome: 'renewed' }),
    )
    renderTab()

    fireEvent.click(await screen.findByRole('button', { name: 'Sincronizar' }))

    await waitFor(() => expect(mocks.toast.success).toHaveBeenCalledTimes(1))
  })

  it('explica por que a chave saiu deste computador', async () => {
    mocks.getStatus.mockResolvedValue(
      succeed({ ...inactive, lastRefreshOutcome: 'device_removed' }),
    )
    renderTab()

    expect(await screen.findByRole('status')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain(
      'até 2 dispositivos',
    )
  })

  it('não troca uma falha do cofre por plano gratuito', async () => {
    mocks.getStatus.mockResolvedValue({
      isSuccess: false,
      statusCode: 500,
      error: 'LICENCA_COFRE_LEITURA_CACHE_FALHOU',
    })
    renderTab()

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('LICENCA_COFRE_LEITURA_CACHE_FALHOU')
    expect(screen.queryByText('Plano Gratuito')).toBeNull()
    expect(screen.queryByText('Gerar Nova Chave')).toBeNull()

    mocks.getStatus.mockResolvedValue(succeed(active))
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText(MASKED_KEY)).toBeTruthy()
  })

  it('não comemora a ativação bloqueada pelo relógio do computador', async () => {
    mocks.getStatus.mockResolvedValue(succeed(inactive))
    mocks.activate.mockResolvedValue(
      succeed({ ...expired, state: 'clock_invalid' }),
    )
    renderTab()

    fireEvent.change(await screen.findByLabelText('Chave de Ativação'), {
      target: { value: 'rastro_live_chave' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ativar' }))

    await waitFor(() => expect(mocks.toast.warning).toHaveBeenCalledTimes(1))
    expect(mocks.toast.success).not.toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toContain(
      'Confira a data e a hora do computador',
    )
  })

  it('explica a recusa da chave em vez de mostrar o código', async () => {
    mocks.getStatus.mockResolvedValue(succeed(inactive))
    mocks.activate.mockResolvedValue({
      isSuccess: false,
      statusCode: 403,
      error: 'PLUS_EXPIRED',
      activationFailureReason: 'expired',
    })
    renderTab()

    fireEvent.change(await screen.findByLabelText('Chave de Ativação'), {
      target: { value: 'rastro_live_chave' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ativar' }))

    await waitFor(() => expect(mocks.toast.error).toHaveBeenCalledTimes(1))
    expect(mocks.toast.error).toHaveBeenCalledWith(
      expect.stringContaining('período da assinatura'),
    )
  })

  it('informa quando o servidor não confirmou a desativação', async () => {
    mocks.getStatus.mockResolvedValue(succeed(active))
    mocks.deactivate.mockResolvedValue(
      succeed({ ...inactive, deviceReleaseConfirmed: false }),
    )
    renderTab()

    fireEvent.click(await screen.findByRole('button', { name: 'Desativar' }))

    await waitFor(() => expect(mocks.toast.warning).toHaveBeenCalledTimes(1))
    expect(mocks.toast.info).not.toHaveBeenCalled()
  })

  it('aplica a renovação automática sem anunciar ativação por link', async () => {
    mocks.getStatus.mockResolvedValue(succeed(expired))
    renderTab()
    await screen.findByText(MASKED_KEY)

    act(() => pushStatus(active))

    expect(await screen.findByText('Plus Ativo')).toBeTruthy()
    expect(mocks.toast.success).not.toHaveBeenCalled()
  })

  it('destaca aviso semântico destructive quando a licença está expirada ou revogada', async () => {
    mocks.getStatus.mockResolvedValue(
      succeed({
        ...expired,
        lastVerifiedAt: '2027-01-01T12:00:00.000Z',
      }),
    )
    renderTab()

    const badge = await screen.findByTestId('license-status-badge')
    expect(badge.textContent).toBe('Expirada')

    const notice = screen.getByTestId('license-notice')
    expect(notice.getAttribute('data-tone')).toBe('destructive')
    expect(notice.textContent).toContain('prazo de uso do Plus terminou')
    expect(screen.getByText('Verificada em:')).toBeTruthy()
  })

  it('exibe aviso warning e prazo offline quando a licença ativa não consegue sincronizar', async () => {
    mocks.getStatus.mockResolvedValue(
      succeed({
        ...active,
        lastRefreshOutcome: 'offline',
        offlineVerifyUntil: '2027-01-15T12:00:00.000Z',
        lastVerifiedAt: '2027-01-01T12:00:00.000Z',
      }),
    )
    renderTab()

    const notice = await screen.findByTestId('license-notice')
    expect(notice.getAttribute('data-tone')).toBe('warning')
    expect(notice.textContent).toContain('Não foi possível conectar')
    expect(screen.getByText('Modo offline até:')).toBeTruthy()
    expect(screen.getByTestId('license-sync-btn')).toBeTruthy()
    expect(screen.getByTestId('license-deactivate-btn')).toBeTruthy()
  })
})
