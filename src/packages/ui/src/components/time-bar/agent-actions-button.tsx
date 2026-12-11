'use client'

import { Eye, Settings2 } from 'lucide-react'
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
  type AgentActionExecutionResult,
  consumeOpenAgentReviewRequest,
  loadAgentActions,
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
  readonly actionId: string
}

interface AgentOpenConfigIpc {
  readonly workspaceId: string
  readonly createNew: boolean
  readonly actionId: string | null
}

function AiSparkleIcon({ isRunning }: { readonly isRunning: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-5" aria-hidden="true">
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
  const [responseActionId, setResponseActionId] = useState<string | null>(null)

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
    setResponseActionId(null)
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
        handleOpenReviewEvent()
      }
    }

    const handleOpenReviewEvent = () => {
      if (isWidgetWindow) return
      const actionId = consumeOpenAgentReviewRequest(workspaceId)
      if (actionId !== null) setResponseActionId(actionId)
    }

    const handleWindowFocus = () => {
      handleOpenReviewEvent()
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
        setResponseActionId(payload.actionId)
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

    handleOpenReviewEvent()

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

  const isRunning = runner.runningAttempt !== null
  let activeResult: AgentActionExecutionResult | undefined
  if (responseActionId !== null) {
    activeResult = runner.results[responseActionId]
    if (runner.runningAttempt?.actionId === responseActionId) {
      activeResult = runner.runningAttempt
    }
  }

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
    setConfigCreateNew(createNew)
    setConfigInitialId(actionId)
    setConfigOpen(true)
  }

  const handleReviewResult = (actionId: string) => {
    setPopoverOpen(false)
    setResponseActionId(actionId)
  }

  const handleRunAction = (action: AgentActionDefinition) => {
    void runner.runAction(action)
    handleReviewResult(action.id)
  }

  let tooltipLabel = 'Agentes e comandos de IA'
  if (isRunning && runner.progressText) {
    tooltipLabel = runner.progressText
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
                  'relative shrink-0 overflow-hidden rounded-full transition-colors',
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
          className="w-72 overflow-hidden rounded-lg p-0"
          onCloseAutoFocus={(event) => {
            if (!isWidgetWindow && (responseActionId !== null || configOpen)) {
              event.preventDefault()
            }
          }}
        >
          <div className="border-border flex items-center justify-between border-b px-3 py-2">
            <span className="text-foreground text-xs font-semibold">
              Agentes &amp; Comandos
            </span>
            <div className="flex items-center gap-1.5">
              {isRunning && (
                <span className="text-primary text-[11px] font-medium">
                  Em execução
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Configurar agentes e comandos"
                aria-label="Configurar agentes e comandos"
                className="text-muted-foreground hover:text-foreground size-6"
                onClick={() => {
                  const [firstAction] = actions
                  handleOpenConfig(false, firstAction ? firstAction.id : null)
                }}
              >
                <Settings2 className="size-3.5" />
              </Button>
            </div>
          </div>

          <div className="flex max-h-72 flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5">
            {actions.map((action) => {
              const isActionRunning =
                runner.runningAttempt?.actionId === action.id
              const previous = runner.results[action.id]
              const isRunDisabled =
                !isActionRunning && (isRunning || runner.saving)

              let statusDotClass = 'bg-emerald-500'
              if (previous?.mode === 'failure')
                statusDotClass = 'bg-destructive'
              if (previous?.mode === 'cancelled')
                statusDotClass = 'bg-amber-500'

              return (
                <div
                  key={action.id}
                  className={cn(
                    'hover:bg-accent flex w-full items-center gap-1 rounded-md pr-1 transition-colors',
                    isActionRunning && 'bg-primary/5',
                  )}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    title={action.description}
                    className="h-auto min-w-0 flex-1 justify-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-transparent"
                    disabled={isRunDisabled}
                    onClick={() => {
                      if (isActionRunning) {
                        handleReviewResult(action.id)
                        return
                      }

                      handleRunAction(action)
                    }}
                  >
                    <AgentBrandIcon
                      command={action.command}
                      isSpinning={isActionRunning}
                      size="sm"
                    />
                    <span className="min-w-0 flex-1 truncate text-xs">
                      {action.name}
                    </span>
                  </Button>

                  {!isActionRunning && previous !== undefined && (
                    <div className="flex shrink-0 items-center gap-1">
                      <span
                        className={cn('size-1.5 rounded-full', statusDotClass)}
                        aria-hidden="true"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title="Ver resposta"
                        aria-label={`Ver resposta de ${action.name}`}
                        className="text-muted-foreground hover:text-foreground size-6"
                        onClick={() => handleReviewResult(action.id)}
                      >
                        <Eye className="size-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </PopoverContent>
      </Popover>

      <AgentActionsConfigDialog
        open={configOpen}
        onOpenChange={setConfigOpen}
        workspaceId={workspaceId}
        actions={actions}
        initialActionId={configInitialId}
        createNewInitially={configCreateNew}
        onSaveActions={handleSaveActions}
        onPreparePreview={runner.preparePreview}
      />

      <AgentActionResponseDialog
        open={responseActionId !== null}
        onOpenChange={(open) => {
          if (!open) setResponseActionId(null)
        }}
        result={activeResult ?? null}
        saving={runner.saving}
        busy={isRunning}
        progressText={runner.progressText}
        onCancel={runner.cancelRunning}
        onEdit={(actionId) => {
          setResponseActionId(null)
          handleOpenConfig(false, actionId)
        }}
        loadActivitiesByConnection={runner.loadActivitiesByConnection}
        onSaveDrafts={runner.saveDraftSuggestions}
        onRerun={(actionId) => {
          const target = actions.find((item) => item.id === actionId)
          if (target) {
            void handleRunAction(target)
          }
        }}
        onDismissResult={runner.clearResult}
      />
    </>
  )
}
