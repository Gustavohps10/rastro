import {
  type BillingBlueprint,
  evaluateDayQualityGate,
  extractLocalDayKey,
  type QualityGateEntryEvaluation,
  type QualityGateEntryInput,
  resolveEffectiveBlueprint,
  type TimeEntryQualityFilter,
  type TimeEntryQualityReview,
} from '@rastrokit/application'

import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import type { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import type { AppDatabase } from '@/stores/sync-store/types'

import {
  buildLocalDayIsoBounds,
  readQualityGateOverrides,
  readQualityGatePolicies,
  toQualityGateEntryInput,
  type WorkspaceQualityGatePoliciesSnapshot,
} from './quality-gate-storage'

/** As regras somam e comparam o dia inteiro, não só o período pedido. */
async function readEntriesOfWholeDays(
  db: AppDatabase,
  filter: TimeEntryQualityFilter,
): Promise<SyncTimeEntryRxDBDTO[]> {
  const first = buildLocalDayIsoBounds(extractLocalDayKey(filter.startDate))
  const last = buildLocalDayIsoBounds(extractLocalDayKey(filter.endDate))
  if (first === null || last === null) return []

  const documents = await db.timeEntries
    .find({
      selector: { startDate: { $gte: first.startIso, $lt: last.endIso } },
    })
    .exec()

  return documents
    .map((document) => document.toMutableJSON(true))
    .filter((entry) => !entry._deleted)
}

function toTaskDocumentId(entry: SyncTimeEntryRxDBDTO): string | null {
  const taskId = entry.task?.id
  if (!entry.connectionInstanceId || !taskId) return null
  return `${entry.connectionInstanceId}::${taskId}`
}

async function readTasks(
  db: AppDatabase,
  entries: readonly SyncTimeEntryRxDBDTO[],
): Promise<ReadonlyMap<string, SyncTaskRxDBDTO>> {
  const ids = new Set<string>()

  for (const entry of entries) {
    const id = toTaskDocumentId(entry)
    if (id !== null) ids.add(id)
  }

  const documents = await db.tasks.findByIds(Array.from(ids)).exec()
  const tasks = new Map<string, SyncTaskRxDBDTO>()

  for (const [id, document] of documents) {
    tasks.set(id, document.toMutableJSON(true))
  }

  return tasks
}

async function readActivityNames(
  db: AppDatabase,
  entries: readonly SyncTimeEntryRxDBDTO[],
): Promise<ReadonlyMap<string, string>> {
  const connectionIds = new Set(
    entries.map((entry) => entry.connectionInstanceId),
  )
  const documents = await db.metadata
    .find({
      selector: { connectionInstanceId: { $in: Array.from(connectionIds) } },
    })
    .exec()
  const names = new Map<string, string>()

  for (const document of documents) {
    for (const activity of document.activities) {
      names.set(
        JSON.stringify([document.connectionInstanceId, activity.id]),
        activity.name,
      )
    }
  }

  return names
}

function createBlueprintResolver(
  policies: WorkspaceQualityGatePoliciesSnapshot,
): (connectionInstanceId: string) => BillingBlueprint | null {
  return (connectionInstanceId) => {
    const connectionBlueprint =
      policies.connectionBlueprints[connectionInstanceId]
    if (connectionBlueprint === undefined)
      return resolveEffectiveBlueprint(policies.workspaceBlueprint, null)

    return resolveEffectiveBlueprint(
      policies.workspaceBlueprint,
      connectionBlueprint,
    )
  }
}

function toReview(
  input: QualityGateEntryInput,
  evaluation: QualityGateEntryEvaluation,
): TimeEntryQualityReview {
  const isSent = input.isSynced === true
  const hasDestination = input.connectionInstanceId.length > 0

  return {
    entryId: input.id,
    isReviewed: evaluation.status !== 'skipped',
    isSent,
    isSendBlocked: evaluation.isPushBlocked && hasDestination && !isSent,
    contentFingerprint: evaluation.contentFingerprint,
    notices: evaluation.findings
      .filter((finding) => !finding.overridden)
      .map(({ ruleId, severity, title, message }) => ({
        ruleId,
        severity,
        title,
        message,
      })),
  }
}

export async function reviewEntriesQuality(
  db: AppDatabase,
  filter: TimeEntryQualityFilter,
): Promise<readonly TimeEntryQualityReview[]> {
  const entries = await readEntriesOfWholeDays(db, filter)
  const [policies, overrides, tasks, activityNames] = await Promise.all([
    readQualityGatePolicies(db),
    readQualityGateOverrides(db),
    readTasks(db, entries),
    readActivityNames(db, entries),
  ])
  const inputsByDay = new Map<string, QualityGateEntryInput[]>()

  for (const entry of entries) {
    const taskDocumentId = toTaskDocumentId(entry)
    let task = entry.taskData
    if (taskDocumentId !== null && tasks.has(taskDocumentId))
      task = tasks.get(taskDocumentId)

    const input = toQualityGateEntryInput(
      entry,
      task,
      activityNames.get(
        JSON.stringify([entry.connectionInstanceId, entry.activity?.id]),
      ),
    )
    const dayKey = extractLocalDayKey(entry.startDate)
    const dayInputs = inputsByDay.get(dayKey)
    if (dayInputs === undefined) {
      inputsByDay.set(dayKey, [input])
      continue
    }
    dayInputs.push(input)
  }

  const resolveBlueprint = createBlueprintResolver(policies)
  const startTime = Date.parse(filter.startDate)
  const endTime = Date.parse(filter.endDate)
  const reviews: TimeEntryQualityReview[] = []

  for (const [dayKey, inputs] of inputsByDay) {
    const day = evaluateDayQualityGate(
      dayKey,
      inputs,
      resolveBlueprint,
      overrides,
    )

    for (const input of inputs) {
      const time = Date.parse(input.startDate)
      if (time < startTime || time > endTime) continue
      reviews.push(toReview(input, day.entriesById[input.id]))
    }
  }

  return reviews
}
