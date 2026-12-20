import { installPerfTelemetry } from '@rastrokit/ui/lib'
import React from 'react'
import { createRoot } from 'react-dom/client'

async function startRenderer(): Promise<void> {
  if (window.location.hash === '#/runtime') {
    const { startLocalRuntimeRenderer } = await import('./local-runtime')
    await startLocalRuntimeRenderer()
    return
  }

  installPerfTelemetry(Boolean(import.meta.env.DEV))

  if (import.meta.env.DEV && import.meta.env.VITE_REACT_SCAN === 'true') {
    const { scan } = await import('react-scan')
    scan({ enabled: true, log: true })
  }

  const root = document.getElementById('root')
  if (!root) return
  const { AppDesktop } = await import('@/renderer/App')
  createRoot(root).render(
    <React.StrictMode>
      <AppDesktop />
    </React.StrictMode>,
  )
}

void startRenderer()
