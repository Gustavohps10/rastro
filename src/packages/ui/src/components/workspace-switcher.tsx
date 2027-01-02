'use client'

import type { WorkspaceViewModel } from '@rastrokit/shared/view-models'
import { Check, ChevronsUpDown, LayoutGridIcon, PlusIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useHostBridge } from '@/hooks/use-host-bridge'
import { useTimerSettings } from '@/hooks/use-timer-settings'
import { cn } from '@/lib/utils'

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

  const [firstSection] = subParts
  if (firstSection === 'analytics') {
    return `/workspaces/${targetWorkspaceId}/analytics`
  }

  return `/workspaces/${targetWorkspaceId}/${subParts.join('/')}`
}

export interface WorkspaceSwitcherProps {
  onNewWorkspaceClick?: () => void
}

export function WorkspaceSwitcher({
  onNewWorkspaceClick,
}: WorkspaceSwitcherProps) {
  const { workspace: currentWorkspace, workspaces } = useWorkspace()
  const location = useLocation()
  const navigate = useNavigate()
  const bridge = useHostBridge()
  const setSelectedWorkspaceId = useTimerSettings(
    (s) => s.setSelectedWorkspaceId,
  )

  const [popoverOpen, setPopoverOpen] = useState(false)
  const [pendingWorkspace, setPendingWorkspace] =
    useState<WorkspaceViewModel | null>(null)

  const configuredWorkspaces = useMemo(() => {
    return workspaces.filter((item) => item.status === 'configured')
  }, [workspaces])

  const handleSelectWorkspace = (target: WorkspaceViewModel) => {
    setPopoverOpen(false)
    if (!currentWorkspace) {
      setSelectedWorkspaceId(target.id)
      bridge.events.emit('workspace:switched', {
        workspaceId: target.id,
      })
      navigate(`/workspaces/${target.id}/time-entries`)
      return
    }

    if (target.id === currentWorkspace.id) return

    setPendingWorkspace(target)
  }

  const handleConfirmSwitch = () => {
    if (pendingWorkspace === null) return

    const target = pendingWorkspace
    setPendingWorkspace(null)
    setSelectedWorkspaceId(target.id)
    bridge.events.emit('workspace:switched', {
      workspaceId: target.id,
    })

    const targetPath = resolveWorkspaceSwitchPath(location.pathname, target.id)
    navigate(targetPath)
  }

  const handleNewWorkspace = () => {
    setPopoverOpen(false)
    if (onNewWorkspaceClick) {
      onNewWorkspaceClick()
    }
  }

  const hasCurrentWorkspace = Boolean(currentWorkspace)
  const displayName = currentWorkspace?.name ?? 'Selecione um workspace'

  return (
    <>
      <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            role="combobox"
            aria-expanded={popoverOpen}
            aria-controls="workspace-switcher-list"
            aria-label={
              hasCurrentWorkspace
                ? `Trocar workspace: ${displayName}`
                : 'Selecionar workspace'
            }
            data-testid="workspace-switcher-trigger"
            className="border-border/70 bg-card hover:bg-accent/80 hover:border-border text-foreground flex h-6.5 max-w-[220px] cursor-pointer items-center gap-1.5 rounded-md border py-0.5 pr-1.5 pl-1 text-xs font-medium shadow-2xs transition-colors duration-150 [-webkit-tap-highlight-color:transparent]"
          >
            <Avatar className="bg-muted size-4.5 shrink-0 rounded-[4px] border-none">
              <AvatarImage
                src={currentWorkspace?.avatarUrl}
                alt={displayName}
                className="h-full w-full rounded-[4px] object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
              />
              <AvatarFallback className="bg-muted text-muted-foreground flex h-full w-full items-center justify-center rounded-[4px]">
                <LayoutGridIcon className="size-3" strokeWidth={1.75} />
              </AvatarFallback>
            </Avatar>

            <span
              className={cn(
                'truncate leading-none',
                !hasCurrentWorkspace && 'text-muted-foreground font-normal',
              )}
            >
              {displayName}
            </span>

            <ChevronsUpDown
              className="text-muted-foreground size-3 shrink-0 opacity-75"
              strokeWidth={1.75}
            />
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          sideOffset={6}
          className="w-64 overflow-hidden p-0"
        >
          <Command>
            <CommandInput
              placeholder="Buscar workspace..."
              className="h-9 text-xs"
            />
            <CommandList
              id="workspace-switcher-list"
              className="max-h-60 overscroll-contain"
            >
              <CommandEmpty className="text-muted-foreground py-4 text-center text-xs">
                Nenhum workspace encontrado.
              </CommandEmpty>

              <CommandGroup heading="Workspaces">
                {configuredWorkspaces.map((item) => {
                  const isCurrent = currentWorkspace?.id === item.id

                  return (
                    <CommandItem
                      key={item.id}
                      value={`${item.name} ${item.id}`}
                      data-testid={`workspace-switcher-item-${item.id}`}
                      onSelect={() => handleSelectWorkspace(item)}
                      className="flex cursor-pointer items-center justify-between gap-2 px-2 py-1.5"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Avatar className="bg-muted size-5 shrink-0 rounded-sm border-none">
                          <AvatarImage
                            src={item.avatarUrl}
                            alt={item.name}
                            className="h-full w-full rounded-sm object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                          />
                          <AvatarFallback className="bg-muted text-muted-foreground flex h-full w-full items-center justify-center rounded-sm">
                            <LayoutGridIcon
                              className="size-3"
                              strokeWidth={1.75}
                            />
                          </AvatarFallback>
                        </Avatar>

                        <span className="truncate text-xs font-medium">
                          {item.name}
                        </span>
                      </div>

                      <Check
                        className={cn(
                          'text-primary size-3.5 shrink-0',
                          isCurrent ? 'opacity-100' : 'opacity-0',
                        )}
                        strokeWidth={2}
                      />
                    </CommandItem>
                  )
                })}
              </CommandGroup>
            </CommandList>

            {onNewWorkspaceClick && (
              <div className="border-border/60 bg-muted/20 border-t p-1.5">
                <button
                  type="button"
                  data-testid="workspace-switcher-new-btn"
                  onClick={handleNewWorkspace}
                  className="hover:bg-accent text-foreground flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium transition-colors"
                >
                  <span className="border-border text-muted-foreground flex size-5 shrink-0 items-center justify-center rounded-sm border border-dashed">
                    <PlusIcon className="size-3" strokeWidth={2} />
                  </span>
                  <span>Criar novo workspace</span>
                </button>
              </div>
            )}
          </Command>
        </PopoverContent>
      </Popover>

      <AlertDialog
        open={pendingWorkspace !== null}
        onOpenChange={(open) => {
          if (!open) setPendingWorkspace(null)
        }}
      >
        <AlertDialogContent data-testid="workspace-switch-confirm-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Trocar de workspace?</AlertDialogTitle>
            <AlertDialogDescription>
              {currentWorkspace
                ? `Você está em "${currentWorkspace.name}". Deseja realmente trocar para "${pendingWorkspace?.name ?? ''}"?`
                : `Deseja abrir o workspace "${pendingWorkspace?.name ?? ''}"?`}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              data-testid="workspace-switch-confirm-btn"
              onClick={handleConfirmSwitch}
            >
              Trocar workspace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
