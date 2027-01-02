import { isAddonBlockedByLicense } from '@rastrokit/application'
import type { AddonManifestViewModel } from '@rastrokit/sdk'
import type { AddonLoadFailureViewModel } from '@rastrokit/shared/view-models'
import {
  AlertTriangle,
  CheckCircle,
  Crown,
  PuzzleIcon,
  RefreshCw,
  Settings2,
  Trash2,
} from 'lucide-react'
import React from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import { AddonPlusBadge, SafeAddonLogo } from './addons-manager-ui'

function InstalledAddonsSkeleton() {
  return (
    <div
      data-testid="addons-installed-skeleton"
      aria-busy="true"
      aria-label="Carregando addons instalados"
      className="min-h-0 flex-1 overflow-hidden p-6"
    >
      <div className="mb-6 flex items-center justify-between">
        <div className="space-y-2">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-3.5 w-72" />
        </div>
        <Skeleton className="h-5 w-20 rounded-md" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="bg-card flex gap-4 rounded-lg border p-4 shadow-xs"
          >
            <Skeleton className="size-12 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-12" />
              </div>
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-3 w-full" />
              <div className="border-border/50 flex justify-end gap-2 border-t pt-2.5">
                <Skeleton className="h-7 w-24 rounded-md" />
                <Skeleton className="h-7 w-24 rounded-md" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

interface InstalledAddonCardProps {
  addon: AddonManifestViewModel
  failure?: AddonLoadFailureViewModel
  isFocused: boolean
  isAutoUpdateEnabled: boolean
  isReloading: boolean
  isReloadingAll: boolean
  isUninstalling: boolean
  onToggleAutoUpdate: (addonId: string, enabled: boolean) => void
  onReload: (addonId: string) => void
  onConfigure: (addon: AddonManifestViewModel) => void
  onUninstall: (addonId: string) => void
}

function InstalledAddonCard({
  addon,
  failure,
  isFocused,
  isAutoUpdateEnabled,
  isReloading,
  isReloadingAll,
  isUninstalling,
  onToggleAutoUpdate,
  onReload,
  onConfigure,
  onUninstall,
}: InstalledAddonCardProps) {
  return (
    <div
      data-testid={failure ? `addon-failure-card-${addon.id}` : undefined}
      className={cn(
        'bg-card flex h-full min-w-0 flex-col justify-between gap-3 rounded-lg border p-4 shadow-xs transition-colors',
        failure && 'border-destructive/40 bg-destructive/5',
        isFocused && 'border-destructive ring-destructive ring-1',
      )}
    >
      <div className="min-w-0 space-y-2.5">
        <div className="flex items-start gap-3">
          <div className="bg-muted/50 flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md border p-1.5 shadow-2xs">
            <SafeAddonLogo
              src={addon.logo}
              alt={addon.name}
              className="size-full rounded-sm object-contain"
              fallbackIconClassName="size-5 text-muted-foreground/60"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <h4 className="truncate text-sm font-semibold">{addon.name}</h4>
                {addon.tier === 'plus' && (
                  <AddonPlusBadge
                    compact
                    testId={`addon-installed-plus-badge-${addon.id}`}
                  />
                )}
              </div>
              <Badge
                variant="outline"
                className="shrink-0 font-mono text-[10px]"
              >
                v{addon.version}
              </Badge>
            </div>
            <p className="text-muted-foreground mt-0.5 text-[11px]">
              por {addon.creator || 'Autor'}
            </p>
            <p className="text-muted-foreground mt-1 line-clamp-2 text-xs">
              {addon.description}
            </p>
          </div>
        </div>

        {failure && (
          <div className="bg-background/60 border-destructive/30 min-w-0 space-y-1.5 rounded-md border p-2.5">
            <Badge
              variant="destructive"
              className="px-1.5 py-0.5 font-mono text-[10px] uppercase"
            >
              {failure.reason}
            </Badge>
            <div className="text-foreground/90 font-mono text-[11px] [overflow-wrap:anywhere] break-words whitespace-pre-wrap">
              {failure.technicalMessage}
            </div>
          </div>
        )}
      </div>

      <div className="border-border/50 flex items-center justify-between gap-2 border-t pt-2.5">
        <label className="text-muted-foreground hover:text-foreground flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] whitespace-nowrap transition-colors select-none">
          <Checkbox
            data-testid={`addon-auto-update-switch-${addon.id}`}
            aria-label={`Auto-atualizar ${addon.name}`}
            className="size-3.5"
            checked={isAutoUpdateEnabled}
            onCheckedChange={(checked) =>
              onToggleAutoUpdate(addon.id, checked === true)
            }
          />
          <span>Auto-atualizar</span>
        </label>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            data-testid={
              failure
                ? `addon-reload-btn-${addon.id}`
                : `addon-reload-installed-btn-${addon.id}`
            }
            disabled={isReloadingAll || isReloading}
            onClick={() => onReload(addon.id)}
            className="h-7 cursor-pointer gap-1 px-2 text-[11px] font-medium"
          >
            <RefreshCw
              className={cn('size-3', isReloading && 'animate-spin')}
            />
            {isReloading ? 'Recarregando' : 'Recarregar'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            data-testid={`addon-configure-btn-${addon.id}`}
            onClick={() => onConfigure(addon)}
            className="h-7 cursor-pointer gap-1 px-2 text-[11px] font-medium"
          >
            <Settings2 className="size-3" />
            Configurar
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={isUninstalling}
            onClick={() => onUninstall(addon.id)}
            aria-label={`Desinstalar ${addon.name}`}
            title="Desinstalar"
            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive size-7 cursor-pointer p-0"
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  )
}

interface UnindexedFailureCardProps {
  failure: AddonLoadFailureViewModel
  isFocused: boolean
  isReloading: boolean
  isReloadingAll: boolean
  onReload: (addonId: string) => void
}

function UnindexedFailureCard({
  failure,
  isFocused,
  isReloading,
  isReloadingAll,
  onReload,
}: UnindexedFailureCardProps) {
  return (
    <div
      data-testid={`addon-failure-card-${failure.addonId}`}
      className={cn(
        'flex h-full min-w-0 flex-col justify-between gap-3 rounded-lg border p-4 text-xs transition-colors',
        isFocused
          ? 'border-destructive bg-destructive/10 ring-destructive ring-1'
          : 'border-destructive/40 bg-destructive/5',
      )}
    >
      <div className="min-w-0 space-y-2.5">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="text-destructive min-w-0 flex-1 truncate text-sm font-semibold">
            {failure.addonName || failure.addonId}
          </span>
        </div>

        <div className="bg-background/60 border-destructive/30 min-w-0 space-y-1.5 rounded-md border p-2.5">
          <Badge
            variant="destructive"
            className="max-w-full shrink-0 px-1.5 py-0.5 font-mono text-[10px] [overflow-wrap:anywhere] whitespace-normal uppercase"
          >
            {failure.reason}
          </Badge>
          <div className="text-foreground/90 font-mono text-[11px] [overflow-wrap:anywhere] break-words whitespace-pre-wrap">
            {failure.technicalMessage}
          </div>
        </div>
      </div>

      <div className="border-border/50 flex justify-end border-t pt-2.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid={`addon-reload-btn-${failure.addonId}`}
          disabled={isReloadingAll || isReloading}
          onClick={() => onReload(failure.addonId)}
          className="h-7 cursor-pointer gap-1.5 px-2.5 text-xs font-medium"
        >
          <RefreshCw
            className={cn('size-3.5', isReloading && 'animate-spin')}
          />
          {isReloading ? 'Recarregando...' : 'Recarregar'}
        </Button>
      </div>
    </div>
  )
}

export interface AddonsInstalledViewProps {
  installedList: AddonManifestViewModel[]
  isLoadingInstalled: boolean
  failures: AddonLoadFailureViewModel[]
  failuresByAddonId: Map<string, AddonLoadFailureViewModel>
  unindexedFailures: AddonLoadFailureViewModel[]
  isFailureServiceError: boolean
  failureServiceErrorMessage: string | null
  isPlusActive: boolean
  focusedFailureAddonId: string | null
  reloadingAddonId: string | null
  isReloadingAll: boolean
  isUninstalling: boolean
  isAutoUpdateEnabled: (addonId: string) => boolean
  onToggleAutoUpdate: (addonId: string, enabled: boolean) => void
  onReload: (addonId: string) => void
  onConfigure: (addon: AddonManifestViewModel) => void
  onUninstall: (addonId: string) => void
  onActivatePlus: () => void
}

export function AddonsInstalledView({
  installedList,
  isLoadingInstalled,
  failures,
  failuresByAddonId,
  unindexedFailures,
  isFailureServiceError,
  failureServiceErrorMessage,
  isPlusActive,
  focusedFailureAddonId,
  reloadingAddonId,
  isReloadingAll,
  isUninstalling,
  isAutoUpdateEnabled,
  onToggleAutoUpdate,
  onReload,
  onConfigure,
  onUninstall,
  onActivatePlus,
}: AddonsInstalledViewProps) {
  if (isLoadingInstalled && installedList.length === 0) {
    return <InstalledAddonsSkeleton />
  }

  const hasDiagnosticsIssues = isFailureServiceError || failures.length > 0
  const plusLockedFailureCount = isPlusActive
    ? 0
    : failures.filter(
        (failure) =>
          failure.reason === 'AUTHORIZATION_FAILED' &&
          isAddonBlockedByLicense(failure.technicalMessage),
      ).length

  if (installedList.length === 0 && !hasDiagnosticsIssues) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <PuzzleIcon className="text-muted-foreground/40 mb-3 size-12" />
        <h3 className="text-foreground text-base font-semibold">
          Nenhum addon instalado
        </h3>
        <p className="text-muted-foreground mt-1 max-w-sm text-xs">
          Você ainda não possui addons instalados. Explore nosso catálogo para
          encontrar integrações, automações e temas.
        </p>
      </div>
    )
  }

  const failedInstalledAddons = installedList.filter((addon) =>
    failuresByAddonId.has(addon.id),
  )
  const healthyInstalledAddons = installedList.filter(
    (addon) => !failuresByAddonId.has(addon.id),
  )
  const totalFailedCount =
    unindexedFailures.length + failedInstalledAddons.length

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-8 py-6">
      {plusLockedFailureCount > 0 && (
        <div
          role="status"
          data-testid="addons-plus-required-banner"
          className="border-primary/30 bg-primary/5 mb-5 flex flex-col gap-3 rounded-lg border p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <Crown className="text-primary mt-0.5 size-4 shrink-0" />
            <div className="space-y-0.5">
              <p className="text-foreground font-semibold">
                {plusLockedFailureCount === 1
                  ? '1 addon instalado requer licença Rastro Plus ativa'
                  : `${plusLockedFailureCount} addons instalados requerem licença Rastro Plus ativa`}
              </p>
              <p className="text-muted-foreground text-[11px]">
                Ative ou renove sua chave para desbloquear o carregamento e as
                atualizações automáticas destes addons.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="addons-installed-activate-plus-btn"
            onClick={onActivatePlus}
            className="border-primary/30 text-primary hover:bg-primary/10 h-7 shrink-0 cursor-pointer gap-1.5 text-xs font-semibold"
          >
            <Crown className="size-3.5" />
            Ativar Plus
          </Button>
        </div>
      )}

      {isFailureServiceError && (
        <div
          data-testid="addons-diagnostics-service-error"
          className="border-destructive/60 bg-destructive/10 text-destructive mb-5 min-w-0 space-y-1 rounded-lg border p-3.5 text-xs"
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="size-4 shrink-0" />
            <span>Diagnóstico Indisponível</span>
          </div>
          <p className="text-destructive/90 text-[11px] [overflow-wrap:anywhere] break-words">
            {failureServiceErrorMessage ||
              'Falha ao consultar diagnósticos de addons no processo principal.'}
          </p>
        </div>
      )}

      {totalFailedCount > 0 && (
        <section
          data-testid="addons-failed-section"
          className={cn(
            healthyInstalledAddons.length > 0 && 'mb-7',
            'space-y-3',
          )}
        >
          <h3 className="text-destructive flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase">
            <AlertTriangle className="size-3.5 shrink-0" />
            <span>Com Falha ({totalFailedCount})</span>
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {unindexedFailures.map((failure) => (
              <UnindexedFailureCard
                key={failure.addonId}
                failure={failure}
                isFocused={failure.addonId === focusedFailureAddonId}
                isReloading={reloadingAddonId === failure.addonId}
                isReloadingAll={isReloadingAll}
                onReload={onReload}
              />
            ))}
            {failedInstalledAddons.map((addon) => (
              <InstalledAddonCard
                key={addon.id}
                addon={addon}
                failure={failuresByAddonId.get(addon.id)}
                isFocused={addon.id === focusedFailureAddonId}
                isAutoUpdateEnabled={isAutoUpdateEnabled(addon.id)}
                isReloading={reloadingAddonId === addon.id}
                isReloadingAll={isReloadingAll}
                isUninstalling={isUninstalling}
                onToggleAutoUpdate={onToggleAutoUpdate}
                onReload={onReload}
                onConfigure={onConfigure}
                onUninstall={onUninstall}
              />
            ))}
          </div>
        </section>
      )}

      {healthyInstalledAddons.length > 0 && (
        <section
          data-testid="addons-loaded-section"
          className={cn(totalFailedCount > 0 && 'space-y-3')}
        >
          {totalFailedCount > 0 && (
            <h3 className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase">
              <CheckCircle className="size-3.5 shrink-0 text-emerald-500" />
              <span>Carregados ({healthyInstalledAddons.length})</span>
            </h3>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {healthyInstalledAddons.map((addon) => (
              <InstalledAddonCard
                key={addon.id}
                addon={addon}
                isFocused={false}
                isAutoUpdateEnabled={isAutoUpdateEnabled(addon.id)}
                isReloading={reloadingAddonId === addon.id}
                isReloadingAll={isReloadingAll}
                isUninstalling={isUninstalling}
                onToggleAutoUpdate={onToggleAutoUpdate}
                onReload={onReload}
                onConfigure={onConfigure}
                onUninstall={onUninstall}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
