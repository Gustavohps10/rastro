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
    blockId: z.string().min(1).max(100),
    taskKey: z.string().min(1).max(100),
    activityId: z.string().trim().min(1).max(100).nullable().optional(),
    description: z.string().trim().min(1).max(500),
    reason: z.string().trim().min(1).max(500),
  })
  .strict()

const resultSchema = z
  .object({ suggestions: z.array(proposalSchema).max(150) })
  .strict()
export type DayCloseProposal = z.infer<typeof proposalSchema>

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
        required: ['blockId', 'taskKey', 'activityId', 'description', 'reason'],
        properties: {
          blockId: { type: 'string' },
          taskKey: { type: 'string' },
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
  return error?.message ?? error?.data?.message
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
    const diagnostic =
      readDiagnosticText(event.error) ??
      event.errors?.map(readDiagnosticText).filter(Boolean).join('\n')
    if (diagnostic) errorMessage = diagnostic
    if (!failed) continue

    didFail = true
    const resultMessage =
      typeof nestedResult === 'string'
        ? nestedResult
        : (readDiagnosticText(nestedResult?.error) ?? nestedResult?.message)
    const reported = diagnostic || resultMessage || event.message
    if (reported) terminalMessage = reported
  }

  if (!didFail) return undefined
  const details = output.join('\n\n')
  const [firstOutput] = output
  const message = terminalMessage ?? errorMessage ?? firstOutput
  return { message, details, exitCode }
}

const autoResponseSchema = z
  .object({
    kind: z.enum(['time_suggestions', 'markdown']),
    markdown: z.string(),
    suggestions: z.array(proposalSchema).max(150),
  })
  .strict()

export type AgentAutoResponse =
  | {
      readonly kind: 'time_suggestions'
      readonly markdown: string
      readonly suggestions: readonly DayCloseProposal[]
    }
  | {
      readonly kind: 'markdown'
      readonly markdown: string
    }

const autoResponseJsonSchema = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'markdown', 'suggestions'],
  properties: {
    kind: { type: 'string', enum: ['time_suggestions', 'markdown'] },
    markdown: { type: 'string' },
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['blockId', 'taskKey', 'activityId', 'description', 'reason'],
        properties: {
          blockId: { type: 'string' },
          taskKey: { type: 'string' },
          activityId: { type: ['string', 'null'] },
          description: { type: 'string' },
          reason: { type: 'string' },
        },
      },
    },
  },
})

const claudeAutoResultSchema = z.object({
  type: z.literal('result'),
  is_error: z.literal(false),
  structured_output: autoResponseSchema,
})

const agyAutoResultSchema = z.object({
  event: z.literal('result'),
  result: z.object({
    status: z.literal('SUCCESS'),
    structured_output: autoResponseSchema,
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
          '--mode',
          'plan',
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

function toAutoResponse(
  parsed: z.infer<typeof autoResponseSchema>,
): AgentAutoResponse {
  if (parsed.kind === 'time_suggestions') {
    return {
      kind: 'time_suggestions',
      markdown: parsed.markdown,
      suggestions: parsed.suggestions,
    }
  }

  return {
    kind: 'markdown',
    markdown: parsed.markdown,
  }
}

export function parseAutoAgentResponse(
  kind: DayCloseAgentKind,
  stdout: string,
): AgentAutoResponse | null {
  if (kind === 'custom') {
    const result = autoResponseSchema.safeParse(
      parseJson(stripJsonFence(stdout)),
    )
    if (!result.success) return null
    return toAutoResponse(result.data)
  }

  if (kind === 'opencode') {
    const chunks: string[] = []
    for (const line of stdout.split(/\r?\n/)) {
      const event = opencodeTextSchema.safeParse(parseJson(line))
      if (event.success) chunks.push(event.data.part.text)
    }

    const combined = stripJsonFence(chunks.join(''))
    const result = autoResponseSchema.safeParse(parseJson(combined))
    if (!result.success) return null
    return toAutoResponse(result.data)
  }

  for (const line of stdout.split(/\r?\n/).reverse()) {
    const data = parseJson(line)

    if (kind === 'codex') {
      const event = codexMessageSchema.safeParse(data)
      if (!event.success) continue
      const result = autoResponseSchema.safeParse(
        parseJson(stripJsonFence(event.data.item.text)),
      )
      if (!result.success) return null
      return toAutoResponse(result.data)
    }

    if (kind === 'claude') {
      const event = claudeAutoResultSchema.safeParse(data)
      if (event.success) return toAutoResponse(event.data.structured_output)
      continue
    }

    const event = agyAutoResultSchema.safeParse(data)
    if (event.success) {
      return toAutoResponse(event.data.result.structured_output)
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
