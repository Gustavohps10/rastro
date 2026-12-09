import type {
  AddonViewJsonObject,
  AddonViewJsonValue,
  AddonViewSidebarConfig,
} from '@rastrokit/application'
import type { AppError, Either } from '@rastrokit/shared/helpers'

export type {
  AddonViewDescriptor,
  AddonViewJsonObject,
  AddonViewJsonPrimitive,
  AddonViewJsonValue,
  AddonViewRpcPayload,
  AddonViewSidebarConfig,
} from '@rastrokit/application'

export interface AddonViewDefinition {
  readonly id: string
  readonly title: string
  readonly entry: string
  readonly devServerUrl?: string
  readonly scope?: 'workspace' | 'global'
  readonly sidebar?: AddonViewSidebarConfig
}

export interface AddonViewRpcContext {
  readonly workspaceId: string
  readonly addonId: string
  readonly viewId: string
}

export type AddonViewRpcHandler = (
  method: string,
  params: AddonViewJsonObject,
  context: AddonViewRpcContext,
) => Promise<Either<AppError, AddonViewJsonValue>>

export interface AddonViewDisposable {
  dispose(): void
}

export interface IAddonViewsAPI {
  register(
    definition: AddonViewDefinition,
    handler: AddonViewRpcHandler,
  ): AddonViewDisposable
}
