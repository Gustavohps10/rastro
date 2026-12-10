import { beforeEach, describe, expect, it } from 'vitest'

import {
  type AgentActionDefinition,
  loadAgentActions,
  saveAgentActions,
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
})
