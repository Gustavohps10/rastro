import {
  getLicenseActivationFailureMessage,
  getLicenseRefreshMessage,
  getLicenseStateMessage,
} from '@rastrokit/shared/helpers'
import type {
  LicenseActivationViewModel,
  LicensingStatusViewModel,
  ViewModel,
} from '@rastrokit/shared/view-models'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { toast } from 'sonner'

import { useHostBridge } from '@/hooks/use-host-bridge'

const LICENSING_STATE_QUERY_KEY = ['licensing', 'state']
const ADDONS_QUERY_KEY = ['plugins']

function readStatus(
  response: ViewModel<LicensingStatusViewModel>,
  missingErrorMessage: string,
): LicensingStatusViewModel {
  if (response.isSuccess && response.data) return response.data
  if (response.error) throw new Error(response.error)
  throw new Error(missingErrorMessage)
}

function readActivatedStatus(
  response: LicenseActivationViewModel,
): LicensingStatusViewModel {
  if (response.activationFailureReason !== undefined && response.error)
    throw new Error(
      getLicenseActivationFailureMessage(
        response.activationFailureReason,
        response.error,
      ),
    )

  return readStatus(response, 'Falha ao ativar licença Rastro Plus.')
}

function notifyActivation(status: LicensingStatusViewModel): void {
  if (!status.isPlusActive) {
    toast.warning(getLicenseStateMessage(status.state))
    return
  }
  toast.success('Licença Rastro Plus ativada com sucesso!')
}

function notifyRefresh(status: LicensingStatusViewModel): void {
  const outcome = status.lastRefreshOutcome
  if (outcome === undefined) {
    toast.info(getLicenseStateMessage(status.state))
    return
  }
  if (outcome !== 'renewed') {
    toast.warning(getLicenseRefreshMessage(outcome))
    return
  }
  if (!status.isPlusActive) {
    toast.warning(getLicenseStateMessage(status.state))
    return
  }
  toast.success(getLicenseRefreshMessage(outcome))
}

function notifyDeactivation(status: LicensingStatusViewModel): void {
  if (status.deviceReleaseConfirmed === false) {
    toast.warning(
      'A licença saiu deste computador, mas o servidor não confirmou a liberação. Ele ainda pode contar como um dos 2 dispositivos.',
    )
    return
  }
  toast.info('Licença desativada neste dispositivo.')
}

export function useLicensingState() {
  const bridge = useHostBridge()
  const queryClient = useQueryClient()

  useEffect(
    () =>
      bridge.events.on<LicensingStatusViewModel>(
        'licensing:updated',
        (nextStatus) => {
          queryClient.setQueryData(LICENSING_STATE_QUERY_KEY, nextStatus)
          void queryClient.invalidateQueries({ queryKey: ADDONS_QUERY_KEY })
        },
      ),
    [bridge, queryClient],
  )

  return useQuery({
    queryKey: LICENSING_STATE_QUERY_KEY,
    queryFn: async () =>
      readStatus(
        await bridge.licensing.getStatus(),
        'Falha ao ler a licença salva.',
      ),
    staleTime: 30_000,
    retry: false,
  })
}

export function useLicenseActions() {
  const bridge = useHostBridge()
  const queryClient = useQueryClient()

  const applyStatus = async (status: LicensingStatusViewModel) => {
    queryClient.setQueryData(LICENSING_STATE_QUERY_KEY, status)
    await queryClient.invalidateQueries({ queryKey: ADDONS_QUERY_KEY })
  }
  const showError = (error: Error) => {
    toast.error(error.message)
  }

  const activate = useMutation({
    mutationFn: async (licenseKey: string) =>
      readActivatedStatus(
        await bridge.licensing.activate({ body: { licenseKey } }),
      ),
    onSuccess: async (status) => {
      await applyStatus(status)
      notifyActivation(status)
    },
    onError: showError,
  })

  const refresh = useMutation({
    mutationFn: async () =>
      readStatus(
        await bridge.licensing.refresh(),
        'Falha ao sincronizar licença Rastro Plus.',
      ),
    onSuccess: async (status) => {
      await applyStatus(status)
      notifyRefresh(status)
    },
    onError: showError,
  })

  const deactivate = useMutation({
    mutationFn: async () =>
      readStatus(
        await bridge.licensing.deactivate(),
        'Falha ao desativar licença neste dispositivo.',
      ),
    onSuccess: async (status) => {
      await applyStatus(status)
      notifyDeactivation(status)
    },
    onError: showError,
  })

  return { activate, refresh, deactivate }
}
