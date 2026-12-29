import { describe, expect, it } from 'vitest'

import {
  buildAutoAgentCommand,
  parseAutoAgentResponse,
  readAgentCommandFailure,
} from '@/pages/time-entries/lib/day-close-command'

import {
  buildAutoAgentPrompt,
  buildFreeformAgentCommand,
  extractAgentExecutionMeta,
  extractFreeformAgentText,
  formatCliLogLines,
  parseCliLogChunks,
} from './agent-actions-runner'

describe('readAgentCommandFailure', () => {
  it('shows an unknown diagnostic from stderr, keeping the exit code separately', () => {
    const stderr = 'Limite da instância atingido. Tente novamente após 14h.'
    expect(
      readAgentCommandFailure('custom', { exitCode: 4, stdout: '', stderr }),
    ).toEqual({
      message: stderr,
      details: stderr,
      exitCode: 4,
    })
    expect(
      readAgentCommandFailure('custom', {
        exitCode: 0,
        stdout: 'Pronto',
        stderr: '',
      }),
    ).toBeUndefined()
  })

  it('shows the actual Claude result even with a zero exit code', () => {
    const stdout = JSON.stringify({
      type: 'result',
      is_error: true,
      code: 'a-new-provider-code',
      result: 'The current organization restricts this model.',
    })
    expect(
      readAgentCommandFailure('claude', { exitCode: 0, stdout, stderr: '' }),
    ).toMatchObject({
      message: 'The current organization restricts this model.',
      details: stdout,
      exitCode: 0,
    })
  })

  it('reads a nested message without reclassifying the provider error', () => {
    const stdout = JSON.stringify({
      type: 'error',
      error: {
        name: 'APIError',
        data: { statusCode: 401, message: 'Access for this tenant expired.' },
      },
    })
    expect(
      readAgentCommandFailure('opencode', {
        exitCode: 1,
        stdout,
        stderr: 'Opening CLI',
      }),
    ).toMatchObject({ message: 'Access for this tenant expired.', exitCode: 1 })
  })
})

describe('buildFreeformAgentCommand', () => {
  it('builds a read-only JSON command for codex without schema flags', () => {
    const req = buildFreeformAgentCommand(
      { kind: 'codex', executable: 'codex', args: ['--model', 'gpt-5.4'] },
      'run-1',
      'Resuma meu dia',
    )

    expect(req.executable).toBe('codex')
    expect(req.stdin).toBe('Resuma meu dia')
    expect(req.args).toContain('--json')
    expect(req.args).toContain('--model')
    expect(req.args).toContain('gpt-5.4')
    expect(req.args).not.toContain('--output-schema')
  })

  it('builds a stream-json command for claude without json-schema', () => {
    const req = buildFreeformAgentCommand(
      { kind: 'claude', executable: 'claude', args: [] },
      'run-2',
      'Liste blockers',
    )

    expect(req.executable).toBe('claude')
    expect(req.stdin).toBe('Liste blockers')
    expect(req.args).toContain('stream-json')
    expect(req.args).toContain('--include-partial-messages')
    expect(req.args).not.toContain('--json-schema')
  })

  it('wraps prompt as user stream-json event for agy', () => {
    const req = buildFreeformAgentCommand(
      { kind: 'agy', executable: 'agy', args: [] },
      'run-3',
      'Analise commits',
    )

    expect(req.executable).toBe('agy')
    expect(JSON.parse(req.stdin)).toEqual({
      event: 'user',
      message: { content: 'Analise commits' },
    })
    expect(req.args).toContain('--sandbox')
    expect(req.args).not.toContain('--mode')
  })

  it('builds a json run command for opencode', () => {
    const req = buildFreeformAgentCommand(
      { kind: 'opencode', executable: 'opencode', args: ['--model', 'x'] },
      'run-op',
      'Resuma o dia',
    )

    expect(req).toEqual({
      runId: 'run-op',
      executable: 'opencode',
      stdin: 'Resuma o dia',
      args: ['run', '--format', 'json', '--model', 'x'],
    })
  })

  it('passes raw stdin and args for custom shell commands', () => {
    const req = buildFreeformAgentCommand(
      { kind: 'custom', executable: 'pwsh', args: ['-NoProfile'] },
      'run-4',
      'echo oi',
    )

    expect(req).toEqual({
      runId: 'run-4',
      executable: 'pwsh',
      stdin: 'echo oi',
      args: ['-NoProfile'],
    })
  })
})

describe('extractFreeformAgentText', () => {
  it('extracts agent_message lines from codex JSONL stdout', () => {
    const stdout = [
      JSON.stringify({ type: 'thread.started' }),
      JSON.stringify({
        type: 'item.completed',
        item: { type: 'agent_message', text: '# Resumo\n- Tarefa 1' },
      }),
    ].join('\n')

    expect(extractFreeformAgentText('codex', stdout)).toBe(
      '# Resumo\n- Tarefa 1',
    )
  })

  it('extracts result string from claude stream-json stdout', () => {
    const stdout = [
      JSON.stringify({ type: 'assistant', message: 'working' }),
      JSON.stringify({ type: 'result', result: 'Tudo pronto em Markdown.' }),
    ].join('\n')

    expect(extractFreeformAgentText('claude', stdout)).toBe(
      'Tudo pronto em Markdown.',
    )
  })

  it('extracts message from agy stream-json result event', () => {
    const stdout = JSON.stringify({
      event: 'result',
      result: { message: 'Relatório do Antigravity' },
    })

    expect(extractFreeformAgentText('agy', stdout)).toBe(
      'Relatório do Antigravity',
    )
  })

  it('extracts text parts from opencode JSONL stdout', () => {
    const stdout = [
      JSON.stringify({ type: 'step_start' }),
      JSON.stringify({
        type: 'text',
        part: { type: 'text', text: 'Resumo OpenCode' },
      }),
    ].join('\n')

    expect(extractFreeformAgentText('opencode', stdout)).toBe('Resumo OpenCode')
  })

  it('falls back to trimmed stdout for custom or non-JSON output', () => {
    expect(extractFreeformAgentText('custom', '  saida livre  \n')).toBe(
      'saida livre',
    )
    expect(extractFreeformAgentText('codex', 'texto puro sem json')).toBe(
      'texto puro sem json',
    )
  })
})

describe('auto envelope and context interpolation', () => {
  it('interpolates context parameters like {{date}} in prompt', () => {
    const prompt = buildAutoAgentPrompt({
      date: '2026-12-09',
      instructions: 'Resuma o dia {{date}}',
      dayContext: null,
      loggedEntries: [],
      activitiesByConnection: {},
    })

    expect(prompt).toContain('Resuma o dia 2026-12-09')
    expect(prompt).toContain('time_suggestions')
    expect(prompt).toContain('markdown')
  })

  it('builds and parses auto response envelope for codex and opencode', () => {
    const codexCmd = buildAutoAgentCommand(
      { kind: 'codex', executable: 'codex', args: [] },
      'run-auto-1',
      'Feche meu dia',
    )
    expect(codexCmd.args).toContain('--output-schema')

    const codexOut = JSON.stringify({
      type: 'item.completed',
      item: {
        type: 'agent_message',
        text: JSON.stringify({
          kind: 'markdown',
          markdown: '## Daily\n- Item 1',
          suggestions: [],
        }),
      },
    })
    expect(parseAutoAgentResponse('codex', codexOut)).toEqual({
      kind: 'markdown',
      markdown: '## Daily\n- Item 1',
    })

    const opencodeOut = JSON.stringify({
      type: 'text',
      part: {
        type: 'text',
        text: JSON.stringify({
          kind: 'time_suggestions',
          markdown: 'O bloco de revisão coincide com a tarefa.',
          suggestions: [
            {
              blockId: 'b1',
              taskKey: 't1',
              activityId: '9',
              description: 'Revisão',
              reason: 'MR',
            },
          ],
        }),
      },
    })
    expect(parseAutoAgentResponse('opencode', opencodeOut)).toEqual({
      kind: 'time_suggestions',
      markdown: 'O bloco de revisão coincide com a tarefa.',
      suggestions: [
        {
          blockId: 'b1',
          taskKey: 't1',
          activityId: '9',
          description: 'Revisão',
          reason: 'MR',
        },
      ],
    })
  })

  it('parses opencode time_suggestions with blockIds, rationale and extra fields instead of falling back to raw JSON', () => {
    const opencodeConsolidatedOut = JSON.stringify({
      type: 'text',
      part: {
        type: 'text',
        text: JSON.stringify({
          kind: 'time_suggestions',
          markdown: 'Consolidei os blocos contínuos em 1 apontamento.',
          suggestions: [
            {
              taskKey: 't1',
              taskId: '76597',
              taskTitle: 'ERP - SUPRIMENTOS',
              activityId: 18,
              activityName: 'Apoio',
              start: '2026-12-21T11:00:53.034Z',
              end: '2026-12-21T11:03:32.459Z',
              seconds: 159,
              blockIds: ['b35', 'b36'],
              rationale: 'Bloco contínuo na mesma tarefa.',
            },
          ],
        }),
      },
    })

    expect(parseAutoAgentResponse('opencode', opencodeConsolidatedOut)).toEqual(
      {
        kind: 'time_suggestions',
        markdown: 'Consolidei os blocos contínuos em 1 apontamento.',
        suggestions: [
          {
            blockId: 'b35',
            blockIds: ['b35', 'b36'],
            taskKey: 't1',
            activityId: '18',
            description: 'ERP - SUPRIMENTOS',
            reason: 'Bloco contínuo na mesma tarefa.',
          },
        ],
      },
    )

    const jsonEnvelopeFallback = JSON.stringify({
      type: 'text',
      part: {
        type: 'text',
        text: JSON.stringify({
          kind: 'markdown',
          markdown: '## Resumo\n- Entrega concluída.',
        }),
      },
    })
    expect(extractFreeformAgentText('opencode', jsonEnvelopeFallback)).toBe(
      '## Resumo\n- Entrega concluída.',
    )
  })

  it('extracts token usage, model and account metadata from codex and claude output', () => {
    const codexStdout = [
      JSON.stringify({ type: 'thread.started', model: 'gpt-5.4' }),
      JSON.stringify({
        type: 'turn.completed',
        usage: {
          input_tokens: 1200,
          cached_input_tokens: 400,
          output_tokens: 300,
        },
      }),
    ].join('\n')

    expect(extractAgentExecutionMeta('codex', codexStdout)).toEqual({
      model: 'gpt-5.4',
      accountLabel: null,
      inputTokens: 1200,
      cachedTokens: 400,
      outputTokens: 300,
      totalTokens: 1500,
    })

    const claudeStdout = JSON.stringify({
      type: 'result',
      email: 'dev@empresa.com',
      usage: {
        input_tokens: 800,
        cache_read_input_tokens: 200,
        output_tokens: 150,
      },
      modelUsage: { 'claude-sonnet-4': {} },
    })

    expect(extractAgentExecutionMeta('claude', claudeStdout)).toEqual({
      model: 'claude-sonnet-4',
      accountLabel: 'dev@empresa.com',
      inputTokens: 800,
      cachedTokens: 200,
      outputTokens: 150,
      totalTokens: 950,
    })
  })

  it('parses guided questions alongside suggestions or markdown without failing schema', () => {
    const stdout = JSON.stringify({
      type: 'result',
      result: JSON.stringify({
        kind: 'time_suggestions',
        markdown: 'Encontrei apenas duas batidas pela manhã.',
        suggestions: [],
        questions: [
          {
            id: 'q1',
            prompt:
              'Deseja considerar apenas até 12:00 ou seguir seu habitual até 17:30?',
            reason: 'Há commits registrados até 17:15.',
            options: [
              {
                id: 'o1',
                label: 'Considerar habitual até 17:30',
                value: 'Considerar até 17:30 conforme habitual',
              },
              {
                id: 'o2',
                label: 'Limitar até 12:00',
                value: 'Limitar às batidas 08:00-12:00',
              },
            ],
            allowCustomAnswer: true,
          },
        ],
      }),
    })

    const parsed = parseAutoAgentResponse('claude', stdout)
    expect(parsed?.kind).toBe('time_suggestions')
    expect(parsed?.questions).toHaveLength(1)
    expect(parsed?.questions?.[0]?.options).toHaveLength(2)
  })

  it('envia todos os blocos consolidados sem corte em 40 e inclui localStart, recentStyleExamples, punchContext e userAnswers', () => {
    const blocks = Array.from({ length: 55 }, (unused, idx) => ({
      id: `b${idx + 1}`,
      title: `Bloco ${idx + 1}`,
      source: 'vscode',
      start: `2026-12-09T${String(8 + Math.floor(idx / 6)).padStart(2, '0')}:00:00.000Z`,
      end: `2026-12-09T${String(8 + Math.floor(idx / 6)).padStart(2, '0')}:05:00.000Z`,
      seconds: 300,
    }))

    const prompt = buildAutoAgentPrompt({
      date: '2026-12-09',
      instructions: 'Reconstrua {{date}} usando {{observer}} e {{entries}}',
      dayContext: {
        covered: 0,
        blocks,
        events: [],
        tasks: new Map(),
      },
      loggedEntries: [
        {
          id: 'confirmed-1',
          taskId: '81249',
          startDate: '2026-12-09T08:00:00.000Z',
          endDate: '2026-12-09T09:00:00.000Z',
          timeSpentSeconds: 3600,
          pauseSeconds: 0,
          status: 'finished',
          createdAt: '2026-12-09T09:00:00.000Z',
        },
        {
          id: 'auto-1',
          taskId: '81250',
          startDate: '2026-12-09T09:10:00.000Z',
          endDate: '2026-12-09T09:10:00.000Z',
          timeSpentSeconds: 0,
          pauseSeconds: 0,
          status: 'suggestion',
          source: 'addon',
          addonSource: { id: 'autosuggest', name: '@autosuggest' },
          createdAt: '2026-12-09T09:10:00.000Z',
        },
      ],
      activitiesByConnection: {},
      punchContext: {
        targetDay: null,
        recentHabitDays: [],
        status: 'missing',
        incoherenceReason: 'Sem marcações hoje.',
      },
      recentEntries: [
        {
          id: 'e1',
          taskId: '81249',
          comments: 'Ajuste #81249 no endpoint https://interno/api',
          startDate: '2026-12-08T13:00:00.000Z',
          endDate: '2026-12-08T14:00:00.000Z',
          timeSpentSeconds: 3600,
          pauseSeconds: 0,
          createdAt: '2026-12-08T14:00:00.000Z',
        },
      ],
      userAnswers: [
        {
          questionId: 'q1',
          question: 'Qual fim considerar?',
          answer: 'Considerar habitual até 17:30',
        },
      ],
    })

    expect(prompt).toContain('"id":"b55"')
    expect(prompt).toContain('localStart')
    expect(prompt).toContain('timezoneOffset')
    expect(prompt).toContain('recentStyleExamples')
    expect(prompt).toContain('existingEntries')
    expect(prompt).toContain('pendingSuggestions')
    expect(prompt).toContain('@autosuggest')
    expect(prompt).toContain('observedSummary')
    expect(prompt).toContain('Considerar habitual até 17:30')
    expect(prompt).not.toContain('https://interno/api')
  })

  it('inclui autoria (assignedTo/isAssignedToCurrentUser), recentStatusChanges, isZeroDuration e taskTitle/activityName em recentStyleExamples', () => {
    const taskMine = {
      id: 'conn-1::76594',
      sourceId: '76594',
      connectionInstanceId: 'conn-1',
      dataSourceId: 'provider',
      _deleted: false,
      syncStatus: 'synced' as const,
      lastPulledAt: null,
      lastPushedAt: null,
      lastReconciledAt: null,
      title: 'Minha tarefa ativa',
      status: { id: '2', name: 'Em andamento' },
      assignedTo: { id: '230', name: 'Dev Atual' },
      author: { id: '10', name: 'PO' },
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-09T10:00:00.000Z',
      timeEntryIds: [],
    }

    const taskOther = {
      ...taskMine,
      id: 'conn-1::80218',
      sourceId: '80218',
      title: 'Tarefa de outro dev',
      status: { id: '5', name: 'Aguardando Teste' },
      assignedTo: { id: '175', name: 'Outro Dev' },
      statusChanges: [
        {
          fromStatus: 'Em andamento',
          toStatus: 'Aguardando Teste',
          changedBy: { id: '175', name: 'Outro Dev' },
          changedAt: '2026-12-08T18:00:00.000Z',
        },
      ],
    }

    const taskUnknownMember = {
      ...taskMine,
      id: 'conn-2::99001',
      sourceId: '99001',
      connectionInstanceId: 'conn-2',
      title: 'Conexão sem membro identificado',
    }

    const taskSupport = {
      ...taskMine,
      id: 'conn-1::81147',
      sourceId: '81147',
      title: 'APOIO ENTRE MEMBROS DO TIME',
    }

    const prompt = buildAutoAgentPrompt({
      date: '2026-12-09',
      instructions: 'Feche {{date}}',
      dayContext: {
        covered: 0,
        blocks: [],
        events: [],
        tasks: new Map([
          ['t1', taskMine],
          ['t2', taskOther],
          ['t3', taskUnknownMember],
        ]),
      },
      loggedEntries: [
        {
          id: 'sug-zero',
          taskId: '80218',
          startDate: '2026-12-09T09:00:00.000Z',
          endDate: '2026-12-09T09:00:00.000Z',
          timeSpentSeconds: 0,
          pauseSeconds: 0,
          status: 'suggestion',
          source: 'addon',
          addonSource: { id: 'autosuggest', name: '@autosuggest' },
          createdAt: '2026-12-09T09:00:00.000Z',
        },
      ],
      activitiesByConnection: {
        'conn-1': [{ id: '18', name: 'Apoio' }],
      },
      recentEntries: [
        {
          id: 'hist-1',
          taskId: '81147',
          connectionInstanceId: 'conn-1',
          activityId: '18',
          comments: 'Apoio técnico ao time',
          startDate: '2026-12-08T15:00:00.000Z',
          endDate: '2026-12-08T15:30:00.000Z',
          timeSpentSeconds: 1800,
          pauseSeconds: 0,
          createdAt: '2026-12-08T15:30:00.000Z',
        },
      ],
      currentUsersByConnection: {
        'conn-1': { memberId: '230', memberName: 'Dev Atual' },
        'meet-unrelated': {
          memberId: '999',
          memberName: 'Pessoal (pessoal@gmail.com)',
        },
      },
      tasksById: {
        [taskMine.id]: taskMine,
        [taskOther.id]: taskOther,
        [taskSupport.id]: taskSupport,
      },
    })

    const payloadStart = prompt.lastIndexOf('\n\n')
    const payload = JSON.parse(prompt.slice(payloadStart + 2))

    expect(payload.currentUsersByConnection).toEqual({
      'conn-1': { memberId: '230', memberName: 'Dev Atual' },
    })

    const t1 = payload.tasks.find(
      (item: { readonly reference: string }) => item.reference === '76594',
    )
    const t2 = payload.tasks.find(
      (item: { readonly reference: string }) => item.reference === '80218',
    )
    const t3 = payload.tasks.find(
      (item: { readonly reference: string }) => item.reference === '99001',
    )

    expect(t1.isAssignedToCurrentUser).toBe(true)
    expect(t2.isAssignedToCurrentUser).toBe(false)
    expect(t2.assignedTo).toEqual({ id: '175', name: 'Outro Dev' })
    expect(t2.recentStatusChanges).toHaveLength(1)
    expect(t3.isAssignedToCurrentUser).toBeNull()

    expect(payload.pendingSuggestions[0].isZeroDuration).toBe(true)
    expect(payload.recentStyleExamples[0]).toMatchObject({
      taskId: '81147',
      taskTitle: 'APOIO ENTRE MEMBROS DO TIME',
      activityId: '18',
      activityName: 'Apoio',
    })
  })

  it('envia dayBalance com alreadyMeetsPunchGoal e hasSyntheticConnectorTimestamps quando o dia já bate o ponto', () => {
    const prompt = buildAutoAgentPrompt({
      date: '2026-12-23',
      instructions: 'Fechar dia {{date}}',
      dayContext: null,
      loggedEntries: [
        {
          id: 'e1',
          taskId: '76594',
          timeSpentSeconds: 18000,
          pauseSeconds: 0,
          status: 'synced',
          startDate: '2026-12-23T15:00:00.000Z',
          endDate: '2026-12-23T20:00:00.000Z',
          comments: 'Desenvolvimento',
        },
        {
          id: 'e2',
          taskId: '81147',
          timeSpentSeconds: 12708,
          pauseSeconds: 0,
          status: 'synced',
          startDate: '2026-12-23T15:00:00.000Z',
          endDate: '2026-12-23T18:31:48.000Z',
          comments: 'Apoio técnico',
        },
      ],
      activitiesByConnection: {},
      punchContext: {
        status: 'ok',
        incoherenceReason: null,
        recentHabitDays: [],
        targetDay: {
          date: '2026-12-23',
          marksCount: 4,
          marks: [
            { time: '07:59', kind: 'entry', source: 'provider' },
            { time: '12:00', kind: 'exit', source: 'provider' },
            { time: '13:31', kind: 'entry', source: 'provider' },
            { time: '18:01', kind: 'exit', source: 'provider' },
          ],
          workedSeconds: 30660,
        },
      },
    })

    expect(prompt).toContain('CONTRATO DE SALDO DO DIA ("dayBalance")')
    const jsonLine = prompt.split('\n\n').pop()
    expect(jsonLine).toBeDefined()
    const payload = JSON.parse(jsonLine as string)

    expect(payload.dayBalance).toEqual({
      confirmedEntriesCount: 2,
      confirmedTotalSeconds: 30708,
      punchGoalSeconds: 30660,
      remainingToPunchGoalSeconds: 0,
      alreadyMeetsPunchGoal: true,
      hasSyntheticConnectorTimestamps: true,
    })
  })

  it('não marca alreadyMeetsPunchGoal quando punchContext está incoerente/incompleto', () => {
    const prompt = buildAutoAgentPrompt({
      date: '2026-12-23',
      instructions: 'Fechar dia {{date}}',
      dayContext: null,
      loggedEntries: [
        {
          id: 'e1',
          taskId: '76594',
          timeSpentSeconds: 14400,
          pauseSeconds: 0,
          status: 'synced',
          startDate: '2026-12-23T11:00:00.000Z',
          endDate: '2026-12-23T15:00:00.000Z',
          comments: 'Manhã',
        },
      ],
      activitiesByConnection: {},
      punchContext: {
        status: 'incoherent',
        incoherenceReason: 'Dia possui 2 batida(s), abaixo do hábito recente.',
        recentHabitDays: [],
        targetDay: {
          date: '2026-12-23',
          marksCount: 2,
          marks: [
            { time: '08:00', kind: 'entry', source: 'provider' },
            { time: '12:00', kind: 'exit', source: 'provider' },
          ],
          workedSeconds: 14400,
        },
      },
    })

    const jsonLine = prompt.split('\n\n').pop()
    expect(jsonLine).toBeDefined()
    const payload = JSON.parse(jsonLine as string)

    expect(payload.dayBalance).toEqual({
      confirmedEntriesCount: 1,
      confirmedTotalSeconds: 14400,
      punchGoalSeconds: null,
      remainingToPunchGoalSeconds: null,
      alreadyMeetsPunchGoal: false,
      hasSyntheticConnectorTimestamps: false,
    })
  })

  it('formats NDJSON and stderr CLI lines into clean live logs', () => {
    expect(
      formatCliLogLines('opencode', 'stdout', [
        JSON.stringify({ type: 'text', part: { text: 'Analisando blocos' } }),
        JSON.stringify({ type: 'step_start' }),
      ]),
    ).toEqual(['Analisando blocos', 'Iniciando etapa de análise…'])

    expect(
      formatCliLogLines('opencode', 'stderr', ['  Aviso de rate limit  ']),
    ).toEqual(['Aviso de rate limit'])

    expect(
      formatCliLogLines('agy', 'stdout', [
        JSON.stringify({ event: 'init', session_id: 's1' }),
        JSON.stringify({ event: 'result' }),
        '{"event":"init","truncated":true…',
      ]),
    ).toEqual([
      'Sessão de análise iniciada…',
      'Execução concluída.',
      'Processando saída estruturada…',
    ])
  })

  it('extrai deltas e eventos em tempo real de agy, codex e claude via parseCliLogChunks', () => {
    expect(
      parseCliLogChunks('agy', 'stdout', [
        JSON.stringify({
          event: 'step_update',
          step_update: {
            step_type: 'user_input',
            state: 'DONE',
          },
        }),
        JSON.stringify({
          event: 'step_update',
          step_update: {
            step_type: 'thinking',
            state: 'ACTIVE',
            thought_delta: 'Verificando batidas...',
          },
        }),
        JSON.stringify({
          event: 'step_update',
          step_update: {
            step_type: 'agent_response',
            state: 'DONE',
            text_delta:
              '{"kind":"time_suggestions","markdown":"Dia fechado.","suggestions":[]}',
          },
        }),
        JSON.stringify({
          event: 'step_update',
          step_update: {
            step_type: 'finish',
            state: 'DONE',
          },
        }),
      ]),
    ).toEqual([
      {
        text: 'Contexto enviado — aguardando análise do modelo…',
        append: false,
        tone: 'status',
      },
      { text: 'Verificando batidas...', append: true, tone: 'thinking' },
      {
        text: 'Resposta estruturada recebida.',
        append: false,
        tone: 'status',
      },
      { text: 'Finalizando resposta…', append: false, tone: 'status' },
    ])

    expect(
      parseCliLogChunks('codex', 'stdout', [
        JSON.stringify({ type: 'thread.started' }),
        JSON.stringify({ type: 'turn.started' }),
        JSON.stringify({
          type: 'item.updated',
          item: { type: 'reasoning', text: 'Consolidando blocos da manhã' },
        }),
      ]),
    ).toEqual([
      { text: 'Sessão Codex iniciada…', append: false, tone: 'status' },
      { text: 'Analisando contexto…', append: false, tone: 'status' },
      {
        text: 'Consolidando blocos da manhã',
        append: false,
        tone: 'thinking',
      },
    ])

    expect(
      parseCliLogChunks('claude', 'stdout', [
        JSON.stringify({ type: 'system', subtype: 'init' }),
        JSON.stringify({
          type: 'stream_event',
          event: {
            type: 'content_block_delta',
            delta: { type: 'thinking_delta', thinking: 'Checando tarefas' },
          },
        }),
        JSON.stringify({
          type: 'stream_event',
          event: {
            type: 'content_block_delta',
            delta: { type: 'text_delta', text: 'Resumo pronto' },
          },
        }),
      ]),
    ).toEqual([
      { text: 'Sessão Claude iniciada…', append: false, tone: 'status' },
      { text: 'Checando tarefas', append: true, tone: 'thinking' },
      { text: 'Resumo pronto', append: true, tone: 'output' },
    ])
  })

  it('annotates outside-punch blocks and recurring closed task metadata in buildAutoAgentPrompt', () => {
    const prompt = buildAutoAgentPrompt({
      date: '2026-12-28',
      instructions: 'Feche o dia {{date}}',
      dayContext: {
        covered: 0,
        blocks: [
          {
            id: 'b1',
            title: 'Discord — Amigos',
            source: 'Window Watcher',
            start: new Date('2026-12-28T00:10:00').toISOString(),
            end: new Date('2026-12-28T00:25:00').toISOString(),
            seconds: 900,
          },
          {
            id: 'b2',
            title: 'chrome — #76594 Orçamentos',
            source: 'Window Watcher',
            start: new Date('2026-12-28T09:00:00').toISOString(),
            end: new Date('2026-12-28T10:00:00').toISOString(),
            seconds: 3600,
          },
        ],
        events: [
          {
            title: 'Push em #76594',
            source: 'GitLab',
            at: new Date('2026-12-28T09:30:00').toISOString(),
            key: '#76594',
          },
        ],
        tasks: new Map([
          [
            't1',
            {
              id: 'conn-1::76594',
              sourceId: '76594',
              connectionInstanceId: 'conn-1',
              dataSourceId: 'redmine',
              _deleted: false,
              syncStatus: 'synced',
              lastPulledAt: null,
              lastPushedAt: null,
              lastReconciledAt: null,
              title: 'Pré-aprovação de Orçamentos',
              status: { id: '2', name: 'Em andamento' },
              createdAt: '2026-12-01T00:00:00.000Z',
              updatedAt: '2026-12-28T09:30:00.000Z',
              timeEntryIds: [],
            },
          ],
          [
            't2',
            {
              id: 'conn-1::81147',
              sourceId: '81147',
              connectionInstanceId: 'conn-1',
              dataSourceId: 'redmine',
              _deleted: false,
              syncStatus: 'synced',
              lastPulledAt: null,
              lastPushedAt: null,
              lastReconciledAt: null,
              title: 'APOIO ENTRE MEMBROS DO TIME',
              status: { id: '3', name: 'Concluída' },
              doneRatio: 100,
              createdAt: '2026-12-07T00:00:00.000Z',
              updatedAt: '2026-12-21T00:00:00.000Z',
              timeEntryIds: [],
            },
          ],
        ]),
      },
      loggedEntries: [],
      activitiesByConnection: {},
      punchContext: {
        targetDay: {
          date: '2026-12-28',
          dayStatus: 'normal',
          marksCount: 4,
          marks: [
            { time: '08:00', kind: 'clock_in', source: 'provider' },
            { time: '12:00', kind: 'break_start', source: 'provider' },
            { time: '13:30', kind: 'break_end', source: 'provider' },
            { time: '18:00', kind: 'clock_out', source: 'provider' },
          ],
          workedSeconds: 30600,
        },
        recentHabitDays: [],
        status: 'ok',
        incoherenceReason: null,
      },
      recentEntries: [
        {
          id: 'hist-1',
          taskId: '81147',
          connectionInstanceId: 'conn-1',
          startDate: '2026-12-24T12:00:00.000Z',
          endDate: '2026-12-24T12:30:00.000Z',
          timeSpentSeconds: 1800,
          pauseSeconds: 0,
          status: 'finished',
          comments: 'Apoio',
          createdAt: '2026-12-24T12:30:00.000Z',
        },
      ],
      tasksById: {
        'conn-1::82010': {
          id: 'conn-1::82010',
          sourceId: '82010',
          connectionInstanceId: 'conn-1',
          dataSourceId: 'redmine',
          _deleted: false,
          syncStatus: 'synced',
          lastPulledAt: null,
          lastPushedAt: null,
          lastReconciledAt: null,
          title: 'APOIO ENTRE MEMBROS DO TIME',
          status: { id: '2', name: 'Em andamento' },
          createdAt: '2026-12-27T00:00:00.000Z',
          updatedAt: '2026-12-27T00:00:00.000Z',
          timeEntryIds: [],
        },
      },
      qualityGatePolicy: {
        blueprintId: 'custom',
        blueprintName: 'Contrato Teste',
        maxEntryMinutes: null,
        minEntryMinutes: 5,
        maxDailyHours: 12,
        roundingIncrementMinutes: null,
        roundingPolicy: null,
        requireComment: true,
        minCommentLength: null,
        forbiddenVagueTerms: [],
        privacyGuards: {
          blockFilePaths: true,
          blockUrls: true,
          blockCommitHashes: true,
          blockSqlPatterns: true,
          customBlockedTerms: [],
        },
        blockedTaskStatuses: ['Concluída'],
        requireTaskReference: null,
      },
    })

    const lastLine = prompt.split('\n\n').pop() ?? ''
    const payload = JSON.parse(lastLine)
    expect(payload.observedSummary).toMatchObject({
      outsidePunchBlocksCount: 1,
      outsidePunchMinutes: 15,
    })
    expect(payload.blocks[0].withinPunchWindow).toBe(false)
    expect(payload.blocks[1].withinPunchWindow).toBe(true)
    expect(payload.tasks[0]).toMatchObject({
      reference: '76594',
      hasExplicitEventToday: true,
      observedMinutesInBlocks: 60,
    })
    expect(payload.tasks[1]).toMatchObject({
      reference: '81147',
      isRecurringInHistory: true,
      recentEntriesCount: 1,
      blockedByQualityGate: true,
      doneRatio: 100,
      possibleSuccessorRefs: ['82010'],
    })
  })

  it('constrói dayBalance com rebuildFromScratch e existingEntries vazio no modo Reconstruir dia mesmo quando o dia já fechou a meta', () => {
    const prompt = buildAutoAgentPrompt({
      date: '2026-12-28',
      instructions: 'Reconstrua do zero {{date}}',
      dayContext: {
        covered: 0,
        blocks: [
          {
            id: 'b1',
            title: 'chrome — #76594 Orçamentos',
            source: 'Window Watcher',
            start: new Date('2026-12-28T09:00:00').toISOString(),
            end: new Date('2026-12-28T12:00:00').toISOString(),
            seconds: 10800,
          },
        ],
        events: [],
        tasks: new Map(),
      },
      loggedEntries: [
        {
          id: 'entry-1',
          taskId: '76594',
          connectionInstanceId: 'conn-1',
          startDate: '2026-12-28T12:00:00.000Z',
          endDate: '2026-12-28T20:30:00.000Z',
          timeSpentSeconds: 30600,
          pauseSeconds: 0,
          status: 'synced',
          createdAt: '2026-12-28T20:30:00.000Z',
        },
      ],
      activitiesByConnection: {},
      punchContext: {
        targetDay: {
          date: '2026-12-28',
          dayStatus: 'normal',
          marksCount: 4,
          marks: [
            { time: '08:00', kind: 'clock_in', source: 'provider' },
            { time: '12:00', kind: 'break_start', source: 'provider' },
            { time: '13:30', kind: 'break_end', source: 'provider' },
            { time: '18:00', kind: 'clock_out', source: 'provider' },
          ],
          workedSeconds: 30600,
        },
        recentHabitDays: [],
        status: 'ok',
        incoherenceReason: null,
      },
      rebuildMode: true,
    })

    expect(prompt).toContain('CONTRATO DE RECONSTRUÇÃO DO ZERO')
    expect(prompt).not.toContain('CONTRATO DE SALDO DO DIA')

    const lastLine = prompt.split('\n\n').pop()
    const payload = JSON.parse(lastLine ?? '{}')
    expect(payload.existingEntries).toEqual([])
    expect(payload.dayBalance).toMatchObject({
      confirmedEntriesCount: 1,
      confirmedTotalSeconds: 30600,
      punchGoalSeconds: 30600,
      remainingToPunchGoalSeconds: 30600,
      alreadyMeetsPunchGoal: false,
      rebuildFromScratch: true,
    })
  })

  it('envia isToday, currentLocalTime, orientação contra botões placebo e nomenclatura de entrada de tempo no prompt', () => {
    const promptToday = buildAutoAgentPrompt({
      date: '2026-12-29',
      instructions: 'Fechar entradas de tempo para {{date}}',
      dayContext: null,
      loggedEntries: [],
      activitiesByConnection: {},
      now: new Date('2026-12-29T14:00:00'),
    })

    expect(promptToday).toContain('DIA EM ANDAMENTO')
    expect(promptToday).toContain('"currentLocalTime": "14:00"')
    expect(promptToday).toContain('NUNCA gere botões vagos ou placebo')
    expect(promptToday).toContain('NOMENCLATURA DO PRODUTO')
    expect(promptToday).toContain('NOMES COMPLETOS exatamente como aparecem')
    expect(promptToday).toContain('são capturas factuais exatas')
    expect(promptToday).toContain('"matchReason": "daily_habit"')
    expect(promptToday).toContain('no máximo 3 perguntas na 1ª rodada')
    expect(promptToday).toContain(
      'indique semanticamente início ou retomada de trabalho',
    )

    const promptWithAnswers = buildAutoAgentPrompt({
      date: '2026-12-29',
      instructions: 'Fechar entradas de tempo para {{date}}',
      dayContext: null,
      loggedEntries: [],
      activitiesByConnection: {},
      userAnswers: [
        {
          questionId: 'q1',
          question: 'Como considerar as batidas?',
          answer: 'Entrada 08:02 até 14:26',
        },
      ],
      now: new Date('2026-12-29T14:00:00'),
    })
    expect(promptWithAnswers).toContain('REGRA ANTI-LOOP OBRIGATÓRIA')
    expect(promptWithAnswers).toContain('DEVOLVA "questions": []')

    const lastSegmentToday = promptToday.split('\n\n').pop()
    const parsedToday = JSON.parse(lastSegmentToday ? lastSegmentToday : '{}')
    expect(parsedToday.isToday).toBe(true)
    expect(parsedToday.currentLocalTime).toBe('14:00')

    const promptPast = buildAutoAgentPrompt({
      date: '2026-12-28',
      instructions: 'Fechar entradas de tempo para {{date}}',
      dayContext: null,
      loggedEntries: [],
      activitiesByConnection: {},
      now: new Date('2026-12-29T14:00:00'),
    })

    expect(promptPast).not.toContain('DIA EM ANDAMENTO')
    const lastSegmentPast = promptPast.split('\n\n').pop()
    const parsedPast = JSON.parse(lastSegmentPast ? lastSegmentPast : '{}')
    expect(parsedPast.isToday).toBe(false)
    expect(parsedPast.currentLocalTime).toBeNull()
  })
})
