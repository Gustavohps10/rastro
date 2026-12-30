'use client'

import { Loader2, Play } from 'lucide-react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import desktopMockupDark from '../../../../public/images/hero/desktop-mockup-dark.png'
import desktopMockupLight from '../../../../public/images/hero/desktop-mockup-light.png'

function MockupCoverImage({ alt }: { alt: string }) {
  return (
    <>
      <Image
        src={desktopMockupLight}
        alt={alt}
        fill
        priority
        sizes="(max-width: 1024px) 100vw, 1024px"
        className="object-cover object-top dark:hidden"
      />
      <Image
        src={desktopMockupDark}
        alt={alt}
        fill
        priority
        sizes="(max-width: 1024px) 100vw, 1024px"
        className="hidden object-cover object-top dark:block"
      />
    </>
  )
}

function MockupLoadingFallback() {
  const t = useTranslations('hero')

  return (
    <div className="mx-auto mt-12 w-full max-w-5xl text-left">
      <div className="border-border bg-card relative aspect-[16/9] w-full overflow-hidden rounded-lg border shadow-2xl">
        <MockupCoverImage alt={t('mockupAlt')} />
        <div className="bg-background/70 border-border/80 text-foreground absolute right-4 bottom-4 inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-md backdrop-blur-md">
          <Loader2 className="size-3.5 animate-spin" />
          <span>{t('interactiveDemoLoading')}</span>
        </div>
      </div>
    </div>
  )
}

const DesktopAppMockup = dynamic(
  () => import('../desktop-app-mockup').then((mod) => mod.DesktopAppMockup),
  {
    ssr: false,
    loading: () => <MockupLoadingFallback />,
  },
)

export function HeroMockupLoader() {
  const t = useTranslations('hero')
  const [interactive, setInteractive] = React.useState(false)

  if (interactive) {
    return <DesktopAppMockup />
  }

  return (
    <div className="mx-auto mt-12 w-full max-w-5xl text-left">
      <button
        type="button"
        onClick={() => setInteractive(true)}
        aria-label={t('interactiveDemo')}
        className="group border-border bg-card hover:border-foreground/30 relative block aspect-[16/9] w-full cursor-pointer overflow-hidden rounded-lg border shadow-2xl transition-colors"
      >
        <MockupCoverImage alt={t('mockupAlt')} />

        <span className="border-border/80 bg-background/85 text-foreground group-hover:bg-foreground group-hover:text-background absolute right-4 bottom-4 inline-flex items-center gap-2 rounded-lg border px-3.5 py-1.5 text-xs font-medium shadow-md backdrop-blur-md transition-colors">
          <Play className="size-3.5 fill-current" />
          <span>{t('interactiveDemo')}</span>
        </span>
      </button>
    </div>
  )
}
