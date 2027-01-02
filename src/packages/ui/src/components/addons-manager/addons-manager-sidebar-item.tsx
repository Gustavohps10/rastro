import { Loader2 } from 'lucide-react'
import React from 'react'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

import type { SidebarSection } from './addons-manager-view'

export interface AddonsManagerSidebarItemProps {
  id: SidebarSection
  label: string
  icon: React.ComponentType<{ className?: string }>
  isSelected: boolean
  isFailureServiceError: boolean
  failuresCount: number
  updatesCount: number
  activeJobsCount: number
  onSelect: (section: SidebarSection) => void
}

export function AddonsManagerSidebarItem({
  id,
  label,
  icon: IconComponent,
  isSelected,
  isFailureServiceError,
  failuresCount,
  updatesCount,
  activeJobsCount,
  onSelect,
}: AddonsManagerSidebarItemProps) {
  return (
    <button
      type="button"
      data-testid={`addons-manager-tab-${id}`}
      onClick={() => onSelect(id)}
      className={cn(
        'flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors',
        isSelected
          ? 'bg-accent text-accent-foreground font-semibold shadow-xs'
          : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <IconComponent
          className={cn(
            'size-4 shrink-0',
            isSelected ? 'text-primary' : 'opacity-70',
          )}
        />
        <span className="truncate">{label}</span>
      </div>
      {id === 'installed' && isFailureServiceError && (
        <Badge
          variant="destructive"
          className="h-4 px-1.5 py-0 text-[10px] font-bold"
        >
          !
        </Badge>
      )}
      {id === 'installed' && !isFailureServiceError && failuresCount > 0 && (
        <Badge
          variant="destructive"
          className="h-4 px-1.5 py-0 text-[10px] font-bold"
        >
          {failuresCount}
        </Badge>
      )}
      {id === 'updates' && updatesCount > 0 && (
        <Badge
          variant="secondary"
          className="border-primary/20 bg-primary/10 text-primary h-4 px-1.5 py-0 text-[10px] font-bold"
        >
          {updatesCount}
        </Badge>
      )}
      {id === 'queue' && activeJobsCount > 0 && (
        <Badge
          variant="secondary"
          data-testid="addons-queue-active-badge"
          className="border-primary/20 bg-primary/10 text-primary h-4 gap-1 px-1.5 py-0 text-[10px] font-bold"
        >
          <Loader2 className="size-2.5 animate-spin" />
          {activeJobsCount}
        </Badge>
      )}
    </button>
  )
}
