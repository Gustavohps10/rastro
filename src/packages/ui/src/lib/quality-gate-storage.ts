import {
  type BillingBlueprint,
  evaluateEntryQualityGate,
  extractLocalDayKey,
  parseBillingBlueprintJson,
  QUALITY_GATE_BLOCKED_ERROR_KEY,
  type QualityGateEntryEvaluation,
  type QualityGateEntryInput,
  type QualityGateOverrideReceipt,
  resolveEffectiveBlueprint,
  serializeBillingBlueprint,
  validateBillingBlueprint,
} from '@rastrokit/application'
import { AppError, Either } from '@rastrokit/shared/helpers'

import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import type { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import type { AppDatabase } from '@/stores/sync-store/types'

export const WORKSPACE_QUALITY_GATE_DOC_ID = 'workspace'
const MAX_SYNC_ERROR_LENGTH = 500
const MAX_OVERRIDE_REASON_LENGTH = 600

export interface WorkspaceQualityGatePoliciesSnapshot {
  readonly workspaceBlueprint: BillingBlueprint | null
  readonly connectionBlueprints: Readonly<Record<string, BillingBlueprint>>
}

export function buildConnectionQualityGateDocId(
  connectionInstanceId: string,
): string {
  return `connection::${connectionInstanceId}`
}

function resolveTaskEstimatedHours(
  task: SyncTaskRxDBDTO | undefined,
): number | null {
  if (!task || !task.estimatedTimes || task.estimatedTimes.length === 0) {
    return null
  }

  let total = 0

  for (const item of task.estimatedTimes) {
    if (Number.isFinite(item.hours) && item.hours > 0) {
      total += item.hours
    }
  }

  return total > 0 ? total : null
}

export function toQualityGateEntryInput(
  entry: SyncTimeEntryRxDBDTO,
  task?: SyncTaskRxDBDTO,
  activityNameOverride?: string,
): QualityGateEntryInput {
  const resolvedTask = task !== undefined ? task : entry.taskData
  const resolvedActivityName =
    activityNameOverride && activityNameOverride.trim().length > 0
      ? activityNameOverride
      : entry.activity?.name && entry.activity.name.trim().length > 0
        ? entry.activity.name
        : null
  const timeStatus = entry.timeStatus ? entry.timeStatus : 'finished'
  const rawTimeSpent = entry.timeSpent !== undefined ? entry.timeSpent : 0
  const durationSeconds = Math.max(0, Math.round(rawTimeSpent * 3600))

  return {
    id: entry.id,
    connectionInstanceId: entry.connectionInstanceId
      ? entry.connectionInstanceId
      : '',
    taskId: entry.task?.id ? entry.task.id : '',
    taskTitle: resolvedTask?.title ? resolvedTask.title : null,
    taskStatusName: resolvedTask?.status?.name
      ? resolvedTask.status.name
      : null,
    taskProjectName: resolvedTask?.projectName
      ? resolvedTask.projectName
      : null,
    taskEstimatedHours: resolveTaskEstimatedHours(resolvedTask),
    taskSpentHours:
      resolvedTask?.spentHours !== undefined && resolvedTask.spentHours !== null
        ? resolvedTask.spentHours
        : null,
    activityId: entry.activity?.id ? entry.activity.id : '',
    activityName: resolvedActivityName,
    startDate: entry.startDate,
    endDate: entry.endDate ? entry.endDate : null,
    durationSeconds,
    comments: entry.comments ? entry.comments : '',
    timeStatus,
    isDeleted: Boolean(entry._deleted),
    isSuggestion: timeStatus === 'suggestion',
    isDraft: false,
    isSynced:
      entry.syncStatus === 'synced' &&
      Boolean(entry.lastPushedAt || entry.remoteId),
  }
}

export function buildQualityGateBlockedSummaryMessage(
  evaluation: QualityGateEntryEvaluation,
): string {
  const errorTitles = evaluation.findings
    .filter((item) => item.severity === 'error' && !item.overridden)
    .map((item) => item.title)

  if (errorTitles.length === 0) {
    return 'Retido pelo Quality Gate.'
  }

  const fullMessage = `Retido pelo Quality Gate: ${errorTitles.join('; ')}.`

  if (fullMessage.length <= MAX_SYNC_ERROR_LENGTH) {
    return fullMessage
  }

  return `${fullMessage.slice(0, MAX_SYNC_ERROR_LENGTH - 1)}…`
}

export async function readQualityGatePolicies(
  db: AppDatabase,
): Promise<WorkspaceQualityGatePoliciesSnapshot> {
  if (!db.qualityGatePolicies) {
    return { workspaceBlueprint: null, connectionBlueprints: {} }
  }

  const docs = await db.qualityGatePolicies.find().exec()
  let workspaceBlueprint: BillingBlueprint | null = null
  const connectionBlueprints: Record<string, BillingBlueprint> = {}

  for (const doc of docs) {
    const parsed = parseBillingBlueprintJson(doc.blueprintJson)

    if (parsed.isFailure()) {
      continue
    }

    if (doc.scope === 'workspace' || doc.id === WORKSPACE_QUALITY_GATE_DOC_ID) {
      workspaceBlueprint = parsed.success
      continue
    }

    if (doc.scope === 'connection' && doc.connectionInstanceId) {
      connectionBlueprints[doc.connectionInstanceId] = parsed.success
    }
  }

  return {
    workspaceBlueprint,
    connectionBlueprints,
  }
}

export async function readQualityGateOverrides(
  db: AppDatabase,
): Promise<Record<string, QualityGateOverrideReceipt>> {
  if (!db.qualityGateOverrides) {
    return {}
  }

  const docs = await db.qualityGateOverrides.find().exec()
  const result: Record<string, QualityGateOverrideReceipt> = {}

  for (const doc of docs) {
    result[doc.entryId] = {
      entryId: doc.entryId,
      ruleIds: [...doc.ruleIds],
      reason: doc.reason,
      contentFingerprint: doc.contentFingerprint,
      approvedAt: doc.approvedAt,
    }
  }

  return result
}

async function resolveTaskForEntry(
  db: AppDatabase,
  entry: SyncTimeEntryRxDBDTO,
): Promise<SyncTaskRxDBDTO | undefined> {
  if (db.tasks && entry.connectionInstanceId && entry.task?.id) {
    const compositeId = `${entry.connectionInstanceId}::${entry.task.id}`
    const found = await db.tasks.findOne(compositeId).exec()

    if (found !== null) {
      return found.toMutableJSON(true)
    }
  }

  return entry.taskData
}

async function resolveActivityNameFromMetadata(
  db: AppDatabase,
  entry: SyncTimeEntryRxDBDTO,
): Promise<string | undefined> {
  if (entry.activity?.name && entry.activity.name.trim().length > 0) {
    return entry.activity.name
  }

  if (!db.metadata || !entry.activity?.id) {
    return undefined
  }

  const targetActivityId = entry.activity.id
  const candidateDocIds = entry.connectionInstanceId
    ? [`${entry.connectionInstanceId}::metadata`, '::metadata']
    : ['::metadata']

  for (const docId of candidateDocIds) {
    const metaDoc = await db.metadata.findOne(docId).exec()

    if (metaDoc === null) {
      continue
    }

    const matched = metaDoc.activities.find(
      (item) => item.id === targetActivityId,
    )

    if (matched && matched.name.trim().length > 0) {
      return matched.name
    }
  }

  return undefined
}

function buildLocalDayIsoBounds(
  dayKey: string,
): { readonly startIso: string; readonly endIso: string } | null {
  const parts = dayKey.split('-')

  if (parts.length !== 3) {
    return null
  }

  const year = Number(parts[0])
  const month = Number(parts[1])
  const day = Number(parts[2])

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day)
  ) {
    return null
  }

  const startLocal = new Date(year, month - 1, day, 0, 0, 0, 0)
  const nextDayLocal = new Date(year, month - 1, day + 1, 0, 0, 0, 0)

  if (
    !Number.isFinite(startLocal.getTime()) ||
    !Number.isFinite(nextDayLocal.getTime())
  ) {
    return null
  }

  return {
    startIso: startLocal.toISOString(),
    endIso: nextDayLocal.toISOString(),
  }
}

async function loadDayEntriesForPushCheck(
  db: AppDatabase,
  targetDayKey: string,
): Promise<QualityGateEntryInput[]> {
  if (!db.timeEntries) {
    return []
  }

  const bounds = buildLocalDayIsoBounds(targetDayKey)

  if (bounds === null) {
    return []
  }

  const dayDocs = await db.timeEntries
    .find({
      selector: {
        startDate: {
          $gte: bounds.startIso,
          $lt: bounds.endIso,
        },
      },
    })
    .exec()

  const inputs: QualityGateEntryInput[] = []

  for (const doc of dayDocs) {
    const raw = doc.toMutableJSON(true)

    if (raw._deleted) {
      continue
    }

    if (extractLocalDayKey(raw.startDate) !== targetDayKey) {
      continue
    }

    inputs.push(toQualityGateEntryInput(raw))
  }

  return inputs
}

export async function evaluatePushEntryWithQualityGate(
  db: AppDatabase,
  entry: SyncTimeEntryRxDBDTO,
  preloadedPolicies?: WorkspaceQualityGatePoliciesSnapshot,
): Promise<QualityGateEntryEvaluation> {
  const policies =
    preloadedPolicies !== undefined
      ? preloadedPolicies
      : await readQualityGatePolicies(db)
  const connId = entry.connectionInstanceId ? entry.connectionInstanceId : ''
  const foundConnectionBlueprint = connId
    ? policies.connectionBlueprints[connId]
    : undefined
  const connectionBlueprint =
    foundConnectionBlueprint !== undefined ? foundConnectionBlueprint : null
  const blueprint = resolveEffectiveBlueprint(
    policies.workspaceBlueprint,
    connectionBlueprint,
  )
  const [task, activityName] = await Promise.all([
    resolveTaskForEntry(db, entry),
    resolveActivityNameFromMetadata(db, entry),
  ])
  const entryInput = toQualityGateEntryInput(entry, task, activityName)

  if (blueprint === null || !blueprint.enabled) {
    return evaluateEntryQualityGate(entryInput, [entryInput], blueprint)
  }

  const targetDayKey = extractLocalDayKey(entry.startDate)
  const dayEntries = await loadDayEntriesForPushCheck(db, targetDayKey)
  const hasEntryInDay = dayEntries.some((item) => item.id === entryInput.id)
  const normalizedDayEntries = hasEntryInDay
    ? dayEntries.map((item) => (item.id === entryInput.id ? entryInput : item))
    : [...dayEntries, entryInput]

  const overrideDoc = db.qualityGateOverrides
    ? await db.qualityGateOverrides.findOne(entry.id).exec()
    : null
  const overrideReceipt: QualityGateOverrideReceipt | null =
    overrideDoc !== null
      ? {
          entryId: overrideDoc.entryId,
          ruleIds: [...overrideDoc.ruleIds],
          reason: overrideDoc.reason,
          contentFingerprint: overrideDoc.contentFingerprint,
          approvedAt: overrideDoc.approvedAt,
        }
      : null

  return evaluateEntryQualityGate(entryInput, normalizedDayEntries, blueprint, {
    overrideReceipt,
  })
}

export async function requeueUnblockedQualityGateEntries(
  db: AppDatabase,
  targetConnectionInstanceId?: string,
): Promise<string[]> {
  if (!db.timeEntries) {
    return []
  }

  const errorDocs = await db.timeEntries
    .find({
      selector: {
        syncStatus: 'error',
      },
    })
    .exec()

  if (errorDocs.length === 0) {
    return []
  }

  const policies = await readQualityGatePolicies(db)
  const releasedConnectionIds = new Set<string>()

  for (const doc of errorDocs) {
    const raw = doc.toMutableJSON(true)

    if (raw._deleted) {
      continue
    }

    if (raw.syncFailure?.messageKey !== QUALITY_GATE_BLOCKED_ERROR_KEY) {
      continue
    }

    if (
      targetConnectionInstanceId !== undefined &&
      raw.connectionInstanceId !== targetConnectionInstanceId
    ) {
      continue
    }

    const evaluation = await evaluatePushEntryWithQualityGate(db, raw, policies)

    if (evaluation.isPushBlocked) {
      continue
    }

    await doc.incrementalModify((draft) => {
      if (
        draft.syncStatus !== 'error' ||
        draft.syncFailure?.messageKey !== QUALITY_GATE_BLOCKED_ERROR_KEY
      ) {
        return draft
      }

      return {
        ...draft,
        syncStatus: 'pending_push',
        syncError: null,
        syncFailure: null,
        updatedAt: new Date().toISOString(),
      }
    })

    if (raw.connectionInstanceId) {
      releasedConnectionIds.add(raw.connectionInstanceId)
    }
  }

  return [...releasedConnectionIds]
}

export async function saveQualityGatePolicy(
  db: AppDatabase,
  input: {
    readonly scope: 'workspace' | 'connection'
    readonly connectionInstanceId: string | null
    readonly blueprint: BillingBlueprint
  },
): Promise<
  Either<
    AppError,
    {
      readonly blueprint: BillingBlueprint
      readonly releasedConnectionIds: readonly string[]
    }
  >
> {
  const validated = validateBillingBlueprint(input.blueprint)

  if (validated.isFailure()) {
    return validated.forwardFailure()
  }

  if (input.scope === 'connection' && !input.connectionInstanceId) {
    return Either.failure(
      AppError.ValidationError('QUALITY_GATE_CONNECTION_REQUIRED'),
    )
  }

  const docId =
    input.scope === 'workspace'
      ? WORKSPACE_QUALITY_GATE_DOC_ID
      : buildConnectionQualityGateDocId(
          input.connectionInstanceId ? input.connectionInstanceId : '',
        )

  await db.qualityGatePolicies.upsert({
    id: docId,
    scope: input.scope,
    connectionInstanceId:
      input.scope === 'connection' ? input.connectionInstanceId : null,
    blueprintJson: serializeBillingBlueprint(validated.success),
    updatedAt: new Date().toISOString(),
  })

  const releasedConnectionIds = await requeueUnblockedQualityGateEntries(
    db,
    input.scope === 'connection' && input.connectionInstanceId
      ? input.connectionInstanceId
      : undefined,
  )

  return Either.success({
    blueprint: validated.success,
    releasedConnectionIds,
  })
}

export async function removeConnectionQualityGatePolicy(
  db: AppDatabase,
  connectionInstanceId: string,
): Promise<readonly string[]> {
  const docId = buildConnectionQualityGateDocId(connectionInstanceId)
  const existing = await db.qualityGatePolicies.findOne(docId).exec()

  if (existing !== null) {
    await existing.remove()
  }

  return requeueUnblockedQualityGateEntries(db, connectionInstanceId)
}

export async function saveQualityGateOverrideReceipt(
  db: AppDatabase,
  receipt: QualityGateOverrideReceipt,
): Promise<string | null> {
  const safeReason = receipt.reason.trim().slice(0, MAX_OVERRIDE_REASON_LENGTH)

  await db.qualityGateOverrides.upsert({
    id: receipt.entryId,
    entryId: receipt.entryId,
    ruleIds: [...receipt.ruleIds],
    reason: safeReason,
    contentFingerprint: receipt.contentFingerprint,
    approvedAt: receipt.approvedAt,
  })

  const entryDoc = await db.timeEntries.findOne(receipt.entryId).exec()

  if (entryDoc === null) {
    return null
  }

  const raw = entryDoc.toMutableJSON(true)

  if (
    raw.syncStatus === 'error' &&
    raw.syncFailure?.messageKey === QUALITY_GATE_BLOCKED_ERROR_KEY
  ) {
    await entryDoc.incrementalModify((draft) => {
      if (
        draft.syncStatus !== 'error' ||
        draft.syncFailure?.messageKey !== QUALITY_GATE_BLOCKED_ERROR_KEY
      ) {
        return draft
      }

      return {
        ...draft,
        syncStatus: 'pending_push',
        syncError: null,
        syncFailure: null,
        updatedAt: new Date().toISOString(),
      }
    })
  }

  return raw.connectionInstanceId ? raw.connectionInstanceId : null
}

export interface QualityGateMetadataOptions {
  readonly activities: readonly string[]
  readonly statuses: readonly string[]
  readonly projects: readonly string[]
}

function collectNormalizedNames(
  target: Set<string>,
  items: readonly { readonly name: string }[],
): void {
  for (const item of items) {
    const trimmed = item.name.trim()

    if (trimmed.length > 0) {
      target.add(trimmed)
    }
  }
}

function toSortedList(values: Set<string>): readonly string[] {
  return Array.from(values).sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

export async function readQualityGateMetadataOptions(
  db: AppDatabase,
  connectionInstanceId: string | null,
): Promise<QualityGateMetadataOptions> {
  const activitySet = new Set<string>()
  const statusSet = new Set<string>()
  const projectSet = new Set<string>()

  if (db.metadata) {
    const metadataDocs =
      connectionInstanceId !== null
        ? await db.metadata
            .find({
              selector: {
                connectionInstanceId: {
                  $in: [connectionInstanceId, ''],
                },
              },
            })
            .exec()
        : await db.metadata.find().exec()

    for (const doc of metadataDocs) {
      if (doc._deleted) {
        continue
      }

      collectNormalizedNames(activitySet, doc.activities)
      collectNormalizedNames(statusSet, doc.taskStatuses)
    }
  }

  if (db.tasks) {
    const taskDocs =
      connectionInstanceId !== null
        ? await db.tasks
            .find({
              selector: {
                connectionInstanceId,
              },
            })
            .exec()
        : await db.tasks.find().exec()

    for (const doc of taskDocs) {
      if (doc._deleted) {
        continue
      }

      if (doc.projectName && doc.projectName.trim().length > 0) {
        projectSet.add(doc.projectName.trim())
      }

      if (doc.status?.name && doc.status.name.trim().length > 0) {
        statusSet.add(doc.status.name.trim())
      }
    }
  }

  return {
    activities: toSortedList(activitySet),
    statuses: toSortedList(statusSet),
    projects: toSortedList(projectSet),
  }
}
