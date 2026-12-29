import type {
  LocalCommandRequest,
  LocalCommandResult,
} from '@rastrokit/application'
import { z } from 'zod'

export type DayCloseAgentKind =
  'codex' | 'claude' | 'agy' | 'opencode' | 'custom'

interface DayCloseCommandLine {
  kind: DayCloseAgentKind
  executable: string
  args: string[]
}

export function parseDayCloseCommandLine(
  command: string,
): DayCloseCommandLine | null {
  const words: string[] = []
  let word = ''
  let hasWord = false
  let quote: '"' | "'" | null = null

  for (let index = 0; index < command.length; index += 1) {
    const character = command.charAt(index)
    if (quote !== null) {
      if (character === quote) {
        quote = null
        continue
      }
      if (
        quote === '"' &&
        character === '\\' &&
        command.charAt(index + 1) === '"'
      ) {
        word += '"'
        index += 1
        continue
      }
      word += character
      continue
    }

    if (character === '"' || character === "'") {
      quote = character
      hasWord = true
      continue
    }
    if (/\s/.test(character)) {
      if (!hasWord) continue
      words.push(word)
      word = ''
      hasWord = false
      continue
    }
    word += character
    hasWord = true
  }

  if (quote !== null) return null
  if (hasWord) words.push(word)
  const [executable, ...args] = words
  if (!executable?.trim()) return null

  const filename = executable.split(/[\\/]/).pop()
  if (!filename) return null
  const name = filename.toLowerCase().replace(/\.(exe|cmd|bat)$/i, '')
  if (
    name === 'codex' ||
    name === 'claude' ||
    name === 'agy' ||
    name === 'opencode'
  ) {
    return { kind: name, executable, args }
  }
  // A bare shell treats the context on stdin as code rather than input for a tool.
  if (
    args.length === 0 &&
    /^(sh|bash|zsh|fish|dash|ksh|cmd|powershell|pwsh)$/.test(name)
  )
    return null
  return { kind: 'custom', executable, args }
}

const proposalSchema = z
  .object({
    blockId: z.string().min(1),
    taskKey: z.string().min(1),
    activityId: z.string().trim().min(1).nullable().optional(),
    description: z.string().trim().min(1),
    reason: z.string().trim().min(1),
  })
  .strict()

const rawProposalSchema = z.object({
  blockId: z.string().trim().nullable().optional(),
  blockIds: z.array(z.string().trim().min(1)).nullable().optional(),
  taskKey: z.string().trim().nullable().optional(),
  activityId: z.union([z.string(), z.number()]).nullable().optional(),
  description: z.string().trim().nullable().optional(),
  reason: z.string().trim().nullable().optional(),
  rationale: z.string().trim().nullable().optional(),
  taskTitle: z.string().trim().nullable().optional(),
  operation: z.enum(['create', 'extend', 'keep']).nullable().optional(),
  targetEntryId: z.string().trim().min(1).nullable().optional(),
  localStart: z.string().trim().nullable().optional(),
  localEnd: z.string().trim().nullable().optional(),
})

const resultSchema = z.object({ suggestions: z.array(proposalSchema) }).strict()

export type DayCloseOperation = 'create' | 'extend' | 'keep'

export interface DayCloseProposal {
  readonly blockId: string
  readonly blockIds?: readonly string[]
  readonly taskKey: string | null
  readonly activityId?: string | null
  readonly description: string
  readonly reason: string
  readonly operation?: DayCloseOperation
  readonly targetEntryId?: string | null
  readonly localStart?: string | null
  readonly localEnd?: string | null
}

const codexMessageSchema = z.object({
  type: z.literal('item.completed'),
  item: z.object({ type: z.literal('agent_message'), text: z.string() }),
})
const claudeResultSchema = z.object({
  type: z.literal('result'),
  is_error: z.literal(false),
  structured_output: resultSchema,
})
const agyResultSchema = z.object({
  event: z.literal('result'),
  result: z.object({
    status: z.literal('SUCCESS'),
    structured_output: resultSchema,
  }),
})
const opencodeTextSchema = z.object({
  type: z.literal('text'),
  part: z.object({
    type: z.literal('text'),
    text: z.string(),
  }),
})

const schema = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  required: ['suggestions'],
  properties: {
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'blockId',
          'blockIds',
          'taskKey',
          'activityId',
          'description',
          'reason',
        ],
        properties: {
          blockId: { type: 'string' },
          blockIds: { type: ['array', 'null'], items: { type: 'string' } },
          taskKey: { type: ['string', 'null'] },
          activityId: { type: ['string', 'null'] },
          description: { type: 'string' },
          reason: { type: 'string' },
        },
      },
    },
  },
})

export function buildDayCloseCommand(
  command: DayCloseCommandLine,
  runId: string,
  prompt: string,
): LocalCommandRequest {
  const { kind, executable, args } = command
  switch (kind) {
    case 'codex': {
      const name = 'suggestions.schema.json'
      return {
        runId,
        executable,
        stdin: prompt,
        files: [{ name, content: schema }],
        args: [
          '-a',
          'never',
          'exec',
          ...args,
          '--sandbox',
          'read-only',
          '--ignore-user-config',
          '--skip-git-repo-check',
          '--ephemeral',
          '--json',
          '--output-schema',
          name,
          '-',
        ],
      }
    }
    case 'claude':
      return {
        runId,
        executable,
        stdin: prompt,
        args: [
          ...args,
          '-p',
          '--output-format',
          'stream-json',
          '--verbose',
          '--json-schema',
          schema,
          '--tools',
          '',
          '--strict-mcp-config',
          '--no-session-persistence',
        ],
      }
    case 'agy':
      return {
        runId,
        executable,
        stdin: `${JSON.stringify({ event: 'user', message: { content: prompt } })}\n`,
        args: [
          ...args,
          '--input-format',
          'stream-json',
          '--output-format',
          'stream-json',
          '--mode',
          'plan',
          '--sandbox',
          '--disable-slash-commands',
          '--json-schema',
          schema,
        ],
      }
    case 'opencode':
      return {
        runId,
        executable,
        stdin: prompt,
        args: ['run', '--format', 'json', ...args],
      }
    case 'custom':
      return { runId, executable, stdin: prompt, args }
  }
}

function parseJson(text: string): object | string | number | boolean | null {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function stripJsonFence(text: string): string {
  const trimmed = text.trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
  if (fenced && fenced[1]) return fenced[1].trim()

  const embeddedFence = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(trimmed)
  if (embeddedFence && embeddedFence[1]) return embeddedFence[1].trim()

  const firstBrace = trimmed.indexOf('{')
  const lastBrace = trimmed.lastIndexOf('}')
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1)
  }

  return trimmed
}

const diagnosticText = z.string().trim().min(1)
const diagnosticMessage = z
  .object({ message: diagnosticText })
  .optional()
  .catch(undefined)
const diagnosticError = z
  .union([
    diagnosticText,
    z.object({
      message: diagnosticText.optional().catch(undefined),
      data: diagnosticMessage.optional(),
    }),
  ])
  .optional()
  .catch(undefined)
const cliDiagnosticSchema = z.object({
  type: z.string().optional().catch(undefined),
  event: z.string().optional().catch(undefined),
  is_error: z.boolean().optional().catch(undefined),
  error: diagnosticError,
  errors: z.array(diagnosticError).optional().catch(undefined),
  message: diagnosticText.optional().catch(undefined),
  result: z
    .union([
      diagnosticText,
      z.object({
        status: z.string().optional().catch(undefined),
        error: diagnosticError,
        message: diagnosticText.optional().catch(undefined),
      }),
    ])
    .optional()
    .catch(undefined),
})

function readDiagnosticText(
  error: z.infer<typeof diagnosticError>,
): string | undefined {
  if (typeof error === 'string') return error
  if (!error) return undefined
  if (error.message !== undefined) return error.message
  if (error.data !== undefined) return error.data.message
  return undefined
}

export function readAgentCommandFailure(
  kind: DayCloseAgentKind,
  { exitCode, stdout, stderr }: LocalCommandResult,
) {
  const output = [stderr.trim(), stdout.trim()].filter(Boolean)
  let didFail = exitCode !== 0
  let terminalMessage: string | undefined
  let errorMessage: string | undefined

  for (const line of output.join('\n').split(/\r?\n/)) {
    const parsed = cliDiagnosticSchema.safeParse(parseJson(line))
    if (!parsed.success) continue

    const event = parsed.data
    const nestedResult = event.result
    // These fields identify terminal messages in each CLI stream. The error text is opaque.
    const failed =
      event.is_error === true ||
      (kind === 'codex' && event.type === 'turn.failed') ||
      (kind === 'opencode' && event.type === 'error') ||
      (kind === 'agy' &&
        event.event === 'result' &&
        typeof nestedResult === 'object' &&
        nestedResult.status === 'ERROR')

    let diagnostic = readDiagnosticText(event.error)
    if (diagnostic === undefined && event.errors) {
      const joined = event.errors
        .map(readDiagnosticText)
        .filter(
          (entry): entry is string =>
            typeof entry === 'string' && entry.length > 0,
        )
        .join('\n')
      if (joined.length > 0) {
        diagnostic = joined
      }
    }

    if (diagnostic) errorMessage = diagnostic
    if (!failed) continue

    didFail = true
    let resultMessage: string | undefined
    if (typeof nestedResult === 'string') {
      resultMessage = nestedResult
    }

    if (typeof nestedResult === 'object' && nestedResult !== null) {
      const nestedErrText = readDiagnosticText(nestedResult.error)
      if (nestedErrText !== undefined) {
        resultMessage = nestedErrText
      }

      if (nestedErrText === undefined) {
        resultMessage = nestedResult.message
      }
    }

    let reported = diagnostic
    if (!reported) reported = resultMessage
    if (!reported) reported = event.message
    if (reported) terminalMessage = reported
  }

  if (!didFail) return undefined

  const details = output.join('\n\n')
  const [firstOutput] = output
  let message = terminalMessage
  if (!message) message = errorMessage
  if (!message) message = firstOutput

  return { message, details, exitCode }
}

export interface AgentQuestionOption {
  readonly id: string
  readonly label: string
  readonly value: string
}

export interface AgentClarificationQuestion {
  readonly id: string
  readonly prompt: string
  readonly reason?: string
  readonly options: readonly AgentQuestionOption[]
  readonly allowCustomAnswer: boolean
}

const rawQuestionOptionSchema = z.object({
  id: z.string().trim().nullable().optional(),
  label: z.string().trim().min(1),
  value: z.string().trim().nullable().optional(),
})

const rawQuestionSchema = z.object({
  id: z.string().trim().nullable().optional(),
  prompt: z.string().trim().min(1),
  reason: z.string().trim().nullable().optional(),
  options: z.array(rawQuestionOptionSchema).nullable().optional(),
  allowCustomAnswer: z.boolean().nullable().optional(),
})

const rawAutoResponseSchema = z.object({
  kind: z.enum(['time_suggestions', 'markdown']),
  markdown: z.string().nullable().optional(),
  suggestions: z.array(rawProposalSchema).nullable().optional(),
  questions: z.array(rawQuestionSchema).nullable().optional(),
})

function normalizeOptionalHHmm(
  value: string | null | undefined,
): string | null {
  if (value === undefined || value === null) return null

  const trimmed = value.trim()
  const match = /^(\d{2}:\d{2})(?::\d{2})?$/.exec(trimmed)
  if (!match || !match[1]) return null

  return match[1]
}

function normalizeRawProposal(
  raw: z.infer<typeof rawProposalSchema>,
): DayCloseProposal | null {
  const collectedIds: string[] = []
  const seenIds = new Set<string>()

  if (raw.blockIds) {
    for (const id of raw.blockIds) {
      if (!seenIds.has(id)) {
        seenIds.add(id)
        collectedIds.push(id)
      }
    }
  }

  if (raw.blockId && !seenIds.has(raw.blockId)) {
    seenIds.add(raw.blockId)
    collectedIds.push(raw.blockId)
  }

  let resolvedOperation: DayCloseOperation | undefined
  if (raw.operation !== undefined && raw.operation !== null) {
    resolvedOperation = raw.operation
  }

  let resolvedTargetEntryId: string | null = null
  if (raw.targetEntryId !== undefined && raw.targetEntryId !== null) {
    const trimmedTarget = raw.targetEntryId.trim()
    if (trimmedTarget.length > 0) {
      resolvedTargetEntryId = trimmedTarget
    }
  }

  const normalizedStart = normalizeOptionalHHmm(raw.localStart)
  const normalizedEnd = normalizeOptionalHHmm(raw.localEnd)

  let [primaryBlockId] = collectedIds

  if (!primaryBlockId && resolvedTargetEntryId !== null) {
    primaryBlockId = `entry:${resolvedTargetEntryId}`
  }

  if (!primaryBlockId && normalizedStart !== null && normalizedEnd !== null) {
    primaryBlockId = `window:${normalizedStart}-${normalizedEnd}`
  }

  if (!primaryBlockId) return null

  let resolvedActivityId: string | null = null
  if (typeof raw.activityId === 'number' && Number.isFinite(raw.activityId)) {
    resolvedActivityId = String(raw.activityId)
  }

  if (typeof raw.activityId === 'string') {
    const trimmedActivity = raw.activityId.trim()
    if (trimmedActivity.length > 0) {
      resolvedActivityId = trimmedActivity
    }
  }

  let resolvedReason = 'Associação sugerida pela IA.'
  if (raw.reason && raw.reason.length > 0) {
    resolvedReason = raw.reason
  }

  if (
    (!raw.reason || raw.reason.length === 0) &&
    raw.rationale &&
    raw.rationale.length > 0
  ) {
    resolvedReason = raw.rationale
  }

  let resolvedDescription = resolvedReason
  if (raw.description && raw.description.length > 0) {
    resolvedDescription = raw.description
  }

  if (
    (!raw.description || raw.description.length === 0) &&
    raw.taskTitle &&
    raw.taskTitle.length > 0
  ) {
    resolvedDescription = raw.taskTitle
  }

  let normalizedTaskKey: string | null = null

  if (
    raw.taskKey !== undefined &&
    raw.taskKey !== null &&
    raw.taskKey.length > 0
  ) {
    normalizedTaskKey = raw.taskKey
  }

  return {
    blockId: primaryBlockId,
    ...(collectedIds.length > 1 && { blockIds: collectedIds }),
    taskKey: normalizedTaskKey,
    activityId: resolvedActivityId,
    description: resolvedDescription,
    reason: resolvedReason,
    ...(resolvedOperation !== undefined && { operation: resolvedOperation }),
    ...(resolvedTargetEntryId !== null && {
      targetEntryId: resolvedTargetEntryId,
    }),
    ...(normalizedStart !== null && { localStart: normalizedStart }),
    ...(normalizedEnd !== null && { localEnd: normalizedEnd }),
  }
}

export type AgentAutoResponse =
  | {
      readonly kind: 'time_suggestions'
      readonly markdown: string
      readonly suggestions: readonly DayCloseProposal[]
      readonly questions?: readonly AgentClarificationQuestion[]
    }
  | {
      readonly kind: 'markdown'
      readonly markdown: string
      readonly questions?: readonly AgentClarificationQuestion[]
    }

const autoResponseJsonSchema = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'markdown', 'suggestions', 'questions'],
  properties: {
    kind: { type: 'string', enum: ['time_suggestions', 'markdown'] },
    markdown: { type: 'string' },
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'blockId',
          'blockIds',
          'taskKey',
          'activityId',
          'description',
          'reason',
          'operation',
          'targetEntryId',
          'localStart',
          'localEnd',
        ],
        properties: {
          blockId: { type: 'string' },
          blockIds: { type: ['array', 'null'], items: { type: 'string' } },
          taskKey: { type: ['string', 'null'] },
          activityId: { type: ['string', 'null'] },
          description: { type: 'string' },
          reason: { type: 'string' },
          operation: {
            type: ['string', 'null'],
            enum: ['create', 'extend', 'keep', null],
          },
          targetEntryId: { type: ['string', 'null'] },
          localStart: { type: ['string', 'null'] },
          localEnd: { type: ['string', 'null'] },
        },
      },
    },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'prompt', 'reason', 'options', 'allowCustomAnswer'],
        properties: {
          id: { type: 'string' },
          prompt: { type: 'string' },
          reason: { type: ['string', 'null'] },
          allowCustomAnswer: { type: 'boolean' },
          options: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['id', 'label', 'value'],
              properties: {
                id: { type: 'string' },
                label: { type: 'string' },
                value: { type: 'string' },
              },
            },
          },
        },
      },
    },
  },
})

const claudeAutoResultSchema = z.object({
  type: z.literal('result'),
  is_error: z.literal(false).optional(),
  structured_output: rawAutoResponseSchema.optional(),
  result: z.string().optional(),
})

const agyAutoResultSchema = z.object({
  event: z.literal('result'),
  result: z.object({
    status: z.literal('SUCCESS'),
    structured_output: rawAutoResponseSchema,
  }),
})

export function buildAutoAgentCommand(
  command: DayCloseCommandLine,
  runId: string,
  prompt: string,
): LocalCommandRequest {
  const { kind, executable, args } = command

  switch (kind) {
    case 'codex': {
      const name = 'agent-response.schema.json'
      return {
        runId,
        executable,
        stdin: prompt,
        files: [{ name, content: autoResponseJsonSchema }],
        args: [
          '-a',
          'never',
          'exec',
          ...args,
          '--sandbox',
          'read-only',
          '--ignore-user-config',
          '--skip-git-repo-check',
          '--ephemeral',
          '--json',
          '--output-schema',
          name,
          '-',
        ],
      }
    }

    case 'claude':
      return {
        runId,
        executable,
        stdin: prompt,
        args: [
          ...args,
          '-p',
          '--output-format',
          'stream-json',
          '--verbose',
          '--include-partial-messages',
          '--json-schema',
          autoResponseJsonSchema,
          '--tools',
          '',
          '--strict-mcp-config',
          '--no-session-persistence',
        ],
      }

    case 'agy':
      return {
        runId,
        executable,
        stdin: `${JSON.stringify({ event: 'user', message: { content: prompt } })}\n`,
        args: [
          ...args,
          '--input-format',
          'stream-json',
          '--output-format',
          'stream-json',
          '--sandbox',
          '--disable-slash-commands',
          '--json-schema',
          autoResponseJsonSchema,
        ],
      }

    case 'opencode':
      return {
        runId,
        executable,
        stdin: prompt,
        args: ['run', '--format', 'json', ...args],
      }

    case 'custom':
      return { runId, executable, stdin: prompt, args }
  }
}

function normalizeQuestions(
  rawQuestions: readonly z.infer<typeof rawQuestionSchema>[] | null | undefined,
): readonly AgentClarificationQuestion[] {
  if (!rawQuestions || rawQuestions.length === 0) return []

  const normalized: AgentClarificationQuestion[] = []

  for (let index = 0; index < rawQuestions.length; index += 1) {
    const raw = rawQuestions[index]
    const options: AgentQuestionOption[] = []

    if (raw.options) {
      for (let optIdx = 0; optIdx < raw.options.length; optIdx += 1) {
        const opt = raw.options[optIdx]
        let optionId = `opt-${optIdx + 1}`

        if (opt.id && opt.id.length > 0) {
          optionId = opt.id
        }

        let optionValue = opt.label

        if (opt.value && opt.value.length > 0) {
          optionValue = opt.value
        }

        options.push({
          id: optionId,
          label: opt.label,
          value: optionValue,
        })
      }
    }

    let questionId = `q-${index + 1}`

    if (raw.id && raw.id.length > 0) {
      questionId = raw.id
    }

    normalized.push({
      id: questionId,
      prompt: raw.prompt,
      ...(raw.reason !== undefined &&
      raw.reason !== null &&
      raw.reason.trim().length > 0
        ? { reason: raw.reason.trim() }
        : {}),
      options,
      allowCustomAnswer: raw.allowCustomAnswer !== false,
    })
  }

  return normalized
}

function parseRawAutoResponseValue(
  rawValue: object | string | number | boolean | null,
): AgentAutoResponse | null {
  const result = rawAutoResponseSchema.safeParse(rawValue)
  if (!result.success) return null

  let markdown = ''
  if (result.data.markdown !== undefined && result.data.markdown !== null) {
    markdown = result.data.markdown
  }

  const questions = normalizeQuestions(result.data.questions)

  if (result.data.kind === 'markdown') {
    if (questions.length > 0) {
      return {
        kind: 'markdown',
        markdown,
        questions,
      }
    }

    return {
      kind: 'markdown',
      markdown,
    }
  }

  const normalized: DayCloseProposal[] = []
  if (result.data.suggestions) {
    for (const item of result.data.suggestions) {
      const clean = normalizeRawProposal(item)
      if (clean !== null) {
        normalized.push(clean)
      }
    }
  }

  if (questions.length > 0) {
    return {
      kind: 'time_suggestions',
      markdown,
      suggestions: normalized,
      questions,
    }
  }

  return {
    kind: 'time_suggestions',
    markdown,
    suggestions: normalized,
  }
}

export function parseAutoAgentResponse(
  kind: DayCloseAgentKind,
  stdout: string,
): AgentAutoResponse | null {
  if (kind === 'custom') {
    return parseRawAutoResponseValue(parseJson(stripJsonFence(stdout)))
  }

  if (kind === 'opencode') {
    const chunks: string[] = []
    for (const line of stdout.split(/\r?\n/)) {
      const event = opencodeTextSchema.safeParse(parseJson(line))
      if (event.success) chunks.push(event.data.part.text)
    }

    const combined = stripJsonFence(chunks.join(''))
    return parseRawAutoResponseValue(parseJson(combined))
  }

  for (const line of stdout.split(/\r?\n/).reverse()) {
    const data = parseJson(line)

    if (kind === 'codex') {
      const event = codexMessageSchema.safeParse(data)
      if (!event.success) continue
      return parseRawAutoResponseValue(
        parseJson(stripJsonFence(event.data.item.text)),
      )
    }

    if (kind === 'claude') {
      const event = claudeAutoResultSchema.safeParse(data)
      if (!event.success) continue

      if (event.data.structured_output !== undefined) {
        return parseRawAutoResponseValue(event.data.structured_output)
      }

      if (event.data.result) {
        return parseRawAutoResponseValue(
          parseJson(stripJsonFence(event.data.result)),
        )
      }

      continue
    }

    const event = agyAutoResultSchema.safeParse(data)
    if (event.success) {
      return parseRawAutoResponseValue(event.data.result.structured_output)
    }
  }

  return null
}

export function parseDayCloseSuggestions(
  kind: DayCloseAgentKind,
  stdout: string,
): DayCloseProposal[] | null {
  if (kind === 'custom') {
    const result = resultSchema.safeParse(parseJson(stripJsonFence(stdout)))
    if (!result.success) return null
    return result.data.suggestions
  }

  if (kind === 'opencode') {
    const chunks: string[] = []
    for (const line of stdout.split(/\r?\n/)) {
      const event = opencodeTextSchema.safeParse(parseJson(line))
      if (event.success) chunks.push(event.data.part.text)
    }

    const combined = stripJsonFence(chunks.join(''))
    const result = resultSchema.safeParse(parseJson(combined))
    if (!result.success) return null
    return result.data.suggestions
  }

  for (const line of stdout.split(/\r?\n/).reverse()) {
    const data = parseJson(line)
    if (kind === 'codex') {
      const event = codexMessageSchema.safeParse(data)
      if (!event.success) continue
      const result = resultSchema.safeParse(parseJson(event.data.item.text))
      if (!result.success) return null
      return result.data.suggestions
    }
    if (kind === 'claude') {
      const event = claudeResultSchema.safeParse(data)
      if (event.success) return event.data.structured_output.suggestions
      continue
    }

    const event = agyResultSchema.safeParse(data)
    if (event.success) return event.data.result.structured_output.suggestions
  }

  return null
}
