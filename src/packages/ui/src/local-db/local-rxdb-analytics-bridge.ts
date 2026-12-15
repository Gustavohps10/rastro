import {
  type AnalyticsDatasetManifest,
  type AnalyticsDatasetQueryInput,
  type AnalyticsDatasetResult,
  type AnalyticsDatasetRow,
  type AnalyticsFilterOption,
  createAnalyticsDatasetScope,
  type IHostBridge,
  LOCAL_RXDB_ANALYTICS_FETCH_CHANNEL,
  LOCAL_RXDB_ANALYTICS_FETCH_RESPONSE_CHANNEL,
  LOCAL_RXDB_ANALYTICS_FILTER_OPTIONS_CHANNEL,
  LOCAL_RXDB_ANALYTICS_FILTER_OPTIONS_RESPONSE_CHANNEL,
  LOCAL_RXDB_ANALYTICS_INVALIDATED_CHANNEL,
  LOCAL_RXDB_HOURLY_SLOTS_DATASET_ID,
  LOCAL_RXDB_TIME_ENTRIES_DATASET_ID,
  type LocalRxdbAnalyticsFetchRequest,
  type LocalRxdbAnalyticsFetchResponse,
  type LocalRxdbAnalyticsFilterOptionsRequest,
  type LocalRxdbAnalyticsFilterOptionsResponse,
} from '@rastrokit/application'
import type {
  DeepReadonlyObject,
  MangoQuerySelector,
  MangoQuerySortPart,
} from 'rxdb'

import { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import { AppDatabase } from '@/stores/sync-store/types'

const DEFAULT_BATCH_SIZE = 500
const MAX_BATCH_SIZE = 2000
const MAX_FILTER_OPTIONS_SCAN = 2000

const LOCAL_TIME_ENTRIES_DATASET: AnalyticsDatasetManifest = {
  id: LOCAL_RXDB_TIME_ENTRIES_DATASET_ID,
  canonicalEntity: 'time_entries',
  name: 'Apontamentos Locais (RxDB)',
  description:
    'Apontamentos de tempo salvos localmente no Rastro, com leitura paginada e incremental sem carga total.',
  extraction: {
    modes: ['snapshot', 'changes'],
    identity: { kind: 'row', columns: ['id'] },
    changes: { deletions: 'none' },
    windowRescan: { dateColumn: 'startDate' },
  },
  selection: { dateRange: true, project: true },
  sourceFormat: 'json',
  endpoint: 'local://rxdb/time_entries',
  columns: [
    { name: 'id', label: 'ID', type: 'string', origin: 'native' },
    { name: 'startDate', label: 'Data', type: 'date', origin: 'native' },
    {
      name: 'startedAt',
      label: 'Início (ISO)',
      type: 'string',
      origin: 'native',
    },
    {
      name: 'weekday',
      label: 'Dia da Semana',
      type: 'string',
      origin: 'computed',
    },
    {
      name: 'hourSlot',
      label: 'Hora do Dia',
      type: 'string',
      origin: 'computed',
    },
    {
      name: 'timeSpentSeconds',
      label: 'Segundos',
      type: 'number',
      unit: 'none',
      origin: 'native',
    },
    {
      name: 'hours',
      label: 'Horas',
      type: 'number',
      unit: 'hours',
      origin: 'computed',
    },
    {
      name: 'projectName',
      label: 'Projeto',
      type: 'string',
      origin: 'native',
    },
    { name: 'issueId', label: 'Tarefa ID', type: 'string', origin: 'native' },
    { name: 'issueTitle', label: 'Tarefa', type: 'string', origin: 'native' },
    {
      name: 'taskStatusName',
      label: 'Status da Tarefa',
      type: 'string',
      origin: 'native',
    },
    {
      name: 'trackerId',
      label: 'Tipo de Tarefa ID',
      type: 'string',
      origin: 'native',
    },
    {
      name: 'activityId',
      label: 'Atividade ID',
      type: 'string',
      origin: 'native',
    },
    {
      name: 'activityName',
      label: 'Atividade',
      type: 'string',
      origin: 'native',
    },
    { name: 'userId', label: 'Usuário ID', type: 'string', origin: 'native' },
    { name: 'userName', label: 'Usuário', type: 'string', origin: 'native' },
    {
      name: 'syncStatus',
      label: 'Status de Sincronização',
      type: 'string',
      origin: 'native',
    },
    { name: 'source', label: 'Origem', type: 'string', origin: 'native' },
    {
      name: 'connectionInstanceId',
      label: 'Conexão ID',
      type: 'string',
      origin: 'native',
    },
    {
      name: 'comments',
      label: 'Comentários',
      type: 'string',
      origin: 'native',
    },
    {
      name: 'punctualityStatus',
      label: 'Pontualidade',
      type: 'string',
      origin: 'computed',
    },
    {
      name: 'updatedAt',
      label: 'Atualizado em',
      type: 'string',
      origin: 'native',
    },
  ],
  supportedFilters: [
    {
      id: 'projectName',
      label: 'Projeto',
      type: 'select',
      dynamicOptionsSource: 'projects',
    },
    {
      id: 'activityId',
      label: 'Atividade',
      type: 'select',
      dynamicOptionsSource: 'activities',
    },
  ],
}

const LOCAL_HOURLY_SLOTS_DATASET: AnalyticsDatasetManifest = {
  id: LOCAL_RXDB_HOURLY_SLOTS_DATASET_ID,
  canonicalEntity: 'time_entries',
  name: 'Slots Horários Locais (RxDB)',
  description:
    'Distribuição horária dos apontamentos locais no Rastro para mapas de calor Dia × Hora.',
  extraction: {
    modes: ['snapshot', 'changes'],
    identity: { kind: 'row', columns: ['id'] },
    changes: { deletions: 'none' },
    windowRescan: { dateColumn: 'startDate' },
  },
  selection: { dateRange: true, project: true },
  sourceFormat: 'json',
  endpoint: 'local://rxdb/time_entry_hourly_slots',
  columns: [
    { name: 'id', label: 'ID', type: 'string', origin: 'computed' },
    { name: 'startDate', label: 'Data', type: 'date', origin: 'native' },
    {
      name: 'weekday',
      label: 'Dia da Semana',
      type: 'string',
      origin: 'computed',
    },
    {
      name: 'hourSlot',
      label: 'Hora do Dia',
      type: 'string',
      origin: 'computed',
    },
    {
      name: 'hours',
      label: 'Horas',
      type: 'number',
      unit: 'hours',
      origin: 'computed',
    },
    {
      name: 'updatedAt',
      label: 'Atualizado em',
      type: 'string',
      origin: 'native',
    },
  ],
}

function mapEntryToHourlySlotRows(
  doc: DeepReadonlyObject<SyncTimeEntryRxDBDTO>,
): AnalyticsDatasetRow[] {
  const totalHours = Number(doc.timeSpent)
  if (!Number.isFinite(totalHours) || totalHours <= 0) return []

  const rawDate = new Date(doc.startDate)
  if (!Number.isFinite(rawDate.getTime())) return []

  const startLocal = new Date(
    rawDate.getUTCFullYear(),
    rawDate.getUTCMonth(),
    rawDate.getUTCDate(),
    rawDate.getUTCHours(),
    rawDate.getUTCMinutes(),
    rawDate.getUTCSeconds(),
  )
  const weekdayLabel = WEEKDAY_NAMES_PT[startLocal.getDay()]
  let weekday = 'Seg'
  if (weekdayLabel !== undefined) weekday = weekdayLabel

  const dateOnly = toLocalDateOnly(doc.startDate)
  const rows: AnalyticsDatasetRow[] = []
  let remainingMinutes = totalHours * 60
  let cursorDate = new Date(startLocal)
  let slotIndex = 0

  while (remainingMinutes > 0.1 && slotIndex < 48) {
    const cursorHour = cursorDate.getHours()
    const hourSlot = `${String(cursorHour).padStart(2, '0')}h`
    const nextHourDate = new Date(cursorDate)
    nextHourDate.setHours(cursorHour + 1, 0, 0, 0)
    const minutesToEndOfHour =
      (nextHourDate.getTime() - cursorDate.getTime()) / 60_000
    const minutesInSlot = Math.min(remainingMinutes, minutesToEndOfHour)

    if (minutesInSlot > 0) {
      rows.push({
        id: `${doc.id}::${slotIndex}`,
        startDate: dateOnly,
        weekday,
        hourSlot,
        hours: Number((minutesInSlot / 60).toFixed(4)),
        updatedAt: doc.updatedAt,
      })
    }

    remainingMinutes -= minutesInSlot
    cursorDate = nextHourDate
    slotIndex += 1
  }

  return rows
}

function resolveBatchSize(requested: number | undefined): number {
  if (requested === undefined || !Number.isFinite(requested) || requested < 1)
    return DEFAULT_BATCH_SIZE

  if (requested > MAX_BATCH_SIZE) return MAX_BATCH_SIZE

  return Math.floor(requested)
}

function resolveOffset(cursor: string | undefined): number {
  if (cursor === undefined) return 0

  const parsed = Number.parseInt(cursor, 10)
  if (!Number.isFinite(parsed) || parsed < 0) return 0

  return parsed
}

function toLocalDateOnly(isoValue: string): string {
  return isoValue.slice(0, 10)
}

const WEEKDAY_NAMES_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

function toWeekdayLabel(isoValue: string): string {
  const parsed = new Date(isoValue)
  if (!Number.isFinite(parsed.getTime())) return 'Seg'

  const label = WEEKDAY_NAMES_PT[parsed.getDay()]
  if (label === undefined) return 'Seg'

  return label
}

function toHourSlotLabel(isoValue: string): string {
  const parsed = new Date(isoValue)
  if (!Number.isFinite(parsed.getTime())) return '00h'

  return `${String(parsed.getHours()).padStart(2, '0')}h`
}

function toPunctualityLabel(startDate: string, createdAt: string): string {
  if (createdAt.slice(0, 10) === startDate.slice(0, 10)) return 'Pontuais'

  return 'Atrasados'
}

function mapEntryToRow(
  doc: DeepReadonlyObject<SyncTimeEntryRxDBDTO>,
): AnalyticsDatasetRow {
  const hours = Number(doc.timeSpent.toFixed(4))
  const timeSpentSeconds = Math.round(doc.timeSpent * 3600)

  let projectName: string | null = null
  if (
    doc.taskData?.projectName !== undefined &&
    doc.taskData.projectName !== null &&
    doc.taskData.projectName.trim().length > 0
  )
    projectName = doc.taskData.projectName

  let issueTitle: string | null = null
  if (doc.taskData?.title !== undefined && doc.taskData.title.trim().length > 0)
    issueTitle = doc.taskData.title

  let taskStatusName: string | null = null
  if (doc.taskData?.status?.name !== undefined)
    taskStatusName = doc.taskData.status.name

  let trackerId: string | null = null
  if (doc.taskData?.tracker?.id !== undefined)
    trackerId = doc.taskData.tracker.id

  let activityName: string | null = null
  if (doc.activity.name !== undefined && doc.activity.name.trim().length > 0)
    activityName = doc.activity.name

  let userName: string | null = null
  if (doc.user.name !== undefined && doc.user.name.trim().length > 0)
    userName = doc.user.name

  let source = 'manual'
  if (doc.source !== undefined) source = doc.source

  let comments: string | null = null
  if (doc.comments !== undefined && doc.comments !== null)
    comments = doc.comments

  return {
    id: doc.id,
    startDate: toLocalDateOnly(doc.startDate),
    startedAt: doc.startDate,
    weekday: toWeekdayLabel(doc.startDate),
    hourSlot: toHourSlotLabel(doc.startDate),
    timeSpentSeconds,
    hours,
    projectName,
    issueId: doc.task.id,
    issueTitle,
    taskStatusName,
    trackerId,
    activityId: doc.activity.id,
    activityName,
    userId: doc.user.id,
    userName,
    syncStatus: doc.syncStatus,
    source,
    connectionInstanceId: doc.connectionInstanceId,
    comments,
    punctualityStatus: toPunctualityLabel(doc.startDate, doc.createdAt),
    updatedAt: doc.updatedAt,
  }
}

function buildSelector(
  query: AnalyticsDatasetQueryInput,
): MangoQuerySelector<SyncTimeEntryRxDBDTO> {
  const selector: MangoQuerySelector<SyncTimeEntryRxDBDTO> = {}

  if (query.startDate !== undefined || query.endDate !== undefined) {
    const startRange: { $gte?: string; $lte?: string } = {}

    if (query.startDate !== undefined)
      startRange.$gte = `${query.startDate.slice(0, 10)}T00:00:00.000Z`

    if (query.endDate !== undefined)
      startRange.$lte = `${query.endDate.slice(0, 10)}T23:59:59.999Z`

    selector.startDate = startRange
  }

  if (query.execution?.kind === 'changes') {
    selector.updatedAt = { $gt: query.execution.checkpoint }
  }

  if (query.filters !== undefined) {
    const activityFilter = query.filters.activityId
    if (typeof activityFilter === 'string' && activityFilter.trim().length > 0)
      selector.activity = { id: activityFilter }
  }

  return selector
}

function matchesPostIndexFilters(
  doc: DeepReadonlyObject<SyncTimeEntryRxDBDTO>,
  query: AnalyticsDatasetQueryInput,
): boolean {
  if (query.projectId !== undefined && query.projectId.trim().length > 0) {
    if (doc.taskData?.projectName !== query.projectId) return false
  }

  if (query.filters !== undefined) {
    const projectFilter = query.filters.projectName
    if (
      typeof projectFilter === 'string' &&
      projectFilter.trim().length > 0 &&
      doc.taskData?.projectName !== projectFilter
    )
      return false
  }

  return true
}

export async function queryLocalRxdbTimeEntries(
  db: AppDatabase,
  query: AnalyticsDatasetQueryInput,
): Promise<AnalyticsDatasetResult> {
  const execution = query.execution
  const isChanges = execution !== undefined && execution.kind === 'changes'
  const offset = resolveOffset(execution?.cursor)
  const batchSize = resolveBatchSize(
    execution !== undefined && execution.kind !== 'aggregate'
      ? execution.batchSize
      : undefined,
  )

  const selector = buildSelector(query)
  let sort: MangoQuerySortPart<SyncTimeEntryRxDBDTO>[] = [
    { startDate: 'asc' },
    { id: 'asc' },
  ]
  if (isChanges) sort = [{ updatedAt: 'asc' }, { id: 'asc' }]

  const docs = await db.timeEntries
    .find({
      selector,
      sort,
      skip: offset,
      limit: batchSize + 1,
    })
    .exec()

  const hasMore = docs.length > batchSize
  let pageDocs = docs
  if (hasMore) pageDocs = docs.slice(0, batchSize)

  const isHourlySlots = query.datasetId === LOCAL_RXDB_HOURLY_SLOTS_DATASET_ID
  const manifest = isHourlySlots
    ? LOCAL_HOURLY_SLOTS_DATASET
    : LOCAL_TIME_ENTRIES_DATASET

  const rows: AnalyticsDatasetRow[] = []
  let maxUpdatedAt = ''

  for (const doc of pageDocs) {
    const snapshot = doc.toJSON()
    if (snapshot._deleted) continue
    if (snapshot.updatedAt > maxUpdatedAt) maxUpdatedAt = snapshot.updatedAt
    if (!matchesPostIndexFilters(snapshot, query)) continue

    if (isHourlySlots) {
      rows.push(...mapEntryToHourlySlotRows(snapshot))
      continue
    }

    rows.push(mapEntryToRow(snapshot))
  }

  const fetchedAt = new Date().toISOString()
  let checkpoint = fetchedAt
  if (maxUpdatedAt.length > 0) checkpoint = maxUpdatedAt

  const scope = createAnalyticsDatasetScope(query)
  const batchIndex = Math.floor(offset / batchSize)
  const nextCursor = String(offset + pageDocs.length)

  let continuation: { cursor: string; checkpoint: string } | undefined
  if (hasMore) continuation = { cursor: nextCursor, checkpoint }

  if (isChanges) {
    return {
      dataset: manifest,
      rows,
      fetchedAt,
      execution: {
        kind: 'changes',
        scope,
        checkpoint,
        deletedIds: [],
        coverage: 'complete',
        batch: {
          index: batchIndex,
          offset,
          finished: !hasMore,
        },
        continuation,
      },
    }
  }

  return {
    dataset: manifest,
    rows,
    fetchedAt,
    execution: {
      kind: 'snapshot',
      scope,
      coverage: 'complete',
      checkpoint,
      batch: {
        index: batchIndex,
        offset,
        finished: !hasMore,
      },
      continuation,
    },
  }
}

export async function queryLocalRxdbFilterOptions(
  db: AppDatabase,
  source: LocalRxdbAnalyticsFilterOptionsRequest['source'],
): Promise<AnalyticsFilterOption[]> {
  const docs = await db.timeEntries
    .find({
      sort: [{ updatedAt: 'desc' }],
      limit: MAX_FILTER_OPTIONS_SCAN,
    })
    .exec()

  const seen = new Map<string, string>()

  for (const doc of docs) {
    const snapshot = doc.toJSON()
    if (snapshot._deleted) continue

    if (source === 'projects') {
      const name = snapshot.taskData?.projectName
      if (name !== undefined && name !== null && name.trim().length > 0)
        seen.set(name, name)
    }

    if (source === 'activities') {
      const id = snapshot.activity.id
      let label = id
      if (
        snapshot.activity.name !== undefined &&
        snapshot.activity.name.trim().length > 0
      )
        label = snapshot.activity.name

      seen.set(id, label)
    }
  }

  const options: AnalyticsFilterOption[] = []

  for (const [value, label] of seen.entries()) {
    options.push({ value, label })
  }

  return options.sort((a, b) => a.label.localeCompare(b.label))
}

export interface LocalRxdbAnalyticsBridgeHandle {
  unsubscribe: () => void
}

export function setupLocalRxdbAnalyticsBridge(
  db: AppDatabase,
  workspaceId: string,
  bridge: IHostBridge,
): LocalRxdbAnalyticsBridgeHandle {
  const unsubFetch = bridge.events.on<LocalRxdbAnalyticsFetchRequest>(
    LOCAL_RXDB_ANALYTICS_FETCH_CHANNEL,
    (request) => {
      if (!request || request.workspaceId !== workspaceId) return

      void queryLocalRxdbTimeEntries(db, request.query).then(
        (data) => {
          const response: LocalRxdbAnalyticsFetchResponse = {
            requestId: request.requestId,
            workspaceId,
            isSuccess: true,
            data,
          }
          bridge.events.emit(
            LOCAL_RXDB_ANALYTICS_FETCH_RESPONSE_CHANNEL,
            response,
          )
        },
        () => {
          const response: LocalRxdbAnalyticsFetchResponse = {
            requestId: request.requestId,
            workspaceId,
            isSuccess: false,
            errorKey: 'LOCAL_RXDB_FETCH_FAILED',
          }
          bridge.events.emit(
            LOCAL_RXDB_ANALYTICS_FETCH_RESPONSE_CHANNEL,
            response,
          )
        },
      )
    },
  )

  const unsubFilters = bridge.events.on<LocalRxdbAnalyticsFilterOptionsRequest>(
    LOCAL_RXDB_ANALYTICS_FILTER_OPTIONS_CHANNEL,
    (request) => {
      if (!request || request.workspaceId !== workspaceId) return

      void queryLocalRxdbFilterOptions(db, request.source).then(
        (options) => {
          const response: LocalRxdbAnalyticsFilterOptionsResponse = {
            requestId: request.requestId,
            workspaceId,
            isSuccess: true,
            options,
          }
          bridge.events.emit(
            LOCAL_RXDB_ANALYTICS_FILTER_OPTIONS_RESPONSE_CHANNEL,
            response,
          )
        },
        () => {
          const response: LocalRxdbAnalyticsFilterOptionsResponse = {
            requestId: request.requestId,
            workspaceId,
            isSuccess: false,
            errorKey: 'LOCAL_RXDB_FILTER_OPTIONS_FAILED',
          }
          bridge.events.emit(
            LOCAL_RXDB_ANALYTICS_FILTER_OPTIONS_RESPONSE_CHANNEL,
            response,
          )
        },
      )
    },
  )

  const changeSubscription = db.timeEntries.$.subscribe(() => {
    bridge.events.emit(LOCAL_RXDB_ANALYTICS_INVALIDATED_CHANNEL, {
      workspaceId,
    })
  })

  return {
    unsubscribe: () => {
      unsubFetch()
      unsubFilters()
      changeSubscription.unsubscribe()
    },
  }
}
