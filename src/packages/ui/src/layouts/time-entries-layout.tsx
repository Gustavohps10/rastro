'use client'

import { CalendarDays, CalendarRange, List } from 'lucide-react'
import { NavLink, Outlet, useLocation, useParams } from 'react-router-dom'

import { cn } from '@/lib/utils'

export function TimeEntriesLayout() {
  const { workspaceId } = useParams()
  const location = useLocation()

  const nav = [
    {
      to: {
        pathname: `/workspaces/${workspaceId}/time-entries`,
        search: location.search,
      },
      label: 'Lista',
      icon: List,
      end: true,
    },
    {
      to: {
        pathname: `/workspaces/${workspaceId}/time-entries/calendar`,
        search: location.search,
      },
      label: 'Calendário',
      icon: CalendarDays,
      end: false,
    },
    {
      to: {
        pathname: `/workspaces/${workspaceId}/time-entries/timesheet`,
        search: location.search,
      },
      label: 'Semanal',
      icon: CalendarRange,
      end: false,
    },
  ]

  return (
    <div className="flex h-full flex-col">
      <div className="relative border-b">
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
                      <span className="bg-primary absolute bottom-0 left-0 h-[3px] w-full rounded-full" />
                    )}
                  </div>
                )}
              </NavLink>
            )
          })}
        </div>
      </div>

      <div className="flex-1 overflow-hidden pt-3">
        <Outlet />
      </div>
    </div>
  )
}
