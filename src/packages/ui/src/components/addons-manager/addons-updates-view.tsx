import type { AddonManifestViewModel } from '@rastrokit/sdk'
import { ArrowUpCircle, CheckCircle, Crown, Loader2 } from 'lucide-react'
import React from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { AddonJobItem } from '@/stores/addonJobsStore'

import { AddonPlusBadge, SafeAddonLogo } from './addons-manager-ui'

interface AddonUpdateActionProps {
  addonId: string
  downloadUrl?: string
  activeJob?: AddonJobItem
  onUpdate: (addonId: string, downloadUrl?: string) => void
}

function AddonUpdateAction({
  addonId,
  downloadUrl,
  activeJob,
  onUpdate,
}: AddonUpdateActionProps) {
  const isBusy = Boolean(activeJob)

  return (
    <Button
      data-testid={`addon-update-btn-${addonId}`}
      size="sm"
      disabled={isBusy}
      onClick={() => onUpdate(addonId, downloadUrl)}
      className="cursor-pointer gap-1.5 text-xs font-semibold"
    >
      {isBusy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <ArrowUpCircle className="h-3.5 w-3.5" />
      )}
      {activeJob?.status === 'queued'
        ? 'Na fila...'
        : activeJob?.status === 'running'
          ? `Atualizando ${activeJob.progress}%`
          : 'Atualizar'}
    </Button>
  )
}

export interface AddonWithUpdateEntry {
  installed: AddonManifestViewModel
  available: AddonManifestViewModel
}

export interface AddonsUpdatesViewProps {
  addonsWithUpdates: AddonWithUpdateEntry[]
  isPlusActive: boolean
  activeJobsByAddonId: Map<string, AddonJobItem>
  onUpdate: (addonId: string, downloadUrl?: string) => void
  onActivatePlus: () => void
}

export function AddonsUpdatesView({
  addonsWithUpdates,
  isPlusActive,
  activeJobsByAddonId,
  onUpdate,
  onActivatePlus,
}: AddonsUpdatesViewProps) {
  if (addonsWithUpdates.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-8 py-6">
        <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed py-16 text-center">
          <CheckCircle className="mb-3 h-10 w-10 text-emerald-500" />
          <p className="text-sm font-semibold">
            Todos os seus plugins estão atualizados!
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            Nenhuma nova versão encontrada para os addons instalados.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-8 py-6">
      <div className="space-y-4">
        {addonsWithUpdates.map(({ installed, available }) => {
          const isPlusAddon =
            available.tier === 'plus' || installed.tier === 'plus'
          const isPlusLocked = isPlusAddon && !isPlusActive

          return (
            <div
              key={installed.id}
              className="bg-card flex flex-col items-start justify-between gap-4 rounded-lg border p-4 shadow-sm md:flex-row md:items-center"
            >
              <div className="flex min-w-0 items-start gap-4">
                <div className="bg-muted/50 flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border p-1.5 shadow-2xs">
                  <SafeAddonLogo
                    src={available.logo || installed.logo}
                    alt={available.name}
                    className="h-full w-full object-contain"
                    fallbackIconClassName="h-6 w-6 text-muted-foreground/60"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="truncate text-sm font-semibold">
                      {available.name}
                    </h4>
                    {isPlusAddon && (
                      <AddonPlusBadge
                        compact
                        testId={`addon-update-plus-badge-${installed.id}`}
                      />
                    )}
                    <Badge
                      variant="secondary"
                      data-testid={`addon-update-badge-${installed.id}`}
                      className="border-primary/20 bg-primary/10 text-primary border text-[10px] font-medium"
                    >
                      Atualização
                    </Badge>
                  </div>
                  <div className="text-muted-foreground mt-1 flex items-center gap-2 text-xs">
                    <span>
                      Instalada:{' '}
                      <strong className="font-mono">
                        v{installed.version}
                      </strong>
                    </span>
                    <span>→</span>
                    <span>
                      Nova:{' '}
                      <strong className="text-foreground font-mono">
                        v{available.version}
                      </strong>
                    </span>
                  </div>
                  <p className="text-muted-foreground mt-1 line-clamp-1 text-xs">
                    {available.description || installed.description}
                  </p>
                  {isPlusLocked && (
                    <p className="text-primary mt-1.5 flex items-center gap-1 text-[11px] font-medium">
                      <Crown className="size-3 shrink-0" />
                      <span>
                        Requer licença Rastro Plus ativa para atualizar.
                      </span>
                    </p>
                  )}
                  {available.changelog && available.changelog.length > 0 && (
                    <div className="bg-muted/40 text-muted-foreground/90 mt-2 rounded-sm border p-2 text-[11px]">
                      <span className="font-semibold">Novidades:</span>{' '}
                      {available.changelog[0]}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex w-full shrink-0 items-center justify-end gap-2 md:w-auto">
                {isPlusLocked ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid={`addon-update-activate-plus-${installed.id}`}
                    onClick={onActivatePlus}
                    className="border-primary/30 text-primary hover:bg-primary/10 cursor-pointer gap-1.5 text-xs font-semibold"
                  >
                    <Crown className="size-3.5" />
                    Ativar Plus
                  </Button>
                ) : (
                  <AddonUpdateAction
                    addonId={installed.id}
                    downloadUrl={available.downloadUrl}
                    activeJob={activeJobsByAddonId.get(installed.id)}
                    onUpdate={onUpdate}
                  />
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
