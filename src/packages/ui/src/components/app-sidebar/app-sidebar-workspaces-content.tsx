import type { SidebarMenuItem as AddonSidebarMenuItem } from '@rastrokit/sdk'
import {
  AudioLines,
  ChartColumnBig,
  ChevronRight,
  Code2,
  Fingerprint,
  FolderGit2,
  GitMerge,
  GitPullRequest,
  Hourglass,
  Layers,
  Link2,
  ListChecks,
  ListTodo,
  Lock,
  type LucideIcon,
  MonitorCog,
  Puzzle as PuzzleIcon,
} from 'lucide-react'
import * as React from 'react'
import { useEffect, useState } from 'react'
import { NavLink, useLocation, useMatch, useParams } from 'react-router-dom'

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from '@/components/ui/sidebar'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useHostBridge } from '@/hooks'
import { cn } from '@/lib/utils'

export interface NavItem {
  title: string
  path: string
  icon: React.ComponentType<{ className?: string }>
  isBlocked?: boolean
  blockedReason?: string
  onClick?: () => void
  children?: NavItem[]
}

const personalItems: NavItem[] = [
  {
    title: 'Linha do Tempo',
    path: 'watch',
    icon: AudioLines,
  },
  {
    title: 'Tarefas',
    path: 'activities',
    icon: ListChecks,
    isBlocked: false,
    blockedReason: 'Em breve',
  },
  {
    title: 'Entrada de Tempo',
    path: 'time-entries',
    icon: Hourglass,
  },
  {
    title: 'Ponto',
    path: 'punch',
    icon: Fingerprint,
  },
  {
    title: 'Análises',
    path: 'analytics',
    icon: ChartColumnBig,
  },
  {
    title: 'Revisão de Código',
    path: 'code-review',
    icon: GitPullRequest,
  },
]

interface SidebarNavItemProps {
  item: NavItem
  workspaceId: string | undefined
  end?: boolean
  nested?: boolean
}

function SidebarNavItem({
  item,
  workspaceId,
  end = false,
  nested = false,
}: SidebarNavItemProps) {
  const { open } = useSidebar()
  const location = useLocation()
  const targetPath = `/workspaces/${workspaceId}/${item.path}`
  const isRouteActive = Boolean(useMatch({ path: targetPath, end }))

  if (item.isBlocked) {
    return <SidebarBlockedNavItem item={item} />
  }

  const Icon = item.icon
  const hasChildren = Boolean(item.children && item.children.length > 0)
  const isChildActive = Boolean(
    hasChildren &&
    item.children?.some((child) =>
      location.pathname.includes(`/workspaces/${workspaceId}/${child.path}`),
    ),
  )

  // Caso tenha subitens e a sidebar esteja colapsada (Modo Ícones) -> Abrir Popover/DropdownMenu
  if (hasChildren && !open) {
    return (
      <SidebarMenuItem className="flex w-full justify-center">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              className={cn(
                'hover:bg-muted/60 text-muted-foreground hover:text-foreground mx-auto flex size-8 cursor-pointer items-center justify-center rounded-md p-0 text-sm transition-colors',
                isChildActive &&
                  'bg-muted/80 text-foreground font-medium shadow-2xs',
              )}
            >
              <Icon
                className={cn(
                  'size-4 shrink-0 transition-colors',
                  isChildActive ? 'text-primary' : 'opacity-70',
                )}
              />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="right"
            align="start"
            sideOffset={12}
            className="w-48 p-1 shadow-lg"
          >
            <DropdownMenuLabel className="text-muted-foreground/80 px-2 py-1.5 font-mono text-[11px] font-semibold tracking-wider uppercase">
              {item.title}
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="my-1" />
            {item.children?.map((child) => {
              const ChildIcon = child.icon
              return (
                <DropdownMenuItem asChild key={child.path}>
                  <NavLink
                    to={`/workspaces/${workspaceId}/${child.path}`}
                    className={({ isActive }) =>
                      cn(
                        'flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-xs font-normal transition-colors',
                        isActive
                          ? 'bg-muted text-foreground font-medium'
                          : 'text-muted-foreground hover:text-foreground',
                      )
                    }
                  >
                    <ChildIcon className="size-3.5 opacity-70" />
                    <span>{child.title}</span>
                  </NavLink>
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    )
  }

  // Caso tenha subitens e a sidebar esteja expandida -> Collapsible com animação
  if (hasChildren && open) {
    return (
      <Collapsible defaultOpen className="group/nav-collapsible">
        <SidebarMenuItem className={nested ? 'ml-2' : undefined}>
          <CollapsibleTrigger asChild>
            <SidebarMenuButton
              className={cn(
                'hover:bg-muted/60 text-muted-foreground hover:text-foreground flex h-8.5 w-full items-center justify-between rounded-md px-2.5 text-sm transition-colors',
                isChildActive && 'bg-muted/80 text-foreground font-medium',
              )}
            >
              <div className="flex items-center gap-2.5">
                <Icon
                  className={cn(
                    'size-4 opacity-70',
                    isChildActive && 'text-primary',
                  )}
                />
                <span>{item.title}</span>
              </div>
              <ChevronRight className="text-muted-foreground/60 size-4 transition-transform group-data-[state=open]/nav-collapsible:rotate-90" />
            </SidebarMenuButton>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="mt-0.5 flex flex-col space-y-0.5">
              {item.children?.map((child) => (
                <SidebarNavItem
                  key={child.path}
                  item={child}
                  workspaceId={workspaceId}
                  nested
                />
              ))}
            </div>
          </CollapsibleContent>
        </SidebarMenuItem>
      </Collapsible>
    )
  }

  if (item.onClick) {
    return (
      <SidebarMenuItem
        className={cn(
          nested && open ? 'ml-2' : undefined,
          !open && 'flex w-full justify-center',
        )}
      >
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <SidebarMenuButton
                onClick={item.onClick}
                className={cn(
                  'hover:bg-muted/60 text-muted-foreground hover:text-foreground flex cursor-pointer items-center rounded-md text-sm transition-colors',
                  open
                    ? 'h-8.5 w-full justify-between px-2.5'
                    : 'mx-auto size-8 justify-center p-0',
                )}
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="size-4 shrink-0 opacity-70" />
                  {open && <span>{item.title}</span>}
                </div>
              </SidebarMenuButton>
            </TooltipTrigger>
            {!open && (
              <TooltipContent side="right" className="text-xs">
                {item.title}
              </TooltipContent>
            )}
          </Tooltip>
        </TooltipProvider>
      </SidebarMenuItem>
    )
  }

  return (
    <SidebarMenuItem
      className={cn(
        nested && open ? 'ml-2' : undefined,
        !open && 'flex w-full justify-center',
      )}
    >
      <TooltipProvider delayDuration={150}>
        <Tooltip>
          <TooltipTrigger asChild>
            <SidebarMenuButton
              asChild
              isActive={isRouteActive}
              className={cn(
                'hover:bg-muted/60 flex items-center rounded-md text-sm font-normal transition-colors select-none',
                open
                  ? 'h-8.5 w-full justify-start gap-2.5 px-2.5'
                  : 'mx-auto size-8 justify-center p-0',
                isRouteActive
                  ? 'bg-muted/80 text-foreground font-medium shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <NavLink to={targetPath} end={end}>
                <Icon
                  className={cn(
                    'size-4 shrink-0 transition-colors',
                    isRouteActive ? 'text-primary' : 'opacity-70',
                  )}
                />
                {open && <span className="truncate">{item.title}</span>}
              </NavLink>
            </SidebarMenuButton>
          </TooltipTrigger>
          {!open && (
            <TooltipContent side="right" className="text-xs">
              {item.title}
            </TooltipContent>
          )}
        </Tooltip>
      </TooltipProvider>
    </SidebarMenuItem>
  )
}

interface SidebarBlockedNavItemProps {
  item: NavItem
}

function SidebarBlockedNavItem({ item }: SidebarBlockedNavItemProps) {
  const { open } = useSidebar()
  const Icon = item.icon

  return (
    <SidebarMenuItem
      className={!open ? 'flex w-full justify-center' : undefined}
    >
      <TooltipProvider delayDuration={150}>
        <Tooltip>
          <TooltipTrigger asChild>
            <SidebarMenuButton
              disabled
              className={cn(
                'text-muted-foreground/40 flex cursor-not-allowed items-center rounded-md text-sm select-none hover:bg-transparent',
                open
                  ? 'h-8.5 justify-between px-2.5'
                  : 'mx-auto size-8 justify-center p-0',
              )}
            >
              <div className="flex items-center gap-2.5">
                <Icon className="size-4 shrink-0 opacity-40" />
                {open && <span>{item.title}</span>}
              </div>

              {open && <Lock className="size-3.5 opacity-50" />}
            </SidebarMenuButton>
          </TooltipTrigger>

          <TooltipContent side="right" className="text-xs">
            <p>
              {item.title} — {item.blockedReason ?? 'Bloqueado temporariamente'}
            </p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </SidebarMenuItem>
  )
}

interface SidebarNavItemsProps {
  items: NavItem[]
  workspaceId: string | undefined
  end?: boolean
  nested?: boolean
}

function SidebarNavItems({
  items,
  workspaceId,
  end = false,
  nested = false,
}: SidebarNavItemsProps) {
  const { open } = useSidebar()

  return (
    <SidebarMenu className={cn('gap-1', !open && 'items-center')}>
      {items.map((item) => (
        <SidebarNavItem
          key={item.path || item.title}
          item={item}
          workspaceId={workspaceId}
          end={end}
          nested={nested}
        />
      ))}
    </SidebarMenu>
  )
}

interface SidebarSectionProps {
  title: string
  children: React.ReactNode
}

function SidebarSection({ title, children }: SidebarSectionProps) {
  const { open } = useSidebar()

  return (
    <SidebarGroup className={cn('py-1', !open && 'px-0')}>
      {open ? (
        <SidebarGroupLabel className="text-muted-foreground/70 px-2.5 py-1.5 font-mono text-xs font-semibold tracking-wider uppercase">
          {title}
        </SidebarGroupLabel>
      ) : (
        <div className="bg-border/50 mx-auto my-1 h-px w-5" />
      )}

      <SidebarGroupContent className="pt-0.5">{children}</SidebarGroupContent>
    </SidebarGroup>
  )
}

const iconMap: Record<string, LucideIcon> = {
  Layers,
  Link2,
  ListTodo,
  FolderGit2,
  GitPullRequest,
  GitMerge,
  Code2,
  MonitorCog,
  Puzzle: PuzzleIcon,
}

function resolveIcon(name?: string): LucideIcon {
  if (name && iconMap[name]) {
    return iconMap[name]
  }
  return PuzzleIcon
}

function SidebarAddonSection({
  workspaceId,
}: {
  workspaceId: string | undefined
}) {
  const { open } = useSidebar()
  const location = useLocation()
  const bridge = useHostBridge()
  const [addonMenus, setAddonMenus] = useState<AddonSidebarMenuItem[]>([])

  useEffect(() => {
    let isMounted = true

    async function loadAddonMenus() {
      try {
        const [menusResponse, viewsResponse] = await Promise.all([
          bridge.addons.getSidebarMenus(),
          bridge.addons.listViews(),
        ])
        if (!isMounted) return

        const merged: AddonSidebarMenuItem[] = []
        if (menusResponse?.isSuccess && Array.isArray(menusResponse.data)) {
          merged.push(...menusResponse.data)
        }

        if (viewsResponse?.isSuccess && Array.isArray(viewsResponse.data)) {
          const sortedViews = [...viewsResponse.data].sort((a, b) => {
            let orderA = 100
            if (a.sidebar?.order !== undefined) {
              orderA = a.sidebar.order
            }

            let orderB = 100
            if (b.sidebar?.order !== undefined) {
              orderB = b.sidebar.order
            }

            return orderA - orderB
          })

          for (const view of sortedViews) {
            if (!view.sidebar) continue
            const id = `addon-view:${view.addonId}:${view.viewId}`
            if (merged.some((item) => item.id === id)) continue
            merged.push({
              id,
              label: view.sidebar.label,
              href: `/addons/${view.addonId}/${view.viewId}`,
              icon: view.sidebar.icon,
            })
          }
        }

        setAddonMenus(merged)
      } catch (err: unknown) {
        console.error('Erro ao carregar menus dos addons:', err)
      }
    }

    void loadAddonMenus()

    const unsubscribeInstalled = bridge.events?.on(
      'addons:installed-changed',
      () => {
        void loadAddonMenus()
      },
    )

    const unsubscribeFailures = bridge.events?.on(
      'addons:load-failures-changed',
      () => {
        void loadAddonMenus()
      },
    )

    return () => {
      isMounted = false
      unsubscribeInstalled?.()
      unsubscribeFailures?.()
    }
  }, [bridge])

  if (addonMenus.length === 0) return null

  return (
    <SidebarSection title="Extensões">
      <SidebarMenu className={cn('gap-1', !open && 'items-center')}>
        {addonMenus.map((menu) => {
          const Icon = resolveIcon(menu.icon)
          const hasChildren = Boolean(menu.children && menu.children.length > 0)
          const isChildActive = Boolean(
            hasChildren &&
            menu.children?.some((sub) =>
              location.pathname.includes(
                `/workspaces/${workspaceId}${sub.href}`,
              ),
            ),
          )

          // 1. Caso com filhos e sidebar colapsada (Modo Ícones) -> DropdownMenu Popover flutuante
          if (hasChildren && !open) {
            return (
              <SidebarMenuItem
                key={menu.id}
                className="flex w-full justify-center"
              >
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <SidebarMenuButton
                      className={cn(
                        'hover:bg-muted/60 text-muted-foreground hover:text-foreground mx-auto flex size-8 cursor-pointer items-center justify-center rounded-md p-0 text-sm transition-colors',
                        isChildActive &&
                          'bg-muted/80 text-foreground font-medium shadow-2xs',
                      )}
                    >
                      <Icon
                        className={cn(
                          'size-4 shrink-0 transition-colors',
                          isChildActive ? 'text-primary' : 'opacity-70',
                        )}
                      />
                    </SidebarMenuButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    side="right"
                    align="start"
                    sideOffset={12}
                    className="w-48 p-1 shadow-lg"
                  >
                    <DropdownMenuLabel className="text-muted-foreground/80 px-2 py-1.5 font-mono text-[11px] font-semibold tracking-wider uppercase">
                      {menu.label}
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator className="my-1" />
                    {menu.children?.map((sub) => {
                      const SubIcon = resolveIcon(sub.icon)
                      return (
                        <DropdownMenuItem asChild key={sub.id}>
                          <NavLink
                            to={{
                              pathname: `/workspaces/${workspaceId}${sub.href}`,
                              search: location.search,
                            }}
                            className={({ isActive }) =>
                              cn(
                                'flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-xs font-normal transition-colors',
                                isActive
                                  ? 'bg-muted text-foreground font-medium'
                                  : 'text-muted-foreground hover:text-foreground',
                              )
                            }
                          >
                            <SubIcon className="size-3.5 opacity-70" />
                            <span>{sub.label}</span>
                          </NavLink>
                        </DropdownMenuItem>
                      )
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              </SidebarMenuItem>
            )
          }

          // 2. Caso com filhos e sidebar expandida -> Collapsible com animação
          if (hasChildren && open) {
            return (
              <Collapsible
                key={menu.id}
                defaultOpen
                className="group/addon-menu"
              >
                <SidebarMenuItem>
                  <CollapsibleTrigger asChild>
                    <SidebarMenuButton
                      className={cn(
                        'hover:bg-muted/60 text-muted-foreground hover:text-foreground flex h-8.5 w-full items-center justify-between rounded-md px-2.5 text-sm transition-colors',
                        isChildActive &&
                          'bg-muted/80 text-foreground font-medium',
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon
                          className={cn(
                            'size-4 opacity-70',
                            isChildActive && 'text-primary',
                          )}
                        />
                        <span>{menu.label}</span>
                      </div>
                      <ChevronRight className="text-muted-foreground/60 size-4 transition-transform group-data-[state=open]/addon-menu:rotate-90" />
                    </SidebarMenuButton>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <SidebarMenuSub>
                      {menu.children?.map((sub) => {
                        const SubIcon = resolveIcon(sub.icon)
                        return (
                          <SidebarMenuSubItem key={sub.id}>
                            <SidebarMenuSubButton asChild>
                              <NavLink
                                to={{
                                  pathname: `/workspaces/${workspaceId}${sub.href}`,
                                  search: location.search,
                                }}
                                className={({ isActive }) =>
                                  cn(
                                    'hover:bg-muted/60 flex h-8 items-center gap-2 rounded-md px-2.5 text-[13px] font-normal transition-colors select-none',
                                    isActive
                                      ? 'bg-muted/80 text-foreground font-medium shadow-2xs'
                                      : 'text-muted-foreground hover:text-foreground',
                                  )
                                }
                              >
                                <SubIcon className="size-3.5 opacity-60" />
                                <span>{sub.label}</span>
                              </NavLink>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        )
                      })}
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </SidebarMenuItem>
              </Collapsible>
            )
          }

          // 3. Item simples sem filhos
          const addonTargetPath = `/workspaces/${workspaceId}${menu.href ?? ''}`
          const isAddonActive =
            location.pathname === addonTargetPath ||
            location.pathname.startsWith(`${addonTargetPath}/`)

          return (
            <SidebarMenuItem
              key={menu.id}
              className={!open ? 'flex w-full justify-center' : undefined}
            >
              <TooltipProvider delayDuration={150}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <SidebarMenuButton
                      asChild
                      isActive={isAddonActive}
                      className={cn(
                        'hover:bg-muted/60 flex items-center rounded-md text-sm font-normal transition-colors select-none',
                        open
                          ? 'h-8.5 w-full justify-start gap-2.5 px-2.5'
                          : 'mx-auto size-8 justify-center p-0',
                        isAddonActive
                          ? 'bg-muted/80 text-foreground font-medium shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <NavLink
                        to={{
                          pathname: addonTargetPath,
                          search: location.search,
                        }}
                      >
                        <Icon
                          className={cn(
                            'size-4 shrink-0 transition-colors',
                            isAddonActive ? 'text-primary' : 'opacity-70',
                          )}
                        />
                        {open && <span className="truncate">{menu.label}</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </TooltipTrigger>
                  {!open && (
                    <TooltipContent side="right" className="text-xs">
                      {menu.label}
                    </TooltipContent>
                  )}
                </Tooltip>
              </TooltipProvider>
            </SidebarMenuItem>
          )
        })}
      </SidebarMenu>
    </SidebarSection>
  )
}

export function AppSidebarWorkspacesContent() {
  const { workspaceId } = useParams<{
    workspaceId: string
  }>()

  return (
    <div className="flex flex-col gap-1.5 py-1">
      <SidebarSection title="Pessoal">
        <SidebarNavItems items={personalItems} workspaceId={workspaceId} />
      </SidebarSection>

      <SidebarAddonSection workspaceId={workspaceId} />
    </div>
  )
}
