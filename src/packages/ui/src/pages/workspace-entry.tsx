import { ArrowRight, LayoutGrid, Plus } from 'lucide-react'
import { Link, Navigate, useOutletContext } from 'react-router-dom'

import logoIcon from '@/assets/logo-icon.svg'
import { PageHeaderBreadcrumb } from '@/components/page-header'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { WorkspaceSwitcher } from '@/components/workspace-switcher'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useTimerSettings } from '@/hooks/use-timer-settings'

export function WorkspaceEntry({
  autoRedirect = true,
}: {
  autoRedirect?: boolean
}) {
  const { workspaces, isLoadingWorkspaces } = useWorkspace()
  const { openWorkspaceDialog } = useOutletContext<{
    openWorkspaceDialog: () => void
  }>()
  const selectedWorkspaceId = useTimerSettings((s) => s.selectedWorkspaceId)
  const setSelectedWorkspaceId = useTimerSettings(
    (s) => s.setSelectedWorkspaceId,
  )

  if (isLoadingWorkspaces) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
        <div className="border-border/60 bg-background/95 flex h-10 shrink-0 items-center border-b px-4">
          <Skeleton className="h-5 w-48" />
        </div>
        <div
          role="status"
          aria-label="Carregando workspaces"
          className="m-auto flex w-full max-w-xl flex-col gap-4 p-6"
        >
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-14 w-full rounded-lg" />
          <Skeleton className="h-14 w-full rounded-lg" />
        </div>
      </div>
    )
  }

  const availableWorkspaces = workspaces.filter(
    (workspace) => workspace.status === 'configured',
  )
  const selectedWorkspace = availableWorkspaces.find(
    (workspace) => workspace.id === selectedWorkspaceId,
  )

  if (autoRedirect && selectedWorkspace) {
    return (
      <Navigate
        to={`/workspaces/${selectedWorkspace.id}/time-entries`}
        replace
      />
    )
  }

  const hasWorkspaces = availableWorkspaces.length > 0
  const hasDrafts = workspaces.some((workspace) => workspace.status === 'draft')

  const breadcrumbItems = [
    {
      label: 'Workspace',
    },
    {
      label: 'Selecionar workspace',
      render: <WorkspaceSwitcher onNewWorkspaceClick={openWorkspaceDialog} />,
    },
  ]

  return (
    <div className="bg-muted/10 flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      {/* Barra superior contínua com o mesmo padrão do WorkspaceLayout */}
      <header className="border-border/60 bg-background/95 z-20 flex h-10 shrink-0 items-center justify-between border-b px-4 backdrop-blur-sm select-none">
        <PageHeaderBreadcrumb items={breadcrumbItems} />

        {hasWorkspaces && (
          <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
            {availableWorkspaces.length}{' '}
            {availableWorkspaces.length === 1 ? 'workspace' : 'workspaces'}
          </span>
        )}
      </header>

      {/* Conteúdo central */}
      <div className="flex min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-10">
        <section className="m-auto flex w-full max-w-xl flex-col gap-6">
          <div className="flex items-start gap-3.5">
            <div className="border-border/60 bg-card flex size-10 shrink-0 items-center justify-center rounded-lg border shadow-2xs">
              <img
                src={logoIcon}
                alt="Rastro"
                className="size-6 object-contain"
              />
            </div>

            <div className="flex flex-col gap-1">
              <h1 className="text-xl font-semibold tracking-tight">
                {hasWorkspaces ? 'Seus workspaces' : 'Comece no Rastro'}
              </h1>
              <p className="text-muted-foreground text-sm">
                {hasWorkspaces
                  ? 'Escolha um workspace para abrir suas entradas de tempo e integrações.'
                  : 'Crie um workspace para organizar suas conexões e registrar suas entradas de tempo.'}
              </p>
              {hasDrafts && (
                <p className="text-muted-foreground text-xs">
                  Use o botão de rascunhos no canto inferior para retomar um
                  workspace em andamento.
                </p>
              )}
            </div>
          </div>

          {hasWorkspaces && (
            <nav aria-label="Seus workspaces" className="w-full">
              <ul className="flex w-full flex-col gap-2">
                {availableWorkspaces.map((workspace) => {
                  const isRecent = workspace.id === selectedWorkspaceId

                  return (
                    <li key={workspace.id}>
                      <Link
                        to={`/workspaces/${workspace.id}/time-entries`}
                        title={workspace.name}
                        onClick={() => setSelectedWorkspaceId(workspace.id)}
                        className="group border-border/60 bg-card/70 hover:border-border hover:bg-accent/50 flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 shadow-2xs transition-all duration-150"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar className="bg-muted size-9 shrink-0 rounded-md border-none">
                            <AvatarImage
                              src={workspace.avatarUrl}
                              alt={workspace.name}
                              className="h-full w-full rounded-md object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                            />
                            <AvatarFallback className="bg-muted text-muted-foreground flex h-full w-full items-center justify-center rounded-md">
                              <LayoutGrid
                                className="size-4"
                                strokeWidth={1.75}
                              />
                            </AvatarFallback>
                          </Avatar>

                          <div className="flex min-w-0 flex-col gap-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-foreground truncate text-sm font-medium">
                                {workspace.name}
                              </span>
                              {isRecent && (
                                <span className="bg-primary/10 text-primary rounded-md px-1.5 py-0.5 text-[10px] font-medium">
                                  Recente
                                </span>
                              )}
                            </div>
                            <span className="text-muted-foreground text-xs">
                              Workspace local
                            </span>
                          </div>
                        </div>

                        <ArrowRight
                          className="text-muted-foreground/60 group-hover:text-foreground size-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
                          strokeWidth={1.75}
                        />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </nav>
          )}

          <div>
            <Button
              variant={hasWorkspaces ? 'outline' : 'default'}
              onClick={openWorkspaceDialog}
              className={
                hasWorkspaces
                  ? 'border-border/70 hover:bg-accent/60 h-11 w-full justify-start gap-3 rounded-lg border-dashed px-3 text-sm font-medium'
                  : 'h-10 gap-2 rounded-lg px-4'
              }
            >
              {hasWorkspaces ? (
                <span className="border-border bg-muted/40 text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-md border border-dashed">
                  <Plus className="size-4" strokeWidth={1.75} />
                </span>
              ) : (
                <Plus className="size-4" strokeWidth={1.75} />
              )}
              <span>Criar workspace</span>
            </Button>
          </div>
        </section>
      </div>
    </div>
  )
}
