import type {
  AnalyticsQueryInput,
  AnalyticsQueryResult,
  IHostBridge,
} from '@rastrokit/application'
import { useCallback, useEffect, useState } from 'react'

import { useHostBridge } from '@/hooks'

import { selectAnalyticsQueryInputs } from '../lib/analytics-plan'

const MAX_CONCURRENT_ANALYTICS_QUERIES = 8
let activeQueryCount = 0
const pendingQueryQueue: Array<() => void> = []

type AnalyticsQueryResponse = Awaited<
  ReturnType<IHostBridge['addons']['queryAnalytics']>
>
type QueryListener = (response: AnalyticsQueryResponse) => void

const queriesByBridge = new WeakMap<
  IHostBridge['addons'],
  Map<string, Set<QueryListener>>
>()

function enqueueAnalyticsQuery(
  bridge: IHostBridge['addons'],
  input: AnalyticsQueryInput,
  signature: string,
  onComplete: QueryListener,
): () => void {
  let queries = queriesByBridge.get(bridge)
  if (queries === undefined) {
    queries = new Map()
    queriesByBridge.set(bridge, queries)
  }

  const existing = queries.get(signature)
  if (existing !== undefined) {
    existing.add(onComplete)
    return () => existing.delete(onComplete)
  }

  const pending = queries
  const listeners = new Set([onComplete])
  pending.set(signature, listeners)

  const finish = (response: AnalyticsQueryResponse) => {
    pending.delete(signature)
    activeQueryCount -= 1
    for (const listener of listeners) listener(response)
    pendingQueryQueue.shift()?.()
  }

  const runNext = () => {
    if (listeners.size === 0) {
      pending.delete(signature)
      pendingQueryQueue.shift()?.()
      return
    }

    activeQueryCount += 1
    void bridge.queryAnalytics({ body: input }).then(finish, () =>
      finish({
        isSuccess: false,
        statusCode: 500,
        error: 'ANALYTICS_QUERY_FAILED',
      }),
    )
  }

  if (activeQueryCount >= MAX_CONCURRENT_ANALYTICS_QUERIES)
    pendingQueryQueue.push(runNext)

  if (activeQueryCount < MAX_CONCURRENT_ANALYTICS_QUERIES) runNext()

  return () => listeners.delete(onComplete)
}

function computeStructuralKey(input: AnalyticsQueryInput | undefined): string {
  if (input === undefined) return ''

  return JSON.stringify({
    workspaceId: input.workspaceId,
    targetNodeId: input.targetNodeId,
    nodes: input.nodes,
    projection: input.projection,
    filters: input.filters,
    search: input.search,
    calculation: input.calculation,
    rollup: input.rollup,
    groupBy: input.groupBy,
    measures: input.measures,
    pivot: input.pivot,
  })
}

/** Only a bounded result page crosses the desktop boundary. */

export function useAnalyticsQuery(
  input: AnalyticsQueryInput | undefined,
  publicationVersion: string,
  onUnauthorized: (connectionIds: string[], message: string) => void,
) {
  let scoped: AnalyticsQueryInput | undefined

  if (input !== undefined)
    scoped = {
      ...input,
      nodes: selectAnalyticsQueryInputs(input.nodes, input.targetNodeId),
    }

  const query = scoped
  const bridge = useHostBridge()
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt((previous) => previous + 1), [])
  const signature = JSON.stringify([query, publicationVersion, attempt])
  const structuralKey = computeStructuralKey(query)
  const [state, setState] = useState<{
    signature: string
    structuralKey: string
    data?: AnalyticsQueryResult
    details?: Record<string, string[]>
    error?: string
    loading: boolean
  }>({ signature: '', structuralKey: '', loading: false })

  useEffect(() => {
    if (query === undefined) {
      setState((previous) => {
        if (
          previous.signature === '' &&
          previous.data === undefined &&
          previous.error === undefined &&
          !previous.loading
        )
          return previous

        return { signature: '', structuralKey: '', loading: false }
      })
      return
    }

    setState((previous) => {
      if (
        previous.structuralKey === structuralKey &&
        previous.data !== undefined
      )
        return {
          signature,
          structuralKey,
          data: previous.data,
          details: previous.details,
          loading: true,
        }

      return { signature, structuralKey, loading: true }
    })

    return enqueueAnalyticsQuery(
      bridge.addons,
      query,
      signature,
      (response) => {
        if (response.isSuccess && response.data !== undefined) {
          setState({
            signature,
            structuralKey,
            data: response.data,
            loading: false,
          })
          return
        }

        let error = 'ANALYTICS_QUERY_FAILED'
        if (response.error !== undefined) error = response.error

        if (response.statusCode === 401 || response.statusCode === 403) {
          if (response.details?.connectionInstanceIds !== undefined)
            onUnauthorized(response.details.connectionInstanceIds, error)
          setState({
            signature,
            structuralKey,
            data: undefined,
            error,
            details: response.details,
            loading: false,
          })
          return
        }

        setState((previous) => {
          let retainedData: AnalyticsQueryResult | undefined
          if (previous.structuralKey === structuralKey)
            retainedData = previous.data

          return {
            signature,
            structuralKey,
            data: retainedData,
            error,
            details: response.details,
            loading: false,
          }
        })
      },
    )

    // The serialized request is the complete query identity.
  }, [bridge.addons, signature])

  if (query === undefined)
    return {
      data: undefined,
      error: undefined,
      details: undefined,
      retry,
      loading: false,
      isRefreshing: false,
    }

  if (state.signature !== signature) {
    if (state.structuralKey === structuralKey && state.data !== undefined)
      return {
        data: state.data,
        error: undefined,
        details: undefined,
        retry,
        loading: false,
        isRefreshing: true,
      }

    return {
      data: undefined,
      error: undefined,
      details: undefined,
      retry,
      loading: true,
      isRefreshing: false,
    }
  }

  return {
    data: state.data,
    error: state.error,
    details: state.details,
    retry,
    loading: state.loading && state.data === undefined,
    isRefreshing: state.loading && state.data !== undefined,
  }
}
