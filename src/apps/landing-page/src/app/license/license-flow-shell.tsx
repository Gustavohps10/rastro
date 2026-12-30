'use client'

import { ArrowLeft } from 'lucide-react'
import * as React from 'react'

import { Footer } from '@/app/components/footer'
import { Link } from '@/i18n/navigation'

export interface LicenseFlowShellProps {
  navbar: React.ReactNode
  backLabel: string
  badge: string
  title: string
  description: string
  maxWidthClassName?: string
  children: React.ReactNode
}

export function LicenseFlowShell({
  navbar,
  backLabel,
  badge,
  title,
  description,
  maxWidthClassName,
  children,
}: LicenseFlowShellProps) {
  let containerMaxWidth = 'max-w-2xl'

  if (maxWidthClassName) {
    containerMaxWidth = maxWidthClassName
  }

  return (
    <div className="bg-background text-foreground selection:bg-primary/30 relative flex min-h-screen flex-col antialiased">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px] bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(120,120,140,0.12),transparent)] dark:bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(180,180,210,0.08),transparent)]"
      />
      {navbar}

      <main className="flex-1 pt-28 pb-20 sm:pt-32">
        <div
          className={`container mx-auto px-6 py-4 lg:px-8 ${containerMaxWidth}`}
        >
          <div className="mb-8">
            <Link
              href="/license"
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
            >
              <ArrowLeft className="size-3.5" />
              {backLabel}
            </Link>

            <div className="mt-5">
              <span className="border-border/80 bg-muted/50 text-muted-foreground inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium uppercase">
                {badge}
              </span>

              <h1 className="text-foreground mt-3 text-2xl leading-[1.18] font-semibold tracking-[-0.02em] sm:text-3xl">
                {title}
              </h1>

              <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-relaxed">
                {description}
              </p>
            </div>
          </div>

          {children}
        </div>
      </main>

      <Footer />
    </div>
  )
}
