import { motion } from 'framer-motion'
import type { LucideIcon } from 'lucide-react'
import { NavLink, type To } from 'react-router-dom'

import { cn } from '@/lib/utils'

interface WorkspaceTab {
  to: To
  label: string
  icon: LucideIcon
  end: boolean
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
        {tabs.map((n) => {
          const Icon = n.icon
          return (
            <NavLink key={n.label} to={n.to} end={n.end}>
              {({ isActive }) => (
                <div
                  className={cn(
                    'relative flex items-center gap-2 px-3.5 py-2.5 text-sm font-bold tracking-tighter transition-colors',
                    isActive
                      ? 'text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon size={16} />
                  {n.label}
                  {isActive && (
                    <motion.span
                      layoutId={label}
                      className="bg-primary absolute bottom-0 left-0 h-[3px] w-full rounded-full"
                      transition={{
                        type: 'spring',
                        stiffness: 300,
                        damping: 30,
                      }}
                    />
                  )}
                </div>
              )}
            </NavLink>
          )
        })}
      </div>
    </nav>
  )
}
