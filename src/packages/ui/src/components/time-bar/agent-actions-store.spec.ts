import { beforeEach, describe, expect, it } from 'vitest'

import {
  type AgentActionDefinition,
  type AgentActionExecutionResult,
  findAgentResult,
  loadAgentActions,
  loadAgentResults,
  makeAgentResultKey,
  resolveBuiltinDefaultPrompt,
  saveAgentActions,
  saveAgentResult,
} from './agent-actions-store'
import {
  MODELS_DEV_CACHE_KEY,
  resetFastModelsCatalogCacheForTests,
} from './agent-fast-model-catalog'

describe('agent-actions-store', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetFastModelsCatalogCacheForTests()
  })

  it('retorna ações padrão Fechar dia, Reconstruir dia e Resumo da Daily quando workspace ainda não possui configuração', () => {
    const actions = loadAgentActions('ws-1')
    expect(actions).toHaveLength(3)
    expect(actions[0]?.id).toBe('day-close')
    expect(actions[0]?.command).toBe('codex')
    expect(actions[1]?.id).toBe('day-rebuild')
    expect(actions[1]?.name).toBe('Reconstruir dia')
    expect(actions[1]?.command).toBe('codex')
    expect(actions[1]?.isBuiltin).toBe(true)
    expect(actions[2]?.id).toBe('daily-summary')
    expect(actions[2]?.name).toBe('Resumo da Daily')
    expect(resolveBuiltinDefaultPrompt('day-rebuild')).toContain(
      'Reconstrua do zero',
    )
    expect(resolveBuiltinDefaultPrompt('custom-1')).toBeNull()
  })

  it('usa o modelo rápido cacheado do models.dev como comando padrão quando disponível', () => {
    window.localStorage.setItem(
      MODELS_DEV_CACHE_KEY,
      JSON.stringify({
        fetchedAt: Date.now(),
        providers: {
          openai: [
            {
              id: 'gpt-6-luna',
              family: 'gpt-luna',
              releaseDate: '2026-09-22',
              status: '',
              toolCall: true,
              structuredOutput: true,
              costInput: 0.1,
              costOutput: 0.5,
            },
          ],
        },
      }),
    )

    const actions = loadAgentActions('ws-2')
    expect(actions[0]?.command).toBe('codex --model gpt-6-luna')
    expect(actions[1]?.command).toBe('codex --model gpt-6-luna')
    expect(actions[2]?.command).toBe('codex --model gpt-6-luna')
  })

  it('indexa resultados por ação e data com makeAgentResultKey e findAgentResult', () => {
    const older: AgentActionExecutionResult = {
      runId: 'run-old',
      actionId: 'day-close',
      actionName: 'Fechar dia',
      agentCommand: 'codex',
      date: '2026-12-20',
      mode: 'markdown',
      fallbackReason: null,
      summary: null,
      markdown: 'Dia 20',
      drafts: [],
      completedAt: '2026-12-20T18:00:00.000Z',
    }
    const newer: AgentActionExecutionResult = {
      ...older,
      runId: 'run-new',
      date: '2026-12-22',
      markdown: 'Dia 22',
      completedAt: '2026-12-22T18:00:00.000Z',
    }

    const keyOld = makeAgentResultKey('day-close', '2026-12-20')
    const keyNew = makeAgentResultKey('day-close', '2026-12-22')
    expect(keyOld).toBe('day-close::2026-12-20')
    expect(keyNew).toBe('day-close::2026-12-22')

    saveAgentResult('ws-1', keyOld, older)
    saveAgentResult('ws-1', keyNew, newer)

    const stored = loadAgentResults('ws-1')
    expect(findAgentResult(stored, 'day-close', '2026-12-20')?.markdown).toBe(
      'Dia 20',
    )
    expect(findAgentResult(stored, 'day-close', '2026-12-22')?.markdown).toBe(
      'Dia 22',
    )
    expect(findAgentResult(stored, 'day-close')?.markdown).toBe('Dia 22')
  })

  it('persiste ações customizadas e comando escolhido por workspace', () => {
    const custom: AgentActionDefinition[] = [
      {
        id: 'day-close',
        name: 'Fechar dia',
        description: 'Fechamento automático',
        command: 'claude',
        prompt: 'Prompt custom',
        isBuiltin: true,
      },
      {
        id: 'daily-summary',
        name: 'Resumo Daily',
        description: 'Resumo em Markdown',
        command: 'agy',
        prompt: 'Resuma meu dia',
        isBuiltin: false,
      },
    ]

    saveAgentActions('ws-1', custom)
    const reloaded = loadAgentActions('ws-1')
    expect(reloaded).toHaveLength(3)
    expect(reloaded[0]?.command).toBe('claude')
    expect(reloaded[1]?.name).toBe('Resumo Daily')
    expect(reloaded[2]?.id).toBe('day-rebuild')
  })

  it('keeps the latest result for each command and leaves execution input in memory', () => {
    const attempt: AgentActionExecutionResult = {
      runId: 'a-run',
      actionId: 'daily',
      actionName: 'Daily',
      agentCommand: 'example-cli',
      date: '2026-12-10',
      mode: 'failure',
      fallbackReason: null,
      summary: null,
      markdown: '',
      drafts: [],
      failure: {
        title: 'Erro',
        message: 'O CLI encerrou com código 1.',
        action: 'retry',
        details: 'Diagnostic visible during this session',
      },
      commandDetails: {
        started: true,
        request: {
          runId: 'a-run',
          executable: 'example-cli',
          args: [],
          stdin: 'Workspace input',
        },
      },
    }
    saveAgentResult('ws-1', 'daily', attempt)
    saveAgentResult('ws-1', 'close', {
      ...attempt,
      actionId: 'close',
      runId: 'b-run',
    })

    const stored = loadAgentResults('ws-1')
    expect(Object.keys(stored).sort()).toEqual(['close', 'daily'])
    expect(stored.daily?.failure?.action).toBe('retry')
    expect(stored.daily?.failure?.details).toBeUndefined()
    expect(stored.daily?.commandDetails).toBeUndefined()

    saveAgentResult('ws-1', 'daily', null)
    expect(Object.keys(loadAgentResults('ws-1'))).toEqual(['close'])
  })

  it('define usePunchConstraints padrão para fechamento e persiste alteração por ação', () => {
    const defaults = loadAgentActions('ws-punch')
    expect(
      defaults.find((item) => item.id === 'day-close')?.usePunchConstraints,
    ).toBe(true)
    expect(
      defaults.find((item) => item.id === 'day-rebuild')?.usePunchConstraints,
    ).toBe(true)
    expect(
      defaults.find((item) => item.id === 'daily-summary')?.usePunchConstraints,
    ).toBe(false)

    const updated = defaults.map((item) =>
      item.id === 'day-close' ? { ...item, usePunchConstraints: false } : item,
    )
    saveAgentActions('ws-punch', updated)

    const reloaded = loadAgentActions('ws-punch')
    expect(
      reloaded.find((item) => item.id === 'day-close')?.usePunchConstraints,
    ).toBe(false)
  })
})
