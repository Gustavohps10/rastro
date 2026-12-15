import { LayoutGrid, Plus } from 'lucide-react'
import { Link, Navigate, useOutletContext } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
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
      <div
        role="status"
        aria-label="Carregando workspaces"
        className="flex w-full max-w-lg flex-col gap-4 p-6"
      >
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-10 w-full" />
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

  return (
    <div className="flex min-w-0 flex-1 overflow-auto p-6">
      <section className="m-auto flex w-full max-w-lg flex-col items-start gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {hasWorkspaces ? 'Seus workspaces' : 'Comece no Rastro'}
          </h1>
          <p className="text-muted-foreground text-sm">
            {hasWorkspaces
              ? 'Abra um workspace para continuar.'
              : 'Crie um workspace para registrar suas entradas de tempo.'}
          </p>
          {hasDrafts && (
            <p className="text-muted-foreground text-sm">
              Use o botão de rascunhos no canto inferior para retomar um
              workspace.
            </p>
          )}
        </div>

        {hasWorkspaces && (
          <ul className="flex w-full flex-col gap-2">
            {availableWorkspaces.map((workspace) => (
              <li key={workspace.id}>
                <Button
                  asChild
                  variant="outline"
                  className="h-auto min-h-9 w-full justify-start whitespace-normal"
                >
                  <Link
                    to={`/workspaces/${workspace.id}/time-entries`}
                    onClick={() => setSelectedWorkspaceId(workspace.id)}
                  >
                    <LayoutGrid data-icon="inline-start" />
                    <span className="min-w-0 text-left break-words">
                      {workspace.name}
                    </span>
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        )}

        <Button
          variant={hasWorkspaces ? 'ghost' : 'default'}
          onClick={openWorkspaceDialog}
        >
          <Plus data-icon="inline-start" />
          Criar workspace
        </Button>
      </section>
    </div>
  )
}
