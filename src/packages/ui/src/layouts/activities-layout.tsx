'use client'

import { motion } from 'framer-motion'
import { ClipboardList, LayoutGrid } from 'lucide-react'
import { NavLink, Outlet, useLocation, useParams } from 'react-router-dom'

import { cn } from '@/lib/utils'

export function ActivitiesLayout() {
  const { workspaceId } = useParams()
  const location = useLocation()

  const nav = [
    {
      to: {
        pathname: `/workspaces/${workspaceId}/activities`,
        search: location.search,
      },
      label: 'Área de Trabalho',
      icon: LayoutGrid,
      end: true,
    },
    {
      to: {
        pathname: `/workspaces/${workspaceId}/activities/backlog`,
        search: location.search,
      },
      label: 'Backlog',
      icon: ClipboardList,
      end: false,
    },
  ]

  return (
    <div className="flex h-full min-w-0 flex-col">
      <div className="relative shrink-0 border-b">
        <div className="relative flex">
          {nav.map((n) => {
            const Icon = n.icon
            return (
              <NavLink key={n.to.pathname} to={n.to} end={n.end}>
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
                        layoutId="activeTab"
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
      </div>

      <div className="min-w-0 flex-1 overflow-hidden pt-3">
        <Outlet />
      </div>
    </div>
  )
}
