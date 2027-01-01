import { Puzzle } from 'lucide-react'
import { useState } from 'react'
import { useParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { useAddonViews } from '@/hooks/use-addon-views'

import { AddonViewFrame } from './addon-view-frame'
import { AddonViewLoading } from './addon-view-loading'

export function AddonView() {
  const { workspaceId, addonId, viewId } = useParams<{
    workspaceId: string
    addonId: string
    viewId: string
  }>()
  const views = useAddonViews()
  const [attempt, setAttempt] = useState(0)

  if (views.isPending) return <AddonViewLoading className="h-full" />

  if (views.data === undefined)
    return (
      <AddonViewNotice
        title="Não foi possível consultar os addons"
        description="As telas dos addons não responderam."
        onRetry={() => void views.refetch()}
      />
    )

  const descriptor = views.data.find(
    (view) => view.addonId === addonId && view.viewId === viewId,
  )

  if (descriptor === undefined || workspaceId === undefined)
    return (
      <AddonViewNotice
        title="Tela do addon não encontrada"
        description="Verifique se o addon está instalado e ativo neste workspace."
      />
    )

  const { entryUrl, revision } = descriptor

  return (
    <AddonViewFrame
      key={`${workspaceId}:${entryUrl}:${viewId}:${revision}:${attempt}`}
      descriptor={descriptor}
      workspaceId={workspaceId}
      onRetry={() => setAttempt((current) => current + 1)}
    />
  )
}

interface AddonViewNoticeProps {
  readonly title: string
  readonly description: string
  readonly onRetry?: () => void
}

function AddonViewNotice({
  title,
  description,
  onRetry,
}: AddonViewNoticeProps) {
  return (
    <div className="text-muted-foreground flex h-full w-full flex-col items-center justify-center gap-2 p-8 text-center">
      <Puzzle aria-hidden="true" className="size-8 opacity-60" />
      <p className="text-foreground text-sm font-medium">{title}</p>
      <p className="text-xs">{description}</p>
      {onRetry !== undefined && (
        <Button
          variant="outline"
          size="sm"
          className="mt-2 text-xs"
          onClick={onRetry}
        >
          Tentar de novo
        </Button>
      )}
    </div>
  )
}
