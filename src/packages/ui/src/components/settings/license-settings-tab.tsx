import {
  getLicenseRefreshMessage,
  getLicenseStateLabel,
  getLicenseStateMessage,
} from '@rastrokit/shared/helpers'
import type { LicensingStatusViewModel } from '@rastrokit/shared/view-models'
import {
  CheckCircle2,
  Crown,
  ExternalLink,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react'
import React, { useState } from 'react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { useLicenseActions, useLicensingState } from '@/hooks/use-licensing'
import { cn } from '@/lib/utils'

type LicenseActions = ReturnType<typeof useLicenseActions>

function getStatusBadgeClass(state: LicensingStatusViewModel['state']): string {
  switch (state) {
    case 'active':
      return 'border-transparent bg-primary/15 text-primary'
    case 'expired':
    case 'revoked':
    case 'clock_invalid':
      return 'border-destructive/40 bg-destructive/10 text-destructive'
    case 'inactive':
      return 'bg-muted text-muted-foreground'
  }
}

function formatIsoDate(isoDate: string): string {
  const parsed = new Date(isoDate)
  if (Number.isNaN(parsed.getTime())) return isoDate
  return parsed.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

type LicenseNoticeTone = 'destructive' | 'warning' | 'neutral'

function getLicenseNoticeTone(
  license: LicensingStatusViewModel,
): LicenseNoticeTone {
  if (
    license.state === 'expired' ||
    license.state === 'revoked' ||
    license.state === 'clock_invalid'
  ) {
    return 'destructive'
  }

  if (
    license.lastRefreshOutcome === 'offline' ||
    license.lastRefreshOutcome === 'unavailable'
  ) {
    return 'warning'
  }

  return 'neutral'
}

function getLicenseNoticeClass(tone: LicenseNoticeTone): string {
  switch (tone) {
    case 'destructive':
      return 'border-destructive/40 bg-destructive/5 text-foreground'
    case 'warning':
      return 'border-amber-500/40 bg-amber-500/5 text-foreground'
    case 'neutral':
      return 'bg-muted/40 text-foreground'
  }
}

function getLicenseNoticeIconClass(tone: LicenseNoticeTone): string {
  switch (tone) {
    case 'destructive':
      return 'text-destructive'
    case 'warning':
      return 'text-amber-600 dark:text-amber-400'
    case 'neutral':
      return 'text-muted-foreground'
  }
}

/** Diz por que o Plus não está liberado ou quando há aviso de sincronização. */
function getBlockedLicenseMessage(
  license: LicensingStatusViewModel,
): string | null {
  if (
    license.isPlusActive &&
    (license.lastRefreshOutcome === 'offline' ||
      license.lastRefreshOutcome === 'unavailable')
  ) {
    return getLicenseRefreshMessage(license.lastRefreshOutcome)
  }

  if (license.isPlusActive) return null
  if (license.state === 'clock_invalid')
    return getLicenseStateMessage(license.state)

  const outcome = license.lastRefreshOutcome
  if (outcome !== undefined && outcome !== 'renewed')
    return getLicenseRefreshMessage(outcome)
  if (license.state === 'inactive') return null
  return getLicenseStateMessage(license.state)
}

function LicenseNotice({ license }: { license: LicensingStatusViewModel }) {
  const message = getBlockedLicenseMessage(license)
  if (message === null) return null

  const tone = getLicenseNoticeTone(license)

  return (
    <div
      role="status"
      data-testid="license-notice"
      data-tone={tone}
      className={cn(
        'flex items-start gap-2 rounded-lg border p-3 text-xs leading-relaxed',
        getLicenseNoticeClass(tone),
      )}
    >
      <ShieldAlert
        className={cn(
          'mt-0.5 h-3.5 w-3.5 shrink-0',
          getLicenseNoticeIconClass(tone),
        )}
      />
      <span>{message}</span>
    </div>
  )
}

interface SavedLicenseCardProps {
  license: LicensingStatusViewModel
  actions: LicenseActions
}

function SavedLicenseCard({ license, actions }: SavedLicenseCardProps) {
  const { refresh, deactivate } = actions
  const isBusy = refresh.isPending || deactivate.isPending

  return (
    <Card className="border-primary/20 from-primary/5 bg-gradient-to-r via-transparent to-transparent">
      <CardContent className="space-y-4 p-4 text-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="text-muted-foreground text-xs">Chave salva: </span>
            <span className="font-mono font-semibold">
              {license.licenseKeyMasked}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              data-testid="license-sync-btn"
              className="h-8 gap-1.5 text-xs"
              onClick={() => refresh.mutate()}
              disabled={isBusy}
            >
              <RefreshCw
                className={cn(
                  'h-3.5 w-3.5',
                  refresh.isPending && 'animate-spin',
                )}
              />
              Sincronizar
            </Button>
            <Button
              size="sm"
              variant="ghost"
              data-testid="license-deactivate-btn"
              className="text-destructive hover:text-destructive h-8 gap-1.5 text-xs"
              onClick={() => deactivate.mutate()}
              disabled={isBusy}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Desativar
            </Button>
          </div>
        </div>

        <div className="border-border/60 flex flex-wrap items-center gap-x-6 gap-y-2 border-t pt-3 text-xs">
          {license.currentPeriodEnd && (
            <div className="flex items-center gap-1.5">
              {license.isPlusActive && (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              )}
              <span className="text-muted-foreground">Validade:</span>
              <span className="font-medium">
                {formatIsoDate(license.currentPeriodEnd)}
              </span>
            </div>
          )}
          {license.lastVerifiedAt && (
            <div className="text-muted-foreground">
              Verificada em:{' '}
              <span className="text-foreground font-medium">
                {formatIsoDate(license.lastVerifiedAt)}
              </span>
            </div>
          )}
          {license.offlineVerifyUntil &&
            license.lastRefreshOutcome === 'offline' && (
              <div className="text-muted-foreground">
                Modo offline até:{' '}
                <span className="text-foreground font-medium">
                  {formatIsoDate(license.offlineVerifyUntil)}
                </span>
              </div>
            )}
          <div className="text-muted-foreground">
            Dispositivos: <span className="font-medium">Até 2 simultâneos</span>
          </div>
          <a
            href="https://www.rastrokit.dev/license"
            target="_blank"
            rel="noreferrer"
            className="text-primary inline-flex items-center gap-1 font-semibold transition-colors hover:underline"
          >
            <span>Gerenciar assinatura</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <div className="border-border/60 flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-[11px]">
          <span className="text-muted-foreground">
            Chave vazou ou suspeita de invasão?
          </span>
          <a
            href="https://www.rastrokit.dev/license/rotate"
            target="_blank"
            rel="noreferrer"
            className="text-destructive inline-flex items-center gap-1 font-semibold transition-colors hover:underline"
          >
            <span>Revogar e Gerar Nova Chave</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </CardContent>
    </Card>
  )
}

function LicenseActivationForm({
  activate,
}: {
  activate: LicenseActions['activate']
}) {
  const [licenseKeyInput, setLicenseKeyInput] = useState('')

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    const licenseKey = licenseKeyInput.trim()
    if (!licenseKey) {
      toast.error('Informe uma chave de licença válida.')
      return
    }

    activate.mutate(licenseKey, { onSuccess: () => setLicenseKeyInput('') })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2 border-t pt-4">
      <Label htmlFor="license-key-input" className="text-xs font-semibold">
        Chave de Ativação
      </Label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <KeyRound className="text-muted-foreground absolute top-2.5 left-2.5 h-4 w-4" />
          <Input
            id="license-key-input"
            data-testid="license-key-input"
            type="password"
            placeholder="Cole sua chave de licença..."
            className="pl-9 font-mono text-xs"
            value={licenseKeyInput}
            onChange={(event) => setLicenseKeyInput(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <Button
          type="submit"
          size="sm"
          data-testid="license-activate-btn"
          className="gap-1.5 text-xs font-semibold"
          disabled={activate.isPending}
        >
          {activate.isPending && (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          )}
          Ativar
        </Button>
      </div>
      <div className="flex items-center justify-between pt-0.5 text-[11px]">
        <span className="text-muted-foreground">
          Cole a chave recebida após a confirmação da assinatura.
        </span>
        <a
          href="https://www.rastrokit.dev/license/recover"
          target="_blank"
          rel="noreferrer"
          className="text-primary inline-flex items-center gap-1 font-semibold transition-colors hover:underline"
        >
          <span>Recuperar Chave</span>
          <ExternalLink className="h-2.5 w-2.5" />
        </a>
      </div>
    </form>
  )
}

function SubscribeCard() {
  return (
    <div className="bg-muted/40 flex flex-col gap-2 rounded-lg border p-4 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-medium">Ainda não possui Rastro Plus?</span>
        <a
          href="https://www.rastrokit.dev/license/subscribe"
          target="_blank"
          rel="noreferrer"
          className="text-primary hover:text-primary/80 flex items-center gap-1 font-semibold transition-colors"
        >
          <span>Assinar Rastro Plus</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
      <p className="text-muted-foreground text-[11px] leading-relaxed">
        Desbloqueie addons Plus, sincronização avançada e suporte com garantia
        de ativação em até 2 dispositivos.
      </p>
      <div className="border-border/60 flex items-center justify-between border-t pt-2 text-[11px]">
        <span className="text-muted-foreground">
          Chave comprometida ou suspeita de invasão?
        </span>
        <a
          href="https://www.rastrokit.dev/license/rotate"
          target="_blank"
          rel="noreferrer"
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 font-medium transition-colors"
        >
          <span>Gerar Nova Chave</span>
          <ExternalLink className="h-2.5 w-2.5" />
        </a>
      </div>
    </div>
  )
}

function LicenseContentSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Carregando licença"
      className="space-y-3 rounded-lg border p-4"
    >
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
    </div>
  )
}

interface LicenseContentProps {
  licenseQuery: ReturnType<typeof useLicensingState>
  actions: LicenseActions
}

function LicenseContent({ licenseQuery, actions }: LicenseContentProps) {
  const license = licenseQuery.data

  if (license === undefined && licenseQuery.isError)
    return (
      <>
        <div
          role="alert"
          className="border-destructive/30 bg-destructive/5 flex flex-col gap-3 rounded-lg border p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1">
            <p className="font-medium">
              Não foi possível ler a licença salva neste computador.
            </p>
            <p className="text-muted-foreground">
              Sua assinatura não foi alterada. Detalhe:{' '}
              {licenseQuery.error.message}
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-8 shrink-0 text-xs"
            onClick={() => void licenseQuery.refetch()}
            disabled={licenseQuery.isFetching}
          >
            Tentar novamente
          </Button>
        </div>
        <LicenseActivationForm activate={actions.activate} />
      </>
    )

  if (license === undefined) return <LicenseContentSkeleton />

  const hasSavedKey = license.licenseKeyMasked !== undefined
  return (
    <>
      <LicenseNotice license={license} />
      {hasSavedKey && <SavedLicenseCard license={license} actions={actions} />}
      {!license.isPlusActive && (
        <LicenseActivationForm activate={actions.activate} />
      )}
      {!license.isPlusActive && !hasSavedKey && <SubscribeCard />}
    </>
  )
}

export function LicenseSettingsTab() {
  const licenseQuery = useLicensingState()
  const actions = useLicenseActions()
  const license = licenseQuery.data

  return (
    <div className="flex flex-col gap-6">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Crown className="text-primary h-5 w-5" />
            <h3 className="text-lg font-medium">Rastro Plus</h3>
          </div>
          {license !== undefined && (
            <Badge
              variant="outline"
              data-testid="license-status-badge"
              className={cn('text-xs', getStatusBadgeClass(license.state))}
            >
              {getLicenseStateLabel(license.state)}
            </Badge>
          )}
        </div>
        <p className="text-muted-foreground text-sm">
          Gerencie sua chave de ativação para desbloquear addons oficiais e
          sincronização avançada.
        </p>
      </div>

      <LicenseContent licenseQuery={licenseQuery} actions={actions} />
    </div>
  )
}
