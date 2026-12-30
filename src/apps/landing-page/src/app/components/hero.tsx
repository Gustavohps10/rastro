import { Button } from '@rastrokit/ui/button'
import {
  ArrowRight,
  Download,
  Github,
  HardDrive,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import * as React from 'react'

import { Link } from '@/i18n/navigation'

import { HeroBackgroundWaves } from './hero/hero-background-waves'
import { HeroFloatingIntegrations } from './hero/hero-floating-integrations'
import { HeroMockupLoader } from './hero/hero-mockup-loader'

export async function Hero() {
  const t = await getTranslations('hero')

  return (
    <section
      id="hero"
      className="bg-background text-foreground relative flex min-h-screen flex-col items-center justify-center overflow-hidden pt-28 pb-20 lg:pt-36 lg:pb-32"
    >
      {/* 1. Twenty.com Generative Digital Raster Wave Background */}
      <HeroBackgroundWaves opacity={0.8} />

      {/* Subtle Linear-style top spotlight for headline depth */}
      <div
        aria-hidden="true"
        className="from-foreground/[0.045] pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-radial-[ellipse_60%_50%_at_50%_0%] via-transparent to-transparent"
      />

      <div className="relative z-10 container mx-auto px-6 text-center lg:px-8">
        {/* Eyebrow Badge */}
        <div className="border-border/80 bg-muted/50 text-muted-foreground hover:text-foreground mb-6 inline-flex items-center gap-2 rounded-lg border px-3.5 py-1 text-xs font-medium shadow-xs backdrop-blur-md transition-colors">
          <span className="text-foreground font-semibold">Rastro</span>
          <span className="opacity-40">&middot;</span>
          <span>{t('badge')}</span>
          <ArrowRight className="size-3 opacity-60" />
        </div>

        {/* Headline (strictly 2 crisp lines with high typographic contrast) */}
        <h1 className="text-foreground mx-auto max-w-5xl text-3xl leading-[1.15] font-normal tracking-[-0.025em] sm:text-4xl md:text-[2.85rem] lg:text-[3.2rem]">
          {t('titleLine1')}{' '}
          <span className="decoration-foreground/35 font-bold underline underline-offset-8">
            {t('titleHighlight')}
          </span>
          <br className="hidden sm:inline" /> {t('titleLine2')}
        </h1>

        {/* Subtitle */}
        <p className="text-muted-foreground mx-auto mt-4 max-w-3xl text-xs leading-relaxed sm:text-sm md:text-base">
          {t('subtitle')}
        </p>

        {/* Actions / CTA Buttons */}
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button
            asChild
            className="bg-foreground text-background hover:bg-foreground/90 h-10 gap-2 px-6 text-sm font-semibold shadow-md transition-all hover:scale-105"
          >
            <Link href="/download">
              <Download className="size-4" />
              {t('ctaDownload')}
            </Link>
          </Button>

          <Button
            asChild
            variant="outline"
            className="border-border text-foreground hover:bg-muted h-10 gap-2 px-5 text-sm backdrop-blur-sm"
          >
            <a
              href="https://github.com/gustavohps10/rastro"
              target="_blank"
              rel="noreferrer"
            >
              <Github className="size-4" />
              {t('viewOnGithub')}
            </a>
          </Button>
        </div>

        {/* Technical Highlights / Badges */}
        <div className="text-muted-foreground/80 mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <HardDrive className="size-3.5 opacity-70" />
            {t('100LocalFirstRxdb')}
          </span>
          <span className="hidden opacity-30 sm:inline">&middot;</span>
          <span className="inline-flex items-center gap-1.5">
            <Zap className="size-3.5 opacity-70" />
            {t('0msLatency')}
          </span>
          <span className="hidden opacity-30 sm:inline">&middot;</span>
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="size-3.5 opacity-70" />
            {t('workflowObservability')}
          </span>
          <span className="hidden opacity-30 sm:inline">&middot;</span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 opacity-70" />
            {t('fullDataPrivacy')}
          </span>
        </div>

        {/* Mockup Area with Floating Integration Badges */}
        <div className="relative mx-auto mt-12 max-w-5xl">
          {/* Authentic 16:9 Desktop App Mockup (code-split for instant Hero SSR) */}
          <HeroMockupLoader />

          {/* Floating Live Integration Badges (Rendered over the edges) */}
          <HeroFloatingIntegrations />
        </div>
      </div>
    </section>
  )
}
