import type { AddonCapability } from '@rastrokit/shared/helpers'
import { describe, expect, it } from 'vitest'

import {
  ConnectionProfileDescriptor,
  isValidConnectionProfileDescriptors,
} from './ConnectionProfileDescriptor'

describe('ConnectionProfileDescriptor validation', () => {
  const profile = (
    connectionProfileId: string,
    cardinality: 'single' | 'multi',
    defaultProfile: boolean,
    capabilities: readonly AddonCapability[] = ['dataSource'],
  ): ConnectionProfileDescriptor => ({
    connectionProfileId,
    cardinality,
    default: defaultProfile,
    capabilities,
  })

  it('accepts unique IDs, supported cardinalities, valid capabilities, and at most one default', () => {
    expect(
      isValidConnectionProfileDescriptors([
        profile('primary', 'single', true, ['observer']),
        profile('secondary', 'multi', false, ['dataSource', 'analytics']),
      ]),
    ).toBe(true)
  })

  it('accepts profiles without an explicit default', () => {
    expect(
      isValidConnectionProfileDescriptors([
        profile('primary', 'single', false, ['dataSource']),
        profile('secondary', 'multi', false, ['analytics']),
      ]),
    ).toBe(true)
  })

  it('rejects missing or duplicated defaults, duplicate IDs, and blank IDs', () => {
    expect(isValidConnectionProfileDescriptors([])).toBe(false)
    expect(
      isValidConnectionProfileDescriptors([
        profile('primary', 'single', true),
        profile('secondary', 'multi', true),
      ]),
    ).toBe(false)
    expect(
      isValidConnectionProfileDescriptors([
        profile('primary', 'single', true),
        profile('primary', 'multi', false),
      ]),
    ).toBe(false)
    expect(
      isValidConnectionProfileDescriptors([profile('  ', 'single', true)]),
    ).toBe(false)
  })

  it('rejects empty, duplicated, or invalid capabilities', () => {
    expect(
      isValidConnectionProfileDescriptors([
        profile('primary', 'single', true, []),
      ]),
    ).toBe(false)

    expect(
      isValidConnectionProfileDescriptors([
        profile('primary', 'single', true, ['dataSource', 'dataSource']),
      ]),
    ).toBe(false)

    expect(
      isValidConnectionProfileDescriptors([
        {
          connectionProfileId: 'primary',
          cardinality: 'single',
          default: true,
          capabilities: ['watcher' as unknown as AddonCapability],
        },
      ]),
    ).toBe(false)
  })
})
