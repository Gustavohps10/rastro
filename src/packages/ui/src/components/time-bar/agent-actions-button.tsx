'use client'

import { Eye, Settings2 } from 'lucide-react'
import { useMemo, useState } from 'react'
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
import { useCurrentWidgetPosition } from '@/hooks/use-timer-settings'
import { cn } from '@/lib/utils'
import { getDatabaseScope } from '@/local-runtime/persistence-client'
import { useSyncStore } from '@/stores/syncStore'

import {
  type AgentActionsContextValue,
  AgentActionsProvider,
  useAgentActionsOptional,
} from './agent-actions-context'
import { AgentBrandIcon } from './agent-actions-modals'
import {
  type AgentActionDefinition,
  findAgentResult,
} from './agent-actions-store'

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

function AgentActionsButtonTrigger({
  context,
  isVertical,
  isMini,
  isWidgetWindow,
}: {
  readonly context: AgentActionsContextValue
  readonly isVertical: boolean
  readonly isMini: boolean
  readonly isWidgetWindow: boolean
}) {
  const [widgetPosition] = useCurrentWidgetPosition()
  const [popoverOpen, setPopoverOpen] = useState(false)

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

  const { actions, runner, isPanelOpen, isConfigOpen } = context
  const isRunning = runner.runningAttempt !== null

  const handleOpenConfig = (createNew: boolean, actionId: string | null) => {
    setPopoverOpen(false)
    context.openConfig(createNew, actionId)
  }

  const handleReviewResult = (actionId: string) => {
    setPopoverOpen(false)
    context.openResponse(actionId)
  }

  const handleRunAction = (action: AgentActionDefinition) => {
    setPopoverOpen(false)
    void context.runActionForDate(action, undefined, {
      autoSaveDrafts: false,
      openPanel: 'always',
    })
  }

  let tooltipLabel = 'Agentes e comandos de IA'
  if (isRunning && runner.progressText) {
    tooltipLabel = runner.progressText
  }

  return (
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
                isMini ? 'size-6' : 'size-7',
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
          if (!isWidgetWindow && (isPanelOpen || isConfigOpen)) {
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
                const firstAction = actions.find((item) => item.id.length > 0)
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
            const previous = findAgentResult(runner.results, action.id)
            const isRunDisabled =
              !isActionRunning && (isRunning || runner.saving)

            let statusDotClass = 'bg-emerald-500'
            if (previous?.mode === 'failure') statusDotClass = 'bg-destructive'
            if (previous?.mode === 'cancelled') statusDotClass = 'bg-amber-500'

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
  )
}

function AgentActionsButtonFallback({
  isVertical,
  isMini,
  isWidgetWindow,
}: {
  readonly isVertical: boolean
  readonly isMini: boolean
  readonly isWidgetWindow: boolean
}) {
  const context = useAgentActionsOptional()
  if (context === null) return null

  return (
    <AgentActionsButtonTrigger
      context={context}
      isVertical={isVertical}
      isMini={isMini}
      isWidgetWindow={isWidgetWindow}
    />
  )
}

export function AgentActionsButton({
  isVertical,
  isMini,
}: {
  readonly isVertical: boolean
  readonly isMini: boolean
}) {
  const location = useLocation()
  const params = useParams<{ workspaceId?: string }>()
  const db = useSyncStore((state) => state.db)
  const sharedContext = useAgentActionsOptional()

  const workspaceId = useMemo(
    () => resolveWorkspaceId(params.workspaceId, db),
    [db, params.workspaceId],
  )
  const isWidgetWindow =
    location.pathname.includes('/widgets/') ||
    (typeof window !== 'undefined' &&
      window.location.hash.includes('/widgets/'))

  if (!workspaceId) return null

  if (sharedContext !== null) {
    return (
      <AgentActionsButtonTrigger
        context={sharedContext}
        isVertical={isVertical}
        isMini={isMini}
        isWidgetWindow={isWidgetWindow}
      />
    )
  }

  return (
    <AgentActionsProvider
      workspaceId={workspaceId}
      isWidgetWindow={isWidgetWindow}
    >
      <AgentActionsButtonFallback
        isVertical={isVertical}
        isMini={isMini}
        isWidgetWindow={isWidgetWindow}
      />
    </AgentActionsProvider>
  )
}
