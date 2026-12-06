import type { Workspace } from '@rastrokit/domain'
import {
  type AddonCapability,
  AppError,
  Either,
  isNonEmptyString,
} from '@rastrokit/shared/helpers'

import type { IWorkspacesRepository } from '@/contracts'
import type { IAddonConnectionProfilesResolver } from '@/contracts/core/IAddonConnectionProfilesResolver'

import type { CoreConnection } from '../../contracts/core/CoreContext'
import type { CoreConnectionReadScope } from '../../contracts/core/ICoreConnectionsAPI'

export interface ListCoreConnectionsInput {
  readonly workspaceId: string
  readonly ownerAddonId?: string
  readonly scope?: CoreConnectionReadScope
  readonly capability?: AddonCapability
}

export interface IListCoreConnectionsUseCase {
  execute(
    input: ListCoreConnectionsInput,
  ): Promise<Either<AppError, CoreConnection[]>>
}

function compareIds(left: string, right: string): number {
  if (left < right) return -1
  if (left > right) return 1
  return 0
}

function toCoreConnectionIdentity(
  connection: Workspace['connections'][number],
): CoreConnection['identity'] {
  if (connection.identity === undefined) return null

  let avatarUrl: string | null = null

  if (
    connection.identity.kind !== 'installation' &&
    connection.identity.avatarUrl !== undefined
  ) {
    avatarUrl = connection.identity.avatarUrl
  }

  return {
    kind: connection.identity.kind,
    displayName: connection.identity.displayName,
    avatarUrl,
  }
}

export class ListCoreConnectionsService implements IListCoreConnectionsUseCase {
  constructor(
    private readonly workspacesRepository: IWorkspacesRepository,
    private readonly profilesResolver: IAddonConnectionProfilesResolver,
  ) {}

  private async resolveCapabilities(
    addonId: string,
    connectionProfileId: string,
  ): Promise<readonly AddonCapability[]> {
    const profilesResult =
      await this.profilesResolver.getConnectionProfiles(addonId)
    if (profilesResult.isFailure()) return []

    const matchingProfile = profilesResult.success.find(
      (profile) => profile.connectionProfileId === connectionProfileId,
    )
    if (matchingProfile === undefined) return []

    return [...matchingProfile.capabilities]
  }

  public async execute(
    input: ListCoreConnectionsInput,
  ): Promise<Either<AppError, CoreConnection[]>> {
    if (!isNonEmptyString(input.workspaceId)) {
      return Either.failure(AppError.ValidationError('WORKSPACE_REQUIRED'))
    }

    const workspaceResult = await this.workspacesRepository.getById(
      input.workspaceId,
    )
    if (workspaceResult.isFailure()) return workspaceResult.forwardFailure()

    const workspace = workspaceResult.success
    if (workspace === undefined) {
      return Either.failure(AppError.NotFound('WORKSPACE_NOT_FOUND'))
    }

    const includeWorkspaceConnections = input.scope === 'workspace'
    const connections: CoreConnection[] = []

    for (const connection of workspace.connections) {
      if (
        !includeWorkspaceConnections &&
        input.ownerAddonId !== undefined &&
        connection.addonId !== input.ownerAddonId
      ) {
        continue
      }

      const capabilities = await this.resolveCapabilities(
        connection.addonId,
        connection.connectionProfileId,
      )

      if (
        input.capability !== undefined &&
        !capabilities.includes(input.capability)
      ) {
        continue
      }

      connections.push({
        workspaceId: workspace.id,
        connectionInstanceId: connection.id,
        addonId: connection.addonId,
        connectionProfileId: connection.connectionProfileId,
        cardinality: connection.cardinality,
        status: connection.status,
        identity: toCoreConnectionIdentity(connection),
        capabilities,
      })
    }

    connections.sort((a, b) =>
      compareIds(a.connectionInstanceId, b.connectionInstanceId),
    )

    return Either.success(connections)
  }
}
