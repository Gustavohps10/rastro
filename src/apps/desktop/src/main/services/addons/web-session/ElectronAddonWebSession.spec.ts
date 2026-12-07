import { Either } from '@rastrokit/shared/helpers'
import { describe, expect, it, vi } from 'vitest'

import {
  buildWebSessionPartition,
  ElectronAddonWebSession,
  isUrlAllowedByDomains,
  type WebSessionRuntimeAdapter,
} from './ElectronAddonWebSession'

function createMockRuntime(
  overrides?: Partial<WebSessionRuntimeAdapter>,
): WebSessionRuntimeAdapter {
  const defaultPartition = {
    fetch: vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    ),
    hasCookiesForDomains: vi.fn(async () => true),
    clearStorageData: vi.fn(async () => undefined),
  }

  return {
    getPartition: overrides?.getPartition ?? vi.fn(() => defaultPartition),
    authenticateWindow: overrides?.authenticateWindow ?? {
      authenticate: vi.fn(async ({ loginUrl }) =>
        Either.success({ authenticated: true as const, finalUrl: loginUrl }),
      ),
    },
  }
}

describe('ElectronAddonWebSession', () => {
  it('enforces domain allowlist including subdomains and rejects wildcards or http remote URLs', () => {
    const domains = ['app.ahgora.com.br', 'login.ahgora.com.br']

    expect(
      isUrlAllowedByDomains(
        'https://app.ahgora.com.br/api-espelho/apuracao/',
        domains,
      ),
    ).toBe(true)
    expect(
      isUrlAllowedByDomains('https://mirror.app.ahgora.com.br/', domains),
    ).toBe(true)
    expect(isUrlAllowedByDomains('https://evil-ahgora.com.br/', domains)).toBe(
      false,
    )
    expect(isUrlAllowedByDomains('http://app.ahgora.com.br/', domains)).toBe(
      false,
    )
    expect(
      isUrlAllowedByDomains('https://app.ahgora.com.br/', ['*.ahgora.com.br']),
    ).toBe(false)
  })

  it('builds isolated persistent partition scoped by addonId and connectionId', () => {
    expect(buildWebSessionPartition('ahgora-punch', 'conn/123')).toBe(
      'persist:rastro-addon-ahgora-punch-conn_123',
    )
  })

  it('rejects authenticate when loginUrl or successUrlPrefixes are outside allowedDomains', async () => {
    const runtime = createMockRuntime()
    const webSession = new ElectronAddonWebSession(
      'ahgora-punch',
      ['app.ahgora.com.br'],
      runtime,
    )

    const invalidLogin = await webSession.authenticate({
      connectionId: 'conn-1',
      loginUrl: 'https://evil.example.com/login',
      successUrlPrefixes: ['https://app.ahgora.com.br/externo/dashboard'],
    })

    expect(invalidLogin.isFailure()).toBe(true)
    expect(invalidLogin.failure?.messageKey).toBe(
      'WEB_SESSION_DOMAIN_NOT_ALLOWED',
    )

    const invalidSuccess = await webSession.authenticate({
      connectionId: 'conn-1',
      loginUrl: 'https://app.ahgora.com.br/externo/',
      successUrlPrefixes: ['https://evil.example.com/callback'],
    })

    expect(invalidSuccess.isFailure()).toBe(true)
    expect(invalidSuccess.failure?.messageKey).toBe(
      'WEB_SESSION_DOMAIN_NOT_ALLOWED',
    )
  })

  it('fetches allowed URLs using the isolated partition and flags 401/403 as redirectedToLogin', async () => {
    const fetchMock = vi.fn(
      async () => new Response('Unauthorized', { status: 401 }),
    )
    const runtime = createMockRuntime({
      getPartition: vi.fn(() => ({
        fetch: fetchMock,
        hasCookiesForDomains: vi.fn(async () => true),
        clearStorageData: vi.fn(async () => undefined),
      })),
    })

    const webSession = new ElectronAddonWebSession(
      'ahgora-punch',
      ['app.ahgora.com.br'],
      runtime,
    )

    const result = await webSession.fetch({
      connectionId: 'conn-1',
      url: 'https://app.ahgora.com.br/api-espelho/apuracao/',
      method: 'GET',
    })

    expect(result.isSuccess()).toBe(true)
    expect(result.success?.status).toBe(401)
    expect(result.success?.redirectedToLogin).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
