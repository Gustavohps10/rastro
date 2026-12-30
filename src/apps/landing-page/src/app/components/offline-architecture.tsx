import {
  AppWindow,
  ArrowRight,
  CloudOff,
  Database,
  Fingerprint,
  HardDrive,
  KeyRound,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react'
import Image from 'next/image'
import { getTranslations } from 'next-intl/server'
import * as React from 'react'

interface ArchIconItem {
  name: string
  src: string
  darkInvert?: boolean
}

const OBSERVER_ICONS: ArchIconItem[] = [
  { name: 'Git', src: '/ui/temp-plugins-icons/git.png' },
  { name: 'Discord', src: '/ui/temp-plugins-icons/discord.png' },
  {
    name: 'Google Meet',
    src: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/google-meet.svg',
  },
]

const AI_MCP_ICONS: ArchIconItem[] = [
  { name: 'MCP', src: '/ui/temp-plugins-icons/mcp.png' },
  {
    name: 'OpenAI',
    src: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/openai.svg',
    darkInvert: true,
  },
  {
    name: 'Claude',
    src: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/claude-ai.svg',
  },
]

const ATTENDANCE_ICONS: ArchIconItem[] = [
  { name: 'Ahgora', src: '/ui/temp-plugins-icons/ahgora.png' },
]

const HISTORY_ICONS: ArchIconItem[] = [
  {
    name: 'GitLab',
    src: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/gitlab.svg',
  },
  { name: 'Redmine', src: '/ui/temp-plugins-icons/redmine.png' },
  { name: 'Jira', src: '/ui/temp-plugins-icons/jira.png' },
  {
    name: 'GitHub',
    src: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/github.svg',
    darkInvert: true,
  },
]

const TRACKER_ICONS: ArchIconItem[] = [
  { name: 'Redmine', src: '/ui/temp-plugins-icons/redmine.png' },
  { name: 'Jira', src: '/ui/temp-plugins-icons/jira.png' },
  {
    name: 'GitLab',
    src: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/gitlab.svg',
  },
]

function MonochromeIconStrip({
  icons,
  extraIcon,
}: {
  icons: ArchIconItem[]
  extraIcon?: React.ReactNode
}) {
  return (
    <div className="mt-2 flex items-center gap-1.5">
      {icons.map((item) => (
        <span
          key={item.name}
          title={item.name}
          className="border-border/60 bg-muted/40 flex size-5.5 items-center justify-center rounded border"
        >
          <Image
            src={item.src}
            alt={item.name}
            width={13}
            height={13}
            className={`size-3.5 object-contain opacity-75 grayscale ${
              item.darkInvert ? 'dark:invert' : ''
            }`}
          />
        </span>
      ))}
      {extraIcon}
    </div>
  )
}

export async function OfflineArchitecture() {
  const t = await getTranslations('architecture')

  const GUARANTEES = [
    {
      icon: CloudOff,
      title: t('guarantee1Title'),
      description: t('guarantee1Desc'),
    },
    {
      icon: RefreshCw,
      title: t('guarantee2Title'),
      description: t('guarantee2Desc'),
    },
    {
      icon: KeyRound,
      title: t('guarantee3Title'),
      description: t('guarantee3Desc'),
    },
  ]

  return (
    <section
      id="architecture"
      className="from-muted/20 via-background to-background border-border/60 relative scroll-mt-16 border-t bg-gradient-to-b py-24 lg:py-32"
    >
      <div className="container mx-auto px-6 lg:px-8">
        {/* Linear-style 2-line Stacked Editorial Header */}
        <div className="max-w-2xl">
          <h2 className="text-foreground text-3xl leading-[1.15] font-semibold tracking-[-0.02em] sm:text-4xl">
            {t('titleLine1')}
            <span className="text-muted-foreground block font-normal">
              {t('titleLine2')}
            </span>
          </h2>
        </div>

        {/* Unified Architectural Frame */}
        <div className="border-border/80 bg-card/70 relative mt-14 overflow-hidden rounded-xl border">
          {/* Subtle technical dot grid */}
          <div
            aria-hidden="true"
            className="text-foreground/[0.08] pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(currentColor 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          />

          {/* Inner Local-First -> Direct Sync Architecture Flow (100% provider-agnostic) */}
          <div className="relative z-10 p-6 sm:p-8 lg:p-10">
            <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-[minmax(0,1.65fr)_auto_minmax(0,1fr)] lg:gap-4">
              {/* Zone 1: Local Machine Boundary */}
              <div className="border-border/80 bg-background/85 rounded-xl border p-5">
                <div className="mb-5 flex items-center justify-between gap-2">
                  <span className="text-foreground inline-flex items-center gap-2 font-mono text-xs font-semibold">
                    <HardDrive className="text-muted-foreground size-3.5" />
                    {t('zoneLocalTitle')}
                  </span>
                  <span className="border-border/70 bg-muted/50 text-muted-foreground shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] whitespace-nowrap">
                    0 ms · offline-first
                  </span>
                </div>

                <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.15fr)_auto_minmax(0,1fr)]">
                  {/* Inputs (4 agnostic local context sources) */}
                  <div className="space-y-2">
                    <div className="border-border/70 bg-card rounded-lg border px-3 py-2.5">
                      <p className="text-foreground font-mono text-[11px] font-medium">
                        {t('nodeObservers')}
                      </p>
                      <p className="text-muted-foreground mt-0.5 text-[11px]">
                        {t('nodeObserversSub')}
                      </p>
                      <MonochromeIconStrip
                        icons={OBSERVER_ICONS}
                        extraIcon={
                          <span
                            title="Windows"
                            className="border-border/60 bg-muted/40 text-muted-foreground flex size-5.5 items-center justify-center rounded border"
                          >
                            <AppWindow className="size-3" />
                          </span>
                        }
                      />
                    </div>

                    <div className="border-border/70 bg-card rounded-lg border px-3 py-2.5">
                      <p className="text-foreground font-mono text-[11px] font-medium">
                        {t('nodeMcp')}
                      </p>
                      <p className="text-muted-foreground mt-0.5 text-[11px]">
                        {t('nodeMcpSub')}
                      </p>
                      <MonochromeIconStrip icons={AI_MCP_ICONS} />
                    </div>

                    <div className="border-border/70 bg-card rounded-lg border px-3 py-2.5">
                      <p className="text-foreground font-mono text-[11px] font-medium">
                        {t('nodeAttendance')}
                      </p>
                      <p className="text-muted-foreground mt-0.5 text-[11px]">
                        {t('nodeAttendanceSub')}
                      </p>
                      <MonochromeIconStrip
                        icons={ATTENDANCE_ICONS}
                        extraIcon={
                          <span
                            title="Ponto"
                            className="border-border/60 bg-muted/40 text-muted-foreground flex size-5.5 items-center justify-center rounded border"
                          >
                            <Fingerprint className="size-3" />
                          </span>
                        }
                      />
                    </div>

                    <div className="border-border/70 bg-card rounded-lg border px-3 py-2.5">
                      <p className="text-foreground font-mono text-[11px] font-medium">
                        {t('nodeActivityHistory')}
                      </p>
                      <p className="text-muted-foreground mt-0.5 text-[11px]">
                        {t('nodeActivityHistorySub')}
                      </p>
                      <MonochromeIconStrip icons={HISTORY_ICONS} />
                    </div>
                  </div>

                  {/* Connector 1: 4 curved SVG streams merging into Local database */}
                  <div
                    aria-hidden="true"
                    className="hidden h-56 w-12 items-center justify-center md:flex"
                  >
                    <svg
                      viewBox="0 0 48 224"
                      className="h-full w-full overflow-visible"
                    >
                      <path
                        d="M 0 28 C 24 28, 22 112, 48 112"
                        fill="none"
                        className="stroke-border"
                        strokeWidth="1.25"
                      />
                      <path
                        d="M 0 84 C 24 84, 22 112, 48 112"
                        fill="none"
                        className="stroke-border"
                        strokeWidth="1.25"
                      />
                      <path
                        d="M 0 140 C 24 140, 22 112, 48 112"
                        fill="none"
                        className="stroke-border"
                        strokeWidth="1.25"
                      />
                      <path
                        d="M 0 196 C 24 196, 22 112, 48 112"
                        fill="none"
                        className="stroke-border"
                        strokeWidth="1.25"
                      />

                      <circle r="2.25" className="fill-foreground/75">
                        <animateMotion
                          dur="2.8s"
                          repeatCount="indefinite"
                          path="M 0 28 C 24 28, 22 112, 48 112"
                        />
                      </circle>
                      <circle r="2.25" className="fill-foreground/60">
                        <animateMotion
                          dur="3.1s"
                          begin="0.7s"
                          repeatCount="indefinite"
                          path="M 0 84 C 24 84, 22 112, 48 112"
                        />
                      </circle>
                      <circle r="2.25" className="fill-foreground/60">
                        <animateMotion
                          dur="3.3s"
                          begin="1.4s"
                          repeatCount="indefinite"
                          path="M 0 140 C 24 140, 22 112, 48 112"
                        />
                      </circle>
                      <circle r="2.25" className="fill-foreground/70">
                        <animateMotion
                          dur="2.9s"
                          begin="2.0s"
                          repeatCount="indefinite"
                          path="M 0 196 C 24 196, 22 112, 48 112"
                        />
                      </circle>
                    </svg>
                  </div>

                  {/* Local DB */}
                  <div className="border-foreground/25 bg-muted/35 rounded-lg border p-3.5">
                    <div className="flex items-center gap-2">
                      <Database className="text-foreground size-4 shrink-0" />
                      <p className="text-foreground font-mono text-xs font-semibold">
                        {t('nodeDbTitle')}
                      </p>
                    </div>
                    <p className="text-muted-foreground mt-1.5 text-[11px] leading-relaxed">
                      {t('nodeDbSub')}
                    </p>
                  </div>

                  {/* Connector 2: RxDB -> Quality Gate (approved + held pulses) */}
                  <div
                    aria-hidden="true"
                    className="hidden h-16 w-11 items-center justify-center md:flex"
                  >
                    <svg
                      viewBox="0 0 44 64"
                      className="h-full w-full overflow-visible"
                    >
                      {/* Approved track */}
                      <path
                        d="M 0 24 L 44 24"
                        fill="none"
                        className="stroke-emerald-500/45"
                        strokeWidth="1.25"
                      />
                      <circle r="2.25" className="fill-emerald-500">
                        <animateMotion
                          dur="2.4s"
                          repeatCount="indefinite"
                          path="M 0 24 L 44 24"
                        />
                      </circle>

                      {/* Rejected / blocked track (red + animated X at the gate) */}
                      <path
                        d="M 0 40 L 32 40"
                        fill="none"
                        className="stroke-red-500/50"
                        strokeWidth="1.25"
                        strokeDasharray="3 3"
                      />
                      <g
                        className="stroke-red-500"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                      >
                        <line x1="35" y1="36.5" x2="41" y2="43.5" />
                        <line x1="41" y1="36.5" x2="35" y2="43.5" />
                        <animate
                          attributeName="opacity"
                          values="0.45;0.45;1;0.45"
                          keyTimes="0;0.72;0.84;1"
                          dur="3.2s"
                          begin="0.6s"
                          repeatCount="indefinite"
                        />
                      </g>
                      <circle r="2" className="fill-red-500">
                        <animateMotion
                          dur="3.2s"
                          begin="0.6s"
                          repeatCount="indefinite"
                          path="M 0 40 L 33 40"
                        />
                        <animate
                          attributeName="opacity"
                          values="0;1;1;0"
                          keyTimes="0;0.15;0.76;1"
                          dur="3.2s"
                          begin="0.6s"
                          repeatCount="indefinite"
                        />
                      </circle>
                    </svg>
                  </div>

                  {/* Quality Gate */}
                  <div className="border-border/80 bg-card rounded-lg border p-3.5">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <p className="text-foreground font-mono text-xs font-semibold">
                        Quality Gate
                      </p>
                    </div>
                    <p className="text-muted-foreground mt-1.5 text-[11px] leading-relaxed">
                      {t('nodeQgSub')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Center Trust Boundary + Animated Direct Sync Flow */}
              <div className="flex flex-row items-center justify-center gap-3 py-1 lg:flex-col lg:px-1">
                <div
                  aria-hidden="true"
                  className="hidden w-28 items-center justify-center lg:flex"
                >
                  <svg
                    viewBox="0 0 112 72"
                    className="h-[72px] w-full overflow-visible"
                  >
                    {/* Vertical trust boundary line */}
                    <line
                      x1="56"
                      y1="0"
                      x2="56"
                      y2="72"
                      className="stroke-border"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />

                    {/* Approved stream passing straight through to remote server */}
                    <path
                      d="M 0 24 C 34 24, 78 24, 112 24"
                      fill="none"
                      className="stroke-emerald-500/60"
                      strokeWidth="1.5"
                    />
                    <circle r="2.75" className="fill-emerald-500">
                      <animateMotion
                        dur="2.4s"
                        repeatCount="indefinite"
                        path="M 0 24 C 34 24, 78 24, 112 24"
                      />
                    </circle>
                    <circle r="2" className="fill-emerald-400/80">
                      <animateMotion
                        dur="2.4s"
                        begin="1.2s"
                        repeatCount="indefinite"
                        path="M 0 24 C 34 24, 78 24, 112 24"
                      />
                    </circle>

                    {/* Blocked stream rejected locally at the boundary (red + animated X) */}
                    <path
                      d="M 0 50 C 18 50, 28 50, 42 50"
                      fill="none"
                      className="stroke-red-500/55"
                      strokeWidth="1.25"
                      strokeDasharray="3 3"
                    />
                    <g
                      className="stroke-red-500"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                    >
                      <line x1="45" y1="46" x2="52" y2="54" />
                      <line x1="52" y1="46" x2="45" y2="54" />
                      <animate
                        attributeName="opacity"
                        values="0.45;0.45;1;0.45"
                        keyTimes="0;0.7;0.84;1"
                        dur="3.1s"
                        begin="0.4s"
                        repeatCount="indefinite"
                      />
                    </g>
                    <circle r="2" className="fill-red-500">
                      <animateMotion
                        dur="3.1s"
                        begin="0.4s"
                        repeatCount="indefinite"
                        path="M 0 50 L 43 50"
                      />
                      <animate
                        attributeName="opacity"
                        values="0;1;1;0"
                        keyTimes="0;0.15;0.74;1"
                        dur="3.1s"
                        begin="0.4s"
                        repeatCount="indefinite"
                      />
                    </circle>
                  </svg>
                </div>

                <div className="border-border/80 bg-background flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-[10px]">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  <span className="text-foreground font-semibold">
                    {t('directSyncBadge')}
                  </span>
                  <ArrowRight className="text-muted-foreground size-3.5 shrink-0 rotate-90 lg:rotate-0" />
                </div>
                <span className="text-muted-foreground text-center font-mono text-[10px]">
                  {t('noCloudMiddleman')}
                </span>
              </div>

              {/* Zone 2: User's Official Server */}
              <div className="border-border/80 bg-background/85 flex flex-col justify-between rounded-xl border border-dashed p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-foreground inline-flex items-center gap-2 font-mono text-xs font-semibold">
                    <Server className="text-muted-foreground size-3.5" />
                    {t('zoneRemoteTitle')}
                  </span>
                  <span className="border-border/70 bg-muted/50 text-muted-foreground rounded border px-2 py-0.5 font-mono text-[10px]">
                    HTTPS
                  </span>
                </div>

                <div className="border-border/70 bg-card my-4 rounded-lg border p-3.5">
                  <p className="text-foreground font-mono text-xs font-semibold">
                    {t('nodeRemoteTitle')}
                  </p>
                  <p className="text-muted-foreground mt-1.5 text-[11px] leading-relaxed">
                    {t('nodeRemoteSub')}
                  </p>
                  <MonochromeIconStrip icons={TRACKER_ICONS} />
                </div>

                <div className="border-border/60 text-muted-foreground flex items-center gap-2 border-t pt-3 font-mono text-[10px]">
                  <KeyRound className="size-3.5 shrink-0" />
                  <span>{t('vaultNote')}</span>
                </div>
              </div>
            </div>
          </div>

          {/* 3 Technical Guarantees Footer Strip (kept intact as requested) */}
          <div className="border-border/70 bg-background/60 divide-border/70 relative z-10 grid grid-cols-1 divide-y border-t md:grid-cols-3 md:divide-x md:divide-y-0">
            {GUARANTEES.map((item) => {
              const Icon = item.icon

              return (
                <div key={item.title} className="p-7">
                  <Icon className="text-muted-foreground mb-3 size-4" />
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    <strong className="text-foreground font-semibold">
                      {item.title}
                    </strong>{' '}
                    {item.description}
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
