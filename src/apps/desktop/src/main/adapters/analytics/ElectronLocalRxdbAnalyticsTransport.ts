import { randomUUID } from 'node:crypto'

import {
  type AnalyticsDatasetQueryInput,
  type AnalyticsDatasetResult,
  type AnalyticsFilterDynamicSource,
  type AnalyticsFilterOption,
  LOCAL_RXDB_ANALYTICS_FETCH_CHANNEL,
  LOCAL_RXDB_ANALYTICS_FETCH_RESPONSE_CHANNEL,
  LOCAL_RXDB_ANALYTICS_FILTER_OPTIONS_CHANNEL,
  LOCAL_RXDB_ANALYTICS_FILTER_OPTIONS_RESPONSE_CHANNEL,
  type LocalRxdbAnalyticsFetchRequest,
  type LocalRxdbAnalyticsFetchResponse,
  type LocalRxdbAnalyticsFilterOptionsRequest,
  type LocalRxdbAnalyticsFilterOptionsResponse,
} from '@rastrokit/application'
import { AppError, Either } from '@rastrokit/shared/helpers'
import { BrowserWindow, ipcMain, type IpcMainEvent } from 'electron'

import type { ILocalRxdbAnalyticsTransport } from './LocalRxdbAnalyticsProvider'

const LOCAL_RXDB_IPC_TIMEOUT_MS = 15_000

interface BroadcastEnvelope<TData> {
  channel: string
  data: TData
}

function findTargetWindows(): BrowserWindow[] {
  return BrowserWindow.getAllWindows().filter((win) => !win.isDestroyed())
}

function dispatchRendererRpc<
  TRequest extends { requestId: string },
  TResponse extends { requestId: string },
  TResult,
>(
  requestChannel: string,
  responseChannel: string,
  timeoutErrorKey: string,
  buildRequest: (requestId: string) => TRequest,
  mapResponse: (response: TResponse) => Either<AppError, TResult>,
): Promise<Either<AppError, TResult>> {
  const windows = findTargetWindows()
  if (windows.length === 0)
    return Promise.resolve(
      Either.failure(AppError.Internal('LOCAL_RXDB_RENDERER_UNAVAILABLE')),
    )

  const requestId = randomUUID()
  const payload = buildRequest(requestId)

  return new Promise((resolve) => {
    let settled = false

    const finish = (result: Either<AppError, TResult>) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      ipcMain.removeListener('events:broadcast', onBroadcast)
      resolve(result)
    }

    const onBroadcast = (
      event: IpcMainEvent,
      envelope: BroadcastEnvelope<TResponse>,
    ) => {
      if (!event || !envelope) return
      if (envelope.channel !== responseChannel || !envelope.data) return
      if (envelope.data.requestId !== requestId) return

      finish(mapResponse(envelope.data))
    }

    const timer = setTimeout(() => {
      finish(Either.failure(AppError.Internal(timeoutErrorKey)))
    }, LOCAL_RXDB_IPC_TIMEOUT_MS)

    ipcMain.on('events:broadcast', onBroadcast)

    for (const win of windows) {
      if (!win.isDestroyed()) win.webContents.send(requestChannel, payload)
    }
  })
}

/** Electron Main <-> Renderer bridge for paginated RxDB analytics queries. */
export class ElectronLocalRxdbAnalyticsTransport implements ILocalRxdbAnalyticsTransport {
  public fetchDataset(
    workspaceId: string,
    query: AnalyticsDatasetQueryInput,
  ): Promise<Either<AppError, AnalyticsDatasetResult>> {
    return dispatchRendererRpc<
      LocalRxdbAnalyticsFetchRequest,
      LocalRxdbAnalyticsFetchResponse,
      AnalyticsDatasetResult
    >(
      LOCAL_RXDB_ANALYTICS_FETCH_CHANNEL,
      LOCAL_RXDB_ANALYTICS_FETCH_RESPONSE_CHANNEL,
      'LOCAL_RXDB_FETCH_TIMEOUT',
      (requestId) => ({ requestId, workspaceId, query }),
      (response) => {
        if (!response.isSuccess || response.data === undefined) {
          let errorKey = 'LOCAL_RXDB_FETCH_FAILED'
          if (response.errorKey !== undefined) errorKey = response.errorKey

          return Either.failure(AppError.Internal(errorKey))
        }

        return Either.success(response.data)
      },
    )
  }

  public getFilterOptions(
    workspaceId: string,
    source: AnalyticsFilterDynamicSource,
  ): Promise<Either<AppError, AnalyticsFilterOption[]>> {
    return dispatchRendererRpc<
      LocalRxdbAnalyticsFilterOptionsRequest,
      LocalRxdbAnalyticsFilterOptionsResponse,
      AnalyticsFilterOption[]
    >(
      LOCAL_RXDB_ANALYTICS_FILTER_OPTIONS_CHANNEL,
      LOCAL_RXDB_ANALYTICS_FILTER_OPTIONS_RESPONSE_CHANNEL,
      'LOCAL_RXDB_FILTER_OPTIONS_TIMEOUT',
      (requestId) => ({ requestId, workspaceId, source }),
      (response) => {
        if (!response.isSuccess || response.options === undefined) {
          let errorKey = 'LOCAL_RXDB_FILTER_OPTIONS_FAILED'
          if (response.errorKey !== undefined) errorKey = response.errorKey

          return Either.failure(AppError.Internal(errorKey))
        }

        return Either.success(response.options)
      },
    )
  }
}
