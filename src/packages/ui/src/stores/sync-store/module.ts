import { RxCollection, RxError } from 'rxdb'
import {
  replicateRxCollection,
  RxReplicationState,
} from 'rxdb/plugins/replication'
import { firstValueFrom, Subscription } from 'rxjs'

import { SyncMetadataRxDBDTO } from '@/local-db/schemas/metadata-sync-schema'
import { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'

import { MetadataReplication } from './replication-strategies/MetadataReplication'
import { TasksReplication } from './replication-strategies/TasksReplication'
import {
  TimeEntriesReplication,
  type TimeEntryPushQualityGate,
} from './replication-strategies/TimeEntriesReplication'
import {
  IReplicationStrategy,
  ReplicationBridge,
  ReplicationCheckpoint,
  ReplicationStatus,
  RxReplicationWriteToMasterRow,
  SyncReplicationDoc,
} from './types'

export interface IReplicationModule {
  start(): Promise<void>
  forceSync(direction?: 'pull' | 'push' | 'both'): Promise<void>
  destroy(): Promise<void>
}

export class ReplicationModule<
  DocType extends SyncReplicationDoc = SyncReplicationDoc,
> implements IReplicationModule {
  private pullInstance?: RxReplicationState<DocType, ReplicationCheckpoint>
  private pushInstance?: RxReplicationState<DocType, ReplicationCheckpoint>
  private subs: Subscription[] = []
  private resyncInterval?: NodeJS.Timeout
  private pullFailures = 0
  private pushFailures = 0
  private pullCooldownUntilMs = 0
  private pushCooldownUntilMs = 0
  private lastPullError: Error | null = null
  private lastPushError: Error | null = null
  private manualPullActive = false
  private manualPushActive = false
  private inFlightForcePull?: Promise<void>
  private inFlightForcePush?: Promise<void>
  private pendingForcePull = false
  private pendingForcePush = false

  constructor(
    private collection: RxCollection<DocType>,
    private strategy: IReplicationStrategy<DocType, ReplicationCheckpoint>,
    private options: {
      identifier: string
      batchSize?: number
      resyncSeconds?: number
      retryTime?: number
      hasPush?: boolean
      initialCheckpoint?: ReplicationCheckpoint
      onStatusChange: (status: Partial<ReplicationStatus>) => void
    },
  ) {}

  private async documentError(): Promise<Error | null> {
    if (!this.strategy.getDocumentError) return null
    return this.strategy.getDocumentError()
  }

  private computeBackoffMs(
    baseMs: number,
    consecutiveFailures: number,
  ): number {
    const exponent = Math.max(0, consecutiveFailures - 1)
    const maxMs = Math.max(baseMs, 15 * 60_000)
    return Math.min(baseMs * Math.pow(2, exponent), maxMs)
  }

  async start() {
    if (this.pullInstance || this.pushInstance) return

    const resolvedBatchSize =
      this.options.batchSize !== undefined ? this.options.batchSize : 25

    const retryTimeout =
      this.options.retryTime !== undefined ? this.options.retryTime : 120_000

    this.pullInstance = replicateRxCollection<DocType, ReplicationCheckpoint>({
      collection: this.collection,
      replicationIdentifier: `${this.options.identifier}-pull`,
      live: true,
      retryTime: retryTimeout,
      waitForLeadership: false,
      autoStart: true,
      pull: {
        batchSize: resolvedBatchSize,
        initialCheckpoint: this.options.initialCheckpoint,
        handler: async (
          checkpoint: ReplicationCheckpoint | undefined,
          batch: number,
        ) => {
          if (!this.manualPullActive && Date.now() < this.pullCooldownUntilMs) {
            if (this.lastPullError !== null) throw this.lastPullError
            throw new Error('SYNC_BACKOFF_ACTIVE')
          }

          this.options.onStatusChange({
            isPulling: true,
            error: await this.documentError(),
          })
          try {
            const result = await this.strategy.pull(checkpoint, batch)
            this.pullFailures = 0
            this.pullCooldownUntilMs = 0
            this.lastPullError = null
            this.options.onStatusChange({
              isPulling: false,
              lastPulledAt: new Date(),
              lastReplication: new Date(),
              lastPullResult: 'success',
              error: await this.documentError(),
            })
            return result
          } catch (err) {
            const normalized =
              err instanceof Error ? err : new Error(String(err))
            this.pullFailures += 1
            this.pullCooldownUntilMs =
              Date.now() +
              this.computeBackoffMs(retryTimeout, this.pullFailures)
            this.lastPullError = normalized
            this.options.onStatusChange({
              isPulling: false,
              lastPullResult: 'error',
              error: normalized,
            })
            throw err
          }
        },
      },
    })

    if (this.options.hasPush) {
      this.pushInstance = replicateRxCollection<DocType, ReplicationCheckpoint>(
        {
          collection: this.collection,
          replicationIdentifier: `${this.options.identifier}-push`,
          live: true,
          retryTime: retryTimeout,
          waitForLeadership: false,
          autoStart: true,
          push: {
            batchSize: 20,
            handler: async (rows: RxReplicationWriteToMasterRow<DocType>[]) => {
              if (
                !this.manualPushActive &&
                Date.now() < this.pushCooldownUntilMs
              ) {
                if (this.lastPushError !== null) throw this.lastPushError
                throw new Error('SYNC_BACKOFF_ACTIVE')
              }

              this.options.onStatusChange({
                isPushing: true,
                error: await this.documentError(),
              })
              try {
                const result = await this.strategy.push(rows)

                const documentError = await this.documentError()
                const hasErrors = documentError !== null || result.length > 0

                if (result.length > 0) {
                  this.pushFailures += 1
                  this.pushCooldownUntilMs =
                    Date.now() +
                    this.computeBackoffMs(retryTimeout, this.pushFailures)
                }

                if (!hasErrors) {
                  this.pushFailures = 0
                  this.pushCooldownUntilMs = 0
                  this.lastPushError = null
                }

                this.options.onStatusChange({
                  isPushing: false,
                  lastPushedAt: new Date(),
                  lastReplication: new Date(),
                  lastPushResult: hasErrors ? 'error' : 'success',
                  error: documentError
                    ? documentError
                    : hasErrors
                      ? new Error('Alguns registros não puderam ser enviados')
                      : null,
                })
                return result
              } catch (err) {
                const normalized =
                  err instanceof Error ? err : new Error(String(err))
                this.pushFailures += 1
                this.pushCooldownUntilMs =
                  Date.now() +
                  this.computeBackoffMs(retryTimeout, this.pushFailures)
                this.lastPushError = normalized
                this.options.onStatusChange({
                  isPushing: false,
                  lastPushResult: 'error',
                  error: normalized,
                })
                throw err
              }
            },
          },
        },
      )
    }

    const instances = [this.pullInstance, this.pushInstance].filter(
      (inst): inst is RxReplicationState<DocType, ReplicationCheckpoint> =>
        inst !== undefined,
    )

    for (const inst of instances) {
      this.subs.push(
        inst.active$.subscribe((isActive) => {
          if (!isActive) {
            this.options.onStatusChange({
              isActive: false,
              isPulling: false,
              isPushing: false,
            })
            return
          }
          this.options.onStatusChange({ isActive: true })
        }),
        inst.error$.subscribe((error) =>
          this.options.onStatusChange({
            error,
            isPulling: false,
            isPushing: false,
          }),
        ),
      )
    }

    if (this.options.resyncSeconds && this.options.resyncSeconds > 0) {
      this.resyncInterval = setInterval(() => {
        if (Date.now() < this.pullCooldownUntilMs) return
        this.pullInstance?.reSync()
      }, this.options.resyncSeconds * 1000)
    }
  }

  private runForcePull(): Promise<void> {
    if (this.inFlightForcePull) {
      this.pendingForcePull = true
      return this.inFlightForcePull
    }

    const pullInst = this.pullInstance
    if (!pullInst) return Promise.resolve()

    const exec = (async () => {
      do {
        this.pendingForcePull = false
        this.pullCooldownUntilMs = 0
        this.manualPullActive = true
        this.options.onStatusChange({
          isPulling: true,
          error: await this.documentError(),
        })
        try {
          pullInst.reSync()
          const inSyncPromise = pullInst.awaitInSync()
          const errorPromise = firstValueFrom(pullInst.error$).then((error) => {
            throw error
          })
          await Promise.race([inSyncPromise, errorPromise])
        } catch (err) {
          if (err instanceof Error || err instanceof RxError) {
            this.options.onStatusChange({ error: err })
          }
        } finally {
          this.manualPullActive = false
          this.options.onStatusChange({ isPulling: false })
        }
      } while (this.pendingForcePull && this.pullInstance === pullInst)
    })().finally(() => {
      this.inFlightForcePull = undefined
    })

    this.inFlightForcePull = exec
    return exec
  }

  private runForcePush(): Promise<void> {
    if (this.inFlightForcePush) {
      this.pendingForcePush = true
      return this.inFlightForcePush
    }

    const pushInst = this.pushInstance
    if (!pushInst) return Promise.resolve()

    const exec = (async () => {
      do {
        this.pendingForcePush = false
        this.pushCooldownUntilMs = 0
        this.manualPushActive = true
        this.options.onStatusChange({
          isPushing: true,
          error: await this.documentError(),
        })
        try {
          pushInst.reSync()
          const inSyncPromise = pushInst.awaitInSync()
          const errorPromise = firstValueFrom(pushInst.error$).then((error) => {
            throw error
          })
          await Promise.race([inSyncPromise, errorPromise])
        } catch (err) {
          if (err instanceof Error || err instanceof RxError) {
            this.options.onStatusChange({ error: err })
          }
        } finally {
          this.manualPushActive = false
          this.options.onStatusChange({ isPushing: false })
        }
      } while (this.pendingForcePush && this.pushInstance === pushInst)
    })().finally(() => {
      this.inFlightForcePush = undefined
    })

    this.inFlightForcePush = exec
    return exec
  }

  async forceSync(direction: 'pull' | 'push' | 'both' = 'both'): Promise<void> {
    const shouldPull = direction === 'pull' || direction === 'both'
    const shouldPush =
      (direction === 'push' || direction === 'both') &&
      (this.options.hasPush ? true : false)

    if (!shouldPull && !shouldPush) {
      return
    }

    const promises: Promise<void>[] = []

    if (shouldPull && this.pullInstance) {
      promises.push(this.runForcePull())
    }

    if (shouldPush && this.pushInstance) {
      promises.push(this.runForcePush())
    }

    await Promise.all(promises)
  }

  async destroy() {
    if (this.resyncInterval) clearInterval(this.resyncInterval)
    this.subs.forEach((subscription) => subscription.unsubscribe())
    if (this.pullInstance) await this.pullInstance.cancel()
    if (this.pushInstance) await this.pushInstance.cancel()
    this.pullInstance = undefined
    this.pushInstance = undefined
  }
}

export interface CollectionConfigMetadata {
  name: 'metadata'
  hasPush: false
  strategyFactory: (
    client: ReplicationBridge,
    workspaceId: string,
    connectionInstanceId: string,
    dataSourceId: string,
  ) => IReplicationStrategy<SyncMetadataRxDBDTO, ReplicationCheckpoint>
  interval: number
  batch: number
}

export interface CollectionConfigTasks {
  name: 'tasks'
  hasPush: false
  strategyFactory: (
    client: ReplicationBridge,
    workspaceId: string,
    connectionInstanceId: string,
    dataSourceId: string,
  ) => IReplicationStrategy<SyncTaskRxDBDTO, ReplicationCheckpoint>
  interval: number
  batch: number
}

export interface CollectionConfigTimeEntries {
  name: 'timeEntries'
  hasPush: true
  strategyFactory: (
    client: ReplicationBridge,
    workspaceId: string,
    connectionInstanceId: string,
    dataSourceId: string,
    collection?: RxCollection<SyncTimeEntryRxDBDTO>,
    pushQualityGate?: TimeEntryPushQualityGate,
  ) => IReplicationStrategy<SyncTimeEntryRxDBDTO, ReplicationCheckpoint>
  interval: number
  batch: number
}

export type CollectionConfig =
  CollectionConfigMetadata | CollectionConfigTasks | CollectionConfigTimeEntries

export const COLLECTION_CONFIGS: CollectionConfig[] = [
  {
    name: 'metadata',
    hasPush: false,
    strategyFactory: (client, workspaceId, connId, dsId) =>
      new MetadataReplication(client, workspaceId, connId, dsId),
    interval: 60 * 60 * 12, // 12 horas
    batch: 10,
  },
  {
    name: 'tasks',
    hasPush: false,
    strategyFactory: (client, workspaceId, connId, dsId) =>
      new TasksReplication(client, workspaceId, connId, dsId),
    interval: 60 * 45, // 45 minutos
    batch: 100,
  },
  {
    name: 'timeEntries',
    hasPush: true,
    strategyFactory: (
      client,
      workspaceId,
      connId,
      dsId,
      collection,
      pushQualityGate,
    ) =>
      new TimeEntriesReplication(
        client,
        workspaceId,
        connId,
        dsId,
        collection,
        pushQualityGate,
      ),
    interval: 60 * 20, // 20 minutos
    batch: 200,
  },
]
