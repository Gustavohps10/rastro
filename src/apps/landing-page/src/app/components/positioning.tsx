import {
  Check,
  Clock,
  FileCheck2,
  GitBranch,
  HardDrive,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import * as React from 'react'

export async function Positioning() {
  const t = await getTranslations('positioning')

  return (
    <section
      id="use-cases"
      className="from-muted/25 via-background to-background border-border/60 relative scroll-mt-16 border-t bg-gradient-to-b py-24 lg:py-32"
    >
      <div className="container mx-auto px-6 lg:px-8">
        {/* Linear-style 2-line Stacked Editorial Header */}
        <div className="max-w-3xl">
          <h2 className="text-foreground text-3xl leading-[1.15] font-semibold tracking-[-0.02em] sm:text-4xl">
            {t('titleLine1')}
            <span className="text-muted-foreground block font-normal">
              {t('titleLine2')}
            </span>
          </h2>
        </div>

        {/* Single Unified 1px-Hairline 3-Column Linear Showcase */}
        <div className="border-border/80 bg-card/50 mt-14 overflow-hidden rounded-xl border">
          <div className="divide-border/70 grid grid-cols-1 divide-y lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            {/* Column 1: Pre-send Quality Gate */}
            <article className="group flex min-w-0 flex-col justify-between">
              <div
                aria-hidden="true"
                className="relative flex h-60 items-center justify-center overflow-hidden px-8 pt-8"
              >
                <div className="from-foreground/[0.03] pointer-events-none absolute inset-0 bg-radial-[ellipse_70%_70%_at_50%_45%] to-transparent" />

                <div className="relative w-full max-w-[260px] space-y-2.5 [mask-image:linear-gradient(to_bottom,black_60%,transparent_100%)]">
                  <div className="border-border/70 bg-background/80 flex items-center justify-between rounded-lg border px-3.5 py-2.5 shadow-xs">
                    <div className="flex items-center gap-2.5">
                      <span className="flex size-5 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                        <Check className="size-3" />
                      </span>
                      <span className="bg-foreground/20 h-2 w-24 rounded-full" />
                    </div>
                    <span className="bg-muted-foreground/20 h-2 w-10 rounded-full" />
                  </div>

                  <div className="border-border/80 bg-background flex items-center justify-between rounded-lg border px-3.5 py-3 shadow-sm">
                    <div className="flex items-center gap-2.5">
                      <span className="border-border bg-muted/60 text-foreground flex size-6 items-center justify-center rounded-md border">
                        <ShieldCheck className="size-3.5" />
                      </span>
                      <span className="bg-foreground/30 h-2 w-28 rounded-full" />
                    </div>
                    <span className="size-2 rounded-full bg-emerald-500" />
                  </div>

                  <div className="border-border/60 bg-background/60 flex items-center justify-between rounded-lg border px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="bg-muted-foreground/20 size-5 rounded-full" />
                      <span className="bg-foreground/15 h-2 w-20 rounded-full" />
                    </div>
                    <span className="bg-muted-foreground/15 h-2 w-8 rounded-full" />
                  </div>
                </div>
              </div>

              <div className="px-7 pt-2 pb-7">
                <p className="text-muted-foreground text-sm leading-relaxed">
                  <strong className="text-foreground font-semibold">
                    {t('col1Title')}
                  </strong>{' '}
                  {t('col1Desc')}
                </p>
              </div>
            </article>

            {/* Column 2: Context-driven Day Close */}
            <article className="group flex min-w-0 flex-col justify-between">
              <div
                aria-hidden="true"
                className="relative flex h-60 items-center justify-center overflow-hidden px-8 pt-8"
              >
                <div className="from-foreground/[0.03] pointer-events-none absolute inset-0 bg-radial-[ellipse_70%_70%_at_50%_45%] to-transparent" />

                <div className="relative w-full max-w-[250px] [mask-image:linear-gradient(to_bottom,black_62%,transparent_100%)]">
                  <div className="flex items-center gap-2.5">
                    <span className="border-border bg-background text-foreground flex size-7 items-center justify-center rounded-md border shadow-xs">
                      <Sparkles className="size-3.5" />
                    </span>
                    <span className="bg-foreground/30 h-2.5 w-28 rounded-full" />
                  </div>

                  <div className="border-border/70 mt-2 ml-3.5 space-y-3 border-l pt-2 pl-5">
                    <div className="flex items-center gap-2.5">
                      <GitBranch className="text-muted-foreground size-3.5 shrink-0" />
                      <span className="bg-foreground/20 h-2 w-32 rounded-full" />
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Clock className="text-muted-foreground size-3.5 shrink-0" />
                      <span className="bg-foreground/15 h-2 w-24 rounded-full" />
                    </div>
                    <div className="flex items-center gap-2.5">
                      <FileCheck2 className="text-muted-foreground size-3.5 shrink-0" />
                      <span className="bg-foreground/15 h-2 w-28 rounded-full" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-7 pt-2 pb-7">
                <p className="text-muted-foreground text-sm leading-relaxed">
                  <strong className="text-foreground font-semibold">
                    {t('col2Title')}
                  </strong>{' '}
                  {t('col2Desc')}
                </p>
              </div>
            </article>

            {/* Column 3: Individual Control & Local Privacy */}
            <article className="group flex min-w-0 flex-col justify-between">
              <div
                aria-hidden="true"
                className="relative flex h-60 items-center justify-center overflow-hidden px-8 pt-8"
              >
                <div className="from-foreground/[0.03] pointer-events-none absolute inset-0 bg-radial-[ellipse_70%_70%_at_50%_45%] to-transparent" />

                <div className="relative grid grid-cols-3 gap-2.5 [mask-image:radial-gradient(ellipse_75%_75%_at_50%_50%,black_45%,transparent_100%)]">
                  <span className="border-border/60 bg-background/60 text-muted-foreground/50 flex size-12 items-center justify-center rounded-lg border">
                    <Terminal className="size-4" />
                  </span>
                  <span className="border-border/60 bg-background/60 text-muted-foreground/50 flex size-12 items-center justify-center rounded-lg border">
                    <Layers className="size-4" />
                  </span>
                  <span className="border-border/60 bg-background/60 text-muted-foreground/50 flex size-12 items-center justify-center rounded-lg border">
                    <HardDrive className="size-4" />
                  </span>

                  <span className="border-border/60 bg-background/60 text-muted-foreground/50 flex size-12 items-center justify-center rounded-lg border">
                    <Clock className="size-4" />
                  </span>
                  <span className="border-foreground/25 bg-background text-foreground flex size-12 items-center justify-center rounded-lg border shadow-md">
                    <Lock className="size-5" />
                  </span>
                  <span className="border-border/60 bg-background/60 text-muted-foreground/50 flex size-12 items-center justify-center rounded-lg border">
                    <ShieldCheck className="size-4" />
                  </span>

                  <span className="border-border/60 bg-background/50 flex size-12 rounded-lg border" />
                  <span className="border-border/60 bg-background/50 flex size-12 rounded-lg border" />
                  <span className="border-border/60 bg-background/50 flex size-12 rounded-lg border" />
                </div>
              </div>

              <div className="px-7 pt-2 pb-7">
                <p className="text-muted-foreground text-sm leading-relaxed">
                  <strong className="text-foreground font-semibold">
                    {t('col3Title')}
                  </strong>{' '}
                  {t('col3Desc')}
                </p>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  )
}
