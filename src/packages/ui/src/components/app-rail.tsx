'use client'

import { cva } from 'class-variance-authority'
import { motion } from 'framer-motion'
import {
  Compass,
  HomeIcon,
  LayoutGridIcon,
  PlusIcon,
  Settings,
} from 'lucide-react'
import { useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useHostBridge } from '@/hooks'
import { useTimerSettings } from '@/hooks/use-timer-settings'
import { cn } from '@/lib/utils'

const sidebarButtonVariants = cva(
  'group relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg shadow-sm transition-colors duration-150',
  {
    variants: {
      isActive: {
        true: 'bg-primary text-primary-foreground',
        false:
          'bg-background text-muted-foreground hover:bg-muted hover:text-foreground',
      },
    },
    defaultVariants: {
      isActive: false,
    },
  },
)

interface IndicatorProps {
  isActive: boolean
  isHovered: boolean
}

function RailIndicators({ isActive, isHovered }: IndicatorProps) {
  return (
    <>
      {/* Barra de Seleção Principal: Desliza apenas entre itens ativos */}
      {isActive && (
        <motion.span
          layoutId="active-indicator"
          className="bg-primary absolute top-0 -left-3.5 z-20 h-10 w-1 rounded-r-md"
          transition={{
            type: 'spring',
            stiffness: 350,
            damping: 28,
          }}
        />
      )}

      {/* Indicador de Hover: Desliza acompanhando o mouse apenas em itens inativos */}
      {!isActive && isHovered && (
        <motion.span
          layoutId="hover-indicator"
          className="bg-muted-foreground/40 absolute top-3 -left-3.5 z-10 h-4 w-1 rounded-r-md"
          transition={{
            type: 'spring',
            stiffness: 400,
            damping: 30,
          }}
        />
      )}
    </>
  )
}

function resolveWorkspaceSwitchPath(
  currentPathname: string,
  targetWorkspaceId: string,
): string {
  if (!currentPathname.startsWith('/workspaces/')) {
    return `/workspaces/${targetWorkspaceId}`
  }

  const parts = currentPathname.split('/')
  const subParts = parts.slice(3).filter(Boolean)
  if (subParts.length === 0) {
    return `/workspaces/${targetWorkspaceId}`
  }

  if (subParts[0] === 'analytics') {
    return `/workspaces/${targetWorkspaceId}/analytics`
  }

  return `/workspaces/${targetWorkspaceId}/${subParts.join('/')}`
}

export function AppRail({
  onNewWorkspaceClick,
  onSettingsClick,
  onAddonsClick,
}: {
  onNewWorkspaceClick: () => void
  onSettingsClick: () => void
  onAddonsClick?: () => void
}) {
  const { workspaces } = useWorkspace()
  const location = useLocation()
  const navigate = useNavigate()
  const bridge = useHostBridge()
  const { setSelectedWorkspaceId } = useTimerSettings()
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  return (
    <nav
      onMouseLeave={() => setHoveredId(null)}
      className="relative flex h-full w-[72px] shrink-0 flex-col items-center gap-3 py-4 select-none"
    >
      {/* Home */}
      <NavLink
        to="/workspaces"
        end
        aria-label="Início"
        title="Workspaces"
        data-testid="app-rail-home-btn"
        onMouseEnter={() => setHoveredId('home')}
        className={({ isActive }) =>
          cn(
            sidebarButtonVariants({
              isActive: isActive || location.pathname === '/',
            }),
            'shrink-0',
          )
        }
      >
        {({ isActive }) => {
          const isHomeActive = isActive || location.pathname === '/'

          return (
            <>
              <RailIndicators
                isActive={isHomeActive}
                isHovered={hoveredId === 'home'}
              />
              <HomeIcon className="size-5" />
            </>
          )
        }}
      </NavLink>

      <hr className="border-border w-8 border-t" />

      {/* Workspaces */}
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-3 overflow-x-hidden overflow-y-auto">
        {workspaces
          .filter((w) => w.status === 'configured')
          .map((workspace) => {
            const targetPath = resolveWorkspaceSwitchPath(
              location.pathname,
              workspace.id,
            )
            const isWorkspaceActive =
              location.pathname === `/workspaces/${workspace.id}` ||
              location.pathname.startsWith(`/workspaces/${workspace.id}/`)

            const baseWorkspacePath = `/workspaces/${workspace.id}`

            return (
              <NavLink
                key={workspace.id}
                to={baseWorkspacePath}
                aria-label={workspace.name}
                title={workspace.name}
                onClick={(event) => {
                  setSelectedWorkspaceId(workspace.id)
                  bridge.events.emit('workspace:switched', {
                    workspaceId: workspace.id,
                  })

                  if (!isWorkspaceActive && targetPath !== baseWorkspacePath) {
                    event.preventDefault()
                    navigate(targetPath)
                  }
                }}
                onMouseEnter={() => setHoveredId(workspace.id)}
                className={cn(
                  'group bg-background text-muted-foreground hover:text-foreground relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg shadow-sm transition-colors duration-150',
                  isWorkspaceActive && 'text-foreground',
                )}
              >
                <RailIndicators
                  isActive={isWorkspaceActive}
                  isHovered={hoveredId === workspace.id}
                />

                <div className="h-full w-full overflow-hidden rounded-lg">
                  <Avatar className="bg-background h-full w-full rounded-lg border-none">
                    <AvatarImage
                      src={workspace.avatarUrl}
                      alt={workspace.name}
                      className="h-full w-full object-cover"
                    />
                    <AvatarFallback className="bg-muted text-muted-foreground flex h-full w-full items-center justify-center rounded-lg">
                      <LayoutGridIcon className="size-5" />
                    </AvatarFallback>
                  </Avatar>
                </div>
              </NavLink>
            )
          })}
      </div>

      <div className="flex shrink-0 flex-col items-center gap-3">
        <hr className="border-border w-8 border-t" />

        <button
          data-testid="app-rail-new-workspace-btn"
          aria-label="Novo Workspace"
          onClick={onNewWorkspaceClick}
          onMouseEnter={() => setHoveredId('new-workspace')}
          className={cn(sidebarButtonVariants(), 'shrink-0')}
        >
          <RailIndicators
            isActive={false}
            isHovered={hoveredId === 'new-workspace'}
          />
          <PlusIcon className="size-5" />
        </button>

        <button
          onClick={onAddonsClick}
          aria-label="Gerenciar Addons"
          data-testid="app-rail-addons-btn"
          onMouseEnter={() => setHoveredId('explore')}
          className={cn(sidebarButtonVariants(), 'shrink-0')}
        >
          <RailIndicators
            isActive={false}
            isHovered={hoveredId === 'explore'}
          />
          <Compass className="size-5" />
        </button>
        <button
          onClick={onSettingsClick}
          onMouseEnter={() => setHoveredId('settings')}
          aria-label="Configurações"
          data-testid="app-rail-settings-btn"
          className={sidebarButtonVariants()}
        >
          <RailIndicators
            isActive={false}
            isHovered={hoveredId === 'settings'}
          />
          <Settings className="size-5" />
        </button>
      </div>
    </nav>
  )
}
