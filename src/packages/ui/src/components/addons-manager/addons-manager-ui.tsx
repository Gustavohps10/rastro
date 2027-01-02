import { Crown, PuzzleIcon } from 'lucide-react'
import React, { useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export function SafeAddonLogo({
  src,
  alt = '',
  className = 'h-full w-full object-cover',
  fallbackIconClassName = 'h-5 w-5 text-muted-foreground',
}: {
  src?: string
  alt?: string
  className?: string
  fallbackIconClassName?: string
}) {
  const [hasError, setHasError] = useState(false)

  if (!src || hasError) {
    return <PuzzleIcon className={fallbackIconClassName} />
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => setHasError(true)}
    />
  )
}

export function AddonPlusBadge({
  compact = false,
  testId,
}: {
  compact?: boolean
  testId?: string
}) {
  return (
    <Badge
      variant="secondary"
      data-testid={testId}
      className={cn(
        'bg-primary/15 text-primary shrink-0 rounded-md border-transparent font-semibold',
        compact ? 'gap-1 px-2 py-0 text-[10px]' : 'gap-1 px-2.5 py-0.5 text-xs',
      )}
    >
      <Crown className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      Plus
    </Badge>
  )
}
