import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

interface AddonViewLoadingProps {
  readonly className?: string
  readonly onRetry?: () => void
}

export function AddonViewLoading({
  className,
  onRetry,
}: AddonViewLoadingProps) {
  return (
    <div
      role="status"
      aria-label="Carregando tela do addon"
      data-testid="addon-view-loading"
      className={cn('flex flex-col gap-3 px-4 py-3', className)}
    >
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-8 w-full max-w-md" />
      <Skeleton className="h-48 w-full" />

      {onRetry !== undefined && (
        <div className="animate-in fade-in fill-mode-backwards text-muted-foreground flex items-center gap-2 text-xs delay-[5s]">
          Esta tela está demorando para abrir.
          <Button
            variant="outline"
            size="sm"
            className="text-xs"
            onClick={onRetry}
          >
            Recarregar tela
          </Button>
        </div>
      )}
    </div>
  )
}
