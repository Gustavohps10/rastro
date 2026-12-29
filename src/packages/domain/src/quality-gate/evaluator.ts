import {
  buildPrefixedTaskReferenceComment,
  buildSplitEntryParts,
  buildSuggestedCommentFromTask,
  computeEndDateIso,
  computeRoundedDurationSeconds,
  detectAndSanitizeSensitiveText,
  formatMinutesCompact,
  isDurationAlignedWithIncrement,
} from './quick-fixes'
import {
  compileRawUserRegex,
  compileUserRegexLiteral,
  parseRegexLiteral,
} from './regex-pattern'
import { ALL_QUALITY_GATE_RULE_IDS, applyRulesPatch } from './schema'
import type {
  BillingBlueprint,
  BillingBlueprintRules,
  QualityGateAiPolicyOverrideSummary,
  QualityGateAiPolicySummary,
  QualityGateDayEvaluation,
  QualityGateEntryEvaluation,
  QualityGateEntryInput,
  QualityGateEntryStatus,
  QualityGateFinding,
  QualityGateObservedInterval,
  QualityGateOverrideReceipt,
  QualityGateQuickFix,
  QualityGateRuleId,
} from './types'

const HASH_REFERENCE_REGEX = /#\d+/
const ISSUE_KEY_REFERENCE_REGEX = /\b[A-Z][A-Z0-9]{1,15}-\d+\b/

export interface EvaluateQualityGateOptions {
  readonly referenceDateKey?: string
  readonly observedIntervals?: readonly QualityGateObservedInterval[]
  readonly overrideReceipt?: QualityGateOverrideReceipt | null
}

export function normalizeMatchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function stripOuterPunctuation(value: string): string {
  return value.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').trim()
}

export function matchesWildcardPattern(
  value: string,
  pattern: string,
): boolean {
  const normalizedValue = normalizeMatchText(value)
  const normalizedPattern = normalizeMatchText(pattern)

  if (normalizedPattern.length === 0) {
    return false
  }

  if (normalizedPattern === '*') {
    return true
  }

  if (!normalizedPattern.includes('*')) {
    return normalizedValue === normalizedPattern
  }

  const segments = normalizedPattern.split('*')
  let cursor = 0

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]

    if (segment === undefined || segment.length === 0) {
      continue
    }

    const foundIndex = normalizedValue.indexOf(segment, cursor)

    if (foundIndex === -1) {
      return false
    }

    if (index === 0 && !normalizedPattern.startsWith('*') && foundIndex !== 0) {
      return false
    }

    cursor = foundIndex + segment.length
  }

  const lastSegment = segments[segments.length - 1]

  if (
    lastSegment !== undefined &&
    lastSegment.length > 0 &&
    !normalizedPattern.endsWith('*')
  ) {
    return normalizedValue.endsWith(lastSegment)
  }

  return true
}

function isActivityExempt(
  activityName: string | null,
  exemptActivities: readonly string[],
): boolean {
  if (!activityName || exemptActivities.length === 0) {
    return false
  }

  const normalizedActivity = normalizeMatchText(activityName)

  for (const exempt of exemptActivities) {
    if (normalizeMatchText(exempt) === normalizedActivity) {
      return true
    }
  }

  return false
}

export function extractLocalDayKey(isoDate: string): string {
  const parsed = new Date(isoDate)

  if (!Number.isFinite(parsed.getTime())) {
    return isoDate.slice(0, 10)
  }

  const year = parsed.getFullYear()
  const month = String(parsed.getMonth() + 1).padStart(2, '0')
  const day = String(parsed.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseDayKeyToUtcMs(dayKey: string): number | null {
  const parts = dayKey.split('-')

  if (parts.length !== 3) {
    return null
  }

  const year = Number(parts[0])
  const month = Number(parts[1])
  const day = Number(parts[2])

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day)
  ) {
    return null
  }

  return Date.UTC(year, month - 1, day)
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5

  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }

  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function computeEntryQualityFingerprint(
  entry: QualityGateEntryInput,
): string {
  const payload = JSON.stringify({
    connectionInstanceId: entry.connectionInstanceId.trim(),
    taskId: entry.taskId.trim(),
    activityId: entry.activityId.trim(),
    dayKey: extractLocalDayKey(entry.startDate),
    durationSeconds: Math.max(0, Math.round(entry.durationSeconds)),
    comments: entry.comments.trim(),
  })

  return `qg1_${fnv1aHex(payload)}_${payload.length}`
}

export function resolveEffectiveRulesForEntry(
  blueprint: BillingBlueprint,
  entry: QualityGateEntryInput,
): BillingBlueprintRules {
  let effectiveRules = blueprint.rules
  const durationMinutes = entry.durationSeconds / 60

  for (const override of blueprint.overrides) {
    const match = override.match

    if (match.activityNames && match.activityNames.length > 0) {
      if (!isActivityExempt(entry.activityName, match.activityNames)) {
        continue
      }
    }

    if (match.projectPatterns && match.projectPatterns.length > 0) {
      const projectName = entry.taskProjectName ? entry.taskProjectName : ''
      const matchedProject = match.projectPatterns.some((pattern) =>
        matchesWildcardPattern(projectName, pattern),
      )

      if (!matchedProject) {
        continue
      }
    }

    if (
      match.minDurationMinutes !== undefined &&
      durationMinutes < match.minDurationMinutes
    ) {
      continue
    }

    if (
      match.maxDurationMinutes !== undefined &&
      durationMinutes > match.maxDurationMinutes
    ) {
      continue
    }

    effectiveRules = applyRulesPatch(effectiveRules, override.rules)
  }

  return effectiveRules
}

function countSeparatorOccurrences(
  text: string,
  separators: readonly string[],
): number {
  let count = 0

  for (const separator of separators) {
    if (separator.length === 0) {
      continue
    }

    if (parseRegexLiteral(separator) !== null) {
      const regex = compileUserRegexLiteral(separator, true)

      if (regex === null) {
        continue
      }

      let match = regex.exec(text)

      while (match !== null) {
        count += 1

        if (match[0].length === 0) {
          regex.lastIndex += 1
        }

        match = regex.exec(text)
      }

      continue
    }

    let cursor = 0

    while (cursor < text.length) {
      const foundIndex = text.indexOf(separator, cursor)

      if (foundIndex === -1) {
        break
      }

      count += 1
      cursor = foundIndex + separator.length
    }
  }

  return count
}

function hasTaskReference(
  comment: string,
  kind: BillingBlueprintRules['require-task-reference']['patternKind'],
  customRegex?: string | null,
): boolean {
  if (kind === 'hash_number') {
    return HASH_REFERENCE_REGEX.test(comment)
  }

  if (kind === 'issue_key') {
    return ISSUE_KEY_REFERENCE_REGEX.test(comment)
  }

  if (kind === 'custom_regex') {
    const compiled = customRegex ? compileRawUserRegex(customRegex) : null
    return compiled !== null ? compiled.test(comment) : false
  }

  return (
    HASH_REFERENCE_REGEX.test(comment) ||
    ISSUE_KEY_REFERENCE_REGEX.test(comment)
  )
}

function isOverrideCoveringRule(
  ruleId: QualityGateRuleId,
  fingerprint: string,
  overrideReceipt: QualityGateOverrideReceipt | null | undefined,
): boolean {
  if (overrideReceipt === null || overrideReceipt === undefined) {
    return false
  }

  if (overrideReceipt.contentFingerprint !== fingerprint) {
    return false
  }

  return overrideReceipt.ruleIds.includes(ruleId)
}

function createSkippedEvaluation(
  entry: QualityGateEntryInput,
  blueprint: BillingBlueprint | null,
): QualityGateEntryEvaluation {
  const fingerprint = computeEntryQualityFingerprint(entry)

  return {
    entryId: entry.id,
    contentFingerprint: fingerprint,
    status: 'skipped',
    isPushBlocked: false,
    findings: [],
    activeErrorRuleIds: [],
    activeWarningRuleIds: [],
    overrideReceipt: null,
    allowOverrideWithReason:
      blueprint !== null ? blueprint.enforcement.allowOverrideWithReason : true,
    minOverrideReasonLength:
      blueprint !== null ? blueprint.enforcement.minOverrideReasonLength : 10,
  }
}

export function evaluateEntryQualityGate(
  entry: QualityGateEntryInput,
  dayEntries: readonly QualityGateEntryInput[],
  blueprint: BillingBlueprint | null,
  options: EvaluateQualityGateOptions = {},
): QualityGateEntryEvaluation {
  if (
    blueprint === null ||
    !blueprint.enabled ||
    entry.isDeleted ||
    entry.isSuggestion ||
    entry.timeStatus === 'suggestion' ||
    entry.timeStatus === 'running' ||
    entry.timeStatus === 'paused'
  ) {
    return createSkippedEvaluation(entry, blueprint)
  }

  const fingerprint = computeEntryQualityFingerprint(entry)
  const rules = resolveEffectiveRulesForEntry(blueprint, entry)
  const durationSeconds = Math.max(0, Math.round(entry.durationSeconds))
  const durationMinutes = durationSeconds / 60
  const trimmedComment = entry.comments.trim()
  const observedIntervals = options.observedIntervals
    ? options.observedIntervals
    : []
  const overrideReceipt =
    options.overrideReceipt &&
    options.overrideReceipt.contentFingerprint === fingerprint
      ? options.overrideReceipt
      : null
  const findings: QualityGateFinding[] = []

  const pushFinding = (
    ruleId: QualityGateRuleId,
    severity: 'warn' | 'error',
    title: string,
    message: string,
    quickFixes: readonly QualityGateQuickFix[],
  ) => {
    const overridden =
      severity === 'error' &&
      isOverrideCoveringRule(ruleId, fingerprint, overrideReceipt)

    findings.push({
      ruleId,
      severity,
      title,
      message,
      overridden,
      quickFixes,
    })
  }

  const maxDurationRule = rules['max-entry-duration']

  if (
    maxDurationRule.severity !== 'off' &&
    durationMinutes > maxDurationRule.maxMinutes &&
    !isActivityExempt(entry.activityName, maxDurationRule.exemptActivities)
  ) {
    const splitParts = buildSplitEntryParts(
      entry,
      maxDurationRule.maxMinutes,
      rules['multi-task-narrative'].separators,
      observedIntervals,
    )
    const splitFixes: QualityGateQuickFix[] =
      splitParts.length >= 2
        ? [
            {
              kind: 'split_entry',
              label: `Dividir em ${splitParts.length} blocos`,
              parts: splitParts,
            },
          ]
        : []

    pushFinding(
      'max-entry-duration',
      maxDurationRule.severity,
      'Bloco de tempo muito longo',
      `Bloco único de ${formatMinutesCompact(durationMinutes)} excede o limite de ${formatMinutesCompact(maxDurationRule.maxMinutes)}.`,
      splitFixes,
    )
  }

  const multiTaskRule = rules['multi-task-narrative']

  if (
    multiTaskRule.severity !== 'off' &&
    durationMinutes >= multiTaskRule.minDurationMinutes &&
    trimmedComment.length > 0
  ) {
    const separatorCount = countSeparatorOccurrences(
      trimmedComment,
      multiTaskRule.separators,
    )

    if (separatorCount >= multiTaskRule.maxSeparators) {
      const splitTargetMinutes = Math.max(30, Math.floor(durationMinutes / 2))
      const splitParts = buildSplitEntryParts(
        entry,
        splitTargetMinutes,
        multiTaskRule.separators,
        observedIntervals,
      )
      const multiTaskFixes: QualityGateQuickFix[] = []

      if (splitParts.length >= 2) {
        multiTaskFixes.push({
          kind: 'split_entry',
          label: `Dividir em ${splitParts.length} blocos`,
          parts: splitParts,
        })
      }

      multiTaskFixes.push({
        kind: 'focus_comment',
        label: 'Refinar comentário',
        suggestedComment: null,
      })

      pushFinding(
        'multi-task-narrative',
        multiTaskRule.severity,
        'Múltiplas atividades agrupadas',
        `Comentário lista múltiplos itens (${separatorCount} separadores) em um bloco de ${formatMinutesCompact(durationMinutes)}.`,
        multiTaskFixes,
      )
    }
  }

  const requireCommentRule = rules['require-comment']

  if (
    requireCommentRule.severity !== 'off' &&
    trimmedComment.length === 0 &&
    !isActivityExempt(entry.activityName, requireCommentRule.exemptActivities)
  ) {
    const suggested = buildSuggestedCommentFromTask(entry)

    pushFinding(
      'require-comment',
      requireCommentRule.severity,
      'Comentário obrigatório',
      'Descreva brevemente a entrega funcional antes de enviar ao tracker.',
      [
        {
          kind: 'focus_comment',
          label:
            suggested !== null
              ? 'Sugerir descrição pela tarefa'
              : 'Escrever comentário',
          suggestedComment: suggested,
        },
      ],
    )
  }

  const minLengthRule = rules['min-comment-length']

  if (
    minLengthRule.severity !== 'off' &&
    trimmedComment.length > 0 &&
    trimmedComment.length < minLengthRule.minChars &&
    durationMinutes >= minLengthRule.exemptUnderMinutes &&
    !isActivityExempt(entry.activityName, minLengthRule.exemptActivities)
  ) {
    const suggested = buildSuggestedCommentFromTask(entry)

    pushFinding(
      'min-comment-length',
      minLengthRule.severity,
      'Descrição muito curta',
      `Comentário com ${trimmedComment.length} caractere(s); mínimo configurado é ${minLengthRule.minChars}.`,
      [
        {
          kind: 'focus_comment',
          label:
            suggested !== null
              ? 'Enriquecer com título da tarefa'
              : 'Detalhar comentário',
          suggestedComment: suggested,
        },
      ],
    )
  }

  const vagueTermsRule = rules['forbidden-vague-terms']

  if (
    vagueTermsRule.severity !== 'off' &&
    trimmedComment.length > 0 &&
    vagueTermsRule.exactTerms.length > 0 &&
    !isActivityExempt(entry.activityName, vagueTermsRule.exemptActivities)
  ) {
    const normalizedComment = stripOuterPunctuation(
      normalizeMatchText(trimmedComment),
    )
    const words = normalizedComment.split(' ').filter((word) => word.length > 0)
    const matchedExactTerm = vagueTermsRule.exactTerms.find((term) => {
      if (parseRegexLiteral(term) !== null) {
        const regex = compileUserRegexLiteral(term)
        return regex !== null && regex.test(trimmedComment)
      }

      return normalizeMatchText(term) === normalizedComment
    })
    const matchedShortPrefixTerm =
      matchedExactTerm === undefined &&
      words.length < vagueTermsRule.minContextWords
        ? vagueTermsRule.exactTerms.find((term) => {
            if (parseRegexLiteral(term) !== null) {
              const regex = compileUserRegexLiteral(term)
              return regex !== null && regex.test(trimmedComment)
            }

            const normalizedTerm = normalizeMatchText(term)
            return (
              normalizedComment === normalizedTerm ||
              normalizedComment.startsWith(`${normalizedTerm} `)
            )
          })
        : undefined
    const flaggedTerm =
      matchedExactTerm !== undefined ? matchedExactTerm : matchedShortPrefixTerm

    if (flaggedTerm !== undefined) {
      const suggested = buildSuggestedCommentFromTask(entry)

      pushFinding(
        'forbidden-vague-terms',
        vagueTermsRule.severity,
        'Descrição vaga (risco de contestação)',
        `O comentário "${trimmedComment}" é genérico demais ("${flaggedTerm}"). Informe o módulo ou entrega realizada.`,
        [
          {
            kind: 'focus_comment',
            label:
              suggested !== null
                ? 'Substituir por contexto da tarefa'
                : 'Reescrever comentário',
            suggestedComment: suggested,
          },
        ],
      )
    }
  }

  const privacyRule = rules['privacy-forbidden-patterns']

  if (privacyRule.severity !== 'off' && trimmedComment.length > 0) {
    const detection = detectAndSanitizeSensitiveText(
      trimmedComment,
      privacyRule,
    )

    if (detection.matchedTokens.length > 0) {
      const previewList = detection.matchedTokens.slice(0, 3).join(', ')

      pushFinding(
        'privacy-forbidden-patterns',
        privacyRule.severity,
        'Dado sensível ou interno detectado',
        `Remova informações internas antes de enviar ao tracker: ${previewList}.`,
        [
          {
            kind: 'sanitize_comment',
            label: 'Sanitizar comentário',
            sanitizedComment: detection.sanitizedComment,
            matchedTokens: detection.matchedTokens,
          },
        ],
      )
    }
  }

  const roundingRule = rules['rounding-increment']

  if (
    roundingRule.severity !== 'off' &&
    durationSeconds > 0 &&
    !isDurationAlignedWithIncrement(
      durationSeconds,
      roundingRule.incrementMinutes,
      roundingRule.toleranceSeconds,
    )
  ) {
    const roundedSeconds = computeRoundedDurationSeconds(
      durationSeconds,
      roundingRule.incrementMinutes,
      roundingRule.policy,
    )

    pushFinding(
      'rounding-increment',
      roundingRule.severity,
      'Duração fora do incremento contratual',
      `Duração de ${formatMinutesCompact(durationMinutes)} não é múltipla de ${roundingRule.incrementMinutes} min.`,
      [
        {
          kind: 'round_duration',
          label: `Arredondar para ${formatMinutesCompact(roundedSeconds / 60)}`,
          targetSeconds: roundedSeconds,
          newEndDate: computeEndDateIso(entry.startDate, roundedSeconds),
        },
      ],
    )
  }

  const minDurationRule = rules['min-entry-duration']

  if (
    minDurationRule.severity !== 'off' &&
    durationSeconds > 0 &&
    durationMinutes < minDurationRule.minMinutes
  ) {
    const targetSeconds = minDurationRule.minMinutes * 60

    pushFinding(
      'min-entry-duration',
      minDurationRule.severity,
      'Entrada de tempo abaixo do mínimo',
      `Entrada de ${formatMinutesCompact(durationMinutes)} está abaixo do mínimo de ${minDurationRule.minMinutes} min.`,
      [
        {
          kind: 'adjust_min_duration',
          label: `Ajustar para ${minDurationRule.minMinutes}m`,
          targetSeconds,
          newEndDate: computeEndDateIso(entry.startDate, targetSeconds),
        },
      ],
    )
  }

  const maxDailyRule = rules['max-daily-hours']

  if (maxDailyRule.severity !== 'off') {
    const entryDayKey = extractLocalDayKey(entry.startDate)
    let totalDaySeconds = 0

    for (const candidate of dayEntries) {
      if (candidate.isDeleted || candidate.isSuggestion) {
        continue
      }

      if (extractLocalDayKey(candidate.startDate) !== entryDayKey) {
        continue
      }

      if (
        maxDailyRule.scope === 'connection' &&
        candidate.connectionInstanceId !== entry.connectionInstanceId
      ) {
        continue
      }

      totalDaySeconds += Math.max(0, candidate.durationSeconds)
    }

    const totalDayHours = totalDaySeconds / 3600

    if (totalDayHours > maxDailyRule.maxHours + 0.001) {
      pushFinding(
        'max-daily-hours',
        maxDailyRule.severity,
        'Teto diário excedido',
        `Total do dia (${formatMinutesCompact(totalDaySeconds / 60)}) ultrapassa o limite configurado de ${maxDailyRule.maxHours}h.`,
        [],
      )
    }
  }

  const statusRule = rules['disallow-task-statuses']

  if (
    statusRule.severity !== 'off' &&
    entry.taskStatusName &&
    statusRule.blockedStatuses.length > 0
  ) {
    const normalizedStatus = normalizeMatchText(entry.taskStatusName)
    const isBlockedStatus = statusRule.blockedStatuses.some(
      (status) => normalizeMatchText(status) === normalizedStatus,
    )

    if (isBlockedStatus) {
      pushFinding(
        'disallow-task-statuses',
        statusRule.severity,
        'Tarefa em status bloqueado',
        `A tarefa está com status "${entry.taskStatusName}", configurado como restrito nas regras.`,
        [
          {
            kind: 'change_task',
            label: 'Trocar tarefa',
          },
        ],
      )
    }
  }

  const retroactiveRule = rules['retroactive-window']

  if (retroactiveRule.severity !== 'off') {
    const referenceDayKey = options.referenceDateKey
      ? options.referenceDateKey
      : extractLocalDayKey(new Date().toISOString())
    const entryDayKey = extractLocalDayKey(entry.startDate)
    const entryUtcMs = parseDayKeyToUtcMs(entryDayKey)
    const refUtcMs = parseDayKeyToUtcMs(referenceDayKey)

    if (entryUtcMs !== null && refUtcMs !== null) {
      const diffDays = Math.floor((refUtcMs - entryUtcMs) / 86_400_000)
      let retroactiveReason: string | null = null

      if (diffDays > retroactiveRule.maxPastDays) {
        retroactiveReason = `Data ${entryDayKey} excede a janela retroativa de ${retroactiveRule.maxPastDays} dia(s).`
      }

      if (
        retroactiveReason === null &&
        retroactiveRule.monthlyCutoffDay !== null
      ) {
        const entryMonth = entryDayKey.slice(0, 7)
        const refMonth = referenceDayKey.slice(0, 7)
        const refDayOfMonth = Number(referenceDayKey.slice(8, 10))

        if (
          entryMonth < refMonth &&
          Number.isInteger(refDayOfMonth) &&
          refDayOfMonth > retroactiveRule.monthlyCutoffDay
        ) {
          retroactiveReason = `Período mensal ${entryMonth} já passou da data de corte (dia ${retroactiveRule.monthlyCutoffDay}).`
        }
      }

      if (retroactiveReason !== null) {
        pushFinding(
          'retroactive-window',
          retroactiveRule.severity,
          'Janela retroativa excedida',
          retroactiveReason,
          [],
        )
      }
    }
  }

  const budgetRule = rules['task-budget-threshold']

  if (
    budgetRule.severity !== 'off' &&
    entry.taskEstimatedHours !== null &&
    entry.taskEstimatedHours > 0
  ) {
    const baseSpentHours =
      entry.taskSpentHours !== null ? entry.taskSpentHours : 0
    let pendingTaskSeconds = 0
    let entryIncludedInDay = false

    for (const item of dayEntries) {
      if (item.id === entry.id) {
        entryIncludedInDay = true
      }

      if (
        item.isDeleted ||
        item.isSuggestion ||
        item.timeStatus === 'suggestion' ||
        item.isSynced === true
      ) {
        continue
      }

      if (
        item.connectionInstanceId !== entry.connectionInstanceId ||
        item.taskId !== entry.taskId ||
        item.taskId.trim().length === 0
      ) {
        continue
      }

      pendingTaskSeconds += Math.max(0, Math.round(item.durationSeconds))
    }

    if (!entryIncludedInDay && entry.isSynced !== true) {
      pendingTaskSeconds += durationSeconds
    }

    const projectedHours = baseSpentHours + pendingTaskSeconds / 3600
    const projectedPercent = Math.round(
      (projectedHours / entry.taskEstimatedHours) * 100,
    )

    if (projectedPercent >= budgetRule.warnPercent) {
      const budgetMessage =
        pendingTaskSeconds > 0
          ? `Com esta entrada, a tarefa soma ${projectedHours.toFixed(1)}h de ${entry.taskEstimatedHours.toFixed(1)}h estimadas (${projectedPercent}%).`
          : `A tarefa já soma ${projectedHours.toFixed(1)}h de ${entry.taskEstimatedHours.toFixed(1)}h estimadas (${projectedPercent}%).`

      pushFinding(
        'task-budget-threshold',
        budgetRule.severity,
        'Estimativa da tarefa atingida',
        budgetMessage,
        [],
      )
    }
  }

  const duplicateRule = rules['duplicate-entry-detection']

  if (duplicateRule.severity !== 'off' && entry.taskId.trim().length > 0) {
    const entryDayKey = extractLocalDayKey(entry.startDate)
    const normalizedComment = normalizeMatchText(trimmedComment)
    const hasDuplicate = dayEntries.some((other) => {
      if (other.id === entry.id || other.isDeleted || other.isSuggestion) {
        return false
      }

      if (other.connectionInstanceId !== entry.connectionInstanceId) {
        return false
      }

      if (other.taskId !== entry.taskId) {
        return false
      }

      if (other.activityId !== entry.activityId) {
        return false
      }

      if (extractLocalDayKey(other.startDate) !== entryDayKey) {
        return false
      }

      if (Math.abs(other.durationSeconds - durationSeconds) > 60) {
        return false
      }

      return normalizeMatchText(other.comments) === normalizedComment
    })

    if (hasDuplicate) {
      pushFinding(
        'duplicate-entry-detection',
        duplicateRule.severity,
        'Possível entrada de tempo duplicada',
        'Existe outro lançamento idêntico no mesmo dia para esta tarefa, atividade, duração e comentário.',
        [],
      )
    }
  }

  const taskRefRule = rules['require-task-reference']

  if (
    taskRefRule.severity !== 'off' &&
    !hasTaskReference(
      trimmedComment,
      taskRefRule.patternKind,
      taskRefRule.customRegex,
    ) &&
    !isActivityExempt(entry.activityName, taskRefRule.exemptActivities)
  ) {
    const prefixed = buildPrefixedTaskReferenceComment(entry)
    const quickFixes: QualityGateQuickFix[] =
      prefixed !== null
        ? [
            {
              kind: 'prefix_task_reference',
              label: 'Inserir referência da tarefa',
              updatedComment: prefixed,
            },
          ]
        : [
            {
              kind: 'focus_comment',
              label: 'Adicionar referência da tarefa',
              suggestedComment: null,
            },
          ]

    pushFinding(
      'require-task-reference',
      taskRefRule.severity,
      'Referência da tarefa ausente no comentário',
      'As regras exigem citar o identificador da tarefa no comentário (ex.: #1234 ou PROJ-123).',
      quickFixes,
    )
  }

  const weekendRule = rules['weekend-work-guard']

  if (weekendRule.severity !== 'off') {
    const entryDayKey = extractLocalDayKey(entry.startDate)
    const utcMs = parseDayKeyToUtcMs(entryDayKey)

    if (utcMs !== null) {
      const weekday = new Date(utcMs).getUTCDay()

      if (weekday === 0 || weekday === 6) {
        pushFinding(
          'weekend-work-guard',
          weekendRule.severity,
          'Entrada de tempo em fim de semana',
          `Entrada de tempo registrada em ${weekday === 0 ? 'domingo' : 'sábado'} (${entryDayKey}). Confirme se este registro é esperado.`,
          [],
        )
      }
    }
  }

  const activeErrorRuleIds: QualityGateRuleId[] = []
  const activeWarningRuleIds: QualityGateRuleId[] = []
  let hasOverriddenError = false

  for (const finding of findings) {
    if (finding.severity === 'error') {
      if (finding.overridden) {
        hasOverriddenError = true
        continue
      }

      activeErrorRuleIds.push(finding.ruleId)
      continue
    }

    activeWarningRuleIds.push(finding.ruleId)
  }

  let status: QualityGateEntryStatus = 'pass'

  if (activeErrorRuleIds.length > 0) {
    status = 'blocked'
  }

  if (status === 'pass' && activeWarningRuleIds.length > 0) {
    status = 'warn'
  }

  if (status === 'pass' && hasOverriddenError) {
    status = 'overridden'
  }

  const isPushBlocked =
    blueprint.enforcement.blockPushOnError && activeErrorRuleIds.length > 0

  return {
    entryId: entry.id,
    contentFingerprint: fingerprint,
    status,
    isPushBlocked,
    findings,
    activeErrorRuleIds,
    activeWarningRuleIds,
    overrideReceipt,
    allowOverrideWithReason: blueprint.enforcement.allowOverrideWithReason,
    minOverrideReasonLength: blueprint.enforcement.minOverrideReasonLength,
  }
}

export function evaluateDayQualityGate(
  dateKey: string,
  entries: readonly QualityGateEntryInput[],
  resolveBlueprintForConnection: (
    connectionInstanceId: string,
  ) => BillingBlueprint | null,
  overridesByEntryId: Readonly<Record<string, QualityGateOverrideReceipt>>,
  options: {
    readonly referenceDateKey?: string
    readonly observedIntervals?: readonly QualityGateObservedInterval[]
  } = {},
): QualityGateDayEvaluation {
  const entriesById: Record<string, QualityGateEntryEvaluation> = {}
  let totalBlocked = 0
  let totalWarnings = 0
  let totalOverridden = 0
  let totalAutoFixable = 0

  for (const entry of entries) {
    const blueprint = resolveBlueprintForConnection(entry.connectionInstanceId)
    const evaluation = evaluateEntryQualityGate(entry, entries, blueprint, {
      referenceDateKey: options.referenceDateKey,
      observedIntervals: options.observedIntervals,
      overrideReceipt: overridesByEntryId[entry.id],
    })

    entriesById[entry.id] = evaluation

    if (evaluation.status === 'blocked') {
      totalBlocked += 1
    }

    if (evaluation.status === 'warn') {
      totalWarnings += 1
    }

    if (evaluation.status === 'overridden') {
      totalOverridden += 1
    }

    const hasSafeAutoFix = evaluation.findings.some(
      (finding) =>
        !finding.overridden &&
        finding.quickFixes.some(
          (fix) =>
            fix.kind === 'round_duration' ||
            fix.kind === 'sanitize_comment' ||
            fix.kind === 'adjust_min_duration' ||
            fix.kind === 'prefix_task_reference',
        ),
    )

    if (hasSafeAutoFix) {
      totalAutoFixable += 1
    }
  }

  return {
    dateKey,
    entriesById,
    totalBlocked,
    totalWarnings,
    totalOverridden,
    totalAutoFixable,
  }
}

function collectExemptActivitiesByRule(
  rules: BillingBlueprintRules,
): Partial<Record<QualityGateRuleId, readonly string[]>> {
  const result: Partial<Record<QualityGateRuleId, readonly string[]>> = {}

  if (
    rules['max-entry-duration'].severity !== 'off' &&
    rules['max-entry-duration'].exemptActivities.length > 0
  ) {
    result['max-entry-duration'] = rules['max-entry-duration'].exemptActivities
  }

  if (
    rules['require-comment'].severity !== 'off' &&
    rules['require-comment'].exemptActivities.length > 0
  ) {
    result['require-comment'] = rules['require-comment'].exemptActivities
  }

  if (
    rules['min-comment-length'].severity !== 'off' &&
    rules['min-comment-length'].exemptActivities.length > 0
  ) {
    result['min-comment-length'] = rules['min-comment-length'].exemptActivities
  }

  if (
    rules['forbidden-vague-terms'].severity !== 'off' &&
    rules['forbidden-vague-terms'].exemptActivities.length > 0
  ) {
    result['forbidden-vague-terms'] =
      rules['forbidden-vague-terms'].exemptActivities
  }

  if (
    rules['require-task-reference'].severity !== 'off' &&
    rules['require-task-reference'].exemptActivities.length > 0
  ) {
    result['require-task-reference'] =
      rules['require-task-reference'].exemptActivities
  }

  return result
}

function summarizeOverridesForAi(
  blueprint: BillingBlueprint,
): readonly QualityGateAiPolicyOverrideSummary[] {
  return blueprint.overrides.map((override) => {
    const relaxedRuleIds: QualityGateRuleId[] = []

    for (const ruleId of ALL_QUALITY_GATE_RULE_IDS) {
      if (override.rules[ruleId] !== undefined) {
        relaxedRuleIds.push(ruleId)
      }
    }

    return {
      name: override.name,
      match: override.match,
      relaxedRuleIds,
    }
  })
}

export function buildQualityGateAiPolicySummary(
  blueprint: BillingBlueprint | null,
): QualityGateAiPolicySummary | null {
  if (
    blueprint === null ||
    !blueprint.enabled ||
    !blueprint.enforcement.injectIntoAiDayClose
  ) {
    return null
  }

  const rules = blueprint.rules
  const taskRefRule = rules['require-task-reference']
  const customRegex =
    taskRefRule.severity !== 'off' &&
    taskRefRule.patternKind === 'custom_regex' &&
    taskRefRule.customRegex &&
    taskRefRule.customRegex.trim().length > 0
      ? taskRefRule.customRegex.trim()
      : null

  return {
    blueprintId: blueprint.id,
    blueprintName: blueprint.name,
    maxEntryMinutes:
      rules['max-entry-duration'].severity !== 'off'
        ? rules['max-entry-duration'].maxMinutes
        : null,
    minEntryMinutes:
      rules['min-entry-duration'].severity !== 'off'
        ? rules['min-entry-duration'].minMinutes
        : null,
    maxDailyHours:
      rules['max-daily-hours'].severity !== 'off'
        ? rules['max-daily-hours'].maxHours
        : null,
    roundingIncrementMinutes:
      rules['rounding-increment'].severity !== 'off'
        ? rules['rounding-increment'].incrementMinutes
        : null,
    roundingPolicy:
      rules['rounding-increment'].severity !== 'off'
        ? rules['rounding-increment'].policy
        : null,
    requireComment: rules['require-comment'].severity !== 'off',
    minCommentLength:
      rules['min-comment-length'].severity !== 'off'
        ? rules['min-comment-length'].minChars
        : null,
    forbiddenVagueTerms:
      rules['forbidden-vague-terms'].severity !== 'off'
        ? rules['forbidden-vague-terms'].exactTerms
        : [],
    privacyGuards:
      rules['privacy-forbidden-patterns'].severity !== 'off'
        ? {
            blockFilePaths: rules['privacy-forbidden-patterns'].blockFilePaths,
            blockUrls: rules['privacy-forbidden-patterns'].blockUrls,
            blockCommitHashes:
              rules['privacy-forbidden-patterns'].blockCommitHashes,
            blockSqlPatterns:
              rules['privacy-forbidden-patterns'].blockSqlPatterns,
            customBlockedTerms:
              rules['privacy-forbidden-patterns'].customBlockedTerms,
          }
        : null,
    blockedTaskStatuses:
      rules['disallow-task-statuses'].severity !== 'off'
        ? rules['disallow-task-statuses'].blockedStatuses
        : [],
    requireTaskReference:
      taskRefRule.severity !== 'off' ? taskRefRule.patternKind : null,
    requireTaskReferenceCustomRegex: customRegex,
    multiTaskNarrative:
      rules['multi-task-narrative'].severity !== 'off'
        ? {
            minDurationMinutes:
              rules['multi-task-narrative'].minDurationMinutes,
            maxSeparators: rules['multi-task-narrative'].maxSeparators,
            separators: rules['multi-task-narrative'].separators,
          }
        : null,
    exemptActivitiesByRule: collectExemptActivitiesByRule(rules),
    retroactiveWindow:
      rules['retroactive-window'].severity !== 'off'
        ? {
            maxPastDays: rules['retroactive-window'].maxPastDays,
            monthlyCutoffDay: rules['retroactive-window'].monthlyCutoffDay,
          }
        : null,
    weekendWorkGuard: rules['weekend-work-guard'].severity !== 'off',
    overrides: summarizeOverridesForAi(blueprint),
  }
}
