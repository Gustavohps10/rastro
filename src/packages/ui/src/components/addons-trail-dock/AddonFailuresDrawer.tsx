import type { AddonLoadFailureViewModel } from '@rastrokit/shared/view-models'
import {
  AlertTriangle,
  CheckCircle,
  Compass,
  PuzzleIcon,
  RefreshCw,
} from 'lucide-react'
import React from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

export interface AddonFailuresDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  focusedAddonId?: string | null
  failures: AddonLoadFailureViewModel[]
  isServiceError?: boolean
  serviceErrorMessage?: string | null
  reloadingAddonId?: string | null
  isReloadingAll?: boolean
  onReloadAddon?: (addonId: string) => void
  onReloadAll?: () => void
  onExploreAddons?: () => void
}

export function AddonFailuresDrawer({
  open,
  onOpenChange,
  focusedAddonId,
  failures,
  isServiceError = false,
  serviceErrorMessage = null,
  reloadingAddonId = null,
  isReloadingAll = false,
  onReloadAddon,
  onReloadAll,
  onExploreAddons,
}: AddonFailuresDrawerProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        data-testid="addon-failures-drawer"
        side="right"
        className="bg-background/95 border-border/80 z-50 flex w-[460px] max-w-[95vw] flex-col border-l p-0 shadow-2xl backdrop-blur-md sm:max-w-md"
        onCloseAutoFocus={(event) => {
          if (focusedAddonId) {
            const addonBtn = document.querySelector<HTMLButtonElement>(
              `button[data-addon-id="${focusedAddonId}"]`,
            )

            if (addonBtn) {
              event.preventDefault()
              addonBtn.focus()
              return
            }
          }

          const triggerBtn = document.querySelector<HTMLButtonElement>(
            'button[data-testid="addons-diagnostics-trigger"]',
          )

          if (triggerBtn) {
            event.preventDefault()
            triggerBtn.focus()
          }
        }}
      >
        <SheetHeader className="border-border/60 border-b px-6 py-4">
          <SheetTitle className="flex items-center gap-2 text-base font-semibold">
            <PuzzleIcon className="text-primary h-4 w-4" />
            Diagnóstico de Addons
          </SheetTitle>
          <SheetDescription className="text-muted-foreground text-xs">
            Saúde do carregamento de extensões e acesso ao catálogo.
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="min-w-0 space-y-4 px-6 py-4">
            {isServiceError && (
              <div
                data-testid="addons-diagnostics-service-error"
                className="border-destructive/60 bg-destructive/10 text-destructive min-w-0 space-y-1 rounded-lg border p-3 text-xs"
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Diagnóstico Indisponível</span>
                </div>
                <p className="text-destructive/90 text-[11px] [overflow-wrap:anywhere] break-words">
                  {serviceErrorMessage ||
                    'Falha ao consultar diagnósticos de addons no processo principal.'}
                </p>
              </div>
            )}

            {failures.length > 0 ? (
              <div className="min-w-0 space-y-3">
                <div className="flex min-w-0 items-center justify-between">
                  <h4 className="text-destructive flex min-w-0 items-center gap-1.5 text-xs font-semibold tracking-wider uppercase">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      Falhas de Carga de Addons ({failures.length})
                    </span>
                  </h4>
                </div>

                <div className="min-w-0 space-y-2">
                  {failures.map((failure) => {
                    const isFocused = failure.addonId === focusedAddonId

                    return (
                      <div
                        key={failure.addonId}
                        className={cn(
                          'min-w-0 space-y-2 rounded-lg border p-3 text-xs transition-colors',
                          isFocused
                            ? 'border-destructive bg-destructive/10 ring-destructive ring-1'
                            : 'border-destructive/40 bg-destructive/5',
                        )}
                      >
                        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                          <span className="text-destructive min-w-0 flex-1 truncate font-semibold">
                            {failure.addonName || failure.addonId}
                          </span>
                          <Badge
                            variant="destructive"
                            className="max-w-full shrink-0 px-1.5 py-0.5 font-mono text-[10px] [overflow-wrap:anywhere] whitespace-normal uppercase"
                          >
                            {failure.reason}
                          </Badge>
                        </div>

                        <div className="text-muted-foreground min-w-0 font-mono text-[11px] break-all">
                          {failure.entryPath || failure.folderPath}
                        </div>

                        <div className="text-foreground/90 bg-background/60 border-border/40 min-w-0 rounded border p-2 font-mono text-[11px] [overflow-wrap:anywhere] break-words whitespace-pre-wrap">
                          {failure.technicalMessage}
                        </div>

                        {onReloadAddon && (
                          <div className="flex justify-end pt-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              data-testid={`addon-reload-btn-${failure.addonId}`}
                              disabled={
                                isReloadingAll ||
                                reloadingAddonId === failure.addonId
                              }
                              onClick={() => onReloadAddon(failure.addonId)}
                              className="h-7 cursor-pointer gap-1.5 px-2.5 text-xs"
                            >
                              <RefreshCw
                                className={cn(
                                  'h-3 w-3',
                                  reloadingAddonId === failure.addonId &&
                                    'animate-spin',
                                )}
                              />
                              {reloadingAddonId === failure.addonId
                                ? 'Recarregando...'
                                : 'Recarregar'}
                            </Button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : (
              !isServiceError && (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed px-4 py-8 text-center">
                  <CheckCircle className="mb-2 h-8 w-8 text-emerald-500" />
                  <p className="text-foreground text-xs font-semibold">
                    Todos os addons estão saudáveis
                  </p>
                  <p className="text-muted-foreground mt-1 text-[11px]">
                    Nenhuma falha de carregamento foi registrada.
                  </p>
                </div>
              )
            )}

            <div className="flex flex-col gap-2">
              {onReloadAll && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="addons-reload-all-btn"
                  disabled={isReloadingAll || reloadingAddonId !== null}
                  onClick={onReloadAll}
                  className="w-full cursor-pointer gap-1.5 text-xs"
                >
                  <RefreshCw
                    className={cn(
                      'h-3.5 w-3.5',
                      isReloadingAll && 'animate-spin',
                    )}
                  />
                  {isReloadingAll
                    ? 'Recarregando todos...'
                    : 'Recarregar todos'}
                </Button>
              )}

              {onExploreAddons && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="diagnostics-explore-addons-btn"
                  onClick={onExploreAddons}
                  className="w-full cursor-pointer gap-1.5 text-xs"
                >
                  <Compass className="h-3.5 w-3.5" />
                  Explorar Addons
                </Button>
              )}
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
