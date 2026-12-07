import type {
  IPunchProvider,
  PunchProviderDay,
  PunchProviderMark,
} from '@rastrokit/application'
import { Either } from '@rastrokit/shared/helpers'
import { describe, expect, it, vi } from 'vitest'

import { CorePunchService } from './CorePunchService'
import { NoOpGeolocationProvider } from './OsGeolocationProvider'
import { PunchProviderRegistry } from './PunchProviderRegistry'

describe('CorePunchService', () => {
  function createHarness() {
    const registry = new PunchProviderRegistry()
    const service = new CorePunchService(
      registry,
      new NoOpGeolocationProvider(),
    )
    return { service, registry }
  }

  it('fetches and normalizes provider days statelessly via syncRange', async () => {
    const { service, registry } = createHarness()

    const mockProvider: IPunchProvider = {
      id: 'ahgora',
      name: 'Ahgora',
      capabilities: {
        remotePunchMode: 'unsupported',
        portalUrl: 'https://app.ahgora.com.br/externo/mirror',
      },
      listDays: vi.fn(async () => {
        const days: readonly PunchProviderDay[] = [
          {
            date: '2026-12-07',
            expectedWorkSeconds: 8 * 3600,
            marks: [
              {
                externalId: 'm1',
                timestamp: '2026-12-07T08:00:00.000Z',
                kind: 'clock_in',
                origin: 'web',
              },
              {
                externalId: 'm2',
                timestamp: '2026-12-07T12:00:00.000Z',
                kind: 'break_start',
                origin: 'web',
              },
            ],
          },
        ]
        return Either.success(days)
      }),
    }

    registry.register('addon-ahgora', mockProvider)

    const synced = await service.syncRange({
      workspaceId: 'ws-1',
      providerId: 'ahgora',
      connectionId: 'conn-1',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    })

    expect(synced.isSuccess()).toBe(true)
    expect(synced.success?.[0]?.marks).toHaveLength(2)
    expect(synced.success?.[0]?.workedSeconds).toBe(4 * 3600)
    expect(synced.success?.[0]?.expectedWorkSeconds).toBe(8 * 3600)
    expect(synced.success?.[0]?.marks[0]?.syncStatus).toBe('synced')
  })

  it('triggers append-only remote punch when supported and validates action_specific mode', async () => {
    const { service, registry } = createHarness()

    const provider: IPunchProvider = {
      id: 'bamboohr',
      name: 'BambooHR',
      capabilities: {
        remotePunchMode: 'action_specific',
        supportedActions: ['clock_in', 'clock_out'],
      },
      listDays: vi.fn(async () => Either.success([])),
      recordRemotePunch: vi.fn(async ({ action, timestamp }) => {
        const mark: PunchProviderMark = {
          externalId: 'remote-1',
          kind: action ?? 'unclassified',
          timestamp,
          origin: 'web',
        }
        return Either.success(mark)
      }),
    }

    registry.register('addon-bamboohr', provider)

    const missingAction = await service.triggerRemotePunch({
      workspaceId: 'ws-1',
      providerId: 'bamboohr',
      connectionId: 'conn-1',
    })
    expect(missingAction.isFailure()).toBe(true)
    expect(missingAction.failure?.messageKey).toBe(
      'REMOTE_PUNCH_ACTION_REQUIRED',
    )

    const okResult = await service.triggerRemotePunch({
      workspaceId: 'ws-1',
      providerId: 'bamboohr',
      connectionId: 'conn-1',
      action: 'clock_in',
      timestamp: '2026-12-07T09:00:00.000Z',
    })
    expect(okResult.isSuccess()).toBe(true)
    expect(okResult.success?.marks).toHaveLength(1)
    expect(okResult.success?.marks[0]?.syncStatus).toBe('synced')
  })
})
