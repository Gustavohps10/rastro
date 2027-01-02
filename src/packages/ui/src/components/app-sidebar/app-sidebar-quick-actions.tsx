import { Bolt } from 'lucide-react'
import * as React from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { ModeToggle } from '@/components/mode-toggle'
import { useSidebar } from '@/components/ui/sidebar'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export type AppSidebarQuickActionsProps = React.HTMLAttributes<HTMLDivElement>

export function AppSidebarQuickActions({
  className,
  ...props
}: AppSidebarQuickActionsProps) {
  const { workspaceId } = useParams<{ workspaceId: string }>()
  const navigate = useNavigate()
  const { open } = useSidebar()

  if (!open) {
    return (
      <div
        className={cn(
          'flex w-full flex-col items-center gap-1 py-0.5 select-none',
          className,
        )}
        {...props}
      >
        <TooltipProvider delayDuration={200}>
          {/* Tema */}
          <Tooltip>
            <TooltipTrigger asChild>
              <div>
                <ModeToggle
                  aria-label="Alternar tema"
                  className="hover:bg-muted/70 text-muted-foreground hover:text-foreground size-8 cursor-pointer rounded-md border-transparent bg-transparent transition-colors [&_svg]:size-4"
                />
              </div>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs">
              Tema
            </TooltipContent>
          </Tooltip>

          {/* Configurações do Workspace */}
          {workspaceId && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/workspaces/${workspaceId}/settings`)
                  }
                  className="hover:bg-muted/70 text-muted-foreground hover:text-foreground flex size-8 cursor-pointer items-center justify-center rounded-md transition-colors"
                  aria-label="Configurações do Workspace"
                >
                  <Bolt className="size-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" className="text-xs">
                Configurações
              </TooltipContent>
            </Tooltip>
          )}
        </TooltipProvider>
      </div>
    )
  }

  if (!workspaceId) return null

  return (
    <div
      className={cn(
        'flex items-center gap-1.5 px-2 py-1 select-none',
        className,
      )}
      {...props}
    >
      <TooltipProvider delayDuration={300}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => navigate(`/workspaces/${workspaceId}/settings`)}
              className="hover:bg-muted/70 text-muted-foreground hover:text-foreground flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-xs transition-colors"
              aria-label="Configurações do Workspace"
            >
              <Bolt className="size-3.5 shrink-0 opacity-70" />
              <span className="truncate font-medium">
                Configurações do workspace
              </span>
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs">
            Configurações do Workspace
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>
  )
}
