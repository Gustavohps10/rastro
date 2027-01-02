import { describe, expect, it } from 'vitest'

import { getLicenseActivationFailureMessage } from './licensingMessages'

describe('getLicenseActivationFailureMessage', () => {
  it.each(['unavailable', 'invalid_authorization', 'local_storage'] as const)(
    'mantém o código original ao explicar %s',
    (reason) => {
      const message = getLicenseActivationFailureMessage(
        reason,
        'DATABASE_UNAVAILABLE',
      )

      expect(message).toContain('Código: DATABASE_UNAVAILABLE')
      expect(message).not.toBe('DATABASE_UNAVAILABLE')
    },
  )

  it.each([
    'offline',
    'expired',
    'revoked',
    'key_not_recognized',
    'device_removed',
    'invalid_key',
  ] as const)('explica %s sem código técnico', (reason) => {
    expect(
      getLicenseActivationFailureMessage(reason, 'CODIGO_TECNICO'),
    ).not.toContain('CODIGO_TECNICO')
  })
})
