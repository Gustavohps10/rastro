'use client'

import { Eye, Play, Plus, RotateCcw, Settings2, Square } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useHostBridge } from '@/hooks'
import { useCurrentWidgetPosition } from '@/hooks/use-timer-settings'
import { cn } from '@/lib/utils'
import { getDatabaseScope } from '@/local-runtime/persistence-client'
import { useSyncStore } from '@/stores/syncStore'

import {
  AgentActionResponseDialog,
  AgentActionsConfigDialog,
  AgentBrandIcon,
} from './agent-actions-modals'
import { useAgentActionsRunner } from './agent-actions-runner'
import {
  AGENT_ACTIONS_UPDATED_EVENT,
  AGENT_OPEN_REVIEW_EVENT,
  AGENT_RESULT_UPDATED_EVENT,
  type AgentActionDefinition,
  consumeOpenAgentReviewRequest,
  loadAgentActions,
  requestOpenAgentReviewInMainWindow,
  saveAgentActions,
} from './agent-actions-store'

const AGENT_ACTIONS_IPC_UPDATED_CHANNEL = 'agent-actions:updated'
const AGENT_OPEN_REVIEW_IPC_CHANNEL = 'agent-actions:open-review'
const AGENT_OPEN_CONFIG_IPC_CHANNEL = 'agent-actions:open-config'

interface AgentActionsIpcUpdated {
  readonly workspaceId: string
  readonly actions: readonly AgentActionDefinition[]
}

interface AgentOpenReviewIpc {
  readonly workspaceId: string
}

interface AgentOpenConfigIpc {
  readonly workspaceId: string
  readonly createNew: boolean
  readonly actionId: string | null
}

function AiSparkleIcon({ isRunning }: { readonly isRunning: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-4" aria-hidden="true">
      <path
        d="M12.5 4.25H7.25C5.59315 4.25 4.25 5.59315 4.25 7.25V16.75C4.25 18.4069 5.59315 19.75 7.25 19.75H16.75C18.4069 19.75 19.75 18.4069 19.75 16.75V12"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M7.6 15.25L9.55 9.25H11.05L13 15.25M8.3 13.35H12.3M15.1 9.25V15.25"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18.75 2.5L19.45 4.55L21.5 5.25L19.45 5.95L18.75 8L18.05 5.95L16 5.25L18.05 4.55L18.75 2.5Z"
        fill="currentColor"
        className={cn(isRunning && 'text-primary origin-center animate-pulse')}
      />
      <path
        d="M15.1 2.2L15.45 3.15L16.4 3.5L15.45 3.85L15.1 4.8L14.75 3.85L13.8 3.5L14.75 3.15L15.1 2.2Z"
        fill="currentColor"
        className={cn(isRunning && 'text-primary animate-pulse')}
      />
    </svg>
  )
}

function resolveWorkspaceId(
  paramWorkspaceId: string | undefined,
  db: Parameters<typeof getDatabaseScope>[0] | null | undefined,
): string | undefined {
  if (paramWorkspaceId) return paramWorkspaceId
  if (!db) return undefined

  const scope = getDatabaseScope(db)
  if (scope.isSuccess()) return scope.success
  return undefined
}

export function AgentActionsButton({
  isVertical,
  isMini,
}: {
  readonly isVertical: boolean
  readonly isMini: boolean
}) {
  const bridge = useHostBridge()
  const location = useLocation()
  const params = useParams<{ workspaceId?: string }>()
  const db = useSyncStore((state) => state.db)
  const [widgetPosition] = useCurrentWidgetPosition()

  const workspaceId = useMemo(
    () => resolveWorkspaceId(params.workspaceId, db),
    [db, params.workspaceId],
  )
  const isWidgetWindow =
    location.pathname.includes('/widgets/') ||
    (typeof window !== 'undefined' &&
      window.location.hash.includes('/widgets/'))

  let popoverSide: 'top' | 'bottom' | 'left' | 'right' = isVertical
    ? 'right'
    : 'bottom'
  if (isWidgetWindow) {
    if (isVertical) {
      popoverSide = widgetPosition === 'left' ? 'right' : 'left'
    }
    if (!isVertical) {
      popoverSide = widgetPosition === 'top' ? 'bottom' : 'top'
    }
  }

  const [popoverOpen, setPopoverOpen] = useState(false)
  const [configOpen, setConfigOpen] = useState(false)
  const [configCreateNew, setConfigCreateNew] = useState(false)
  const [configInitialId, setConfigInitialId] = useState<string | null>(null)
  const [responseOpen, setResponseOpen] = useState(false)

  const [actions, setActions] = useState<AgentActionDefinition[]>(() => {
    if (!workspaceId) return []
    return loadAgentActions(workspaceId)
  })

  const runner = useAgentActionsRunner(workspaceId)

  const refreshActions = useCallback(() => {
    if (!workspaceId) {
      setActions([])
      return
    }
    setActions(loadAgentActions(workspaceId))
  }, [workspaceId])

  useEffect(() => {
    refreshActions()
  }, [refreshActions])

  useEffect(() => {
    if (!workspaceId) return

    const handleActionsUpdated = () => {
      refreshActions()
    }

    const handleStorage = (event: StorageEvent) => {
      if (!event.key) return
      if (event.key.includes('rastro:agent-actions:v1:')) {
        refreshActions()
      }
      if (
        !isWidgetWindow &&
        event.key.includes('rastro:agent-open-review:v1:')
      ) {
        if (consumeOpenAgentReviewRequest(workspaceId)) {
          setResponseOpen(true)
        }
      }
    }

    const handleOpenReviewEvent = () => {
      if (isWidgetWindow) return
      if (consumeOpenAgentReviewRequest(workspaceId)) {
        setResponseOpen(true)
      }
    }

    const handleWindowFocus = () => {
      if (isWidgetWindow) return
      if (consumeOpenAgentReviewRequest(workspaceId)) {
        setResponseOpen(true)
      }
    }

    const handleResultEvent = () => {
      refreshActions()
    }

    const unsubscribeActions = bridge.events.on<AgentActionsIpcUpdated>(
      AGENT_ACTIONS_IPC_UPDATED_CHANNEL,
      (payload) => {
        if (!payload || payload.workspaceId !== workspaceId) return
        setActions([...payload.actions])
      },
    )

    const unsubscribeOpenReview = bridge.events.on<AgentOpenReviewIpc>(
      AGENT_OPEN_REVIEW_IPC_CHANNEL,
      (payload) => {
        if (isWidgetWindow) return
        if (!payload || payload.workspaceId !== workspaceId) return
        consumeOpenAgentReviewRequest(workspaceId)
        setResponseOpen(true)
      },
    )

    const unsubscribeOpenConfig = bridge.events.on<AgentOpenConfigIpc>(
      AGENT_OPEN_CONFIG_IPC_CHANNEL,
      (payload) => {
        if (isWidgetWindow) return
        if (!payload || payload.workspaceId !== workspaceId) return
        setConfigCreateNew(payload.createNew)
        setConfigInitialId(payload.actionId)
        setConfigOpen(true)
      },
    )

    window.addEventListener(AGENT_ACTIONS_UPDATED_EVENT, handleActionsUpdated)
    window.addEventListener(AGENT_OPEN_REVIEW_EVENT, handleOpenReviewEvent)
    window.addEventListener(AGENT_RESULT_UPDATED_EVENT, handleResultEvent)
    window.addEventListener('storage', handleStorage)
    window.addEventListener('focus', handleWindowFocus)

    if (!isWidgetWindow && consumeOpenAgentReviewRequest(workspaceId)) {
      setResponseOpen(true)
    }

    return () => {
      unsubscribeActions()
      unsubscribeOpenReview()
      unsubscribeOpenConfig()
      window.removeEventListener(
        AGENT_ACTIONS_UPDATED_EVENT,
        handleActionsUpdated,
      )
      window.removeEventListener(AGENT_OPEN_REVIEW_EVENT, handleOpenReviewEvent)
      window.removeEventListener(AGENT_RESULT_UPDATED_EVENT, handleResultEvent)
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener('focus', handleWindowFocus)
    }
  }, [bridge, isWidgetWindow, refreshActions, workspaceId])

  if (!workspaceId) return null

  const isRunning = runner.runningActionId !== null
  const hasPendingResult = runner.pendingResult !== null

  const handleSaveActions = (nextActions: readonly AgentActionDefinition[]) => {
    saveAgentActions(workspaceId, nextActions)
    setActions([...nextActions])
    bridge.events.emit(AGENT_ACTIONS_IPC_UPDATED_CHANNEL, {
      workspaceId,
      actions: nextActions,
    })
  }

  const handleOpenConfig = (createNew: boolean, actionId: string | null) => {
    setPopoverOpen(false)

    if (isWidgetWindow) {
      bridge.events.emit(AGENT_OPEN_CONFIG_IPC_CHANNEL, {
        workspaceId,
        createNew,
        actionId,
      })
      void bridge.system.showWindow('main')
      return
    }

    setConfigCreateNew(createNew)
    setConfigInitialId(actionId)
    setConfigOpen(true)
  }

  const handleReviewResult = () => {
    setPopoverOpen(false)

    if (isWidgetWindow) {
      requestOpenAgentReviewInMainWindow(workspaceId)
      bridge.events.emit(AGENT_OPEN_REVIEW_IPC_CHANNEL, { workspaceId })
      void bridge.system.showWindow('main')
      return
    }

    setResponseOpen(true)
  }

  const handleRunAction = async (action: AgentActionDefinition) => {
    const result = await runner.runAction(action)
    if (!result) return

    if (!isWidgetWindow) {
      setPopoverOpen(false)
      setResponseOpen(true)
    }
  }

  let tooltipLabel = 'Agentes e comandos de IA'
  if (isRunning && runner.progressText) {
    tooltipLabel = runner.progressText
  }
  if (!isRunning && hasPendingResult) {
    tooltipLabel = 'Resultado pronto para revisar'
  }

  return (
    <>
      <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Agentes e comandos de IA"
                className={cn(
                  'relative shrink-0 transition-colors',
                  isMini ? 'size-7' : 'size-8',
                  isRunning && 'bg-primary/10 text-primary',
                )}
              >
                <AiSparkleIcon isRunning={isRunning} />

                {isRunning && (
                  <span
                    aria-label="Executando comando"
                    className="border-primary/20 border-t-primary pointer-events-none absolute inset-0 animate-spin rounded-full border-2"
                  />
                )}
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side={isVertical ? 'right' : 'bottom'}>
            <p className="text-xs">{tooltipLabel}</p>
          </TooltipContent>
        </Tooltip>

        <PopoverContent
          side={popoverSide}
          sideOffset={10}
          align="end"
          className="w-80 overflow-hidden p-0"
        >
          <div className="border-border flex items-center justify-between border-b px-3 py-2">
            <span className="text-foreground text-xs font-semibold">
              Agentes &amp; Comandos
            </span>
            {isRunning && (
              <span className="text-primary text-[11px] font-medium">
                Em execução
              </span>
            )}
            {!isRunning && hasPendingResult && (
              <button
                type="button"
                onClick={handleReviewResult}
                className="text-[11px] font-medium text-emerald-600 hover:underline dark:text-emerald-400"
              >
                Revisar último
              </button>
            )}
          </div>

          <div className="flex max-h-72 flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5">
            {actions.map((action) => {
              const isActionRunning = runner.runningActionId === action.id
              const isActionDone =
                !isActionRunning && runner.pendingResult?.actionId === action.id

              return (
                <div
                  key={action.id}
                  title={action.description || undefined}
                  className={cn(
                    'flex items-center gap-2 rounded-md border border-transparent px-2 py-1.5 transition-colors',
                    isActionRunning
                      ? 'border-primary/30 bg-primary/5'
                      : 'hover:bg-muted/50',
                  )}
                >
                  <AgentBrandIcon
                    command={action.command}
                    isSpinning={isActionRunning}
                    size="sm"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-foreground min-w-0 truncate text-xs font-medium">
                        {action.name}
                      </span>
                      <span className="bg-muted/70 text-muted-foreground shrink-0 rounded-xs px-1 py-0.5 font-mono text-[10px] leading-none">
                        {action.command}
                      </span>
                    </div>
                    {isActionRunning && runner.progressText && (
                      <p className="text-primary mt-0.5 truncate text-[10px]">
                        {runner.progressText}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {isActionRunning ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive h-6 gap-1 px-2 text-[11px]"
                        onClick={runner.cancelRunning}
                      >
                        <Square className="size-2.5 fill-current" />
                        Cancelar
                      </Button>
                    ) : isActionDone ? (
                      <>
                        <Button
                          type="button"
                          variant="default"
                          size="sm"
                          className="h-6 gap-1 px-2 text-[11px]"
                          onClick={handleReviewResult}
                        >
                          <Eye className="size-3" />
                          Revisar
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-6"
                          disabled={isRunning}
                          title="Rodar novamente"
                          onClick={() => void handleRunAction(action)}
                        >
                          <RotateCcw className="size-3" />
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-6 gap-1 px-2 text-[11px]"
                        disabled={isRunning}
                        onClick={() => void handleRunAction(action)}
                      >
                        <Play className="size-2.5 fill-current" />
                        Rodar
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="border-border bg-muted/20 flex items-center justify-between border-t px-2 py-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 gap-1 px-2 text-[11px]"
              onClick={() => handleOpenConfig(true, null)}
            >
              <Plus className="size-3" />
              Novo comando
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-foreground h-6 gap-1 px-2 text-[11px]"
              onClick={() => {
                const [firstAction] = actions
                handleOpenConfig(false, firstAction ? firstAction.id : null)
              }}
            >
              <Settings2 className="size-3" />
              Configurar
            </Button>
          </div>
        </PopoverContent>
      </Popover>

      {!isWidgetWindow && (
        <>
          <AgentActionsConfigDialog
            open={configOpen}
            onOpenChange={setConfigOpen}
            workspaceId={workspaceId}
            actions={actions}
            initialActionId={configInitialId}
            createNewInitially={configCreateNew}
            onSaveActions={handleSaveActions}
          />

          <AgentActionResponseDialog
            open={responseOpen}
            onOpenChange={setResponseOpen}
            result={runner.pendingResult}
            saving={runner.saving}
            loadActivitiesByConnection={runner.loadActivitiesByConnection}
            onSaveDrafts={runner.saveDraftSuggestions}
            onRerun={(actionId) => {
              const target = actions.find((item) => item.id === actionId)
              if (target) {
                void handleRunAction(target)
              }
            }}
            onDismissResult={runner.clearPendingResult}
          />
        </>
      )}
    </>
  )
}
