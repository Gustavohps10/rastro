import type { LucideIcon } from 'lucide-react'
import { NavLink, type To } from 'react-router-dom'

import { cn } from '@/lib/utils'

export type WorkspaceTab =
  | {
      to: To
      label: string
      icon: LucideIcon
      end: boolean
    }
  | {
      label: string
      icon: LucideIcon
      isActive: boolean
      onClick: () => void
    }

function WorkspaceTabLabel({
  icon: Icon,
  label,
  isActive,
}: {
  icon: LucideIcon
  label: string
  isActive: boolean
}) {
  return (
    <div
      className={cn(
        'relative flex items-center gap-2 px-3.5 py-2.5 text-sm font-bold tracking-tighter transition-colors',
        isActive
          ? 'text-foreground'
          : 'text-muted-foreground hover:text-foreground',
      )}
    >
      <Icon size={16} />
      {label}
      {isActive && (
        <span className="bg-primary absolute bottom-0 left-0 h-[3px] w-full rounded-full" />
      )}
    </div>
  )
}

export function WorkspaceSubnav({
  label,
  tabs,
}: {
  label: string
  tabs: WorkspaceTab[]
}) {
  return (
    <nav aria-label={label} className="relative shrink-0 border-b">
      <div className="relative flex flex-wrap">
        {tabs.map((tab) => {
          if ('to' in tab) {
            return (
              <NavLink key={tab.label} to={tab.to} end={tab.end}>
                {({ isActive }) => (
                  <WorkspaceTabLabel
                    icon={tab.icon}
                    label={tab.label}
                    isActive={isActive}
                  />
                )}
              </NavLink>
            )
          }

          return (
            <button
              key={tab.label}
              type="button"
              onClick={tab.onClick}
              aria-pressed={tab.isActive}
              className="cursor-pointer bg-transparent p-0"
            >
              <WorkspaceTabLabel
                icon={tab.icon}
                label={tab.label}
                isActive={tab.isActive}
              />
            </button>
          )
        })}
      </div>
    </nav>
  )
}
