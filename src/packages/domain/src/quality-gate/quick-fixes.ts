import { compileUserRegexLiteral, parseRegexLiteral } from './regex-pattern'
import type {
  PrivacyForbiddenPatternsRuleConfig,
  QualityGateEntryInput,
  QualityGateObservedInterval,
  QualityGateSplitPart,
  RoundingIncrementMinutes,
  RoundingPolicy,
} from './types'

const WINDOWS_PATH_PATTERN = /\b[A-Za-z]:\\(?:[^\s,;)]+\\)*[^\s,;)]+/g
const UNIX_PATH_PATTERN =
  /(?:^|\s)(\/(?:Users|home|var|etc|opt|srv|mnt|tmp|app)\/[^\s,;)]+)/g
const URL_PATTERN = /\bhttps?:\/\/[^\s,;)]+/gi
const COMMIT_HASH_PATTERN =
  /\b(?:commit\s+[a-f0-9]{7,40}|(?=[a-f0-9]*[a-f])(?=[a-f0-9]*\d)[a-f0-9]{10,40})\b/gi
const SQL_STATEMENT_PATTERN =
  /\b(?:SELECT\s+.+?\s+FROM\s+[\w."`[\]]+|INSERT\s+INTO\s+[\w."`[\]]+|UPDATE\s+[\w."`[\]]+\s+SET|DELETE\s+FROM\s+[\w."`[\]]+|DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?[\w."`[\]]+|ALTER\s+TABLE\s+[\w."`[\]]+)\b/gi

export interface SensitiveMatchResult {
  readonly matchedTokens: readonly string[]
  readonly sanitizedComment: string
}

export function formatMinutesCompact(totalMinutes: number): string {
  const safeMinutes = Math.max(0, Math.round(totalMinutes))
  const hours = Math.floor(safeMinutes / 60)
  const minutes = safeMinutes % 60

  if (hours === 0) {
    return `${minutes}m`
  }

  if (minutes === 0) {
    return `${hours}h`
  }

  return `${hours}h ${String(minutes).padStart(2, '0')}m`
}

export function computeEndDateIso(
  startDateIso: string,
  durationSeconds: number,
): string | null {
  const startMs = Date.parse(startDateIso)

  if (!Number.isFinite(startMs)) {
    return null
  }

  return new Date(startMs + Math.max(0, durationSeconds) * 1000).toISOString()
}

export function computeRoundedDurationSeconds(
  durationSeconds: number,
  incrementMinutes: RoundingIncrementMinutes,
  policy: RoundingPolicy,
): number {
  const incrementSeconds = incrementMinutes * 60

  if (durationSeconds <= 0) {
    return incrementSeconds
  }

  const ratio = durationSeconds / incrementSeconds

  if (policy === 'up') {
    return Math.max(incrementSeconds, Math.ceil(ratio) * incrementSeconds)
  }

  if (policy === 'down') {
    return Math.max(incrementSeconds, Math.floor(ratio) * incrementSeconds)
  }

  return Math.max(incrementSeconds, Math.round(ratio) * incrementSeconds)
}

export function isDurationAlignedWithIncrement(
  durationSeconds: number,
  incrementMinutes: RoundingIncrementMinutes,
  toleranceSeconds: number,
): boolean {
  if (durationSeconds <= 0) {
    return true
  }

  const incrementSeconds = incrementMinutes * 60
  const remainder = durationSeconds % incrementSeconds
  const distanceToBoundary = Math.min(remainder, incrementSeconds - remainder)
  return distanceToBoundary <= toleranceSeconds
}

function collectRegexMatches(
  text: string,
  pattern: RegExp,
  matches: string[],
): string {
  const cloned = new RegExp(pattern.source, pattern.flags)
  return text.replace(cloned, (fullMatch) => {
    const trimmed = fullMatch.trim()

    if (trimmed.length > 0) {
      matches.push(trimmed)
    }

    return ''
  })
}

function removeLiteralTermCaseInsensitive(
  text: string,
  term: string,
  matches: string[],
): string {
  const needle = term.trim().toLowerCase()

  if (needle.length === 0) {
    return text
  }

  let cursor = 0
  let result = ''
  const lower = text.toLowerCase()

  while (cursor < text.length) {
    const foundIndex = lower.indexOf(needle, cursor)

    if (foundIndex === -1) {
      result += text.slice(cursor)
      break
    }

    matches.push(text.slice(foundIndex, foundIndex + needle.length))
    result += text.slice(cursor, foundIndex)
    cursor = foundIndex + needle.length
  }

  return result
}

function cleanSanitizedSpacing(text: string): string {
  return text
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/^[\s,;:-]+|[\s,;:-]+$/g, '')
    .trim()
}

export function detectAndSanitizeSensitiveText(
  comment: string,
  rule: PrivacyForbiddenPatternsRuleConfig,
): SensitiveMatchResult {
  const matches: string[] = []
  let sanitized = comment

  if (rule.blockUrls) {
    sanitized = collectRegexMatches(sanitized, URL_PATTERN, matches)
  }

  if (rule.blockFilePaths) {
    sanitized = collectRegexMatches(sanitized, WINDOWS_PATH_PATTERN, matches)
    sanitized = collectRegexMatches(sanitized, UNIX_PATH_PATTERN, matches)
  }

  if (rule.blockCommitHashes) {
    sanitized = collectRegexMatches(sanitized, COMMIT_HASH_PATTERN, matches)
  }

  if (rule.blockSqlPatterns) {
    sanitized = collectRegexMatches(sanitized, SQL_STATEMENT_PATTERN, matches)
  }

  for (const customTerm of rule.customBlockedTerms) {
    if (parseRegexLiteral(customTerm) !== null) {
      const regex = compileUserRegexLiteral(customTerm, true)

      if (regex !== null) {
        sanitized = collectRegexMatches(sanitized, regex, matches)
      }

      continue
    }

    sanitized = removeLiteralTermCaseInsensitive(sanitized, customTerm, matches)
  }

  const uniqueTokens = [...new Set(matches)]

  return {
    matchedTokens: uniqueTokens,
    sanitizedComment: cleanSanitizedSpacing(sanitized),
  }
}

function splitCommentNarratives(
  comment: string,
  partCount: number,
  separators: readonly string[],
): string[] {
  const trimmed = comment.trim()

  if (trimmed.length === 0) {
    return Array.from({ length: partCount }, () => '')
  }

  for (const separator of separators) {
    let fragments: string[] = []

    if (parseRegexLiteral(separator) !== null) {
      const regex = compileUserRegexLiteral(separator)

      if (regex !== null) {
        fragments = trimmed
          .split(regex)
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
      }
    }

    if (fragments.length === 0 && trimmed.includes(separator)) {
      fragments = trimmed
        .split(separator)
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
    }

    if (fragments.length >= partCount) {
      const grouped: string[] = []
      const baseSize = Math.floor(fragments.length / partCount)
      const remainder = fragments.length % partCount
      let offset = 0

      for (let index = 0; index < partCount; index += 1) {
        const size = baseSize + (index < remainder ? 1 : 0)
        grouped.push(fragments.slice(offset, offset + size).join(' — '))
        offset += size
      }

      return grouped
    }
  }

  const numberedParts: string[] = []

  for (let index = 0; index < partCount; index += 1) {
    numberedParts.push(`${trimmed} (parte ${index + 1}/${partCount})`)
  }

  return numberedParts
}

function findObservedMidpointSplitMs(
  startMs: number,
  endMs: number,
  observedIntervals: readonly QualityGateObservedInterval[],
): number | null {
  if (observedIntervals.length < 2) {
    return null
  }

  const targetMidMs = startMs + (endMs - startMs) / 2
  const minEdgeOffsetMs = Math.min(30 * 60 * 1000, (endMs - startMs) * 0.2)
  const relevant = observedIntervals
    .map((item) => ({
      startMs: Date.parse(item.startIso),
      endMs: Date.parse(item.endIso),
    }))
    .filter(
      (item) =>
        Number.isFinite(item.startMs) &&
        Number.isFinite(item.endMs) &&
        item.endMs > startMs &&
        item.startMs < endMs,
    )
    .sort((left, right) => left.startMs - right.startMs)

  let bestGapCenterMs: number | null = null
  let bestDistanceMs = Number.POSITIVE_INFINITY

  for (let index = 0; index + 1 < relevant.length; index += 1) {
    const current = relevant[index]
    const next = relevant[index + 1]

    if (current === undefined || next === undefined) {
      continue
    }

    if (next.startMs <= current.endMs) {
      continue
    }

    const gapCenter = Math.round((current.endMs + next.startMs) / 2)

    if (
      gapCenter <= startMs + minEdgeOffsetMs ||
      gapCenter >= endMs - minEdgeOffsetMs
    ) {
      continue
    }

    const distance = Math.abs(gapCenter - targetMidMs)

    if (distance < bestDistanceMs) {
      bestDistanceMs = distance
      bestGapCenterMs = gapCenter
    }
  }

  return bestGapCenterMs
}

export function buildSplitEntryParts(
  entry: QualityGateEntryInput,
  maxMinutes: number,
  separators: readonly string[],
  observedIntervals: readonly QualityGateObservedInterval[] = [],
): QualityGateSplitPart[] {
  const safeMaxSeconds = Math.max(900, maxMinutes * 60)
  const totalSeconds = Math.max(60, Math.round(entry.durationSeconds))
  const partCount = Math.max(2, Math.ceil(totalSeconds / safeMaxSeconds))
  const startMs = Date.parse(entry.startDate)

  if (!Number.isFinite(startMs)) {
    return []
  }

  const effectiveStartMs = startMs
  const narratives = splitCommentNarratives(
    entry.comments,
    partCount,
    separators,
  )

  if (partCount === 2 && observedIntervals.length >= 2) {
    const endMs = effectiveStartMs + totalSeconds * 1000
    const gapMs = findObservedMidpointSplitMs(
      effectiveStartMs,
      endMs,
      observedIntervals,
    )

    if (gapMs !== null) {
      const firstSeconds = Math.max(
        60,
        Math.round((gapMs - effectiveStartMs) / 1000),
      )
      const secondSeconds = Math.max(60, totalSeconds - firstSeconds)

      if (firstSeconds <= safeMaxSeconds && secondSeconds <= safeMaxSeconds) {
        const firstNarrative = narratives[0] !== undefined ? narratives[0] : ''
        const secondNarrative = narratives[1] !== undefined ? narratives[1] : ''

        return [
          {
            startDate: new Date(effectiveStartMs).toISOString(),
            endDate: new Date(
              effectiveStartMs + firstSeconds * 1000,
            ).toISOString(),
            durationSeconds: firstSeconds,
            comments: firstNarrative,
          },
          {
            startDate: new Date(
              effectiveStartMs + firstSeconds * 1000,
            ).toISOString(),
            endDate: new Date(
              effectiveStartMs + (firstSeconds + secondSeconds) * 1000,
            ).toISOString(),
            durationSeconds: secondSeconds,
            comments: secondNarrative,
          },
        ]
      }
    }
  }

  const basePartSeconds = Math.floor(totalSeconds / partCount)
  const remainderSeconds = totalSeconds - basePartSeconds * partCount
  const parts: QualityGateSplitPart[] = []
  let cursorMs = effectiveStartMs

  for (let index = 0; index < partCount; index += 1) {
    const durationSeconds =
      basePartSeconds + (index === partCount - 1 ? remainderSeconds : 0)
    const nextMs = cursorMs + durationSeconds * 1000
    const commentForPart =
      narratives[index] !== undefined ? narratives[index] : ''

    parts.push({
      startDate: new Date(cursorMs).toISOString(),
      endDate: new Date(nextMs).toISOString(),
      durationSeconds,
      comments: commentForPart,
    })

    cursorMs = nextMs
  }

  return parts
}

export function buildSuggestedCommentFromTask(
  entry: QualityGateEntryInput,
): string | null {
  const cleanTitle = entry.taskTitle ? entry.taskTitle.trim() : ''

  if (cleanTitle.length === 0) {
    return null
  }

  const compactTitle =
    cleanTitle.length > 100
      ? `${cleanTitle.slice(0, 97).trim()}...`
      : cleanTitle
  const activity = entry.activityName ? entry.activityName.trim() : ''

  if (activity.length > 0) {
    return `${activity} em ${compactTitle}`
  }

  return `Atuação em ${compactTitle}`
}

export function buildPrefixedTaskReferenceComment(
  entry: QualityGateEntryInput,
): string | null {
  const cleanTaskId = entry.taskId.trim()

  if (cleanTaskId.length === 0) {
    return null
  }

  const formattedReference = /^\d+$/.test(cleanTaskId)
    ? `#${cleanTaskId}`
    : cleanTaskId
  const trimmedComment = entry.comments.trim()

  if (trimmedComment.length === 0) {
    const suggested = buildSuggestedCommentFromTask(entry)

    if (suggested !== null) {
      return `${formattedReference} — ${suggested}`
    }

    return formattedReference
  }

  return `${formattedReference} — ${trimmedComment}`
}
