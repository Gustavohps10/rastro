import {
  type AnalyticsDatasetManifest,
  type AnalyticsDatasetQueryInput,
  type AnalyticsDatasetResult,
  type AnalyticsFilterDynamicSource,
  type AnalyticsFilterOption,
  type IAnalyticsProvider,
  LOCAL_RXDB_HOURLY_SLOTS_DATASET_ID,
  LOCAL_RXDB_TIME_ENTRIES_DATASET_ID,
} from '@rastrokit/application'
import { AppError, Either } from '@rastrokit/shared/helpers'

/** Transport abstraction for querying paginated local RxDB analytics batches from the renderer. */
export interface ILocalRxdbAnalyticsTransport {
  fetchDataset(
    workspaceId: string,
    query: AnalyticsDatasetQueryInput,
  ): Promise<Either<AppError, AnalyticsDatasetResult>>
  getFilterOptions(
    workspaceId: string,
    source: AnalyticsFilterDynamicSource,
  ): Promise<Either<AppError, AnalyticsFilterOption[]>>
}

export const LOCAL_TIME_ENTRIES_MANIFEST: AnalyticsDatasetManifest = {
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
    {
      name: 'issueId',
      label: 'Tarefa ID',
      type: 'string',
      origin: 'native',
    },
    {
      name: 'issueTitle',
      label: 'Tarefa',
      type: 'string',
      origin: 'native',
    },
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
    {
      name: 'userId',
      label: 'Usuário ID',
      type: 'string',
      origin: 'native',
    },
    {
      name: 'userName',
      label: 'Usuário',
      type: 'string',
      origin: 'native',
    },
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

export const LOCAL_HOURLY_SLOTS_MANIFEST: AnalyticsDatasetManifest = {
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

/** Internal analytics provider backed by the workspace's local RxDB timeEntries collection. */
export class LocalRxdbAnalyticsProvider implements IAnalyticsProvider {
  constructor(
    private readonly workspaceId: string,
    private readonly transport: ILocalRxdbAnalyticsTransport,
  ) {}

  public async listAnalyticsDatasets(): Promise<
    Either<AppError, AnalyticsDatasetManifest[]>
  > {
    return Either.success([
      LOCAL_TIME_ENTRIES_MANIFEST,
      LOCAL_HOURLY_SLOTS_MANIFEST,
    ])
  }

  public async fetchAnalyticsDataset(
    input: AnalyticsDatasetQueryInput,
  ): Promise<Either<AppError, AnalyticsDatasetResult>> {
    if (
      input.datasetId !== LOCAL_RXDB_TIME_ENTRIES_DATASET_ID &&
      input.datasetId !== LOCAL_RXDB_HOURLY_SLOTS_DATASET_ID
    )
      return Either.failure(AppError.NotFound('ANALYTICS_DATASET_NOT_FOUND'))

    return this.transport.fetchDataset(this.workspaceId, input)
  }

  public async getFilterOptions(
    source: AnalyticsFilterDynamicSource,
  ): Promise<Either<AppError, AnalyticsFilterOption[]>> {
    return this.transport.getFilterOptions(this.workspaceId, source)
  }
}
