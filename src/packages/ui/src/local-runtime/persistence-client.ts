import type {
  IHostBridge,
  LocalPersistenceBatchItemResult,
  LocalPersistenceUnitCommand,
} from '@rastrokit/application'
import { AppError, Either } from '@rastrokit/shared/helpers'

import type { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import type { AppDatabase } from '@/stores/sync-store/types'

type UnscopedCommand<T> = T extends LocalPersistenceUnitCommand
  ? Omit<T, 'workspaceId' | 'commandId'>
  : never

export type EntryPersistenceInput = UnscopedCommand<LocalPersistenceUnitCommand>
const databaseScopes = new WeakMap<AppDatabase, string>()

export function registerDatabaseScope(
  database: AppDatabase,
  workspaceId: string,
): void {
  databaseScopes.set(database, workspaceId)
}

export function getDatabaseScope(
  database: AppDatabase,
): Either<AppError, string> {
  const workspaceId = databaseScopes.get(database)
  if (!workspaceId)
    return Either.failure(
      AppError.Http(503, 'LOCAL_DATABASE_SCOPE_UNAVAILABLE'),
    )
  return Either.success(workspaceId)
}

/** The UI keeps query readers; all time-entry mutations are committed by the owner. */
export async function requestEntryPersistence(
  bridge: IHostBridge,
  database: AppDatabase,
  input: EntryPersistenceInput,
  commandId: string = crypto.randomUUID(),
): Promise<Either<AppError, SyncTimeEntryRxDBDTO | null>> {
  const scope = getDatabaseScope(database)
  if (scope.isFailure()) return scope.forwardFailure()
  const response = await bridge.localPersistence.request({
    ...input,
    workspaceId: scope.success,
    commandId,
  })
  if (!response.ok)
    return Either.failure(
      AppError.Http(response.error.statusCode, response.error.messageKey),
    )
  return Either.success(response.record)
}

export async function requestEntryPersistenceBatch(
  bridge: IHostBridge,
  database: AppDatabase,
  inputs: readonly (EntryPersistenceInput & { readonly commandId?: string })[],
  batchCommandId: string = crypto.randomUUID(),
): Promise<Either<AppError, readonly LocalPersistenceBatchItemResult[]>> {
  if (inputs.length === 0) {
    return Either.success([])
  }

  const scope = getDatabaseScope(database)
  if (scope.isFailure()) return scope.forwardFailure()

  const workspaceId = scope.success
  const commands: LocalPersistenceUnitCommand[] = inputs.map((item, index) => {
    const itemCommandId =
      item.commandId && item.commandId.trim().length > 0
        ? item.commandId
        : `${batchCommandId}:${index}`

    return {
      ...item,
      workspaceId,
      commandId: itemCommandId,
    }
  })

  const response = await bridge.localPersistence.request({
    action: 'batch',
    workspaceId,
    commandId: batchCommandId,
    commands,
  })

  if (!response.ok) {
    return Either.failure(
      AppError.Http(response.error.statusCode, response.error.messageKey),
    )
  }

  if (!response.batchResults) {
    return Either.success([])
  }

  return Either.success(response.batchResults)
}
