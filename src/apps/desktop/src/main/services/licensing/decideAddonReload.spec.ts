import type { LicensingStatusDTO } from '@rastrokit/application'
import { describe, expect, it } from 'vitest'

import { decideAddonReload } from './decideAddonReload'

const active: LicensingStatusDTO = {
  state: 'active',
  tier: 'plus',
  isPlusActive: true,
  entitlements: ['plus_addons'],
}
const expired: LicensingStatusDTO = {
  state: 'expired',
  tier: 'free',
  isPlusActive: false,
  entitlements: [],
}

describe('decideAddonReload', () => {
  it.each([
    ['ativa com addon recusado', active, true, true, false, 'restore'],
    ['ativa sem addon recusado', active, false, false, false, 'keep'],
    ['sem acesso durante a espera', expired, true, true, true, 'keep'],
    ['sem acesso depois da espera', expired, true, false, false, 'unload'],
    ['sem acesso e sem addon carregado', expired, false, true, false, 'keep'],
  ] as const)(
    '%s',
    (label, status, hasLoadedAddon, hasBlockedAddon, isWaiting, decision) => {
      expect(
        decideAddonReload({
          status,
          hasLoadedAddon,
          hasBlockedAddon,
          isWaiting,
        }),
        label,
      ).toBe(decision)
    },
  )
})
