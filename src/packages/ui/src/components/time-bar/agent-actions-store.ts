import type { LocalCommandRequest } from '@rastrokit/application'

import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import {
  type DayCloseDraft,
  DEFAULT_DAY_CLOSE_PROMPT,
  DEFAULT_DAY_REBUILD_PROMPT,
  readDayClosePrompt,
} from '@/pages/time-entries/lib/day-close'
import type { AgentClarificationQuestion } from '@/pages/time-entries/lib/day-close-command'

import {
  type FastModelsCatalog,
  getCachedFastModelsCatalog,
  resolveFastPresetCommand,
} from './agent-fast-model-catalog'

export type AgentOutputMode = 'time-suggestions' | 'markdown'

export interface AgentContextParameter {
  readonly token: string
  readonly label: string
  readonly description: string
  readonly example: string
}

export const AGENT_CONTEXT_PARAMETERS: readonly AgentContextParameter[] = [
  {
    token: '{{date}}',
    label: 'Date',
    description: 'Data analisada no formato ISO (YYYY-MM-DD)',
    example: '2026-12-09',
  },
  {
    token: '{{observer}}',
    label: 'Observer',
    description: 'Blocos de janela e eventos capturados pelo Observar no dia',
    example: '[{"id":"b1","title":"MR !1465","seconds":900,"source":"gitlab"}]',
  },
  {
    token: '{{tasks}}',
    label: 'Tasks',
    description: 'Tarefas candidatas sincronizadas das conexões',
    example: '[{"taskKey":"t1","reference":"81023","title":"Link de origem"}]',
  },
  {
    token: '{{activities}}',
    label: 'Activities',
    description: 'Atividades válidas por conexão (ex.: Análise, Revisão)',
    example: '{"conn-1":[{"id":"9","name":"Revisão Código"}]}',
  },
  {
    token: '{{entries}}',
    label: 'Entries',
    description: 'Entradas de Tempo já registrados ou em andamento no dia',
    example: '[{"taskId":"81023","seconds":1800,"status":"synced"}]',
  },
]

export interface AgentActionDefinition {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly command: string
  readonly prompt: string
  readonly isBuiltin: boolean
  readonly usePunchConstraints?: boolean
}

export interface AgentExecutionMeta {
  readonly model: string | null
  readonly accountLabel: string | null
  readonly inputTokens: number | null
  readonly cachedTokens: number | null
  readonly outputTokens: number | null
  readonly totalTokens: number | null
}

export interface ConfirmedDayEntrySnapshot {
  readonly id: string
  readonly task: SyncTaskRxDBDTO
  readonly activityId?: string
  readonly comments: string
  readonly startDate?: string
  readonly endDate?: string
  readonly timeSpentSeconds: number
  readonly isRunning: boolean
}

export interface AgentActionExecutionResult {
  readonly runId: string
  readonly actionId: string
  readonly actionName: string
  readonly agentCommand: string
  readonly date: string
  readonly mode: AgentOutputMode | 'running' | 'failure' | 'cancelled'
  readonly fallbackReason: string | null
  readonly summary: string | null
  readonly markdown: string
  readonly drafts: readonly DayCloseDraft[]
  readonly confirmedEntries?: readonly ConfirmedDayEntrySnapshot[]
  readonly punchGoalSeconds?: number | null
  readonly punchLabel?: string | null
  readonly questions?: readonly AgentClarificationQuestion[]
  readonly meta?: AgentExecutionMeta | null
  readonly completedAt?: string
  readonly failure?: AgentExecutionFailure
  readonly commandDetails?: {
    readonly request: LocalCommandRequest
    readonly started: boolean
  }
}

export interface AgentExecutionFailure {
  readonly title: string
  readonly message: string
  readonly action: 'edit' | 'install' | 'retry'
  readonly exitCode?: number | null
  readonly details?: string
}

export type AgentResultsByAction = Readonly<
  Record<string, AgentActionExecutionResult>
>

const ACTIONS_STORAGE_PREFIX = 'rastro:agent-actions:v1:'
export const AGENT_RESULTS_STORAGE_PREFIX = 'rastro:agent-results:v1:'
const OPEN_REVIEW_STORAGE_PREFIX = 'rastro:agent-open-review:v1:'

export const AGENT_ACTIONS_UPDATED_EVENT = 'rastro-agent-actions-updated'
export const AGENT_RESULT_UPDATED_EVENT = 'rastro-agent-result-updated'
export const AGENT_OPEN_REVIEW_EVENT = 'rastro-agent-open-review'

export const DEFAULT_DAILY_SUMMARY_PROMPT =
  'Prepare um resumo curto e natural da minha daily referente a {{date}} em português, pronto para falar em reunião ou colar no chat, usando {{observer}}, {{tasks}} e {{entries}}. Organize em três seções em Markdown: "Feito", "Em andamento / Próximos passos" e "Bloqueios". Escreva em linguagem simples e direta, focando na entrega útil (o que foi resolvido, revisado ou apoiado). Nunca inclua nomes de bancos de dados, tabelas SQL, arquivos, hashes de commit, branches, IDs de MR/PR, repositórios internos ou URLs. Cite no máximo o #ID da tarefa quando ajudar na referência. Agrupe assuntos parecidos em poucos tópicos objetivos e, se não houver impedimentos, responda apenas "Sem bloqueios."'

const BUILTIN_DEFAULT_PROMPTS: Readonly<Record<string, string>> = {
  'day-close': DEFAULT_DAY_CLOSE_PROMPT,
  'day-rebuild': DEFAULT_DAY_REBUILD_PROMPT,
  'daily-summary': DEFAULT_DAILY_SUMMARY_PROMPT,
}

export function resolveBuiltinDefaultPrompt(actionId: string): string | null {
  const prompt = BUILTIN_DEFAULT_PROMPTS[actionId]
  if (prompt !== undefined) {
    return prompt
  }

  return null
}

export function makeAgentResultKey(actionId: string, date?: string): string {
  if (date && date.trim().length > 0) {
    return `${actionId}::${date.trim()}`
  }

  return actionId
}

export function findAgentResult(
  results: AgentResultsByAction,
  actionId: string,
  date?: string,
): AgentActionExecutionResult | undefined {
  if (date) {
    const scoped = results[makeAgentResultKey(actionId, date)]
    if (scoped) return scoped

    const legacy = results[actionId]
    if (legacy && legacy.date === date) return legacy

    return undefined
  }

  const direct = results[actionId]
  if (direct) return direct

  let latest: AgentActionExecutionResult | undefined

  for (const candidate of Object.values(results)) {
    if (candidate.actionId !== actionId) continue

    if (!latest) {
      latest = candidate
      continue
    }

    let latestAt = latest.date
    if (latest.completedAt !== undefined) {
      latestAt = latest.completedAt
    }

    let currentAt = candidate.date
    if (candidate.completedAt !== undefined) {
      currentAt = candidate.completedAt
    }

    if (currentAt >= latestAt) {
      latest = candidate
    }
  }

  return latest
}

export function createDefaultActions(
  workspaceId: string,
  catalogOverride?: FastModelsCatalog | null,
): AgentActionDefinition[] {
  let catalog = getCachedFastModelsCatalog()

  if (catalogOverride !== undefined) {
    catalog = catalogOverride
  }

  const defaultCommand = resolveFastPresetCommand('codex', catalog)

  const savedDayClosePrompt = readDayClosePrompt(workspaceId)
  let dayClosePrompt = DEFAULT_DAY_CLOSE_PROMPT

  if (savedDayClosePrompt.trim().length > 0) {
    dayClosePrompt = savedDayClosePrompt
  }

  return [
    {
      id: 'day-close',
      name: 'Fechar dia',
      description:
        'Analisa Observar + tarefas + ponto e gera sugestões de entrada de tempo',
      command: defaultCommand,
      prompt: dayClosePrompt,
      isBuiltin: true,
      usePunchConstraints: true,
    },
    {
      id: 'day-rebuild',
      name: 'Reconstruir dia',
      description:
        'Reconstrói o dia do zero com Observar + tarefas + ponto, sem descontar já apontados',
      command: defaultCommand,
      prompt: DEFAULT_DAY_REBUILD_PROMPT,
      isBuiltin: true,
      usePunchConstraints: true,
    },
    {
      id: 'daily-summary',
      name: 'Resumo da Daily',
      description: 'Gera resumo pronto da daily em Markdown com base no dia',
      command: defaultCommand,
      prompt: DEFAULT_DAILY_SUMMARY_PROMPT,
      isBuiltin: true,
      usePunchConstraints: false,
    },
  ]
}

function isPlainRecord(
  value: object | string | number | boolean | null,
): value is {
  readonly [key: string]: string | boolean | undefined
} {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function parseActionEntry(
  raw: object | string | number | boolean | null,
): AgentActionDefinition | null {
  if (!isPlainRecord(raw)) return null

  const id = raw['id']
  const name = raw['name']
  const command = raw['command']
  const prompt = raw['prompt']

  if (typeof id !== 'string' || !id.trim()) return null
  if (typeof name !== 'string' || !name.trim()) return null
  if (typeof command !== 'string') return null
  if (typeof prompt !== 'string') return null

  let description = ''
  if (typeof raw['description'] === 'string') {
    description = raw['description']
  }

  let usePunchConstraints: boolean | undefined
  if (typeof raw['usePunchConstraints'] === 'boolean') {
    usePunchConstraints = raw['usePunchConstraints']
  }

  return {
    id: id.trim(),
    name: name.trim(),
    description,
    command,
    prompt,
    isBuiltin: raw['isBuiltin'] === true,
    ...(usePunchConstraints !== undefined ? { usePunchConstraints } : {}),
  }
}

function parseJsonValueSafe(
  raw: string,
): object | string | number | boolean | null {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function loadExplicitAgentActions(
  workspaceId: string,
): AgentActionDefinition[] | null {
  if (typeof window === 'undefined') return null

  const raw = window.localStorage.getItem(
    `${ACTIONS_STORAGE_PREFIX}${workspaceId}`,
  )
  if (!raw) return null

  const parsed = parseJsonValueSafe(raw)
  if (!Array.isArray(parsed)) return null

  const actions: AgentActionDefinition[] = []
  const seenIds = new Set<string>()

  for (const entry of parsed) {
    const parsedAction = parseActionEntry(entry)
    if (!parsedAction || seenIds.has(parsedAction.id)) continue
    seenIds.add(parsedAction.id)
    actions.push(parsedAction)
  }

  if (actions.length === 0) return null
  return actions
}

export function resolveWorkspaceAgentActions(
  workspaceId: string,
  explicitActions: readonly AgentActionDefinition[] | null,
  catalogOverride?: FastModelsCatalog | null,
): AgentActionDefinition[] {
  const defaults = createDefaultActions(workspaceId, catalogOverride)
  if (explicitActions === null || explicitActions.length === 0) {
    return defaults
  }

  const actions = [...explicitActions]
  const seenIds = new Set(actions.map((item) => item.id))

  for (const builtin of defaults) {
    if (!seenIds.has(builtin.id)) {
      actions.push(builtin)
    }
  }

  return actions
}

export function loadAgentActions(
  workspaceId: string,
  catalogOverride?: FastModelsCatalog | null,
): AgentActionDefinition[] {
  const explicit = loadExplicitAgentActions(workspaceId)
  return resolveWorkspaceAgentActions(workspaceId, explicit, catalogOverride)
}

export function saveAgentActions(
  workspaceId: string,
  actions: readonly AgentActionDefinition[],
): void {
  if (typeof window === 'undefined') return

  window.localStorage.setItem(
    `${ACTIONS_STORAGE_PREFIX}${workspaceId}`,
    JSON.stringify(actions),
  )
  window.dispatchEvent(
    new CustomEvent(AGENT_ACTIONS_UPDATED_EVENT, {
      detail: { workspaceId },
    }),
  )
}

function isStoredResultEntry(
  value: object | string | number | boolean | null,
): value is AgentActionExecutionResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false

  return (
    'runId' in value &&
    typeof value.runId === 'string' &&
    'actionId' in value &&
    typeof value.actionId === 'string' &&
    'date' in value &&
    typeof value.date === 'string' &&
    'mode' in value &&
    typeof value.mode === 'string' &&
    'drafts' in value &&
    Array.isArray(value.drafts)
  )
}

export function loadAgentResults(workspaceId: string): AgentResultsByAction {
  if (typeof window === 'undefined') return {}

  const raw = window.localStorage.getItem(
    `${AGENT_RESULTS_STORAGE_PREFIX}${workspaceId}`,
  )
  if (!raw) return {}

  const parsed = parseJsonValueSafe(raw)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {}
  }

  const sanitized: Record<string, AgentActionExecutionResult> = {}
  for (const [key, entry] of Object.entries(parsed)) {
    if (!isStoredResultEntry(entry)) continue
    sanitized[key] = entry
  }

  return sanitized
}

export function saveAgentResult(
  workspaceId: string,
  resultKey: string,
  result: AgentActionExecutionResult | null,
): void {
  if (typeof window === 'undefined') return

  const key = `${AGENT_RESULTS_STORAGE_PREFIX}${workspaceId}`
  const results = { ...loadAgentResults(workspaceId) }

  if (result === null) {
    delete results[resultKey]
  }

  if (result !== null) {
    const { failure } = result
    let storedFailure: AgentExecutionFailure | undefined
    if (failure !== undefined) {
      storedFailure = {
        title: failure.title,
        message: failure.message,
        action: failure.action,
        exitCode: failure.exitCode,
      }
    }

    results[resultKey] = {
      ...result,
      commandDetails: undefined,
      failure: storedFailure,
    }
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(results))
  } catch {
    // The attempt remains available in the runner for this session.
  }

  window.dispatchEvent(
    new CustomEvent(AGENT_RESULT_UPDATED_EVENT, {
      detail: { workspaceId },
    }),
  )
}

export function requestOpenAgentReviewInMainWindow(
  workspaceId: string,
  actionId: string,
): void {
  if (typeof window === 'undefined') return

  window.localStorage.setItem(
    `${OPEN_REVIEW_STORAGE_PREFIX}${workspaceId}`,
    actionId,
  )
  window.dispatchEvent(
    new CustomEvent(AGENT_OPEN_REVIEW_EVENT, {
      detail: { workspaceId },
    }),
  )
}

export function consumeOpenAgentReviewRequest(
  workspaceId: string,
): string | null {
  if (typeof window === 'undefined') return null

  const key = `${OPEN_REVIEW_STORAGE_PREFIX}${workspaceId}`
  const value = window.localStorage.getItem(key)
  if (!value) return null
  window.localStorage.removeItem(key)
  return value
}
