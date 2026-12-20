import type { ConnectionIdentity } from '@rastrokit/domain'
import type { AppError, Either } from '@rastrokit/shared/helpers'

import type {
  ConnectionConfigPayload,
  ConnectionConfigurationPayload,
  OAuthTokenExchangeParameters,
} from '../core/IAddonConnectionAuthenticator'

export interface OAuthAttemptCorrelation {
  readonly connectionGeneration: number
  readonly authorizationGeneration: number
  readonly authorizationId?: string
}

export type AddonConnectionAuthenticationInput =
  | {
      method: 'credentials' | 'authorized'
      authorizationRole: string
      authProfileId: string
      credentials: ConnectionConfigPayload
      configuration: ConnectionConfigurationPayload
    }
  | {
      method: 'oauth'
      authorizationRole: string
      authProfileId: string
      response: OAuthTokenExchangeParameters
      configuration?: ConnectionConfigurationPayload
      correlation?: OAuthAttemptCorrelation
    }

export interface ConnectAddonConnectionInput {
  workspaceId: string
  connectionInstanceId: string
  addonId?: string
  authenticationInput: AddonConnectionAuthenticationInput
}

export interface ConnectAddonConnectionResult {
  identity: ConnectionIdentity
}

export interface IConnectAddonConnectionUseCase {
  execute(
    input: ConnectAddonConnectionInput,
  ): Promise<Either<AppError, ConnectAddonConnectionResult>>
}
