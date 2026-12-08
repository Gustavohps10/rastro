'use client'

import type { NavigateMainWindowPayload } from '@rastrokit/application'
import type { WorkspaceViewModel } from '@rastrokit/shared/view-models'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { AppRail } from '@/components/app-rail'
import { DraftWorkspacesPanel } from '@/components/draft-workspace-panel'
import { Header } from '@/components/header'
import { NewWorkspaceDialog } from '@/components/new-workspace-dialog'
import { GlobalSettingsDialog } from '@/components/settings/global-settings-dialog'
import { UpdateModal } from '@/components/settings/update-modal'
import { TitleBar } from '@/components/title-bar'
import { Toaster } from '@/components/ui/sonner'
import { workspaceKeys, WorkspaceProvider } from '@/contexts/WorkspaceContext'
import { useHostBridge } from '@/hooks'
import { useAutoUpdater } from '@/hooks/use-auto-updater'
import { useTimerSettings } from '@/hooks/use-timer-settings'
import { GlobalConflictResolutionDialog } from '@/pages/time-entries/components/conflict-resolution-dialog'
import { DataSourceConnectionsProvider } from '@/providers'
import { useAddonSettingsDialogStore } from '@/stores/addonSettingsDialogStore'
import { usePendingTimeEntryDraftStore } from '@/stores/pendingTimeEntryDraftStore'
import { useSettingsModalStore } from '@/stores/settingsModalStore'
import { SyncProvider } from '@/stores/syncStore'

export function AppLayout() {
  const [workspaceDialogIsOpen, setWorkspaceDialogIsOpen] = useState(false)
  const isSettingsOpen = useSettingsModalStore((s) => s.isOpen)
  const openSettings = useSettingsModalStore((s) => s.openModal)
  const closeSettings = useSettingsModalStore((s) => s.closeModal)
  const navigate = useNavigate()
  const location = useLocation()
  const bridge = useHostBridge()
  const queryClient = useQueryClient()
  const setSelectedWorkspaceId = useTimerSettings(
    (s) => s.setSelectedWorkspaceId,
  )
  const currentWorkspaceId = location.pathname.match(
    /^\/workspaces\/([^/]+)/,
  )?.[1]

  useAutoUpdater()

  useEffect(() => {
    if (!bridge?.events?.on) return

    const unsub = bridge.events.on<{ workspaceId: string }>(
      'workspace:switched',
      ({ workspaceId }) => {
        if (!workspaceId) return

        const currentPath = location.pathname
        if (currentWorkspaceId === workspaceId) return

        setSelectedWorkspaceId(workspaceId)

        if (currentPath.startsWith('/workspaces/')) {
          const parts = currentPath.split('/')
          const [section] = parts.slice(3).filter(Boolean)
          if (section === 'analytics') {
            navigate(`/workspaces/${workspaceId}/analytics`)
            return
          }
          // ['', 'workspaces', ':workspaceId', ...subpath]
          parts[2] = workspaceId
          navigate(parts.join('/'))
          return
        }
        navigate(`/workspaces/${workspaceId}/time-entries`)
      },
    )

    return () => unsub?.()
  }, [
    bridge,
    currentWorkspaceId,
    navigate,
    location.pathname,
    setSelectedWorkspaceId,
  ])

  useEffect(() => {
    if (!bridge?.events?.on) return

    const unsub = bridge.events.on<NavigateMainWindowPayload>(
      'app:navigate-main-window',
      (payload) => {
        if (!payload) return

        if (payload.pendingTimeEntryDraft) {
          usePendingTimeEntryDraftStore
            .getState()
            .setDraft(payload.pendingTimeEntryDraft)
        }

        if (payload.path) {
          navigate(payload.path)
        }

        if (payload.openAddonSettings && bridge.addons?.listInstalled) {
          const target = payload.openAddonSettings
          void bridge.addons.listInstalled().then((response) => {
            if (!response?.isSuccess || !response.data) return
            const addon = response.data.find((a) => a.id === target.addonId)
            if (!addon) return
            useAddonSettingsDialogStore
              .getState()
              .open(addon, target.initialCapability)
          })
        }
      },
    )

    return () => unsub?.()
  }, [bridge, navigate])

  function openWorkspaceDialog() {
    setWorkspaceDialogIsOpen(true)
  }

  function openWorkspace(id: string) {
    setSelectedWorkspaceId(id)
    navigate(`/workspaces/${id}/time-entries`)
  }

  async function resumeDraft(id: string): Promise<boolean> {
    const result = await bridge.workspaces
      .markWorkspaceAsConfigured({
        body: { workspaceId: id },
      })
      .catch(() => undefined)

    if (!result?.isSuccess) {
      if (result?.error) {
        toast.error(result.error)
        return false
      }

      toast.error('Não foi possível abrir o workspace.')
      return false
    }

    queryClient.setQueryData<WorkspaceViewModel[]>(
      workspaceKeys.all,
      (workspaces) =>
        workspaces?.map((workspace) => {
          if (workspace.id !== id) return workspace
          return { ...workspace, status: 'configured' }
        }),
    )
    await queryClient.invalidateQueries({ queryKey: workspaceKeys.detail(id) })
    openWorkspace(id)
    return true
  }

  return (
    <WorkspaceProvider workspaceId={currentWorkspaceId}>
      <DataSourceConnectionsProvider>
        <SyncProvider>
          <div className="bg-background text-foreground flex h-screen w-screen flex-col overflow-hidden select-none">
            <TitleBar>{currentWorkspaceId && <Header />}</TitleBar>

            <main className="mt-1.5 flex min-h-0 flex-1 overflow-hidden">
              <NewWorkspaceDialog
                isOpen={workspaceDialogIsOpen}
                onClose={() => setWorkspaceDialogIsOpen(false)}
                onWorkspaceCreated={openWorkspace}
              />
              <GlobalSettingsDialog
                isOpen={isSettingsOpen}
                setIsOpen={(open) => {
                  if (!open) closeSettings()
                }}
              />
              <UpdateModal />
              {/* Sidebar */}
              <AppRail
                onNewWorkspaceClick={openWorkspaceDialog}
                onSettingsClick={() => openSettings('about')}
                onAddonsClick={() => openSettings('addons-browse')}
              />

              {/* Painel de drafts */}
              <DraftWorkspacesPanel onOpenWorkspace={resumeDraft} />

              <section className="flex flex-1 overflow-hidden rounded-tl-md border-t border-l">
                <Outlet context={{ openWorkspaceDialog }} />
              </section>
            </main>
            <Toaster />
            <GlobalConflictResolutionDialog />
          </div>
        </SyncProvider>
      </DataSourceConnectionsProvider>
    </WorkspaceProvider>
  )
}
