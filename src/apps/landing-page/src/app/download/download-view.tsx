'use client'

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from '@rastrokit/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@rastrokit/ui/popover'
import { cn } from '@rastrokit/ui/utils'
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronsUpDown,
  Clock,
  Copy,
  Download,
  FileText,
  FolderArchive,
  GitCommit,
  GitPullRequest,
  HardDrive,
  Server,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react'
import Image from 'next/image'
import { useFormatter, useTranslations } from 'next-intl'
import * as React from 'react'
import { FaApple, FaLinux, FaWindows } from 'react-icons/fa'

import { Link } from '@/i18n/navigation'

import type { DesktopReleaseInfo } from '../../lib/github-release'
import { Footer } from '../components/footer'

interface DownloadViewProps {
  navbar: React.ReactNode
  releases: DesktopReleaseInfo[]
  defaultVersion?: string
}

export function DownloadView({
  navbar,
  releases,
  defaultVersion,
}: DownloadViewProps) {
  const t = useTranslations('download')
  const format = useFormatter()
  const versionListId = React.useId()
  const [selectedVersion, setSelectedVersion] = React.useState<string>(() => {
    if (defaultVersion && releases.some((r) => r.version === defaultVersion)) {
      return defaultVersion
    }
    const latest = releases.find((r) => r.isLatest)
    if (latest) return latest.version
    return ''
  })

  const release = React.useMemo(() => {
    const selected = releases.find((r) => r.version === selectedVersion)
    if (selected) return selected
    return null
  }, [releases, selectedVersion])

  const betaReleases = React.useMemo(
    () => releases.filter((r) => r.isBeta),
    [releases],
  )
  const stableReleases = React.useMemo(
    () => releases.filter((r) => !r.isBeta),
    [releases],
  )

  const [copiedId, setCopiedId] = React.useState<string | null>(null)
  const [open, setOpen] = React.useState(false)
  const [confirmInstallerOpen, setConfirmInstallerOpen] = React.useState(false)
  const [confirmPortableOpen, setConfirmPortableOpen] = React.useState(false)

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text)
    setCopiedId(id)
  }

  const installerSha = release?.installer?.sha256
  const portableSha = release?.portable?.sha256

  return (
    <div className="bg-background text-foreground selection:bg-foreground selection:text-background flex min-h-screen flex-col antialiased">
      {navbar}

      <main className="relative flex-1 pt-28 pb-24">
        {/* Subtle Linear-style top spotlight */}
        <div
          aria-hidden="true"
          className="from-foreground/[0.04] pointer-events-none absolute inset-x-0 top-0 h-[360px] bg-radial-[ellipse_60%_50%_at_50%_0%] via-transparent to-transparent"
        />

        {/* Header Hero Area */}
        <div className="relative z-10 container mx-auto max-w-6xl px-6 lg:px-8">
          <div className="max-w-2xl">
            <div className="border-border/80 bg-muted/50 text-muted-foreground mb-5 inline-flex items-center gap-2 rounded-lg border px-3 py-1 font-mono text-xs font-medium">
              <Sparkles
                className={`size-3 ${release?.isBeta ? 'text-amber-500' : 'text-emerald-500'}`}
              />
              <span>
                {release?.version
                  ? `${release.isBeta ? t('betaRelease') : t('latestRelease')} · ${release.version}`
                  : t('latestDesktopRelease')}
              </span>
            </div>

            <h1 className="text-foreground text-3xl leading-[1.15] font-semibold tracking-[-0.02em] sm:text-4xl lg:text-5xl">
              {t('download')}
            </h1>
            <p className="text-muted-foreground mt-4 text-sm leading-relaxed sm:text-base">
              {t('downloadTheOfficialDesktopApplicationOr')}
            </p>
          </div>
        </div>

        <div className="relative z-10 container mx-auto mt-12 max-w-6xl px-6 lg:px-8">
          {/* 1. Latest Build Banner (Clean Linear 1px surface) */}
          <div className="border-border/80 bg-card relative mb-8 overflow-hidden rounded-xl border p-6 sm:p-7">
            <div className="flex flex-col gap-5">
              {/* Top: App Icon + Build Title + Release Date */}
              <div className="flex items-start gap-4 sm:items-center sm:gap-5">
                <div className="border-border/80 bg-muted/60 flex size-14 shrink-0 items-center justify-center rounded-lg border shadow-inner">
                  <Image
                    src="/logo-icon.svg"
                    alt="Rastro Icon"
                    width={32}
                    height={38}
                    className="h-8 w-auto object-contain"
                  />
                </div>

                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-foreground text-lg font-semibold sm:text-xl">
                      {t('build')}
                    </h3>

                    {releases.length > 0 ? (
                      <Popover open={open} onOpenChange={setOpen} modal={false}>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            role="combobox"
                            aria-controls={versionListId}
                            aria-expanded={open}
                            className="border-border/80 bg-muted/40 hover:bg-muted/70 focus-visible:ring-ring flex h-7.5 w-auto min-w-[150px] cursor-pointer items-center justify-between gap-2.5 rounded-md border px-2.5 py-1 font-mono text-xs font-medium shadow-xs transition-colors outline-none focus-visible:ring-2"
                          >
                            <div className="flex items-center gap-2">
                              <span>
                                {release?.version ?? t('selectVersion')}
                              </span>
                              {release?.isBeta && (
                                <span className="py-0.2 rounded border border-amber-500/30 bg-amber-500/15 px-1.5 text-[9px] font-semibold text-amber-400">
                                  Beta
                                </span>
                              )}
                              {release?.isLatest && (
                                <span className="py-0.2 rounded border border-emerald-500/30 bg-emerald-500/15 px-1.5 text-[9px] font-semibold text-emerald-400">
                                  {t('latest')}
                                </span>
                              )}
                            </div>
                            <ChevronsUpDown className="size-3.5 shrink-0 opacity-50" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent
                          align="start"
                          className="w-[210px] p-0 font-mono"
                        >
                          <Command>
                            <CommandList id={versionListId}>
                              <CommandEmpty>{t('noVersionFound')}</CommandEmpty>
                              {betaReleases.length > 0 && (
                                <CommandGroup heading={t('betaGroup')}>
                                  {betaReleases.map((r) => (
                                    <CommandItem
                                      key={r.version}
                                      value={r.version}
                                      onSelect={() => {
                                        setSelectedVersion(r.version)
                                        setOpen(false)
                                      }}
                                      className="flex cursor-pointer items-center justify-between text-xs"
                                    >
                                      <div className="flex items-center gap-2">
                                        <Check
                                          className={cn(
                                            'size-3.5',
                                            selectedVersion === r.version
                                              ? 'opacity-100'
                                              : 'opacity-0',
                                          )}
                                        />
                                        <span>{r.version}</span>
                                      </div>
                                      <span className="py-0.2 rounded border border-amber-500/30 bg-amber-500/15 px-1.5 text-[9px] font-semibold text-amber-400">
                                        Beta
                                      </span>
                                    </CommandItem>
                                  ))}
                                </CommandGroup>
                              )}

                              {stableReleases.length > 0 && (
                                <CommandGroup heading={t('stableGroup')}>
                                  {stableReleases.map((r) => (
                                    <CommandItem
                                      key={r.version}
                                      value={r.version}
                                      onSelect={() => {
                                        setSelectedVersion(r.version)
                                        setOpen(false)
                                      }}
                                      className="flex cursor-pointer items-center justify-between text-xs"
                                    >
                                      <div className="flex items-center gap-2">
                                        <Check
                                          className={cn(
                                            'size-3.5',
                                            selectedVersion === r.version
                                              ? 'opacity-100'
                                              : 'opacity-0',
                                          )}
                                        />
                                        <span>{r.version}</span>
                                      </div>
                                      {r.isLatest && (
                                        <span className="py-0.2 rounded border border-emerald-500/30 bg-emerald-500/15 px-1.5 text-[9px] font-semibold text-emerald-400">
                                          {t('latest')}
                                        </span>
                                      )}
                                    </CommandItem>
                                  ))}
                                </CommandGroup>
                              )}
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                    ) : (
                      <span className="text-foreground text-lg font-semibold sm:text-xl">
                        {release?.version ?? ''}
                      </span>
                    )}
                  </div>
                  {release?.formattedDate && (
                    <p className="text-muted-foreground mt-1 text-xs">
                      {t('releasedOn', {
                        date: format.dateTime(new Date(release.publishedAt), {
                          dateStyle: 'long',
                          timeZone: 'UTC',
                        }),
                      })}
                    </p>
                  )}
                </div>
              </div>

              {/* Bottom Row: Todo o resto na extrema esquerda do Release Notes */}
              <div className="border-border/60 flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
                {/* Extrema esquerda: Pull Request, Commit, Submitted by */}
                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Pull Request Pill */}
                  {release?.pr?.number && (
                    <a
                      href={
                        release.pr.url ||
                        `https://github.com/Gustavohps10/rastro/pull/${release.pr.number}`
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="border-border/80 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs shadow-xs transition-colors"
                    >
                      <GitPullRequest className="size-3.5" />
                      <span>{t('pullRequest')}</span>
                      <span className="border-border/70 bg-background/80 text-foreground rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                        #{release.pr.number}
                      </span>
                    </a>
                  )}

                  {/* Commit Pill */}
                  {release?.commit && (
                    <a
                      href={release.commit.url}
                      target="_blank"
                      rel="noreferrer"
                      className="border-border/80 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs shadow-xs transition-colors"
                    >
                      <GitCommit className="size-3.5" />
                      <span>{t('commit')}</span>
                      <span className="border-border/80 bg-background/90 text-foreground rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold shadow-2xs">
                        {release.commit.shortSha}
                      </span>
                    </a>
                  )}

                  {/* Submitted by Pill */}
                  {release?.commit?.author && (
                    <a
                      href={release.commit.author.profileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="border-border/80 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs shadow-xs transition-colors"
                      title={t('commitAuthor', {
                        name: release.commit.author.name,
                      })}
                    >
                      <Image
                        src={release.commit.author.avatarUrl}
                        alt={release.commit.author.login}
                        width={18}
                        height={18}
                        className="ring-border/50 size-4.5 rounded-lg object-cover ring-1"
                        unoptimized
                      />
                      <span>
                        {t('submittedBy')}{' '}
                        <strong className="text-foreground font-semibold">
                          @{release.commit.author.login}
                        </strong>
                      </span>
                    </a>
                  )}
                </div>

                {/* Extrema direita: Release Notes */}
                {release?.releaseUrl && (
                  <div className="shrink-0">
                    <a
                      href={release.releaseUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="border-border/80 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs shadow-xs transition-colors"
                    >
                      <FileText className="size-3.5" />
                      <span>{t('releaseNotes')}</span>
                      <ArrowUpRight className="size-3 opacity-60" />
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 2. Platform OS Matrix (Unified Linear 1px-hairline grid) */}
          <div className="border-border/80 bg-card/60 overflow-hidden rounded-xl border">
            <div className="divide-border/70 grid grid-cols-1 divide-y md:grid-cols-3 md:divide-x md:divide-y-0">
              {/* WINDOWS CARD (ACTIVE) */}
              <div className="bg-card relative flex flex-col justify-between p-6">
                <div>
                  {/* Header: OS Icon + Title + Badge */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <FaWindows className="text-foreground size-5" />
                      <h3 className="text-foreground text-base font-semibold tracking-tight">
                        {t('windows')}
                      </h3>
                    </div>
                    <span className="border-border/80 bg-muted/60 text-foreground inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium">
                      {t('64Bit')}
                    </span>
                  </div>

                  <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
                    {t('forAWideRangeOfHardware')}
                  </p>

                  {/* SHA-256 Section */}
                  {(installerSha || portableSha) && (
                    <div className="mt-5">
                      <h4 className="text-muted-foreground font-mono text-[10px] font-semibold tracking-wider uppercase">
                        {t('sha256')}
                      </h4>

                      <div className="mt-2 space-y-2">
                        {/* Row 1: x64 Setup */}
                        {installerSha && (
                          <div className="flex items-center gap-2">
                            <span className="border-border/80 bg-muted/60 text-foreground shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-medium">
                              x64
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                copyToClipboard(installerSha, 'win-setup')
                              }
                              className="border-border/70 bg-muted/30 hover:bg-muted/60 hover:border-border text-muted-foreground hover:text-foreground group flex min-w-0 flex-1 cursor-pointer items-center justify-between rounded-md border px-2.5 py-1 text-left font-mono text-[10px] transition-colors"
                              title={t('clickToCopySha256')}
                            >
                              <span className="truncate">{installerSha}</span>
                              {copiedId === 'win-setup' ? (
                                <Check className="size-3 shrink-0 text-emerald-500" />
                              ) : (
                                <Copy className="size-3 shrink-0 opacity-40 group-hover:opacity-100" />
                              )}
                            </button>
                          </div>
                        )}

                        {/* Row 2: Portable zip */}
                        {portableSha && (
                          <div className="flex items-center gap-2">
                            <span className="border-border/80 bg-muted/60 text-foreground shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-medium">
                              {t('zip')}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                copyToClipboard(portableSha, 'win-zip')
                              }
                              className="border-border/70 bg-muted/30 hover:bg-muted/60 hover:border-border text-muted-foreground hover:text-foreground group flex min-w-0 flex-1 cursor-pointer items-center justify-between rounded-md border px-2.5 py-1 text-left font-mono text-[10px] transition-colors"
                              title={t('clickToCopySha256')}
                            >
                              <span className="truncate">{portableSha}</span>
                              {copiedId === 'win-zip' ? (
                                <Check className="size-3 shrink-0 text-emerald-500" />
                              ) : (
                                <Copy className="size-3 shrink-0 opacity-40 group-hover:opacity-100" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Download Packages Section */}
                <div className="mt-6">
                  <h4 className="text-muted-foreground mb-2 font-mono text-[10px] font-semibold tracking-wider uppercase">
                    {t('downloadPackages')}
                  </h4>

                  <div className="flex flex-col gap-2">
                    {/* Button 1: Download for x64 */}
                    {release?.installer &&
                      (release.isBeta ? (
                        <Popover
                          open={confirmInstallerOpen}
                          onOpenChange={setConfirmInstallerOpen}
                          modal={false}
                        >
                          <PopoverTrigger asChild>
                            <button
                              type="button"
                              className="border-border text-foreground group flex w-full cursor-pointer items-center justify-between rounded-lg border bg-amber-500/10 p-2.5 transition-colors hover:border-amber-500/50 hover:bg-amber-500/15"
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-amber-500 font-mono text-[10px] font-bold text-black">
                                  x64
                                </span>
                                <div className="flex flex-col text-left">
                                  <span className="text-xs font-semibold">
                                    {t('installerVersion', {
                                      version: release.version,
                                    })}
                                  </span>
                                  <span className="text-muted-foreground font-mono text-[10px]">
                                    {release.installer.sizeFormatted}
                                  </span>
                                </div>
                              </div>
                              <Download className="size-4 text-amber-500 transition-colors group-hover:text-amber-400" />
                            </button>
                          </PopoverTrigger>
                          <PopoverContent
                            align="center"
                            className="w-[320px] p-4"
                          >
                            <div className="flex flex-col gap-3">
                              <div className="flex items-start gap-2.5">
                                <div className="flex size-7 shrink-0 items-center justify-center rounded-md border border-amber-500/30 bg-amber-500/15 text-amber-500">
                                  <AlertTriangle className="size-4" />
                                </div>
                                <div>
                                  <h5 className="text-foreground text-xs font-semibold">
                                    {t('versOBetaExperimental')}
                                  </h5>
                                  <p className="text-muted-foreground mt-1 text-[11px] leading-relaxed">
                                    {t('betaWarning', {
                                      version: release.version,
                                    })}
                                  </p>
                                </div>
                              </div>
                              <div className="border-border/60 flex items-center justify-end gap-2 border-t pt-2">
                                <button
                                  type="button"
                                  onClick={() => setConfirmInstallerOpen(false)}
                                  className="border-border hover:bg-muted/50 text-muted-foreground hover:text-foreground cursor-pointer rounded border px-2.5 py-1 text-[11px] font-medium transition-colors"
                                >
                                  {t('cancelar')}
                                </button>
                                <a
                                  href={release.installer.downloadUrl}
                                  download
                                  onClick={() => setConfirmInstallerOpen(false)}
                                  className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-amber-500 px-3 py-1 text-[11px] font-semibold text-black transition-colors hover:bg-amber-400"
                                >
                                  <Download className="size-3" />
                                  <span>{t('prosseguir')}</span>
                                </a>
                              </div>
                            </div>
                          </PopoverContent>
                        </Popover>
                      ) : (
                        <a
                          href={release.installer.downloadUrl}
                          download
                          className="border-border bg-foreground text-background hover:bg-foreground/90 group flex cursor-pointer items-center justify-between rounded-lg border p-2.5 transition-colors"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="bg-background/15 text-background flex size-7 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold">
                              x64
                            </span>
                            <div className="flex flex-col text-left">
                              <span className="text-xs font-semibold">
                                {t('installerVersion', {
                                  version: release.version,
                                })}
                              </span>
                              <span className="text-background/70 font-mono text-[10px]">
                                {release.installer.sizeFormatted}
                              </span>
                            </div>
                          </div>
                          <Download className="text-background/80 group-hover:text-background size-4 transition-colors" />
                        </a>
                      ))}

                    {/* Button 2: Download Portable .zip */}
                    {release?.portable &&
                      (release.isBeta ? (
                        <Popover
                          open={confirmPortableOpen}
                          onOpenChange={setConfirmPortableOpen}
                          modal={false}
                        >
                          <PopoverTrigger asChild>
                            <button
                              type="button"
                              className="border-border/80 bg-muted/30 hover:bg-muted/60 text-foreground group flex w-full cursor-pointer items-center justify-between rounded-lg border p-2.5 transition-colors hover:border-amber-500/40"
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="border-border bg-muted text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-md border font-mono text-[10px] font-bold">
                                  {t('zip')}
                                </span>
                                <div className="flex flex-col text-left">
                                  <span className="text-xs font-semibold">
                                    {t('portableVersion', {
                                      version: release.version,
                                    })}
                                  </span>
                                  <span className="text-muted-foreground font-mono text-[10px]">
                                    {release.portable.sizeFormatted}
                                  </span>
                                </div>
                              </div>
                              <FolderArchive className="text-muted-foreground group-hover:text-foreground size-4 transition-colors" />
                            </button>
                          </PopoverTrigger>
                          <PopoverContent
                            align="center"
                            className="w-[320px] p-4"
                          >
                            <div className="flex flex-col gap-3">
                              <div className="flex items-start gap-2.5">
                                <div className="flex size-7 shrink-0 items-center justify-center rounded-md border border-amber-500/30 bg-amber-500/15 text-amber-500">
                                  <AlertTriangle className="size-4" />
                                </div>
                                <div>
                                  <h5 className="text-foreground text-xs font-semibold">
                                    {t('versOBetaExperimental')}
                                  </h5>
                                  <p className="text-muted-foreground mt-1 text-[11px] leading-relaxed">
                                    {t('betaWarning', {
                                      version: release.version,
                                    })}
                                  </p>
                                </div>
                              </div>
                              <div className="border-border/60 flex items-center justify-end gap-2 border-t pt-2">
                                <button
                                  type="button"
                                  onClick={() => setConfirmPortableOpen(false)}
                                  className="border-border hover:bg-muted/50 text-muted-foreground hover:text-foreground cursor-pointer rounded border px-2.5 py-1 text-[11px] font-medium transition-colors"
                                >
                                  {t('cancelar')}
                                </button>
                                <a
                                  href={release.portable.downloadUrl}
                                  download
                                  onClick={() => setConfirmPortableOpen(false)}
                                  className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-amber-500 px-3 py-1 text-[11px] font-semibold text-black transition-colors hover:bg-amber-400"
                                >
                                  <FolderArchive className="size-3" />
                                  <span>{t('prosseguir')}</span>
                                </a>
                              </div>
                            </div>
                          </PopoverContent>
                        </Popover>
                      ) : (
                        <a
                          href={release.portable.downloadUrl}
                          download
                          className="border-border bg-muted/30 hover:bg-muted/60 text-foreground group flex cursor-pointer items-center justify-between rounded-lg border p-2.5 transition-colors"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="border-border bg-muted text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-md border font-mono text-[10px] font-bold">
                              {t('zip')}
                            </span>
                            <div className="flex flex-col text-left">
                              <span className="text-xs font-semibold">
                                {t('portableVersion', {
                                  version: release.version,
                                })}
                              </span>
                              <span className="text-muted-foreground font-mono text-[10px]">
                                {release.portable.sizeFormatted}
                              </span>
                            </div>
                          </div>
                          <FolderArchive className="text-muted-foreground group-hover:text-foreground size-4 transition-colors" />
                        </a>
                      ))}
                  </div>
                </div>
              </div>

              {/* LINUX CARD (Coming Soon) */}
              <div className="bg-card/40 relative flex flex-col justify-between p-6">
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <FaLinux className="text-muted-foreground size-5" />
                      <h3 className="text-foreground text-base font-semibold tracking-tight">
                        {t('linux')}
                      </h3>
                    </div>
                    <span className="border-border/70 bg-muted/50 text-muted-foreground inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium">
                      {t('comingSoon')}
                    </span>
                  </div>

                  <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
                    {t('forAWideRangeOfHardwareDetail')}
                  </p>

                  {/* SHA-256 Section */}
                  <div className="mt-5">
                    <h4 className="text-muted-foreground font-mono text-[10px] font-semibold tracking-wider uppercase">
                      {t('sha256')}
                    </h4>

                    <div className="mt-2 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="border-border bg-muted text-muted-foreground shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-medium">
                          x64
                        </span>
                        <div className="border-border/50 bg-muted/20 text-muted-foreground/60 flex min-w-0 flex-1 items-center justify-between rounded-md border px-2.5 py-1 font-mono text-[10px]">
                          <span className="truncate">
                            {t('buildPipelineInProgress')}
                          </span>
                          <Clock className="text-muted-foreground/60 size-3 shrink-0" />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="border-border bg-muted text-muted-foreground shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-medium">
                          arm
                        </span>
                        <div className="border-border/50 bg-muted/20 text-muted-foreground/60 flex min-w-0 flex-1 items-center justify-between rounded-md border px-2.5 py-1 font-mono text-[10px]">
                          <span className="truncate">
                            {t('buildPipelineInProgress')}
                          </span>
                          <Clock className="text-muted-foreground/60 size-3 shrink-0" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Download Packages Section */}
                <div className="mt-6">
                  <h4 className="text-muted-foreground mb-2 font-mono text-[10px] font-semibold tracking-wider uppercase">
                    {t('downloadPackages')}
                  </h4>

                  <div className="flex flex-col gap-2">
                    <div className="border-border/60 bg-muted/20 text-muted-foreground/60 flex cursor-not-allowed items-center justify-between rounded-lg border p-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="border-border bg-muted/40 text-muted-foreground/60 flex size-7 shrink-0 items-center justify-center rounded-md border font-mono text-[10px] font-bold">
                          x64
                        </span>
                        <div className="flex flex-col text-left">
                          <span className="text-xs font-semibold">
                            {t('downloadForX64Detail')}
                          </span>
                          <span className="font-mono text-[10px]">
                            {t('appimage')}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono text-[10px]">
                        {t('comingSoon')}
                      </span>
                    </div>

                    <div className="border-border/60 bg-muted/20 text-muted-foreground/60 flex cursor-not-allowed items-center justify-between rounded-lg border p-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="border-border bg-muted/40 text-muted-foreground/60 flex size-7 shrink-0 items-center justify-center rounded-md border font-mono text-[10px] font-bold">
                          arm
                        </span>
                        <div className="flex flex-col text-left">
                          <span className="text-xs font-semibold">
                            {t('downloadForArm64')}
                          </span>
                          <span className="font-mono text-[10px]">
                            {t('flatpak')}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono text-[10px]">
                        {t('comingSoon')}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* MACOS CARD (Coming Soon) */}
              <div className="bg-card/40 relative flex flex-col justify-between p-6">
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <FaApple className="text-muted-foreground size-5" />
                      <h3 className="text-foreground text-base font-semibold tracking-tight">
                        {t('macos')}
                      </h3>
                    </div>
                    <span className="border-border/70 bg-muted/50 text-muted-foreground inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium">
                      {t('comingSoon')}
                    </span>
                  </div>

                  <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
                    {t('forAppleSiliconOrIntelHardware')}
                  </p>

                  {/* SHA-256 Section */}
                  <div className="mt-5">
                    <h4 className="text-muted-foreground font-mono text-[10px] font-semibold tracking-wider uppercase">
                      {t('sha256')}
                    </h4>

                    <div className="mt-2 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="border-border bg-muted text-muted-foreground shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-medium">
                          arm
                        </span>
                        <div className="border-border/50 bg-muted/20 text-muted-foreground/60 flex min-w-0 flex-1 items-center justify-between rounded-md border px-2.5 py-1 font-mono text-[10px]">
                          <span className="truncate">
                            {t('notarizationInProgress')}
                          </span>
                          <Clock className="text-muted-foreground/60 size-3 shrink-0" />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="border-border bg-muted text-muted-foreground shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-medium">
                          x64
                        </span>
                        <div className="border-border/50 bg-muted/20 text-muted-foreground/60 flex min-w-0 flex-1 items-center justify-between rounded-md border px-2.5 py-1 font-mono text-[10px]">
                          <span className="truncate">
                            {t('notarizationInProgress')}
                          </span>
                          <Clock className="text-muted-foreground/60 size-3 shrink-0" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Download Packages Section */}
                <div className="mt-6">
                  <h4 className="text-muted-foreground mb-2 font-mono text-[10px] font-semibold tracking-wider uppercase">
                    {t('downloadPackages')}
                  </h4>

                  <div className="flex flex-col gap-2">
                    <div className="border-border/60 bg-muted/20 text-muted-foreground/60 flex cursor-not-allowed items-center justify-between rounded-lg border p-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="border-border bg-muted/40 text-muted-foreground/60 flex size-7 shrink-0 items-center justify-center rounded-md border font-mono text-[10px] font-bold">
                          arm
                        </span>
                        <div className="flex flex-col text-left">
                          <span className="text-xs font-semibold">
                            {t('downloadForArm64')}
                          </span>
                          <span className="font-mono text-[10px]">
                            Apple Silicon .dmg
                          </span>
                        </div>
                      </div>
                      <span className="font-mono text-[10px]">
                        {t('comingSoon')}
                      </span>
                    </div>

                    <div className="border-border/60 bg-muted/20 text-muted-foreground/60 flex cursor-not-allowed items-center justify-between rounded-lg border p-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="border-border bg-muted/40 text-muted-foreground/60 flex size-7 shrink-0 items-center justify-center rounded-md border font-mono text-[10px] font-bold">
                          x64
                        </span>
                        <div className="flex flex-col text-left">
                          <span className="text-xs font-semibold">
                            {t('downloadForX64Detail')}
                          </span>
                          <span className="font-mono text-[10px]">
                            Intel .dmg
                          </span>
                        </div>
                      </div>
                      <span className="font-mono text-[10px]">
                        {t('comingSoon')}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Self-Hosted & Backend Section (Clean Linear + dot-grid surface) */}
          <div className="border-border/80 bg-card relative mt-10 overflow-hidden rounded-xl border p-6 sm:p-8">
            <div
              aria-hidden="true"
              className="text-foreground/[0.06] pointer-events-none absolute inset-0"
              style={{
                backgroundImage:
                  'radial-gradient(currentColor 1px, transparent 1px)',
                backgroundSize: '20px 20px',
              }}
            />

            <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="max-w-xl">
                <div className="flex items-center gap-2 font-mono text-xs font-medium">
                  <span className="text-foreground inline-flex items-center gap-1.5">
                    <Server className="text-muted-foreground size-3.5" />
                    {t('selfHostedEnterprise')}
                  </span>
                  <span className="border-border/70 bg-muted/50 text-muted-foreground inline-flex items-center rounded-md border px-2 py-0.5 text-[10px]">
                    {t('comingSoon')}
                  </span>
                </div>
                <h2 className="text-foreground mt-2.5 text-xl font-semibold tracking-tight sm:text-2xl">
                  {t('selfHostedSyncServer')}
                </h2>
                <p className="text-muted-foreground mt-2 text-xs leading-relaxed sm:text-sm">
                  {t('runYourOwnPrivateReplicationBackend')}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="border-border/80 bg-background/80 text-foreground inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px]">
                    <ShieldCheck className="text-muted-foreground size-3.5" />
                    {t('zeroCloudDependency')}
                  </span>
                  <span className="border-border/80 bg-background/80 text-foreground inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px]">
                    <HardDrive className="text-muted-foreground size-3.5" />
                    {t('sqlitePostgresqlSupport')}
                  </span>
                </div>
              </div>

              <Link
                href="/docs/sync-engine"
                className="border-border bg-background hover:bg-muted text-foreground inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border px-4 text-xs font-medium transition-colors"
              >
                <Terminal className="size-3.5" />
                <span>{t('viewServerDocs')}</span>
                <ArrowUpRight className="size-3 opacity-60" />
              </Link>
            </div>

            {/* Self-Hosted Coming Soon Strip */}
            <div className="border-border/70 bg-background/70 relative z-10 mt-6 flex flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center">
              <div className="border-border bg-muted/50 mb-2.5 flex size-9 items-center justify-center rounded-lg border">
                <Clock className="text-muted-foreground size-4" />
              </div>
              <h3 className="text-foreground text-sm font-semibold">
                {t('deploymentPackagesComingSoon')}
              </h3>
              <p className="text-muted-foreground mt-1 max-w-md text-xs leading-relaxed">
                {t('productionDockerImagesComposeTemplatesAnd')}
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  )
}
