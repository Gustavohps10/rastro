'use client'

import { Separator } from '@rastrokit/ui/separator'
import { BookOpenTextIcon, Github, Star } from 'lucide-react'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import { LanguageToggle } from '@/components/language-toggle'
import { MobileMenu } from '@/components/mobile-menu'
import { ServerSideModeToggle } from '@/components/mode-toggle'
import { Link, usePathname } from '@/i18n/navigation'

export function NavbarView({ stars }: { stars: number | null }) {
  const t = useTranslations('navbar')
  const pathname = usePathname()
  const [scrolled, setScrolled] = React.useState(false)

  const navItems = [
    {
      href: '/#architecture',
      sectionId: 'architecture',
      label: t('architecture'),
    },
    { href: '/#use-cases', sectionId: 'use-cases', label: t('useCases') },
    {
      href: '/#integrations',
      sectionId: 'integrations',
      label: t('integrations'),
    },
    { href: '/license', sectionId: null, label: t('license') },
    { href: '/download', sectionId: null, label: t('download') },
  ]

  const handleSectionClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    sectionId: string | null,
  ) => {
    if (!sectionId || pathname !== '/') {
      return
    }

    const target = document.getElementById(sectionId)

    if (!target) {
      return
    }

    event.preventDefault()
    target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    window.history.replaceState(null, '', `#${sectionId}`)
  }

  React.useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20)
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  return (
    <header
      id="landing-navbar"
      className={`fixed top-0 z-50 w-full transition-all duration-300 ${
        scrolled
          ? 'border-border/60 bg-background/85 border-b shadow-sm backdrop-blur-xl'
          : 'border-transparent bg-transparent'
      }`}
    >
      <div className="container mx-auto flex h-16 items-center justify-between px-6 lg:px-8">
        {/* Brand Logo */}
        <Link
          href="/"
          className="group flex items-center gap-3 transition-opacity hover:opacity-90"
        >
          <Image
            src="/logo.svg"
            alt="Rastro Kit"
            width={963}
            height={222}
            className="h-auto w-40 object-contain transition-transform duration-300 group-hover:scale-105 dark:hidden"
            priority
          />
          <Image
            src="/logo-dark.svg"
            alt="Rastro Kit"
            width={963}
            height={222}
            className="hidden h-auto w-40 object-contain transition-transform duration-300 group-hover:scale-105 dark:block"
            priority
          />
        </Link>

        {/* Desktop Navigation */}
        <nav className="hidden h-full items-center py-2 lg:flex">
          <div className="mr-3 flex items-center gap-3 xl:mr-4 xl:gap-5">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={(event) => handleSectionClick(event, item.sectionId)}
                className="text-muted-foreground hover:text-foreground text-sm font-medium whitespace-nowrap transition-colors"
              >
                {item.label}
              </Link>
            ))}
          </div>

          <Separator
            orientation="vertical"
            className="mx-2 !h-4 self-center xl:mx-3"
          />

          <Link
            href="/docs"
            className="text-muted-foreground hover:text-foreground flex items-center gap-2 text-sm font-medium whitespace-nowrap transition-colors"
          >
            <BookOpenTextIcon className="size-4" />
            {t('docs')}
          </Link>

          <Separator orientation="vertical" className="mx-2 !h-4 self-center" />

          <div className="flex items-center">
            <ServerSideModeToggle />
          </div>

          <Separator orientation="vertical" className="mx-2 !h-4 self-center" />

          <a
            href="https://github.com/gustavohps10/rastro"
            target="_blank"
            rel="noreferrer"
            className="group text-muted-foreground hover:text-foreground flex items-center gap-2 rounded-md px-2 py-1 text-sm font-medium transition-all"
          >
            <Github className="size-4" />
            <span className="text-foreground/90">GitHub</span>
            <div className="ml-0.5 flex items-center gap-1">
              <Star className="size-3.5 transition-transform duration-200 group-hover:scale-110" />
              <span className="text-xs tabular-nums opacity-80">
                {stars !== null ? stars : '—'}
              </span>
            </div>
          </a>

          <Separator orientation="vertical" className="mx-2 !h-4 self-center" />

          <LanguageToggle />
        </nav>

        {/* Mobile Menu */}
        <MobileMenu stars={stars} />
      </div>
    </header>
  )
}
