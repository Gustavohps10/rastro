import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const getStatus = vi.hoisted(() => vi.fn())
const bridge = {
  licensing: { getStatus },
  events: { on: () => () => {} },
}

vi.mock('@/hooks/use-host-bridge', () => ({ useHostBridge: () => bridge }))

import { AboutSettingsTab } from './about-settings-tab'

function renderTab() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AboutSettingsTab />
    </QueryClientProvider>,
  )
}

describe('AboutSettingsTab plano atual', () => {
  beforeEach(() => getStatus.mockReset())

  it('não chama de gratuito quem tem licença vencida', async () => {
    getStatus.mockResolvedValue({
      isSuccess: true,
      statusCode: 200,
      data: {
        state: 'expired',
        tier: 'free',
        isPlusActive: false,
        licenseKeyMasked: 'rastro_-****-****-1234',
        entitlements: [],
      },
    })
    renderTab()

    expect(await screen.findByText(/Expirada/)).toBeTruthy()
    expect(screen.queryByText(/Plano Gratuito/)).toBeNull()
    expect(screen.queryByText('Comprar Plus')).toBeNull()
  })

  it('informa a falha de leitura em vez de mostrar plano gratuito', async () => {
    getStatus.mockResolvedValue({
      isSuccess: false,
      statusCode: 500,
      error: 'LICENCA_COFRE_LEITURA_CACHE_FALHOU',
    })
    renderTab()

    expect(screen.queryByText(/Plano Gratuito/)).toBeNull()
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByText('Comprar Plus')).toBeNull()
  })
})
