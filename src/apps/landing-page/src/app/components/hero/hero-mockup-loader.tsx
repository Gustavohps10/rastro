'use client'

import dynamic from 'next/dynamic'
import * as React from 'react'

const DesktopAppMockup = dynamic(
  () => import('../desktop-app-mockup').then((mod) => mod.DesktopAppMockup),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden="true"
        className="border-border/80 bg-card/70 aspect-video w-full animate-pulse rounded-xl border shadow-2xl"
      />
    ),
  },
)

export function HeroMockupLoader() {
  return <DesktopAppMockup />
}
