import { AppError, Either } from '@rastrokit/shared/helpers'
import { z } from 'zod'

import {
  compileRawUserRegex,
  compileUserRegexLiteral,
  isSafeUserRegexPattern,
  MAX_USER_REGEX_LENGTH,
  parseRegexLiteral,
} from './regex-pattern'
import type {
  BillingBlueprint,
  BillingBlueprintOverride,
  BillingBlueprintRules,
  BillingBlueprintRulesPatch,
  QualityGateRuleId,
} from './types'

const severitySchema = z.enum(['off', 'warn', 'error'])

const roundingIncrementSchema = z.union([
  z.literal(5),
  z.literal(6),
  z.literal(10),
  z.literal(15),
  z.literal(30),
])

const roundingPolicySchema = z.enum(['up', 'nearest', 'down'])

const dailyHoursScopeSchema = z.enum(['connection', 'workspace'])

const taskReferencePatternSchema = z.enum([
  'hash_number',
  'issue_key',
  'either',
  'custom_regex',
])

const stringListSchema = z.array(z.string().trim().min(1))

const maxEntryDurationRuleSchema = z
  .object({
    severity: severitySchema,
    maxMinutes: z.number().int().min(15).max(1440),
    exemptActivities: stringListSchema.default([]),
  })
  .strict()

const multiTaskNarrativeRuleSchema = z
  .object({
    severity: severitySchema,
    minDurationMinutes: z.number().int().min(15).max(720),
    maxSeparators: z.number().int().min(1).max(10),
    separators: z.array(z.string().min(1)).min(1),
  })
  .strict()

const requireCommentRuleSchema = z
  .object({
    severity: severitySchema,
    exemptActivities: stringListSchema.default([]),
  })
  .strict()

const minCommentLengthRuleSchema = z
  .object({
    severity: severitySchema,
    minChars: z.number().int().min(3).max(500),
    exemptUnderMinutes: z.number().int().min(0).max(240),
    exemptActivities: stringListSchema.default([]),
  })
  .strict()

const forbiddenVagueTermsRuleSchema = z
  .object({
    severity: severitySchema,
    exactTerms: stringListSchema.default([]),
    minContextWords: z.number().int().min(1).max(20),
    exemptActivities: stringListSchema.default([]),
  })
  .strict()

const privacyForbiddenPatternsRuleSchema = z
  .object({
    severity: severitySchema,
    blockFilePaths: z.boolean(),
    blockUrls: z.boolean(),
    blockCommitHashes: z.boolean(),
    blockSqlPatterns: z.boolean(),
    customBlockedTerms: stringListSchema.default([]),
  })
  .strict()

const roundingIncrementRuleSchema = z
  .object({
    severity: severitySchema,
    incrementMinutes: roundingIncrementSchema,
    policy: roundingPolicySchema,
    toleranceSeconds: z.number().int().min(0).max(180),
  })
  .strict()

const minEntryDurationRuleSchema = z
  .object({
    severity: severitySchema,
    minMinutes: z.number().int().min(1).max(120),
  })
  .strict()

const maxDailyHoursRuleSchema = z
  .object({
    severity: severitySchema,
    maxHours: z.number().min(1).max(24),
    scope: dailyHoursScopeSchema,
  })
  .strict()

const disallowTaskStatusesRuleSchema = z
  .object({
    severity: severitySchema,
    blockedStatuses: stringListSchema.default([]),
  })
  .strict()

const retroactiveWindowRuleSchema = z
  .object({
    severity: severitySchema,
    maxPastDays: z.number().int().min(1).max(365),
    monthlyCutoffDay: z.number().int().min(1).max(28).nullable(),
  })
  .strict()

const taskBudgetThresholdRuleSchema = z
  .object({
    severity: severitySchema,
    warnPercent: z.number().int().min(50).max(300),
  })
  .strict()

const duplicateEntryDetectionRuleSchema = z
  .object({
    severity: severitySchema,
  })
  .strict()

const requireTaskReferenceRuleSchema = z
  .object({
    severity: severitySchema,
    patternKind: taskReferencePatternSchema,
    customRegex: z
      .string()
      .trim()
      .max(MAX_USER_REGEX_LENGTH)
      .nullable()
      .optional(),
    exemptActivities: stringListSchema.default([]),
  })
  .strict()

const weekendWorkGuardRuleSchema = z
  .object({
    severity: severitySchema,
  })
  .strict()

export const DEFAULT_BLUEPRINT_RULES: BillingBlueprintRules = {
  'max-entry-duration': {
    severity: 'off',
    maxMinutes: 180,
    exemptActivities: [],
  },
  'multi-task-narrative': {
    severity: 'off',
    minDurationMinutes: 90,
    maxSeparators: 2,
    separators: [';', '\n-', '•'],
  },
  'require-comment': {
    severity: 'off',
    exemptActivities: [],
  },
  'min-comment-length': {
    severity: 'off',
    minChars: 15,
    exemptUnderMinutes: 20,
    exemptActivities: [],
  },
  'forbidden-vague-terms': {
    severity: 'off',
    exactTerms: [],
    minContextWords: 3,
    exemptActivities: [],
  },
  'privacy-forbidden-patterns': {
    severity: 'off',
    blockFilePaths: true,
    blockUrls: true,
    blockCommitHashes: true,
    blockSqlPatterns: true,
    customBlockedTerms: [],
  },
  'rounding-increment': {
    severity: 'off',
    incrementMinutes: 15,
    policy: 'up',
    toleranceSeconds: 30,
  },
  'min-entry-duration': {
    severity: 'off',
    minMinutes: 5,
  },
  'max-daily-hours': {
    severity: 'off',
    maxHours: 10,
    scope: 'connection',
  },
  'disallow-task-statuses': {
    severity: 'off',
    blockedStatuses: [],
  },
  'retroactive-window': {
    severity: 'off',
    maxPastDays: 14,
    monthlyCutoffDay: null,
  },
  'task-budget-threshold': {
    severity: 'off',
    warnPercent: 100,
  },
  'duplicate-entry-detection': {
    severity: 'off',
  },
  'require-task-reference': {
    severity: 'off',
    patternKind: 'either',
    customRegex: null,
    exemptActivities: [],
  },
  'weekend-work-guard': {
    severity: 'off',
  },
}

const rulesPatchSchema = z
  .object({
    'max-entry-duration': maxEntryDurationRuleSchema.partial().optional(),
    'multi-task-narrative': multiTaskNarrativeRuleSchema.partial().optional(),
    'require-comment': requireCommentRuleSchema.partial().optional(),
    'min-comment-length': minCommentLengthRuleSchema.partial().optional(),
    'forbidden-vague-terms': forbiddenVagueTermsRuleSchema.partial().optional(),
    'privacy-forbidden-patterns': privacyForbiddenPatternsRuleSchema
      .partial()
      .optional(),
    'rounding-increment': roundingIncrementRuleSchema.partial().optional(),
    'min-entry-duration': minEntryDurationRuleSchema.partial().optional(),
    'max-daily-hours': maxDailyHoursRuleSchema.partial().optional(),
    'disallow-task-statuses': disallowTaskStatusesRuleSchema
      .partial()
      .optional(),
    'retroactive-window': retroactiveWindowRuleSchema.partial().optional(),
    'task-budget-threshold': taskBudgetThresholdRuleSchema.partial().optional(),
    'duplicate-entry-detection': duplicateEntryDetectionRuleSchema
      .partial()
      .optional(),
    'require-task-reference': requireTaskReferenceRuleSchema
      .partial()
      .optional(),
    'weekend-work-guard': weekendWorkGuardRuleSchema.partial().optional(),
  })
  .strict()
  .superRefine((rules, ctx) => {
    const taskRef = rules['require-task-reference']

    if (taskRef?.patternKind === 'custom_regex') {
      const customRegex = taskRef.customRegex ? taskRef.customRegex : ''
      const literal = parseRegexLiteral(customRegex)
      const patternBody =
        literal !== null ? literal.pattern : customRegex.trim()

      if (
        patternBody.length === 0 ||
        !isSafeUserRegexPattern(patternBody) ||
        compileRawUserRegex(customRegex) === null
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['require-task-reference', 'customRegex'],
          message:
            'Informe uma expressão regular válida e segura (máx. 200 caracteres, sem quantificadores aninhados ou backreferences).',
        })
      }
    }

    const regexListChecks: readonly {
      readonly ruleKey:
        | 'forbidden-vague-terms'
        | 'privacy-forbidden-patterns'
        | 'multi-task-narrative'
      readonly fieldKey: string
      readonly items: readonly string[] | undefined
    }[] = [
      {
        ruleKey: 'forbidden-vague-terms',
        fieldKey: 'exactTerms',
        items: rules['forbidden-vague-terms']?.exactTerms,
      },
      {
        ruleKey: 'privacy-forbidden-patterns',
        fieldKey: 'customBlockedTerms',
        items: rules['privacy-forbidden-patterns']?.customBlockedTerms,
      },
      {
        ruleKey: 'multi-task-narrative',
        fieldKey: 'separators',
        items: rules['multi-task-narrative']?.separators,
      },
    ]

    for (const check of regexListChecks) {
      if (!check.items) {
        continue
      }

      for (const item of check.items) {
        if (
          parseRegexLiteral(item) !== null &&
          compileUserRegexLiteral(item) === null
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [check.ruleKey, check.fieldKey],
            message: `Expressão regular inválida: ${item}`,
          })
        }
      }
    }
  })

const overrideSchema = z
  .object({
    id: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1).max(120),
    match: z
      .object({
        projectPatterns: stringListSchema.optional(),
        activityNames: stringListSchema.optional(),
        minDurationMinutes: z.number().int().min(0).max(1440).optional(),
        maxDurationMinutes: z.number().int().min(1).max(1440).optional(),
      })
      .strict(),
    rules: rulesPatchSchema,
  })
  .strict()

const enforcementSchema = z
  .object({
    blockPushOnError: z.boolean().default(true),
    allowOverrideWithReason: z.boolean().default(true),
    minOverrideReasonLength: z.number().int().min(3).max(200).default(10),
    injectIntoAiDayClose: z.boolean().default(true),
  })
  .strict()

const billingBlueprintInputSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1).max(140),
    description: z.string().max(500).default(''),
    enabled: z.boolean(),
    enforcement: enforcementSchema.default({
      blockPushOnError: true,
      allowOverrideWithReason: true,
      minOverrideReasonLength: 10,
      injectIntoAiDayClose: true,
    }),
    rules: rulesPatchSchema.default({}),
    overrides: z.array(overrideSchema).default([]),
  })
  .strict()

export const ALL_QUALITY_GATE_RULE_IDS: readonly QualityGateRuleId[] = [
  'max-entry-duration',
  'multi-task-narrative',
  'require-comment',
  'min-comment-length',
  'forbidden-vague-terms',
  'privacy-forbidden-patterns',
  'rounding-increment',
  'min-entry-duration',
  'max-daily-hours',
  'disallow-task-statuses',
  'retroactive-window',
  'task-budget-threshold',
  'duplicate-entry-detection',
  'require-task-reference',
  'weekend-work-guard',
]

export function applyRulesPatch(
  base: BillingBlueprintRules,
  patch: BillingBlueprintRulesPatch,
): BillingBlueprintRules {
  return {
    'max-entry-duration': patch['max-entry-duration']
      ? { ...base['max-entry-duration'], ...patch['max-entry-duration'] }
      : base['max-entry-duration'],
    'multi-task-narrative': patch['multi-task-narrative']
      ? { ...base['multi-task-narrative'], ...patch['multi-task-narrative'] }
      : base['multi-task-narrative'],
    'require-comment': patch['require-comment']
      ? { ...base['require-comment'], ...patch['require-comment'] }
      : base['require-comment'],
    'min-comment-length': patch['min-comment-length']
      ? { ...base['min-comment-length'], ...patch['min-comment-length'] }
      : base['min-comment-length'],
    'forbidden-vague-terms': patch['forbidden-vague-terms']
      ? { ...base['forbidden-vague-terms'], ...patch['forbidden-vague-terms'] }
      : base['forbidden-vague-terms'],
    'privacy-forbidden-patterns': patch['privacy-forbidden-patterns']
      ? {
          ...base['privacy-forbidden-patterns'],
          ...patch['privacy-forbidden-patterns'],
        }
      : base['privacy-forbidden-patterns'],
    'rounding-increment': patch['rounding-increment']
      ? { ...base['rounding-increment'], ...patch['rounding-increment'] }
      : base['rounding-increment'],
    'min-entry-duration': patch['min-entry-duration']
      ? { ...base['min-entry-duration'], ...patch['min-entry-duration'] }
      : base['min-entry-duration'],
    'max-daily-hours': patch['max-daily-hours']
      ? { ...base['max-daily-hours'], ...patch['max-daily-hours'] }
      : base['max-daily-hours'],
    'disallow-task-statuses': patch['disallow-task-statuses']
      ? {
          ...base['disallow-task-statuses'],
          ...patch['disallow-task-statuses'],
        }
      : base['disallow-task-statuses'],
    'retroactive-window': patch['retroactive-window']
      ? { ...base['retroactive-window'], ...patch['retroactive-window'] }
      : base['retroactive-window'],
    'task-budget-threshold': patch['task-budget-threshold']
      ? { ...base['task-budget-threshold'], ...patch['task-budget-threshold'] }
      : base['task-budget-threshold'],
    'duplicate-entry-detection': patch['duplicate-entry-detection']
      ? {
          ...base['duplicate-entry-detection'],
          ...patch['duplicate-entry-detection'],
        }
      : base['duplicate-entry-detection'],
    'require-task-reference': patch['require-task-reference']
      ? {
          ...base['require-task-reference'],
          ...patch['require-task-reference'],
        }
      : base['require-task-reference'],
    'weekend-work-guard': patch['weekend-work-guard']
      ? { ...base['weekend-work-guard'], ...patch['weekend-work-guard'] }
      : base['weekend-work-guard'],
  }
}

function buildZodErrorDetails(error: z.ZodError): Record<string, string[]> {
  const details: Record<string, string[]> = {}

  for (const issue of error.issues) {
    const pathKey = issue.path.length > 0 ? issue.path.join('.') : 'blueprint'
    const existing = details[pathKey]

    if (existing !== undefined) {
      existing.push(issue.message)
      continue
    }

    details[pathKey] = [issue.message]
  }

  return details
}

function normalizeParsedBlueprint(
  parsed: z.infer<typeof billingBlueprintInputSchema>,
): Either<AppError, BillingBlueprint> {
  const seenOverrideIds = new Set<string>()
  const overrides: BillingBlueprintOverride[] = []

  for (const item of parsed.overrides) {
    if (seenOverrideIds.has(item.id)) {
      return Either.failure(
        AppError.ValidationError('BLUEPRINT_DUPLICATE_OVERRIDE_ID', {
          overrides: [`ID de exceção duplicado: ${item.id}`],
        }),
      )
    }

    if (
      item.match.minDurationMinutes !== undefined &&
      item.match.maxDurationMinutes !== undefined &&
      item.match.minDurationMinutes > item.match.maxDurationMinutes
    ) {
      return Either.failure(
        AppError.ValidationError('BLUEPRINT_INVALID_DURATION_RANGE', {
          overrides: [
            `Exceção "${item.name}" tem duração mínima maior que a máxima.`,
          ],
        }),
      )
    }

    seenOverrideIds.add(item.id)
    overrides.push({
      id: item.id,
      name: item.name,
      match: item.match,
      rules: item.rules,
    })
  }

  const mergedRules = applyRulesPatch(DEFAULT_BLUEPRINT_RULES, parsed.rules)

  return Either.success({
    schemaVersion: 1,
    id: parsed.id,
    name: parsed.name,
    description: parsed.description,
    enabled: parsed.enabled,
    enforcement: parsed.enforcement,
    rules: mergedRules,
    overrides,
  })
}

export function validateBillingBlueprint(
  candidate: BillingBlueprint,
): Either<AppError, BillingBlueprint> {
  const result = billingBlueprintInputSchema.safeParse(candidate)

  if (!result.success) {
    return Either.failure(
      AppError.ValidationError(
        'BLUEPRINT_SCHEMA_INVALID',
        buildZodErrorDetails(result.error),
      ),
    )
  }

  return normalizeParsedBlueprint(result.data)
}

export function parseBillingBlueprintJson(
  rawJson: string,
): Either<AppError, BillingBlueprint> {
  const trimmed = rawJson.trim()

  if (trimmed.length === 0) {
    return Either.failure(
      AppError.ValidationError('BLUEPRINT_JSON_EMPTY', {
        json: ['O JSON das regras está vazio.'],
      }),
    )
  }

  let parsedJson: object

  try {
    const rawValue = JSON.parse(trimmed)

    if (
      rawValue === null ||
      typeof rawValue !== 'object' ||
      Array.isArray(rawValue)
    ) {
      return Either.failure(
        AppError.ValidationError('BLUEPRINT_JSON_NOT_OBJECT', {
          json: ['A configuração deve ser um objeto JSON válido.'],
        }),
      )
    }

    parsedJson = rawValue
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Sintaxe JSON inválida.'

    return Either.failure(
      AppError.ValidationError('BLUEPRINT_INVALID_JSON', {
        json: [message],
      }),
    )
  }

  const result = billingBlueprintInputSchema.safeParse(parsedJson)

  if (!result.success) {
    return Either.failure(
      AppError.ValidationError(
        'BLUEPRINT_SCHEMA_INVALID',
        buildZodErrorDetails(result.error),
      ),
    )
  }

  return normalizeParsedBlueprint(result.data)
}

export function serializeBillingBlueprint(blueprint: BillingBlueprint): string {
  return JSON.stringify(blueprint, null, 2)
}

export function resolveEffectiveBlueprint(
  workspaceBlueprint: BillingBlueprint | null,
  connectionBlueprint: BillingBlueprint | null,
): BillingBlueprint | null {
  if (connectionBlueprint !== null) {
    return connectionBlueprint
  }

  return workspaceBlueprint
}
