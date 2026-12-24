import { expect, it } from 'vitest'

import {
  buildDayCloseCommand,
  parseAutoAgentResponse,
  parseDayCloseCommandLine,
  parseDayCloseSuggestions,
} from './day-close-command'

const proposal = {
  blockId: 'b1',
  taskKey: 't1',
  description: 'Revisão',
  reason: 'Referência na janela',
}
const result = { suggestions: [proposal] }

it('normalizes the output of each preset and of a custom command inside the feature', () => {
  const codex = JSON.stringify({
    type: 'item.completed',
    item: { type: 'agent_message', text: JSON.stringify(result) },
  })
  const claude = JSON.stringify({
    type: 'result',
    is_error: false,
    structured_output: result,
  })
  const agy = JSON.stringify({
    event: 'result',
    result: { status: 'SUCCESS', structured_output: result },
  })
  expect(parseDayCloseSuggestions('codex', `diagnostic\n${codex}`)).toEqual([
    proposal,
  ])
  expect(parseDayCloseSuggestions('claude', claude)).toEqual([proposal])
  expect(parseDayCloseSuggestions('agy', agy)).toEqual([proposal])
  expect(parseDayCloseSuggestions('custom', JSON.stringify(result))).toEqual([
    proposal,
  ])
  expect(
    parseDayCloseSuggestions(
      'custom',
      JSON.stringify({ suggestions: [{ ...proposal, seconds: 99 }] }),
    ),
  ).toBeNull()
})

it('uses PATH names and supplies custom arguments and prompt separately', () => {
  const claude = parseDayCloseCommandLine(
    String.raw`"C:\Program Files\Claude\claude.exe" --model "model with spaces"`,
  )
  const agy = parseDayCloseCommandLine('agy')
  const custom = parseDayCloseCommandLine(
    `my-agent --option 'argument with spaces' ""`,
  )
  expect(claude).toEqual({
    kind: 'claude',
    executable: String.raw`C:\Program Files\Claude\claude.exe`,
    args: ['--model', 'model with spaces'],
  })
  if (!claude || !agy || !custom)
    throw new Error('Expected parseable fixture commands')
  expect(buildDayCloseCommand(claude, 'id', 'prompt').args).toEqual(
    expect.arrayContaining(['--model', 'model with spaces', '--json-schema']),
  )
  expect(buildDayCloseCommand(agy, 'id', 'prompt')).toMatchObject({
    executable: 'agy',
    stdin: '{"event":"user","message":{"content":"prompt"}}\n',
  })
  expect(buildDayCloseCommand(custom, 'id', 'prompt')).toEqual({
    runId: 'id',
    executable: 'my-agent',
    stdin: 'prompt',
    args: ['--option', 'argument with spaces', ''],
  })
  expect(parseDayCloseCommandLine('my-agent "unclosed')).toBeNull()
  expect(parseDayCloseCommandLine('powershell')).toBeNull()

  const structuredExtension = JSON.stringify({
    event: 'result',
    result: {
      status: 'SUCCESS',
      structured_output: {
        kind: 'time_suggestions',
        markdown: 'Sessão estendida.',
        suggestions: [
          {
            blockId: '',
            blockIds: null,
            taskKey: 't1',
            activityId: '9',
            description: 'Ajuste contínuo',
            reason: 'Continuação no mesmo módulo',
            operation: 'extend',
            targetEntryId: 'entry-99',
            localStart: '08:30',
            localEnd: '11:30',
          },
        ],
        questions: [],
      },
    },
  })

  expect(parseAutoAgentResponse('agy', structuredExtension)).toEqual({
    kind: 'time_suggestions',
    markdown: 'Sessão estendida.',
    suggestions: [
      {
        blockId: 'entry:entry-99',
        taskKey: 't1',
        activityId: '9',
        description: 'Ajuste contínuo',
        reason: 'Continuação no mesmo módulo',
        operation: 'extend',
        targetEntryId: 'entry-99',
        localStart: '08:30',
        localEnd: '11:30',
      },
    ],
  })
})
