import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

export interface DottedCanvasProps extends ComponentProps<'div'> {
  showGridAndBackground?: boolean
}

export function DottedCanvas({
  className,
  style,
  showGridAndBackground = true,
  ...props
}: DottedCanvasProps) {
  let surfaceClass = 'w-full min-w-0'
  let gridStyle: React.CSSProperties | undefined = style

  if (showGridAndBackground) {
    surfaceClass =
      'border-border/60 bg-muted/15 w-full min-w-0 rounded-lg border'
    gridStyle = {
      backgroundImage:
        'radial-gradient(color-mix(in oklab, var(--muted-foreground) 24%, transparent) 1px, transparent 1px)',
      backgroundSize: '18px 18px',
      ...style,
    }
  }

  return (
    <div {...props} className={cn(surfaceClass, className)} style={gridStyle} />
  )
}
