import {
  ChartColumnBig,
  Eye,
  Fingerprint,
  Hourglass,
  LayoutDashboard,
  ListChecks,
  Puzzle,
  ShieldCheck,
} from 'lucide-react'
import {
  Outlet,
  useLocation,
  useMatch,
  useOutletContext,
  useParams,
} from 'react-router'

import {
  AppSidebar,
  AppSidebarContent,
  AppSidebarFooter,
  AppSidebarHeader,
  AppSidebarWorkspacesContent,
  AppSidebarWorkspacesFooter,
  PageHeaderBreadcrumb,
} from '@/components'
import { AppSidebarDefaultHeader } from '@/components/app-sidebar/app-sidebar-default-header'
import { AgentActionsProvider } from '@/components/time-bar/agent-actions-context'
import { UltimateTimeTracker } from '@/components/time-bar/ultimate-entry-bar'
import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { WorkspaceSwitcher } from '@/components/workspace-switcher'
import { useAddonViews } from '@/hooks/use-addon-views'
import { useCurrentWidgetPosition } from '@/hooks/use-timer-settings'
import { resolveLucideIcon } from '@/lib/lucide-icon'
import { PerfProfiler } from '@/lib/perf-telemetry'
import { cn } from '@/lib/utils'
import { TimeEntryProvider } from '@/stores/timeEntryStore'

interface WorkspaceOutletContext {
  openWorkspaceDialog?: () => void
}

export function WorkspaceLayout() {
  const { workspaceId } = useParams<{ workspaceId: string }>()
  const outletContext = useOutletContext<WorkspaceOutletContext | undefined>()
  const [widgetPosition] = useCurrentWidgetPosition()
  const location = useLocation()
  const addonViewMatch = useMatch(
    '/workspaces/:workspaceId/addons/:addonId/:viewId',
  )
  const { data: addonViews } = useAddonViews()
  const isAddonView = addonViewMatch !== null

  const getBreadcrumbItems = () => {
    const base = [
      {
        label: 'Workspace',
        href: '/workspaces',
      },
      {
        label: 'Seletor de workspace',
        render: (
          <WorkspaceSwitcher
            onNewWorkspaceClick={outletContext?.openWorkspaceDialog}
          />
        ),
      },
    ]

    if (addonViewMatch !== null) {
      const { addonId, viewId } = addonViewMatch.params
      const view = addonViews?.find(
        (item) => item.addonId === addonId && item.viewId === viewId,
      )
      if (view === undefined) return [...base, { label: 'Extensões' }]

      return [
        ...base,
        { label: 'Extensões' },
        { label: view.title, icon: resolveLucideIcon(view.sidebar?.icon) },
      ]
    }

    if (location.pathname.includes('analytics')) {
      return [
        ...base,
        { label: 'Pessoal' },
        { label: 'Analytics', icon: ChartColumnBig },
      ]
    }

    if (location.pathname.endsWith('/quality')) {
      return [
        ...base,
        { label: 'Pessoal' },
        { label: 'Qualidade', icon: ShieldCheck },
      ]
    }

    if (location.pathname.includes('time-entries')) {
      return [
        ...base,
        { label: 'Pessoal' },
        { label: 'Entrada de Tempo', icon: Hourglass },
      ]
    }
    if (location.pathname.includes('/watch')) {
      return [...base, { label: 'Pessoal' }, { label: 'Observar', icon: Eye }]
    }
    if (location.pathname.includes('activities')) {
      return [
        ...base,
        { label: 'Pessoal' },
        { label: 'Tarefas', icon: ListChecks },
      ]
    }
    if (location.pathname.includes('calendar')) {
      return [...base, { label: 'Pessoal' }, { label: 'Calendário' }]
    }
    if (location.pathname.includes('punch')) {
      return [
        ...base,
        { label: 'Pessoal' },
        { label: 'Ponto', icon: Fingerprint },
      ]
    }
    if (location.pathname.includes('addons')) {
      return [
        ...base,
        { label: 'Integrações' },
        { label: 'Addons', icon: Puzzle },
      ]
    }
    if (location.pathname.includes('settings')) {
      return [...base, { label: 'Configurações' }]
    }
    if (location.pathname.includes('team')) {
      return [
        ...base,
        { label: 'Time' },
        { label: 'Visão Geral', icon: LayoutDashboard },
      ]
    }
    if (location.pathname.includes('members')) {
      return [...base, { label: 'Time' }, { label: 'Membros' }]
    }
    return [...base, { label: 'Visão Geral', icon: LayoutDashboard }]
  }

  const breadcrumbItems = getBreadcrumbItems()

  return (
    <PerfProfiler id="WorkspaceLayout">
      <TimeEntryProvider>
        <AgentActionsProvider workspaceId={workspaceId}>
          <SidebarProvider
            defaultOpen={true}
            className="h-full min-h-0 flex-1 overflow-hidden"
          >
            <PerfProfiler id="AppSidebar">
              <AppSidebar>
                <AppSidebarHeader>
                  <AppSidebarDefaultHeader />
                </AppSidebarHeader>

                <AppSidebarContent>
                  <AppSidebarWorkspacesContent />
                </AppSidebarContent>

                <AppSidebarFooter>
                  <AppSidebarWorkspacesFooter />
                </AppSidebarFooter>
              </AppSidebar>
            </PerfProfiler>

            <main className="flex h-full flex-1 flex-col overflow-hidden">
              {/* Barra Superior Twenty com Sidebar Trigger e Breadcrumbs (topo contínuo de ponta a ponta) */}
              <div className="border-border/60 bg-background/95 z-20 flex h-10 shrink-0 items-center justify-between border-b px-3 backdrop-blur-sm select-none">
                <div className="flex min-w-0 items-center gap-2">
                  <SidebarTrigger className="hover:bg-muted/70 text-muted-foreground hover:text-foreground h-6.5 w-6.5 rounded-md transition-colors" />
                  <div className="bg-border/60 h-3.5 w-px" />
                  <PageHeaderBreadcrumb items={breadcrumbItems} />
                </div>
              </div>

              {/* Área de Trabalho abaixo dos Breadcrumbs */}
              <div className="flex min-h-0 flex-1 flex-row overflow-hidden">
                {/* Coluna Central: Timer (Topo/Rodapé) + Conteúdo Principal */}
                <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
                  {/* 1. TOPO */}
                  {widgetPosition === 'top' && (
                    <div
                      data-testid="workspace-timebar"
                      data-position="top"
                      data-widget-drag-boundary
                      className="bg-background z-10 shrink-0 border-b px-2 py-2 shadow-sm"
                    >
                      <PerfProfiler id="UltimateTimeTracker">
                        <UltimateTimeTracker />
                      </PerfProfiler>
                    </div>
                  )}

                  <div className="flex min-h-0 flex-1 overflow-hidden">
                    {/* 2. ESQUERDA */}
                    {widgetPosition === 'left' && (
                      <div
                        data-testid="workspace-timebar"
                        data-position="left"
                        data-widget-drag-boundary
                        className="bg-background z-10 flex h-full shrink-0 border-r shadow-sm"
                      >
                        <PerfProfiler id="UltimateTimeTracker">
                          <UltimateTimeTracker />
                        </PerfProfiler>
                      </div>
                    )}

                    {/* CENTRO */}
                    <div
                      data-testid="workspace-content"
                      className="bg-muted/10 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
                    >
                      <div
                        data-slot="workspace-scroll"
                        className={cn(
                          'min-h-0 w-full min-w-0 flex-1 overflow-x-hidden overflow-y-auto',
                          isAddonView && 'overflow-y-hidden',
                        )}
                      >
                        <section
                          className={cn(
                            'w-full min-w-0 px-4 py-3',
                            isAddonView && 'h-full p-0',
                          )}
                        >
                          <PerfProfiler id="WorkspaceOutlet">
                            <Outlet />
                          </PerfProfiler>
                        </section>
                      </div>
                    </div>

                    {/* 3. DIREITA */}
                    {widgetPosition === 'right' && (
                      <div
                        data-testid="workspace-timebar"
                        data-position="right"
                        data-widget-drag-boundary
                        className="bg-background z-10 flex h-full shrink-0 border-l shadow-sm"
                      >
                        <PerfProfiler id="UltimateTimeTracker">
                          <UltimateTimeTracker />
                        </PerfProfiler>
                      </div>
                    )}
                  </div>

                  {/* 4. RODAPÉ */}
                  {widgetPosition === 'bottom' && (
                    <div
                      data-testid="workspace-timebar"
                      data-position="bottom"
                      data-widget-drag-boundary
                      className="bg-background z-10 shrink-0 border-t px-2 py-2 shadow-sm"
                    >
                      <PerfProfiler id="UltimateTimeTracker">
                        <UltimateTimeTracker />
                      </PerfProfiler>
                    </div>
                  )}
                </div>
              </div>
            </main>
          </SidebarProvider>
        </AgentActionsProvider>
      </TimeEntryProvider>
    </PerfProfiler>
  )
}
