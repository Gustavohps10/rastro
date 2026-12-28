import {
  type BillingBlueprint,
  type QualityGateOverrideReceipt,
  resolveEffectiveBlueprint,
} from '@rastrokit/application'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import {
  deleteCustomQualityGatePreset,
  type QualityGateCustomPreset,
  readCustomQualityGatePresets,
  saveCustomQualityGatePreset,
} from '@/lib/quality-gate-custom-presets'
import {
  type QualityGateMetadataOptions,
  readQualityGateMetadataOptions,
  readQualityGateOverrides,
  readQualityGatePolicies,
  removeConnectionQualityGatePolicy,
  saveQualityGateOverrideReceipt,
  saveQualityGatePolicy,
  type WorkspaceQualityGatePoliciesSnapshot,
} from '@/lib/quality-gate-storage'
import { useSyncStore } from '@/stores/syncStore'

const MAX_OVERRIDE_REASON_LENGTH = 600

export type SaveQualityGatePolicyResult =
  | {
      readonly ok: true
      readonly blueprint: BillingBlueprint
      readonly releasedCount: number
    }
  | {
      readonly ok: false
      readonly error: string
    }

const EMPTY_POLICIES: WorkspaceQualityGatePoliciesSnapshot = {
  workspaceBlueprint: null,
  connectionBlueprints: {},
}

const EMPTY_OVERRIDES: Readonly<Record<string, QualityGateOverrideReceipt>> = {}
const EMPTY_CUSTOM_PRESETS: readonly QualityGateCustomPreset[] = []

const EMPTY_METADATA_OPTIONS: QualityGateMetadataOptions = {
  activities: [],
  statuses: [],
  projects: [],
}

export function useQualityGateMetadataOptions(
  connectionInstanceId: string | null,
): QualityGateMetadataOptions {
  const db = useSyncStore((state) => state?.db)
  const dbName = db ? db.name : null

  const query = useQuery({
    queryKey: [
      'quality-gate-metadata-options',
      dbName,
      connectionInstanceId ? connectionInstanceId : 'workspace',
    ],
    enabled: Boolean(db),
    staleTime: 30_000,
    queryFn: async () => {
      if (!db) {
        return EMPTY_METADATA_OPTIONS
      }

      return readQualityGateMetadataOptions(db, connectionInstanceId)
    },
  })

  return query.data ? query.data : EMPTY_METADATA_OPTIONS
}

export function useQualityGate() {
  const db = useSyncStore((state) => state?.db)
  const forceSync = useSyncStore((state) => state?.forceSync)
  const queryClient = useQueryClient()
  const dbName = db ? db.name : null

  const policiesQuery = useQuery({
    queryKey: ['quality-gate-policies', dbName],
    enabled: Boolean(db),
    staleTime: 30_000,
    queryFn: async () => {
      if (!db) {
        return EMPTY_POLICIES
      }

      return readQualityGatePolicies(db)
    },
  })

  const overridesQuery = useQuery({
    queryKey: ['quality-gate-overrides', dbName],
    enabled: Boolean(db),
    staleTime: 30_000,
    queryFn: async () => {
      if (!db) {
        return EMPTY_OVERRIDES
      }

      return readQualityGateOverrides(db)
    },
  })

  const presetScopeKey = dbName ? dbName : 'default'

  const customPresetsQuery = useQuery({
    queryKey: ['quality-gate-custom-presets', presetScopeKey],
    staleTime: 30_000,
    queryFn: () => readCustomQualityGatePresets(presetScopeKey),
  })

  const customPresets = customPresetsQuery.data
    ? customPresetsQuery.data
    : EMPTY_CUSTOM_PRESETS

  const policies = policiesQuery.data ? policiesQuery.data : EMPTY_POLICIES
  const overridesByEntryId = overridesQuery.data
    ? overridesQuery.data
    : EMPTY_OVERRIDES

  const resolveBlueprintForConnection = useCallback(
    (connectionInstanceId: string): BillingBlueprint | null => {
      const connectionOverride =
        connectionInstanceId.length > 0
          ? policies.connectionBlueprints[connectionInstanceId]
          : undefined
      return resolveEffectiveBlueprint(
        policies.workspaceBlueprint,
        connectionOverride !== undefined ? connectionOverride : null,
      )
    },
    [policies],
  )

  const hasAnyActiveBlueprint = useMemo(() => {
    if (policies.workspaceBlueprint?.enabled) {
      return true
    }

    for (const blueprint of Object.values(policies.connectionBlueprints)) {
      if (blueprint.enabled) {
        return true
      }
    }

    return false
  }, [policies])

  const savePolicy = useCallback(
    async (input: {
      readonly scope: 'workspace' | 'connection'
      readonly connectionInstanceId: string | null
      readonly blueprint: BillingBlueprint
    }): Promise<SaveQualityGatePolicyResult> => {
      if (!db) {
        return { ok: false, error: 'Banco local ainda não inicializado.' }
      }

      const result = await saveQualityGatePolicy(db, input)

      if (result.isFailure()) {
        const detailValues = result.failure.details
          ? Object.values(result.failure.details).flat()
          : []
        const detailMessage =
          detailValues.length > 0
            ? detailValues.join(' ')
            : result.failure.messageKey
        return { ok: false, error: detailMessage }
      }

      const savedBlueprint = result.success.blueprint

      queryClient.setQueryData<WorkspaceQualityGatePoliciesSnapshot>(
        ['quality-gate-policies', db.name],
        (previous) => {
          const base = previous !== undefined ? previous : EMPTY_POLICIES

          if (input.scope === 'workspace') {
            return {
              ...base,
              workspaceBlueprint: savedBlueprint,
            }
          }

          if (!input.connectionInstanceId) {
            return base
          }

          return {
            ...base,
            connectionBlueprints: {
              ...base.connectionBlueprints,
              [input.connectionInstanceId]: savedBlueprint,
            },
          }
        },
      )

      if (forceSync) {
        for (const connId of result.success.releasedConnectionIds) {
          void forceSync(connId, 'push')
        }
      }

      return {
        ok: true,
        blueprint: savedBlueprint,
        releasedCount: result.success.releasedConnectionIds.length,
      }
    },
    [db, forceSync, queryClient],
  )

  const removeConnectionPolicy = useCallback(
    async (connectionInstanceId: string) => {
      if (!db) {
        return
      }

      const releasedConnectionIds = await removeConnectionQualityGatePolicy(
        db,
        connectionInstanceId,
      )

      queryClient.setQueryData<WorkspaceQualityGatePoliciesSnapshot>(
        ['quality-gate-policies', db.name],
        (previous) => {
          const base = previous !== undefined ? previous : EMPTY_POLICIES
          const nextConnections: Record<string, BillingBlueprint> = {}

          for (const [key, value] of Object.entries(
            base.connectionBlueprints,
          )) {
            if (key === connectionInstanceId) {
              continue
            }

            nextConnections[key] = value
          }

          return {
            ...base,
            connectionBlueprints: nextConnections,
          }
        },
      )

      if (forceSync) {
        for (const connId of releasedConnectionIds) {
          void forceSync(connId, 'push')
        }
      }
    },
    [db, forceSync, queryClient],
  )

  const approveEntryOverride = useCallback(
    async (receipt: QualityGateOverrideReceipt) => {
      if (!db) {
        return false
      }

      const connectionInstanceId = await saveQualityGateOverrideReceipt(
        db,
        receipt,
      )
      const normalizedReceipt: QualityGateOverrideReceipt = {
        ...receipt,
        ruleIds: [...receipt.ruleIds],
        reason: receipt.reason.trim().slice(0, MAX_OVERRIDE_REASON_LENGTH),
      }

      queryClient.setQueryData<
        Readonly<Record<string, QualityGateOverrideReceipt>>
      >(['quality-gate-overrides', db.name], (previous) => {
        const base = previous !== undefined ? previous : EMPTY_OVERRIDES
        return {
          ...base,
          [normalizedReceipt.entryId]: normalizedReceipt,
        }
      })

      if (connectionInstanceId && forceSync) {
        void forceSync(connectionInstanceId, 'push')
      }

      return true
    },
    [db, forceSync, queryClient],
  )

  const saveCustomPreset = useCallback(
    (input: {
      readonly name: string
      readonly description: string
      readonly blueprint: BillingBlueprint
    }): QualityGateCustomPreset => {
      const result = saveCustomQualityGatePreset(presetScopeKey, input)
      queryClient.setQueryData<readonly QualityGateCustomPreset[]>(
        ['quality-gate-custom-presets', presetScopeKey],
        result.presets,
      )
      return result.created
    },
    [presetScopeKey, queryClient],
  )

  const deleteCustomPreset = useCallback(
    (presetId: string) => {
      const next = deleteCustomQualityGatePreset(presetScopeKey, presetId)
      queryClient.setQueryData<readonly QualityGateCustomPreset[]>(
        ['quality-gate-custom-presets', presetScopeKey],
        next,
      )
    },
    [presetScopeKey, queryClient],
  )

  return {
    workspaceBlueprint: policies.workspaceBlueprint,
    connectionBlueprints: policies.connectionBlueprints,
    customPresets,
    overridesByEntryId,
    resolveBlueprintForConnection,
    hasAnyActiveBlueprint,
    savePolicy,
    removeConnectionPolicy,
    saveCustomPreset,
    deleteCustomPreset,
    approveEntryOverride,
    isLoading: policiesQuery.isLoading || overridesQuery.isLoading,
  }
}
