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

it('preserves structured clarification questions from Claude even when reason or option labels exceed 400 chars', () => {
  const longReason =
    '#81290 (atribuída a outra pessoa, Aguardando Revisão): só janelas abertas (10:33 a 10:55 e 11:10 a 11:27), sem ação sua. #81822 (de terceiro): abertura de cerca de 5 min (08:22 a 08:27). #76596 (sua, Em Teste): janela de cerca de 10 min sem número da tarefa (11:02 a 11:12). #81610 (Validada, sem atualização hoje): sessões de chat de cerca de 1h (12:17 a 12:22, 14:15 a 14:24, 17:41 a 18:11). As conversas com colegas no Discord também não têm tarefa associada.'

  const payload = {
    kind: 'time_suggestions',
    markdown:
      'O fechamento de 28/12 ainda não foi montado, porque duas respostas mudam o total do dia.',
    suggestions: [],
    questions: [
      {
        id: 'q1',
        prompt: 'Como considerar o ponto de hoje (28/12)?',
        reason: 'As quatro batidas estão completas.',
        options: [
          {
            id: 'q1o1',
            label: 'Fechar dentro da jornada batida',
            value: 'jornada_batida',
          },
        ],
        allowCustomAnswer: true,
      },
      {
        id: 'q2',
        prompt:
          'Tarefas com pouca evidência de atuação hoje: como devo tratar?',
        reason: longReason,
        options: [
          {
            id: '',
            label:
              'Descartar essas tarefas suspeitas porque foram apenas consultas rápidas sem commit, MR ou mudança de status ao longo do dia inteiro e também sem relação com apoio recorrente de equipe',
            value: '',
          },
          {
            id: 'q2o2',
            label: 'Agrupar tudo em Apoio (#81147)',
            value: 'agrupar_apoio',
          },
        ],
        allowCustomAnswer: true,
      },
    ],
  }

  const claudeStdout = [
    JSON.stringify({ type: 'system', subtype: 'init' }),
    JSON.stringify({
      type: 'result',
      is_error: false,
      result: JSON.stringify(payload),
      structured_output: payload,
    }),
  ].join('\n')

  const parsed = parseAutoAgentResponse('claude', claudeStdout)

  expect(parsed).toEqual({
    kind: 'time_suggestions',
    markdown:
      'O fechamento de 28/12 ainda não foi montado, porque duas respostas mudam o total do dia.',
    suggestions: [],
    questions: [
      {
        id: 'q1',
        prompt: 'Como considerar o ponto de hoje (28/12)?',
        reason: 'As quatro batidas estão completas.',
        options: [
          {
            id: 'q1o1',
            label: 'Fechar dentro da jornada batida',
            value: 'jornada_batida',
          },
        ],
        allowCustomAnswer: true,
      },
      {
        id: 'q2',
        prompt:
          'Tarefas com pouca evidência de atuação hoje: como devo tratar?',
        reason: longReason,
        options: [
          {
            id: 'opt-1',
            label:
              'Descartar essas tarefas suspeitas porque foram apenas consultas rápidas sem commit, MR ou mudança de status ao longo do dia inteiro e também sem relação com apoio recorrente de equipe',
            value:
              'Descartar essas tarefas suspeitas porque foram apenas consultas rápidas sem commit, MR ou mudança de status ao longo do dia inteiro e também sem relação com apoio recorrente de equipe',
          },
          {
            id: 'q2o2',
            label: 'Agrupar tudo em Apoio (#81147)',
            value: 'agrupar_apoio',
          },
        ],
        allowCustomAnswer: true,
      },
    ],
  })

  // Escala sem limite arbitrário de quantidade de perguntas, opções ou tamanho de texto
  const hugeReason = [...Array(25).keys()]
    .map((i) => `#8${1000 + i} tarefa sem atualização relevante no período.`)
    .join(' ')
  const manyOptions = [...Array(14).keys()].map((i) => ({
    id: `m-opt-${i + 1}`,
    label: `Opção estendida ${i + 1} `.repeat(15).trim(),
    value: `val_${i + 1}`,
  }))
  const manyQuestions = [...Array(10).keys()].map((i) => ({
    id: `mq-${i + 1}`,
    prompt: `Pergunta longa ${i + 1}: ${'detalhe '.repeat(80)}`.trim(),
    reason: hugeReason,
    options: manyOptions,
    allowCustomAnswer: null,
  }))

  const largeParsed = parseAutoAgentResponse(
    'claude',
    JSON.stringify({
      type: 'result',
      is_error: false,
      structured_output: {
        kind: 'time_suggestions',
        markdown: null,
        suggestions: [],
        questions: manyQuestions,
      },
    }),
  )

  expect(largeParsed?.questions).toHaveLength(10)
  expect(largeParsed?.questions?.[0]?.options).toHaveLength(14)
  expect(largeParsed?.questions?.[0]?.reason).toBe(hugeReason)
})

it('accepts taskKey null in structured time_suggestions for taskless pending suggestions', () => {
  const stdout = JSON.stringify({
    type: 'result',
    is_error: false,
    structured_output: {
      kind: 'time_suggestions',
      markdown:
        'Apoio registrado sem tarefa vinculada para preenchimento posterior.',
      suggestions: [
        {
          blockId: 'b10',
          blockIds: ['b10', 'b11'],
          taskKey: null,
          activityId: null,
          description:
            'Alinhamentos e apoio no Discord sem tarefa aberta ainda',
          reason:
            'Tarefa habitual de apoio encerrada; usuário escolheu deixar pendente.',
          operation: 'create',
          targetEntryId: null,
          localStart: '09:00',
          localEnd: '09:45',
        },
      ],
      questions: [],
    },
  })

  expect(parseAutoAgentResponse('claude', stdout)).toEqual({
    kind: 'time_suggestions',
    markdown:
      'Apoio registrado sem tarefa vinculada para preenchimento posterior.',
    suggestions: [
      {
        blockId: 'b10',
        blockIds: ['b10', 'b11'],
        taskKey: null,
        activityId: null,
        description: 'Alinhamentos e apoio no Discord sem tarefa aberta ainda',
        reason:
          'Tarefa habitual de apoio encerrada; usuário escolheu deixar pendente.',
        operation: 'create',
        localStart: '09:00',
        localEnd: '09:45',
      },
    ],
  })
})
