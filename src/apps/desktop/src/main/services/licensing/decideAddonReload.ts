import type { LicensingStatusDTO } from '@rastrokit/application'

export type AddonReloadDecision = 'keep' | 'unload' | 'restore'

export interface AddonReloadInput {
  status: LicensingStatusDTO
  /** Algum addon que depende do Plus está carregado. */
  hasLoadedAddon: boolean
  /** Algum addon deixou de carregar por causa da licença. */
  hasBlockedAddon: boolean
  /** As repetições logo depois do vencimento ainda podem confirmar o acesso. */
  isWaiting: boolean
}

/** Única regra sobre o efeito de um novo estado da licença nos addons. */
export function decideAddonReload({
  status,
  hasLoadedAddon,
  hasBlockedAddon,
  isWaiting,
}: AddonReloadInput): AddonReloadDecision {
  if (status.isPlusActive && hasBlockedAddon) return 'restore'
  if (status.isPlusActive) return 'keep'
  if (isWaiting) return 'keep'
  if (!hasLoadedAddon) return 'keep'

  return 'unload'
}
