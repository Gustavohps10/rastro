import type {
  AddonManifestViewModel,
  CoreConnection,
  CorePunchProviderSummary,
} from '@rastrokit/application'
import { useQuery } from '@tanstack/react-query'
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  ExternalLink,
  Fingerprint,
  Plus,
  RefreshCw,
  Scale,
  Star,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { SafeAddonLogo } from '@/components/addons-manager/addons-manager-view'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { WorkspaceSubnav } from '@/components/workspace-subnav'
import { useHostBridge } from '@/hooks'
import { cn } from '@/lib/utils'
import type { PunchDayRxDBDTO } from '@/local-db/schemas/punch-days-schema'

import {
  buildIsoTimestampForDateAndTime,
  buildMonthCalendarCells,
  computeLoggedCoverage,
  computeMonthPunchTotals,
  computeReconciliationSummary,
  formatDurationCompact,
  formatMarkTime,
  formatShortDateBr,
  formatSignedDurationCompact,
  getMonthRange,
  isNonWorkDayStatus,
  resolveEffectiveDailyBalance,
  toLocalDateKey,
} from './punch-utils'
import { usePunchDaysData } from './use-punch-days-data'

const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

const MONTH_LABELS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

const MAX_VISIBLE_DOTS = 6

type PunchSourceOption =
  | {
      readonly sourceKey: 'manual'
      readonly kind: 'manual'
      readonly label: string
    }
  | {
      readonly sourceKey: string
      readonly kind: 'provider'
      readonly label: string
      readonly logoUrl?: string
      readonly provider: CorePunchProviderSummary
      readonly connectionId: string
    }

const MANUAL_SOURCE: PunchSourceOption = {
  sourceKey: 'manual',
  kind: 'manual',
  label: 'Ponto Manual',
}

function getStoredSourceKey(workspaceId: string | undefined): string {
  if (!workspaceId) return 'manual'
  try {
    const stored = window.localStorage.getItem(
      `rastro:punch:source:${workspaceId}`,
    )
    if (stored && stored.trim().length > 0) return stored
    return 'manual'
  } catch {
    return 'manual'
  }
}

function saveStoredSourceKey(
  workspaceId: string | undefined,
  sourceKey: string,
): void {
  if (!workspaceId) return
  try {
    window.localStorage.setItem(`rastro:punch:source:${workspaceId}`, sourceKey)
  } catch {
    // Ignore storage unavailability
  }
}

function getStoredShowTimeEntries(workspaceId: string | undefined): boolean {
  if (!workspaceId) return false
  try {
    return (
      window.localStorage.getItem(
        `rastro:punch:show-time-entries:${workspaceId}`,
      ) === 'true'
    )
  } catch {
    return false
  }
}

function saveStoredShowTimeEntries(
  workspaceId: string | undefined,
  value: boolean,
): void {
  if (!workspaceId) return
  try {
    window.localStorage.setItem(
      `rastro:punch:show-time-entries:${workspaceId}`,
      value ? 'true' : 'false',
    )
  } catch {
    // Ignore storage unavailability
  }
}

function getCurrentTimeHm(): string {
  const now = new Date()
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

function createIndexList(count: number): number[] {
  const result: number[] = []
  for (let idx = 0; idx < count; idx += 1) {
    result.push(idx)
  }
  return result
}

interface PunchSourceLeadingIconProps {
  readonly option: PunchSourceOption
}

function PunchSourceLeadingIcon({ option }: PunchSourceLeadingIconProps) {
  if (option.kind === 'manual') {
    return <Fingerprint className="text-primary size-3.5 shrink-0" />
  }

  return (
    <SafeAddonLogo
      src={option.logoUrl}
      alt={option.label}
      className="size-4 shrink-0 rounded-[4px] object-contain"
      fallbackIconClassName="text-muted-foreground size-3.5 shrink-0"
    />
  )
}

export function Punch() {
  const { workspaceId } = useParams<{ workspaceId: string }>()
  const location = useLocation()
  const hostBridge = useHostBridge()

  const todayKey = toLocalDateKey(new Date())
  const nowDate = new Date()

  const [selectedSourceKey, setSelectedSourceKey] = useState<string>(() =>
    getStoredSourceKey(workspaceId),
  )
  const [showTimeEntries, setShowTimeEntries] = useState<boolean>(() =>
    getStoredShowTimeEntries(workspaceId),
  )
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey)
  const [viewYear, setViewYear] = useState<number>(nowDate.getFullYear())
  const [viewMonthIndex, setViewMonthIndex] = useState<number>(
    nowDate.getMonth(),
  )
  const [manualTimeHm, setManualTimeHm] = useState<string>(getCurrentTimeHm)
  const [isSyncing, setIsSyncing] = useState<boolean>(false)
  const [isWriting, setIsWriting] = useState<boolean>(false)

  const autoSyncedMonthsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    setSelectedSourceKey(getStoredSourceKey(workspaceId))
    setShowTimeEntries(getStoredShowTimeEntries(workspaceId))
  }, [workspaceId])

  const monthRange = useMemo(
    () => getMonthRange(viewYear, viewMonthIndex),
    [viewYear, viewMonthIndex],
  )

  const calendarCells = useMemo(
    () => buildMonthCalendarCells(viewYear, viewMonthIndex),
    [viewYear, viewMonthIndex],
  )

  const { data: providers = [] } = useQuery<
    readonly CorePunchProviderSummary[]
  >({
    queryKey: ['core-punch', 'providers'],
    queryFn: async () => {
      if (!hostBridge.core?.punchListProviders) return []
      const res = await hostBridge.core.punchListProviders()
      if (!res.isSuccess || !res.data) return []
      return res.data
    },
  })

  const { data: installedAddons = [] } = useQuery<
    readonly AddonManifestViewModel[]
  >({
    queryKey: ['plugins', 'installed'],
    queryFn: async () => {
      if (!hostBridge.addons?.listInstalled) return []
      const res = await hostBridge.addons.listInstalled()
      if (!res.isSuccess || !res.data) return []
      return res.data
    },
  })

  const { data: punchConnections = [] } = useQuery<readonly CoreConnection[]>({
    queryKey: ['core-punch', 'connections', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      if (!workspaceId || !hostBridge.core?.listConnections) return []
      const res = await hostBridge.core.listConnections({
        body: { workspaceId, capability: 'punch' },
      })
      if (!res.isSuccess || !res.data) return []
      return res.data
    },
  })

  const sourceOptions = useMemo<readonly PunchSourceOption[]>(() => {
    const providerByAddon = new Map<string, CorePunchProviderSummary>()
    for (const provider of providers) {
      providerByAddon.set(provider.addonId, provider)
    }

    const logoByAddon = new Map<string, string | undefined>()
    for (const addon of installedAddons) {
      logoByAddon.set(addon.id, addon.logo)
    }

    const options: PunchSourceOption[] = [MANUAL_SOURCE]

    for (const conn of punchConnections) {
      if (conn.status !== 'connected') continue
      const provider = providerByAddon.get(conn.addonId)
      if (provider === undefined) continue

      options.push({
        sourceKey: `provider:${provider.providerId}:${conn.connectionInstanceId}`,
        kind: 'provider',
        label: provider.name,
        logoUrl: logoByAddon.get(conn.addonId),
        provider,
        connectionId: conn.connectionInstanceId,
      })
    }

    return options
  }, [installedAddons, providers, punchConnections])

  const activeSource: PunchSourceOption = useMemo(() => {
    const matched = sourceOptions.find(
      (option) => option.sourceKey === selectedSourceKey,
    )
    if (matched !== undefined) return matched
    return MANUAL_SOURCE
  }, [selectedSourceKey, sourceOptions])

  const handleSelectSource = (nextKey: string) => {
    setSelectedSourceKey(nextKey)
    saveStoredSourceKey(workspaceId, nextKey)
  }

  const handleToggleTimeEntries = (checked: boolean) => {
    setShowTimeEntries(checked)
    saveStoredShowTimeEntries(workspaceId, checked)
  }

  const {
    days: monthDays,
    balance: monthBalance,
    loggedSecondsByDate,
    entryCountByDate,
    isLoading: isLoadingMonth,
    recordManualMark,
    deleteManualMark,
    syncRemoteMonth,
    triggerRemotePunch,
    flushPendingRemoteMarks,
  } = usePunchDaysData({
    workspaceId,
    sourceKey: activeSource.sourceKey,
    startDate: monthRange.startDate,
    endDate: monthRange.endDate,
  })

  useEffect(() => {
    if (activeSource.kind !== 'provider') return
    if (isLoadingMonth || monthDays.length > 0) return

    const syncKey = `${workspaceId ?? ''}::${activeSource.sourceKey}::${monthRange.startDate}`
    if (autoSyncedMonthsRef.current.has(syncKey)) return
    autoSyncedMonthsRef.current.add(syncKey)

    setIsSyncing(true)
    void syncRemoteMonth({
      providerId: activeSource.provider.providerId,
      connectionId: activeSource.connectionId,
    }).finally(() => {
      setIsSyncing(false)
    })
  }, [
    activeSource,
    isLoadingMonth,
    monthDays.length,
    monthRange.startDate,
    syncRemoteMonth,
    workspaceId,
  ])

  useEffect(() => {
    if (activeSource.kind !== 'provider') return
    if (activeSource.provider.capabilities.supportsOfflinePunch !== true) return

    const handleOnline = () => {
      void flushPendingRemoteMarks({
        providerId: activeSource.provider.providerId,
        connectionId: activeSource.connectionId,
      }).then(({ flushedCount }) => {
        if (flushedCount > 0) {
          toast.success(
            `${flushedCount} ${flushedCount === 1 ? 'batida offline sincronizada' : 'batidas offline sincronizadas'}!`,
          )
          void syncRemoteMonth({
            providerId: activeSource.provider.providerId,
            connectionId: activeSource.connectionId,
          })
        }
      })
    }

    window.addEventListener('online', handleOnline)
    return () => {
      window.removeEventListener('online', handleOnline)
    }
  }, [activeSource, flushPendingRemoteMarks, syncRemoteMonth])

  const daysByKey = useMemo(() => {
    const map = new Map<string, PunchDayRxDBDTO>()
    for (const day of monthDays) {
      map.set(day.date, day)
    }
    return map
  }, [monthDays])

  const activeDay: PunchDayRxDBDTO = useMemo(() => {
    const fromMonth = daysByKey.get(selectedDateKey)
    if (fromMonth !== undefined) return fromMonth

    return {
      id: `${activeSource.sourceKey}::${selectedDateKey}`,
      sourceKey: activeSource.sourceKey,
      date: selectedDateKey,
      marks: [],
      workedSeconds: 0,
      breakSeconds: 0,
      dayStatus: 'normal',
      updatedAt: '',
    }
  }, [activeSource.sourceKey, daysByKey, selectedDateKey])

  const effectiveWorkedSeconds =
    activeDay.reportedWorkedSeconds !== undefined
      ? activeDay.reportedWorkedSeconds
      : activeDay.workedSeconds

  const loggedSeconds = loggedSecondsByDate.get(selectedDateKey) ?? 0

  const reconciliation = useMemo(
    () => computeReconciliationSummary(effectiveWorkedSeconds, loggedSeconds),
    [effectiveWorkedSeconds, loggedSeconds],
  )

  const monthTotals = useMemo(
    () => computeMonthPunchTotals(monthDays),
    [monthDays],
  )

  const monthLoggedSeconds = useMemo(() => {
    let total = 0
    for (const [dateKey, seconds] of loggedSecondsByDate.entries()) {
      if (dateKey >= monthRange.startDate && dateKey <= monthRange.endDate) {
        total += seconds
      }
    }
    return total
  }, [loggedSecondsByDate, monthRange.endDate, monthRange.startDate])

  const monthLoggedCoverage = useMemo(
    () => computeLoggedCoverage(monthTotals.workedSeconds, monthLoggedSeconds),
    [monthLoggedSeconds, monthTotals.workedSeconds],
  )

  const activeDayEntryCount = entryCountByDate.get(selectedDateKey) ?? 0
  const activeDayCoverage = useMemo(
    () => computeLoggedCoverage(effectiveWorkedSeconds, loggedSeconds),
    [effectiveWorkedSeconds, loggedSeconds],
  )

  const activeDayIsNonWorkDay = isNonWorkDayStatus(activeDay.dayStatus)
  const activeDayBalanceSeconds = useMemo(
    () => resolveEffectiveDailyBalance(activeDay),
    [activeDay],
  )

  const handleManualSync = async () => {
    if (activeSource.kind !== 'provider') return

    setIsSyncing(true)
    const result = await syncRemoteMonth({
      providerId: activeSource.provider.providerId,
      connectionId: activeSource.connectionId,
    })
    setIsSyncing(false)

    if (!result.ok) {
      if (result.error === 'AUTH_SESSION_EXPIRED') {
        toast.error(
          'Sessão expirada. Reconecte o addon em Configurações → Addons.',
        )
        return
      }

      toast.error(result.error)
      return
    }

    toast.success(
      `Espelho sincronizado (${result.count} ${result.count === 1 ? 'dia' : 'dias'}).`,
    )
  }

  const handleQuickPunchNow = async () => {
    if (isManualMode) {
      const now = new Date()
      const currentDateKey = toLocalDateKey(now)

      setSelectedDateKey(currentDateKey)
      setIsWriting(true)
      const ok = await recordManualMark({
        date: currentDateKey,
        kind: 'unclassified',
        timestamp: now.toISOString(),
      })
      setIsWriting(false)

      if (ok) {
        toast.success('Batida registrada.')
      }
      return
    }

    if (activeSource.kind !== 'provider') return

    setIsWriting(true)
    const result = await triggerRemotePunch({
      providerId: activeSource.provider.providerId,
      connectionId: activeSource.connectionId,
      supportsOfflinePunch:
        activeSource.provider.capabilities.supportsOfflinePunch === true,
    })

    if (!result.ok) {
      setIsWriting(false)
      toast.error(result.error)
      return
    }

    setSelectedDateKey(result.date)

    if (result.queuedOffline) {
      setIsWriting(false)
      toast.info(
        `Sem conexão — batida salva offline (${formatMarkTime(result.timestamp)}) e será sincronizada ao voltar online.`,
      )
      return
    }

    toast.success('Ponto registrado com sucesso!')

    await syncRemoteMonth({
      providerId: activeSource.provider.providerId,
      connectionId: activeSource.connectionId,
    })

    setIsWriting(false)
  }

  const handleAddManualMark = async () => {
    const iso = buildIsoTimestampForDateAndTime(selectedDateKey, manualTimeHm)

    if (iso === null) {
      toast.error('Informe um horário válido no formato HH:mm.')
      return
    }

    setIsWriting(true)
    const ok = await recordManualMark({
      date: selectedDateKey,
      kind: 'unclassified',
      timestamp: iso,
    })
    setIsWriting(false)

    if (ok) {
      toast.success('Batida registrada.')
    }
  }

  const handleDeleteManualMark = async (markId: string) => {
    setIsWriting(true)
    const ok = await deleteManualMark(selectedDateKey, markId)
    setIsWriting(false)

    if (ok) {
      toast.success('Batida removida.')
    }
  }

  const handlePrevMonth = () => {
    if (viewMonthIndex === 0) {
      setViewYear((y) => y - 1)
      setViewMonthIndex(11)
      return
    }

    setViewMonthIndex((m) => m - 1)
  }

  const handleNextMonth = () => {
    if (viewMonthIndex === 11) {
      setViewYear((y) => y + 1)
      setViewMonthIndex(0)
      return
    }

    setViewMonthIndex((m) => m + 1)
  }

  const handleJumpToday = () => {
    const now = new Date()
    setViewYear(now.getFullYear())
    setViewMonthIndex(now.getMonth())
    setSelectedDateKey(toLocalDateKey(now))
  }

  const isManualMode = activeSource.kind === 'manual'
  const canRemoteOneClickPunch =
    activeSource.kind === 'provider' &&
    activeSource.provider.capabilities.remotePunchMode === 'one_click'
  const portalUrl =
    activeSource.kind === 'provider'
      ? activeSource.provider.capabilities.portalUrl
      : undefined
  const activeDayIsOdd =
    activeDay.marks.length > 0 && activeDay.marks.length % 2 === 1

  return (
    <div className="flex h-full min-w-0 flex-col">
      <WorkspaceSubnav
        label="Guias do ponto"
        tabs={[
          {
            to: {
              pathname: `/workspaces/${workspaceId}/punch`,
              search: location.search,
            },
            label: 'Espelho de Ponto',
            icon: Fingerprint,
            end: true,
          },
        ]}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-3.5 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Select
              value={activeSource.sourceKey}
              onValueChange={handleSelectSource}
            >
              <SelectTrigger className="h-8 min-w-[180px] gap-2 ps-2 pe-2.5 text-xs font-medium">
                <div className="flex min-w-0 items-center gap-2">
                  <PunchSourceLeadingIcon option={activeSource} />
                  <span className="truncate">{activeSource.label}</span>
                </div>
                <span className="sr-only">
                  <SelectValue />
                </span>
              </SelectTrigger>
              <SelectContent className="overscroll-contain">
                {sourceOptions.map((option) => (
                  <SelectItem
                    key={option.sourceKey}
                    value={option.sourceKey}
                    className="text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <PunchSourceLeadingIcon option={option} />
                      <span>{option.label}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {monthBalance !== null &&
              (monthBalance.currentBalanceSeconds !== undefined ||
                (monthBalance.summaryItems !== undefined &&
                  monthBalance.summaryItems.length > 0)) && (
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="border-border/80 bg-card/60 hover:bg-muted/60 flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 transition-colors"
                    >
                      <Scale className="text-muted-foreground size-3.5" />
                      <span className="text-muted-foreground">Banco:</span>
                      <strong className="text-foreground flex items-center gap-1.5 font-mono tabular-nums">
                        {monthBalance.currentBalanceSeconds !== undefined &&
                          Math.abs(monthBalance.currentBalanceSeconds) >=
                            60 && (
                            <span
                              className={cn(
                                'size-1.5 shrink-0 rounded-full',
                                monthBalance.currentBalanceSeconds > 0 &&
                                  'bg-emerald-500/80',
                                monthBalance.currentBalanceSeconds < 0 &&
                                  'bg-rose-500/80',
                              )}
                            />
                          )}
                        {monthBalance.currentBalanceSeconds !== undefined
                          ? formatSignedDurationCompact(
                              monthBalance.currentBalanceSeconds,
                            )
                          : 'Resumo'}
                      </strong>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    className="flex w-80 flex-col gap-3 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2 border-b pb-2">
                      <span className="text-xs font-semibold">
                        Banco de horas e ciclo
                      </span>
                      {monthBalance.periodStart !== undefined &&
                        monthBalance.periodEnd !== undefined && (
                          <Badge
                            variant="outline"
                            className="font-mono text-[10px] tabular-nums"
                          >
                            {formatShortDateBr(monthBalance.periodStart)} –{' '}
                            {formatShortDateBr(monthBalance.periodEnd)}
                          </Badge>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {monthBalance.currentBalanceSeconds !== undefined && (
                        <div className="bg-muted/25 flex flex-col gap-0.5 rounded-md border px-2.5 py-2">
                          <span className="text-muted-foreground text-[11px]">
                            Saldo acumulado
                          </span>
                          <strong className="text-foreground flex items-center gap-1.5 font-mono text-sm tabular-nums">
                            {Math.abs(monthBalance.currentBalanceSeconds) >=
                              60 && (
                              <span
                                className={cn(
                                  'size-1.5 shrink-0 rounded-full',
                                  monthBalance.currentBalanceSeconds > 0 &&
                                    'bg-emerald-500/80',
                                  monthBalance.currentBalanceSeconds < 0 &&
                                    'bg-rose-500/80',
                                )}
                              />
                            )}
                            {formatSignedDurationCompact(
                              monthBalance.currentBalanceSeconds,
                            )}
                          </strong>
                        </div>
                      )}

                      {monthBalance.periodBalanceSeconds !== undefined && (
                        <div className="bg-muted/25 flex flex-col gap-0.5 rounded-md border px-2.5 py-2">
                          <span className="text-muted-foreground text-[11px]">
                            Saldo do ciclo
                          </span>
                          <strong className="text-foreground flex items-center gap-1.5 font-mono text-sm tabular-nums">
                            {Math.abs(monthBalance.periodBalanceSeconds) >=
                              60 && (
                              <span
                                className={cn(
                                  'size-1.5 shrink-0 rounded-full',
                                  monthBalance.periodBalanceSeconds > 0 &&
                                    'bg-emerald-500/80',
                                  monthBalance.periodBalanceSeconds < 0 &&
                                    'bg-rose-500/80',
                                )}
                              />
                            )}
                            {formatSignedDurationCompact(
                              monthBalance.periodBalanceSeconds,
                            )}
                          </strong>
                        </div>
                      )}
                    </div>

                    {monthBalance.summaryItems !== undefined &&
                      monthBalance.summaryItems.length > 0 && (
                        <div className="flex max-h-56 flex-col gap-1 overflow-y-auto overscroll-contain pe-1">
                          <span className="text-muted-foreground mb-0.5 text-[10px] font-medium tracking-wider uppercase">
                            Totais do período
                          </span>
                          {monthBalance.summaryItems.map((item) => (
                            <div
                              key={`${item.label}-${item.value}`}
                              className="flex items-center justify-between gap-2 py-0.5 text-xs"
                            >
                              <span className="text-muted-foreground truncate">
                                {item.label}
                              </span>
                              <span className="shrink-0 font-mono font-medium tabular-nums">
                                {item.value}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                  </PopoverContent>
                </Popover>
              )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="punch-show-time-entries"
              className="border-border/80 bg-card/60 hover:bg-muted/60 flex h-8 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-xs transition-colors select-none"
            >
              <Switch
                id="punch-show-time-entries"
                checked={showTimeEntries}
                onCheckedChange={handleToggleTimeEntries}
              />
              <span className="text-foreground font-medium">
                Entradas de tempo
              </span>
            </label>

            {activeSource.kind === 'provider' && (
              <Button
                variant="outline"
                size="icon"
                className="size-8 rounded-md"
                onClick={handleManualSync}
                disabled={isSyncing}
                title="Sincronizar espelho"
                aria-label="Sincronizar espelho"
              >
                <RefreshCw
                  className={cn('size-3.5', isSyncing && 'animate-spin')}
                />
              </Button>
            )}

            {portalUrl !== undefined && (
              <Button
                variant="outline"
                size="icon"
                className="size-8 rounded-md"
                title="Abrir portal"
                aria-label="Abrir portal"
                asChild
              >
                <a href={portalUrl} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-3.5" />
                </a>
              </Button>
            )}

            {(isManualMode || canRemoteOneClickPunch) && (
              <Button
                size="sm"
                className="h-8 ps-2.5 pe-3"
                onClick={handleQuickPunchNow}
                disabled={isWriting || isSyncing}
              >
                <Fingerprint className="me-1.5 size-3.5" />
                Bater Ponto
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="bg-card flex min-w-0 flex-col gap-3 rounded-lg border p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">
                  {MONTH_LABELS[viewMonthIndex]} {viewYear}
                </span>
                {(isLoadingMonth || isSyncing) && (
                  <RefreshCw className="text-muted-foreground size-3.5 animate-spin" />
                )}
              </div>

              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="icon"
                  className="size-7 rounded-md"
                  onClick={handlePrevMonth}
                  aria-label="Mês anterior"
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 rounded-md px-2.5 text-xs"
                  onClick={handleJumpToday}
                >
                  Hoje
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="size-7 rounded-md"
                  onClick={handleNextMonth}
                  aria-label="Próximo mês"
                >
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center">
              {WEEKDAY_LABELS.map((label) => (
                <div
                  key={label}
                  className="text-muted-foreground py-1 text-[11px] font-medium"
                >
                  {label}
                </div>
              ))}

              {calendarCells.map((cell) => {
                const dayData = daysByKey.get(cell.dateKey)
                const markCount =
                  dayData !== undefined ? dayData.marks.length : 0
                const isSelected = cell.dateKey === selectedDateKey
                const isToday = cell.dateKey === todayKey
                const isOdd = markCount > 0 && markCount % 2 === 1
                const isStarDay =
                  dayData?.dayStatus === 'holiday' ||
                  dayData?.dayStatus === 'leave'

                const visibleDotCount = Math.min(markCount, MAX_VISIBLE_DOTS)
                const hasOverflowDots = markCount > MAX_VISIBLE_DOTS

                const dayWorked =
                  dayData !== undefined
                    ? (dayData.reportedWorkedSeconds ?? dayData.workedSeconds)
                    : 0
                const dayLogged = loggedSecondsByDate.get(cell.dateKey) ?? 0
                const dayCoverage = showTimeEntries
                  ? computeLoggedCoverage(dayWorked, dayLogged)
                  : null
                const tooltipParts: string[] = []
                if (dayData?.dayLabel !== undefined) {
                  tooltipParts.push(dayData.dayLabel)
                }
                if (markCount > 0 || dayLogged > 0) {
                  tooltipParts.push(
                    `${markCount} ${markCount === 1 ? 'batida' : 'batidas'} · Expediente ${formatDurationCompact(dayWorked)} · Apontado ${formatDurationCompact(dayLogged)}`,
                  )
                }
                const tooltipText =
                  tooltipParts.length > 0 ? tooltipParts.join(' · ') : undefined

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    title={tooltipText}
                    onClick={() => setSelectedDateKey(cell.dateKey)}
                    className={cn(
                      'hover:bg-muted/50 relative flex min-h-[96px] flex-col justify-between rounded-md border p-2.5 text-start text-xs transition-colors',
                      !cell.inCurrentMonth && 'opacity-35',
                      isSelected && 'border-primary bg-primary/10',
                      !isSelected && 'border-border/40 bg-muted/10',
                      isToday && !isSelected && 'border-border/80 bg-muted/35',
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span
                        className={cn(
                          'font-mono text-sm tabular-nums',
                          isToday && 'text-primary font-semibold',
                        )}
                      >
                        {cell.dayNumber}
                      </span>

                      {isStarDay && (
                        <Star className="size-3.5 shrink-0 fill-amber-400/25 text-amber-400" />
                      )}

                      {!isStarDay && dayWorked > 0 && (
                        <span className="text-muted-foreground font-mono text-xs leading-none font-medium tabular-nums">
                          {formatDurationCompact(dayWorked)}
                        </span>
                      )}
                    </div>

                    <div className="flex w-full flex-col gap-1.5">
                      {dayCoverage !== null && (
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-1 text-[11px] leading-none">
                            <span className="text-muted-foreground truncate font-mono tabular-nums">
                              {formatDurationCompact(dayLogged)}
                            </span>
                            <span className="text-foreground shrink-0 font-mono font-medium tabular-nums">
                              {dayCoverage.percentage}%
                            </span>
                          </div>
                          <div className="bg-muted/60 h-1 w-full overflow-hidden rounded-sm">
                            <div
                              className={cn(
                                'h-full rounded-sm transition-all',
                                dayCoverage.status === 'complete' &&
                                  'bg-emerald-500/80',
                                dayCoverage.status === 'partial' &&
                                  'bg-amber-500/80',
                                dayCoverage.status === 'over' && 'bg-primary',
                                dayCoverage.status === 'empty' &&
                                  'bg-muted-foreground/30',
                              )}
                              style={{
                                width: `${dayCoverage.clampedBarPercent}%`,
                              }}
                            />
                          </div>
                        </div>
                      )}

                      <div className="flex min-h-[14px] w-full items-center justify-between gap-1">
                        {markCount > 0 && (
                          <div className="flex items-center gap-1">
                            {createIndexList(visibleDotCount).map((dotIdx) => {
                              const isLastOpenDot =
                                isOdd &&
                                isToday &&
                                dotIdx === visibleDotCount - 1

                              return (
                                <span
                                  key={dotIdx}
                                  className={cn(
                                    'size-1.5 rounded-full transition-colors',
                                    isOdd ? 'bg-rose-500' : 'bg-emerald-500',
                                    isLastOpenDot && 'animate-pulse',
                                  )}
                                />
                              )
                            })}
                            {hasOverflowDots && (
                              <span
                                className={cn(
                                  'font-mono text-[10px] leading-none font-semibold',
                                  isOdd ? 'text-rose-500' : 'text-emerald-500',
                                )}
                              >
                                +
                              </span>
                            )}
                          </div>
                        )}

                        {markCount === 0 &&
                          isStarDay &&
                          dayData?.dayLabel !== undefined && (
                            <span className="text-muted-foreground truncate text-xs leading-tight">
                              {dayData.dayLabel}
                            </span>
                          )}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-3 border-t pt-2.5 text-[11px]">
              <div className="flex flex-wrap items-center gap-3">
                {monthTotals.workedSeconds > 0 && (
                  <span className="font-mono tabular-nums">
                    Mês:{' '}
                    <strong className="text-foreground font-medium">
                      {formatDurationCompact(monthTotals.workedSeconds)}
                    </strong>
                    {monthTotals.workedDaysCount > 0 && (
                      <span className="text-muted-foreground">
                        {' '}
                        · {monthTotals.workedDaysCount}{' '}
                        {monthTotals.workedDaysCount === 1 ? 'dia' : 'dias'}
                      </span>
                    )}
                  </span>
                )}

                {showTimeEntries && monthLoggedCoverage !== null && (
                  <span className="font-mono tabular-nums">
                    Apontado:{' '}
                    <strong className="text-foreground font-medium">
                      {formatDurationCompact(monthLoggedSeconds)}
                    </strong>{' '}
                    ({monthLoggedCoverage.percentage}%)
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Batidas pares
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-rose-500" />
                  Batida ímpar (em aberto)
                </span>
                <span className="flex items-center gap-1.5">
                  <Star className="size-3 fill-amber-400/25 text-amber-400" />
                  Feriado / Abono
                </span>
              </div>
            </div>
          </div>

          <div className="bg-card flex min-w-0 flex-col gap-4 rounded-lg border p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Clock className="text-muted-foreground size-4 shrink-0" />
                <h2 className="truncate text-sm font-medium">
                  Batidas de {selectedDateKey}
                </h2>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {(activeDay.dayStatus === 'holiday' ||
                  activeDay.dayStatus === 'leave') && (
                  <Badge
                    variant="outline"
                    className="gap-1 border-amber-400/35 bg-amber-400/10 text-amber-400"
                  >
                    <Star className="size-3 fill-amber-400/25" />
                    {activeDay.dayLabel ??
                      (activeDay.dayStatus === 'holiday' ? 'Feriado' : 'Abono')}
                  </Badge>
                )}

                {activeDayIsOdd && (
                  <Badge
                    variant="outline"
                    className="border-rose-500/35 bg-rose-500/10 text-rose-500"
                  >
                    {selectedDateKey === todayKey ? 'Em aberto' : 'Incompleto'}
                  </Badge>
                )}
              </div>
            </div>

            {(effectiveWorkedSeconds > 0 ||
              activeDay.breakSeconds > 0 ||
              (!activeDayIsNonWorkDay &&
                activeDay.expectedWorkSeconds !== undefined &&
                activeDay.expectedWorkSeconds > 0) ||
              activeDayBalanceSeconds !== undefined) && (
              <div className="grid grid-cols-2 gap-2">
                <div className="border-border/60 bg-muted/20 flex flex-col gap-0.5 rounded-md border px-3 py-2">
                  <span className="text-muted-foreground text-[11px]">
                    Trabalhado
                  </span>
                  <strong className="text-foreground font-mono text-sm font-semibold tabular-nums">
                    {formatDurationCompact(effectiveWorkedSeconds)}
                  </strong>
                </div>

                {!activeDayIsNonWorkDay &&
                  activeDay.expectedWorkSeconds !== undefined &&
                  activeDay.expectedWorkSeconds > 0 && (
                    <div className="border-border/60 bg-muted/20 flex flex-col gap-0.5 rounded-md border px-3 py-2">
                      <span className="text-muted-foreground text-[11px]">
                        Previsto
                      </span>
                      <strong className="text-foreground font-mono text-sm font-semibold tabular-nums">
                        {formatDurationCompact(activeDay.expectedWorkSeconds)}
                      </strong>
                    </div>
                  )}

                {activeDay.breakSeconds > 0 && (
                  <div className="border-border/60 bg-muted/20 flex flex-col gap-0.5 rounded-md border px-3 py-2">
                    <span className="text-muted-foreground flex items-center gap-1 text-[11px]">
                      <Coffee className="size-3" />
                      Intervalo
                    </span>
                    <strong className="text-foreground font-mono text-sm font-semibold tabular-nums">
                      {formatDurationCompact(activeDay.breakSeconds)}
                    </strong>
                  </div>
                )}

                {activeDayBalanceSeconds !== undefined && (
                  <div className="border-border/60 bg-muted/20 flex flex-col gap-0.5 rounded-md border px-3 py-2">
                    <span className="text-muted-foreground text-[11px]">
                      Saldo
                    </span>
                    <strong className="text-foreground flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums">
                      {Math.abs(activeDayBalanceSeconds) >= 60 && (
                        <span
                          className={cn(
                            'size-1.5 shrink-0 rounded-full',
                            activeDayBalanceSeconds > 0 && 'bg-emerald-500/80',
                            activeDayBalanceSeconds < 0 && 'bg-rose-500/80',
                          )}
                        />
                      )}
                      {formatSignedDurationCompact(activeDayBalanceSeconds)}
                    </strong>
                  </div>
                )}
              </div>
            )}

            {showTimeEntries && activeDayCoverage !== null && (
              <div className="border-border/60 bg-muted/20 flex flex-col gap-2 rounded-md border px-3 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    Entrada de Tempo do dia
                    {activeDayEntryCount > 0 && (
                      <span className="ms-1">
                        ({activeDayEntryCount}{' '}
                        {activeDayEntryCount === 1 ? 'entrada' : 'entradas'})
                      </span>
                    )}
                  </span>
                  <strong className="text-foreground font-mono tabular-nums">
                    {activeDayCoverage.percentage}%
                  </strong>
                </div>

                <div className="bg-muted/60 h-1.5 w-full overflow-hidden rounded-sm">
                  <div
                    className={cn(
                      'h-full rounded-sm transition-all',
                      activeDayCoverage.status === 'complete' &&
                        'bg-emerald-500/80',
                      activeDayCoverage.status === 'partial' &&
                        'bg-amber-500/80',
                      activeDayCoverage.status === 'over' && 'bg-primary',
                      activeDayCoverage.status === 'empty' &&
                        'bg-muted-foreground/30',
                    )}
                    style={{ width: `${activeDayCoverage.clampedBarPercent}%` }}
                  />
                </div>

                <div className="text-muted-foreground flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                  <span>
                    {formatDurationCompact(loggedSeconds)} /{' '}
                    {formatDurationCompact(effectiveWorkedSeconds)}
                  </span>
                  <span>{reconciliation.label}</span>
                </div>
              </div>
            )}

            {activeDay.marks.length === 0 &&
              (activeDay.predictedMarks === undefined ||
                activeDay.predictedMarks.length === 0) && (
                <div className="text-muted-foreground flex flex-1 flex-col items-center justify-center rounded-md border border-dashed py-8 text-center text-xs">
                  {activeDay.dayLabel !== undefined
                    ? activeDay.dayLabel
                    : 'Nenhuma batida registrada neste dia.'}
                </div>
              )}

            {(activeDay.marks.length > 0 ||
              (activeDay.predictedMarks !== undefined &&
                activeDay.predictedMarks.length > 0)) && (
              <div className="flex flex-col gap-2">
                {activeDay.marks.map((mark, index) => (
                  <div
                    key={mark.id}
                    className="bg-muted/30 flex items-center justify-between rounded-md border px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={cn(
                          'size-1.5 shrink-0 rounded-full',
                          activeDayIsOdd ? 'bg-rose-500' : 'bg-emerald-500',
                        )}
                      />
                      <span className="font-mono text-sm font-semibold tabular-nums">
                        {formatMarkTime(mark.timestamp)}
                      </span>
                      <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                        #{index + 1}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {mark.syncStatus === 'pending' && (
                        <Badge
                          variant="outline"
                          className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-500"
                        >
                          Pendente
                        </Badge>
                      )}

                      <Badge variant="secondary" className="text-[10px]">
                        {mark.source === 'manual'
                          ? 'Manual'
                          : (mark.providerId ?? 'Provedor')}
                      </Badge>

                      {mark.source === 'manual' && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-destructive size-6"
                          onClick={() => handleDeleteManualMark(mark.id)}
                          disabled={isWriting}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}

                {activeDay.predictedMarks?.map((predictedTs) => (
                  <div
                    key={`predicted-${predictedTs}`}
                    className="bg-muted/15 flex items-center justify-between rounded-md border border-dashed px-3 py-2 opacity-70"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="border-muted-foreground/60 size-1.5 shrink-0 rounded-full border" />
                      <span className="text-muted-foreground font-mono text-sm font-medium tabular-nums">
                        {formatMarkTime(predictedTs)}
                      </span>
                    </div>

                    <Badge variant="outline" className="text-[10px]">
                      Previsão
                    </Badge>
                  </div>
                ))}
              </div>
            )}

            {isManualMode && (
              <form
                className="mt-auto flex flex-col gap-2 border-t pt-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  void handleAddManualMark()
                }}
              >
                <span className="text-muted-foreground text-xs font-medium">
                  Adicionar batida manual
                </span>
                <div className="flex items-center gap-2">
                  <Input
                    type="time"
                    value={manualTimeHm}
                    onChange={(event) => setManualTimeHm(event.target.value)}
                    className="h-8 flex-1 font-mono text-xs tabular-nums"
                  />

                  <Button
                    type="submit"
                    size="sm"
                    variant="secondary"
                    className="h-8 gap-1.5 ps-2.5 pe-3 text-xs"
                    disabled={isWriting}
                  >
                    <Plus className="size-3.5" />
                    Adicionar
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
