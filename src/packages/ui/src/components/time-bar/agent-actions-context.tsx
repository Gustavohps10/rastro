'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'

import { useHostBridge } from '@/hooks'
import { useFastModelsCatalogQuery } from '@/hooks/queries'

import {
  AgentActionResponseDialog,
  AgentActionsConfigDialog,
} from './agent-actions-modals'
import {
  type AgentQuestionAnswer,
  type AgentRunnerState,
  type RunAgentActionOutcome,
  useAgentActionsRunner,
} from './agent-actions-runner'
import {
  AGENT_ACTIONS_UPDATED_EVENT,
  AGENT_OPEN_REVIEW_EVENT,
  AGENT_RESULT_UPDATED_EVENT,
  type AgentActionDefinition,
  type AgentActionExecutionResult,
  consumeOpenAgentReviewRequest,
  findAgentResult,
  loadExplicitAgentActions,
  resolveWorkspaceAgentActions,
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
  readonly date?: string
}

interface AgentOpenConfigIpc {
  readonly workspaceId: string
  readonly createNew: boolean
  readonly actionId: string | null
}

interface ReviewTarget {
  readonly actionId: string
  readonly date?: string
}

export interface RunActionForDateOptions {
  readonly autoSaveDrafts?: boolean
  readonly openPanel?: 'always' | 'on-fallback' | 'never'
  readonly userAnswers?: readonly AgentQuestionAnswer[]
}

export interface AgentActionsContextValue {
  readonly workspaceId: string
  readonly isWidgetWindow: boolean
  readonly actions: readonly AgentActionDefinition[]
  readonly runner: AgentRunnerState
  readonly isPanelOpen: boolean
  readonly isConfigOpen: boolean
  readonly saveActions: (nextActions: readonly AgentActionDefinition[]) => void
  readonly openConfig: (createNew: boolean, actionId: string | null) => void
  readonly openResponse: (actionId: string, date?: string) => void
  readonly runActionForDate: (
    action: AgentActionDefinition,
    targetDate?: string,
    options?: RunActionForDateOptions,
  ) => Promise<RunAgentActionOutcome>
}

const AgentActionsContext = createContext<AgentActionsContextValue | null>(null)

export function useAgentActionsOptional(): AgentActionsContextValue | null {
  return useContext(AgentActionsContext)
}

function resolveActiveResult(
  reviewTarget: ReviewTarget | null,
  runner: AgentRunnerState,
): AgentActionExecutionResult | null {
  if (reviewTarget === null) return null

  const running = runner.runningAttempt

  if (running !== null && running.actionId === reviewTarget.actionId) {
    if (reviewTarget.date === undefined || running.date === reviewTarget.date) {
      return running
    }
  }

  const found = findAgentResult(
    runner.results,
    reviewTarget.actionId,
    reviewTarget.date,
  )

  if (found !== undefined) {
    return found
  }

  return null
}

function AgentActionsProviderInner({
  workspaceId,
  isWidgetWindow,
  children,
}: {
  readonly workspaceId: string
  readonly isWidgetWindow: boolean
  readonly children: React.ReactNode
}) {
  const bridge = useHostBridge()
  const [configOpen, setConfigOpen] = useState(false)
  const [configCreateNew, setConfigCreateNew] = useState(false)
  const [configInitialId, setConfigInitialId] = useState<string | null>(null)
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null)
  const [explicitActions, setExplicitActions] = useState<
    AgentActionDefinition[] | null
  >(() => loadExplicitAgentActions(workspaceId))

  const fastCatalog = useFastModelsCatalogQuery()
  const actions = useMemo(
    () =>
      resolveWorkspaceAgentActions(workspaceId, explicitActions, fastCatalog),
    [explicitActions, fastCatalog, workspaceId],
  )

  const runner = useAgentActionsRunner(workspaceId)

  const refreshActions = useCallback(() => {
    setExplicitActions(loadExplicitAgentActions(workspaceId))
  }, [workspaceId])

  useEffect(() => {
    const handleActionsUpdated = () => {
      refreshActions()
    }

    const handleOpenReviewEvent = () => {
      if (isWidgetWindow) return

      const actionId = consumeOpenAgentReviewRequest(workspaceId)
      if (actionId !== null) {
        setReviewTarget({ actionId })
      }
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
        setExplicitActions([...payload.actions])
      },
    )

    const unsubscribeOpenReview = bridge.events.on<AgentOpenReviewIpc>(
      AGENT_OPEN_REVIEW_IPC_CHANNEL,
      (payload) => {
        if (isWidgetWindow) return
        if (!payload || payload.workspaceId !== workspaceId) return

        consumeOpenAgentReviewRequest(workspaceId)
        setReviewTarget({ actionId: payload.actionId, date: payload.date })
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

  const saveActions = useCallback(
    (nextActions: readonly AgentActionDefinition[]) => {
      saveAgentActions(workspaceId, nextActions)
      setExplicitActions([...nextActions])
      bridge.events.emit(AGENT_ACTIONS_IPC_UPDATED_CHANNEL, {
        workspaceId,
        actions: nextActions,
      })
    },
    [bridge, workspaceId],
  )

  const openConfig = useCallback(
    (createNew: boolean, actionId: string | null) => {
      setConfigCreateNew(createNew)
      setConfigInitialId(actionId)
      setConfigOpen(true)
    },
    [],
  )

  const openResponse = useCallback((actionId: string, date?: string) => {
    setReviewTarget({ actionId, date })
  }, [])

  const runActionForDate = useCallback(
    async (
      action: AgentActionDefinition,
      targetDate?: string,
      options?: RunActionForDateOptions,
    ): Promise<RunAgentActionOutcome> => {
      let openMode: 'always' | 'on-fallback' | 'never' = 'always'
      if (options?.openPanel !== undefined) {
        openMode = options.openPanel
      }

      let autoSaveDrafts = false
      if (options?.autoSaveDrafts !== undefined) {
        autoSaveDrafts = options.autoSaveDrafts
      }

      if (openMode === 'always') {
        setReviewTarget({ actionId: action.id, date: targetDate })
      }

      const outcome = await runner.runAction(action, targetDate, {
        autoSaveDrafts,
        userAnswers: options?.userAnswers,
      })

      if (outcome.result === null) {
        return outcome
      }

      if (openMode === 'never') {
        return outcome
      }

      if (outcome.result.questions && outcome.result.questions.length > 0) {
        setReviewTarget({ actionId: action.id, date: outcome.result.date })
        return outcome
      }

      if (openMode === 'always') {
        const resultDate = outcome.result.date
        setReviewTarget((previous) =>
          previous !== null
            ? { actionId: action.id, date: resultDate }
            : previous,
        )
        return outcome
      }

      if (
        outcome.result.mode === 'time-suggestions' &&
        outcome.autoSavedCount > 0
      ) {
        return outcome
      }

      setReviewTarget({ actionId: action.id, date: outcome.result.date })
      return outcome
    },
    [runner],
  )

  const activeResult = resolveActiveResult(reviewTarget, runner)
  const pendingAction = useMemo(() => {
    if (reviewTarget === null || activeResult !== null) return null

    const matched = actions.find((item) => item.id === reviewTarget.actionId)
    if (!matched) return null

    let resolvedDate = ''

    if (reviewTarget.date !== undefined) {
      resolvedDate = reviewTarget.date
    }

    return {
      action: matched,
      date: resolvedDate,
    }
  }, [actions, activeResult, reviewTarget])

  const isRunning = runner.runningAttempt !== null

  const contextValue: AgentActionsContextValue = {
    workspaceId,
    isWidgetWindow,
    actions,
    runner,
    isPanelOpen: reviewTarget !== null,
    isConfigOpen: configOpen,
    saveActions,
    openConfig,
    openResponse,
    runActionForDate,
  }

  return (
    <AgentActionsContext.Provider value={contextValue}>
      {children}

      <AgentActionsConfigDialog
        open={configOpen}
        onOpenChange={setConfigOpen}
        workspaceId={workspaceId}
        actions={actions}
        initialActionId={configInitialId}
        createNewInitially={configCreateNew}
        onSaveActions={saveActions}
      />

      <AgentActionResponseDialog
        open={reviewTarget !== null}
        onOpenChange={(open) => {
          if (!open) setReviewTarget(null)
        }}
        result={activeResult}
        pendingAction={pendingAction}
        saving={runner.saving}
        busy={isRunning}
        progressText={runner.progressText}
        subscribeRunLogs={runner.subscribeRunLogs}
        getRunLogs={runner.getRunLogs}
        onCancel={runner.cancelRunning}
        onEdit={(actionId) => {
          setReviewTarget(null)
          openConfig(false, actionId)
        }}
        loadActivitiesByConnection={runner.loadActivitiesByConnection}
        onSaveDrafts={runner.saveDraftSuggestions}
        onRerun={(actionId, date, userAnswers) => {
          const target = actions.find((item) => item.id === actionId)

          if (target) {
            void runActionForDate(target, date, {
              autoSaveDrafts: false,
              openPanel: 'always',
              userAnswers,
            })
          }
        }}
        onDismissResult={runner.clearResult}
      />
    </AgentActionsContext.Provider>
  )
}

export function AgentActionsProvider({
  workspaceId,
  isWidgetWindow = false,
  children,
}: {
  readonly workspaceId: string | undefined
  readonly isWidgetWindow?: boolean
  readonly children: React.ReactNode
}) {
  if (!workspaceId) {
    return (
      <AgentActionsContext.Provider value={null}>
        {children}
      </AgentActionsContext.Provider>
    )
  }

  return (
    <AgentActionsProviderInner
      key={workspaceId}
      workspaceId={workspaceId}
      isWidgetWindow={isWidgetWindow}
    >
      {children}
    </AgentActionsProviderInner>
  )
}
