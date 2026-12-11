import { beforeEach, describe, expect, it } from 'vitest'

import {
  type AgentActionDefinition,
  type AgentActionExecutionResult,
  loadAgentActions,
  loadAgentResults,
  saveAgentActions,
  saveAgentResult,
} from './agent-actions-store'

describe('agent-actions-store', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('retorna ações padrão Fechar dia e Resumo da Daily quando workspace ainda não possui configuração', () => {
    const actions = loadAgentActions('ws-1')
    expect(actions).toHaveLength(2)
    expect(actions[0]?.id).toBe('day-close')
    expect(actions[0]?.command).toBe('codex')
    expect(actions[1]?.id).toBe('daily-summary')
    expect(actions[1]?.name).toBe('Resumo da Daily')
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
    expect(reloaded).toHaveLength(2)
    expect(reloaded[0]?.command).toBe('claude')
    expect(reloaded[1]?.name).toBe('Resumo Daily')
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
})
