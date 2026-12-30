import { BookOpenText, Code2, MessageSquarePlus, Terminal } from 'lucide-react'
import Image from 'next/image'
import { getTranslations } from 'next-intl/server'
import * as React from 'react'

import { Link } from '@/i18n/navigation'

export interface IntegrationItem {
  name: string
  category: string
  desc: string
  footer: string
  logoUrl: string
}

export interface TechStackItem {
  name: string
  url: string
}

const TECH_STACK: TechStackItem[] = [
  {
    name: 'TypeScript',
    url: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/typescript.svg',
  },
  {
    name: 'Electron',
    url: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/electron.svg',
  },
  {
    name: 'Node.js',
    url: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/nodejs-alt.svg',
  },
  {
    name: 'React',
    url: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/reactjs.svg',
  },
  {
    name: 'Next.js',
    url: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/nextjs-light.svg',
  },
  {
    name: 'Turbopack',
    url: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/turbopack-light.svg',
  },
  {
    name: 'Tailwind',
    url: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/tailwind.svg',
  },
]

export async function Integrations() {
  const t = await getTranslations('integrations')

  const INTEGRATIONS: IntegrationItem[] = [
    {
      name: 'Redmine',
      category: t('catTracker'),
      desc: t('redmineDesc'),
      footer: t('biDirectionalSync'),
      logoUrl: '/ui/temp-plugins-icons/redmine.png',
    },
    {
      name: 'Jira',
      category: t('catTracker'),
      desc: t('jiraDesc'),
      footer: t('biDirectionalSync'),
      logoUrl: '/ui/temp-plugins-icons/jira.png',
    },
    {
      name: 'GitLab',
      category: t('catTracker'),
      desc: t('gitlabDesc'),
      footer: t('biDirectionalSync'),
      logoUrl:
        'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/gitlab.svg',
    },
    {
      name: 'Discord & Meet',
      category: t('catContext'),
      desc: t('discordMeetDesc'),
      footer: t('localEvidence'),
      logoUrl: '/ui/temp-plugins-icons/discord.png',
    },
    {
      name: 'Ahgora',
      category: t('catAttendance'),
      desc: t('ahgoraDesc'),
      footer: t('dailyBalance'),
      logoUrl: '/ui/temp-plugins-icons/ahgora.png',
    },
    {
      name: 'Codex, Antigravity & MCP',
      category: t('catAi'),
      desc: t('aiMcpDesc'),
      footer: t('localProtocol'),
      logoUrl: '/ui/temp-plugins-icons/mcp.png',
    },
  ]

  return (
    <section
      id="integrations"
      className="from-muted/20 via-background to-background border-border/60 relative scroll-mt-16 border-t bg-gradient-to-b py-24 lg:py-32"
    >
      <div className="container mx-auto px-6 lg:px-8">
        {/* Linear-style 2-line Stacked Editorial Header */}
        <div className="max-w-3xl">
          <h2 className="text-foreground text-3xl leading-[1.15] font-semibold tracking-[-0.02em] sm:text-4xl">
            {t('plugYourExistingToolsNeverBreak')}
            <span className="text-muted-foreground block font-normal">
              {t('connectToTheIssueTrackersAnd')}
            </span>
          </h2>
        </div>

        {/* Standardized Linear-style Integrations Grid */}
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {INTEGRATIONS.map((item) => (
            <article
              key={item.name}
              className="border-border/80 bg-card hover:border-foreground/25 flex min-w-0 flex-col justify-between rounded-xl border p-6 transition-colors"
            >
              <div>
                <div className="mb-5 flex items-center justify-between gap-3">
                  <div className="border-border/80 bg-muted/50 flex size-10 shrink-0 items-center justify-center rounded-lg border p-2">
                    <Image
                      src={item.logoUrl}
                      alt={item.name}
                      width={24}
                      height={24}
                      className="size-6 object-contain"
                    />
                  </div>

                  <span className="border-border/70 bg-muted/40 text-muted-foreground rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium uppercase">
                    {item.category}
                  </span>
                </div>

                <h3 className="text-foreground text-base font-semibold tracking-tight">
                  {item.name}
                </h3>

                <p className="text-muted-foreground mt-2 text-xs leading-relaxed">
                  {item.desc}
                </p>
              </div>

              <div className="border-border/60 mt-5 flex items-center justify-between border-t pt-3">
                <span className="text-muted-foreground font-mono text-[11px]">
                  {item.footer}
                </span>
                <span className="text-muted-foreground inline-flex items-center gap-1.5 font-mono text-[10px] uppercase">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  {t('available')}
                </span>
              </div>
            </article>
          ))}
        </div>

        {/* Extensibility & Tech Stack Card (Console Dark Card with Dotted Border & Terminal Watermark) */}
        <div className="relative mt-16 overflow-hidden rounded-lg border border-dashed border-zinc-800 bg-zinc-950 p-8 text-center text-white shadow-2xl sm:p-12">
          {/* Subtle Background Grid Drawing */}
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full [mask-image:radial-gradient(100%_100%_at_50%_40%,white,transparent)] stroke-white/[0.04]"
            aria-hidden="true"
          >
            <defs>
              <pattern
                id="extensibility-grid"
                width={28}
                height={28}
                x="50%"
                y={-1}
                patternUnits="userSpaceOnUse"
              >
                <path d="M.5 28V.5H28" fill="none" />
              </pattern>
            </defs>
            <rect
              width="100%"
              height="100%"
              strokeWidth={0}
              fill="url(#extensibility-grid)"
            />
          </svg>

          {/* Large Right-side Terminal Prompt Watermark (> _) */}
          <Terminal
            className="pointer-events-none absolute top-1/2 -right-6 size-56 -translate-y-1/2 stroke-[1.25] text-zinc-900/80 opacity-60 select-none sm:-right-4 sm:size-72"
            aria-hidden="true"
          />

          {/* Ambient Inner Glow */}
          <div className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center">
            <div className="h-[220px] w-[450px] rounded-lg bg-blue-500/10 blur-[100px]" />
          </div>

          <div className="relative z-10">
            {/* Top Code Badge */}
            <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 shadow-inner">
              <Code2 className="size-5" />
            </div>

            {/* Headline */}
            <h3 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              {t('haveAProprietaryTrackerOrCustom')}
            </h3>

            {/* Subtitle */}
            <p className="mx-auto mt-3 max-w-xl font-mono text-xs leading-relaxed text-zinc-400 sm:text-sm">
              {t('buildCustomTypescriptPluginsWithFull')}
            </p>

            {/* CTA Buttons */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/docs/apis/vault-and-events"
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-4 text-xs font-semibold text-black shadow-sm transition-all hover:scale-105 hover:bg-zinc-200"
              >
                <BookOpenText className="size-3.5" />
                {t('readSdkDocumentation')}
              </Link>

              <a
                href="https://github.com/gustavohps10/rastro/issues/new"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-4 text-xs font-semibold text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
              >
                <MessageSquarePlus className="size-3.5" />
                {t('requestAnIntegration')}
              </a>
            </div>

            {/* Inner Divider & Tech Stack Ribbon */}
            <div className="mt-12 border-t border-zinc-800/80 pt-8">
              <p className="font-mono text-xs font-semibold tracking-wider text-zinc-500 uppercase">
                {t('builtOnTopOfARock')}
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-6 opacity-80 transition-all duration-300 hover:opacity-100 sm:gap-8">
                {TECH_STACK.map((tech) => (
                  <div
                    key={tech.name}
                    className="flex items-center gap-2 font-mono text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-200"
                  >
                    <Image
                      src={tech.url}
                      alt={tech.name}
                      width={20}
                      height={20}
                      className="h-5 w-5 object-contain"
                    />
                    <span>{tech.name}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
