'use client'

import { ClipboardList, LayoutGrid } from 'lucide-react'
import { Outlet, useLocation, useParams } from 'react-router-dom'

import { WorkspaceSubnav } from '@/components/workspace-subnav'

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
      <WorkspaceSubnav label="Guias de tarefas" tabs={nav} />

      <div className="min-w-0 flex-1 overflow-hidden pt-3">
        <Outlet />
      </div>
    </div>
  )
}
