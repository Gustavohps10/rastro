'use client'

import { Button } from '@rastrokit/ui/button'
import { Check, Copy, ExternalLink } from 'lucide-react'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import { createDesktopActivationUrl } from '@/lib/desktop-links'

export function LicenseKeyField({ activationKey }: { activationKey: string }) {
  const t = useTranslations('licensePage.keyField')
  const [copy, setCopy] = React.useState<'idle' | 'copied' | 'failed'>('idle')

  const handleCopy = async () => {
    // Absent in insecure contexts and in some embedded browsers.
    if (!navigator.clipboard) {
      setCopy('failed')
      return
    }

    try {
      await navigator.clipboard.writeText(activationKey)
    } catch {
      setCopy('failed')
      return
    }

    setCopy('copied')
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="bg-background border-border/80 text-foreground min-w-0 flex-1 rounded-md border px-3 py-1.5 font-mono text-xs break-all select-all">
          {activationKey}
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          className="shrink-0 gap-1 text-xs"
          onClick={() => void handleCopy()}
        >
          {copy === 'copied' && <Check className="text-foreground size-3.5" />}
          {copy !== 'copied' && (
            <Copy className="text-muted-foreground size-3.5" />
          )}
          {copy === 'copied' && t('copied')}
          {copy !== 'copied' && t('copy')}
        </Button>
      </div>

      {copy === 'failed' && (
        <p role="alert" className="text-destructive text-xs">
          {t('copyFailed')}
        </p>
      )}

      <div className="flex justify-end pt-1">
        <Button
          asChild
          size="sm"
          className="bg-foreground text-background hover:bg-foreground/90 gap-1.5 text-xs"
        >
          <a href={createDesktopActivationUrl(activationKey)}>
            <ExternalLink className="size-3.5" />
            {t('activateDesktop')}
          </a>
        </Button>
      </div>
    </div>
  )
}
