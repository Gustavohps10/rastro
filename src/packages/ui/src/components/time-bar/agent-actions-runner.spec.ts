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
})
