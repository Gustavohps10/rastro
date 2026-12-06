import type { ConnectionProfileDescriptor, Workspace } from '@rastrokit/domain'
import { Either } from '@rastrokit/shared/helpers'
import { describe, expect, it, vi } from 'vitest'

import type { IWorkspacesRepository } from '@/contracts'
import type { IAddonConnectionProfilesResolver } from '@/contracts/core/IAddonConnectionProfilesResolver'

import { ListCoreConnectionsService } from './ListCoreConnectionsService'

type WorkspaceConnectionItem = Workspace['connections'][number]

function createConnection(
  overrides: Partial<WorkspaceConnectionItem> &
    Pick<WorkspaceConnectionItem, 'id' | 'addonId' | 'connectionProfileId'>,
): WorkspaceConnectionItem {
  return {
    cardinality: 'multi',
    status: 'connected',
    ...overrides,
  } as unknown as WorkspaceConnectionItem
}

function createWorkspace(connections: WorkspaceConnectionItem[]): Workspace {
  return {
    id: 'ws-1',
    name: 'Workspace 1',
    status: 'configured',
    connections,
  } as unknown as Workspace
}

function createProfilesResolver(
  profilesByAddon: Record<string, ConnectionProfileDescriptor[]>,
): IAddonConnectionProfilesResolver {
  return {
    getConnectionProfiles: vi.fn(async (addonId: string) =>
      Either.success(profilesByAddon[addonId] ?? []),
    ),
    getConnectionSchema: vi.fn(async () => Either.success([])),
  }
}

describe('ListCoreConnectionsService', () => {
  const redmineProfile: ConnectionProfileDescriptor = {
    connectionProfileId: 'redmine-instance',
    cardinality: 'multi',
    default: true,
    capabilities: ['dataSource', 'analytics'],
  }

  const discordProfile: ConnectionProfileDescriptor = {
    connectionProfileId: 'discord-presence',
    cardinality: 'single',
    default: true,
    capabilities: ['observer'],
  }

  it('projects plural capabilities and filters by singular capability membership', async () => {
    const workspace = createWorkspace([
      createConnection({
        id: 'conn-redmine',
        addonId: 'gustavohps10-redmine',
        connectionProfileId: 'redmine-instance',
        identity: {
          kind: 'human',
          providerId: 'gustavohps10-redmine',
          tenantId: 'redmine.example',
          providerSubjectId: 'user-1',
          displayName: 'Gustavo',
          avatarUrl: 'https://example.com/a.png',
        },
      }),
      createConnection({
        id: 'conn-discord',
        addonId: 'mistertick-discord',
        connectionProfileId: 'discord-presence',
        cardinality: 'single',
      }),
    ])

    const repository = {
      getById: vi.fn(async () => Either.success(workspace)),
    } as unknown as IWorkspacesRepository

    const resolver = createProfilesResolver({
      'gustavohps10-redmine': [redmineProfile],
      'mistertick-discord': [discordProfile],
    })

    const service = new ListCoreConnectionsService(repository, resolver)

    const all = await service.execute({
      workspaceId: 'ws-1',
      scope: 'workspace',
    })
    expect(all.isSuccess()).toBe(true)
    if (all.isSuccess()) {
      expect(all.success.map((c) => c.connectionInstanceId)).toEqual([
        'conn-discord',
        'conn-redmine',
      ])
      expect(all.success[0]?.capabilities).toEqual(['observer'])
      expect(all.success[1]?.capabilities).toEqual(['dataSource', 'analytics'])
      expect(all.success[1]?.identity).toEqual({
        kind: 'human',
        displayName: 'Gustavo',
        avatarUrl: 'https://example.com/a.png',
      })
    }

    const byDataSource = await service.execute({
      workspaceId: 'ws-1',
      scope: 'workspace',
      capability: 'dataSource',
    })
    expect(byDataSource.isSuccess()).toBe(true)
    if (byDataSource.isSuccess()) {
      expect(byDataSource.success.map((c) => c.connectionInstanceId)).toEqual([
        'conn-redmine',
      ])
    }

    const byAnalytics = await service.execute({
      workspaceId: 'ws-1',
      scope: 'workspace',
      capability: 'analytics',
    })
    expect(byAnalytics.isSuccess()).toBe(true)
    if (byAnalytics.isSuccess()) {
      expect(byAnalytics.success.map((c) => c.connectionInstanceId)).toEqual([
        'conn-redmine',
      ])
    }

    const byObserver = await service.execute({
      workspaceId: 'ws-1',
      scope: 'workspace',
      capability: 'observer',
    })
    expect(byObserver.isSuccess()).toBe(true)
    if (byObserver.isSuccess()) {
      expect(byObserver.success.map((c) => c.connectionInstanceId)).toEqual([
        'conn-discord',
      ])
    }
  })

  it('restricts to ownerAddonId when scope is own and returns all when scope is workspace', async () => {
    const workspace = createWorkspace([
      createConnection({
        id: 'conn-redmine',
        addonId: 'gustavohps10-redmine',
        connectionProfileId: 'redmine-instance',
      }),
      createConnection({
        id: 'conn-discord',
        addonId: 'mistertick-discord',
        connectionProfileId: 'discord-presence',
        cardinality: 'single',
      }),
    ])

    const repository = {
      getById: vi.fn(async () => Either.success(workspace)),
    } as unknown as IWorkspacesRepository

    const resolver = createProfilesResolver({
      'gustavohps10-redmine': [redmineProfile],
      'mistertick-discord': [discordProfile],
    })

    const service = new ListCoreConnectionsService(repository, resolver)

    const own = await service.execute({
      workspaceId: 'ws-1',
      ownerAddonId: 'mistertick-discord',
      scope: 'own',
    })
    expect(own.isSuccess()).toBe(true)
    if (own.isSuccess()) {
      expect(own.success.map((c) => c.connectionInstanceId)).toEqual([
        'conn-discord',
      ])
    }

    const cross = await service.execute({
      workspaceId: 'ws-1',
      ownerAddonId: 'rastrokit-mcp',
      scope: 'workspace',
    })
    expect(cross.isSuccess()).toBe(true)
    if (cross.isSuccess()) {
      expect(cross.success.map((c) => c.connectionInstanceId)).toEqual([
        'conn-discord',
        'conn-redmine',
      ])
    }
  })

  it('rejects blank workspaceId and missing workspaces', async () => {
    const repository = {
      getById: vi.fn(async () => Either.success(undefined)),
    } as unknown as IWorkspacesRepository

    const resolver = createProfilesResolver({})
    const service = new ListCoreConnectionsService(repository, resolver)

    const blank = await service.execute({ workspaceId: '  ' })
    expect(blank.isFailure()).toBe(true)
    if (blank.isFailure()) {
      expect(blank.failure.messageKey).toBe('WORKSPACE_REQUIRED')
    }

    const missing = await service.execute({ workspaceId: 'ws-missing' })
    expect(missing.isFailure()).toBe(true)
    if (missing.isFailure()) {
      expect(missing.failure.messageKey).toBe('WORKSPACE_NOT_FOUND')
    }
  })
})
