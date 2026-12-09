import type { CodeReviewItemDTO } from '@rastrokit/application'

export type CorrelationTargetField = 'title' | 'branch' | 'description'

export interface CodeReviewCorrelationConfig {
  readonly enableHashNumber: boolean
  readonly enableTicketKey: boolean
  readonly enableDescriptionIssueRef: boolean
  readonly enableSameBranchFallback: boolean
  readonly customRegex: string
  readonly customTargets: readonly CorrelationTargetField[]
  readonly customPrefix: string
}

export const DEFAULT_CORRELATION_CONFIG: CodeReviewCorrelationConfig = {
  enableHashNumber: true,
  enableTicketKey: true,
  enableDescriptionIssueRef: true,
  enableSameBranchFallback: true,
  customRegex: '',
  customTargets: ['title', 'branch'],
  customPrefix: '',
}

const TICKET_KEY_RE = /\b([A-Z]{2,10}-\d{1,8})\b/i
const HASH_NUMBER_RE = /#(\d{2,8})\b/
const BRANCH_NUMBER_RE = /(?:^|[\s([/#-])#?(\d{3,8})(?:$|[\s)\]/,.:_-])/
const ISSUE_URL_RE = /\/issues\/(\d{2,8})\b/i
const GENERIC_BRANCHES = new Set([
  'main',
  'master',
  'develop',
  'dev',
  'staging',
  'homolog',
  'production',
  'prod',
])

export function parseUserRegExp(pattern: string): {
  readonly regex: RegExp | null
  readonly error: string | null
} {
  const trimmed = pattern.trim()
  if (!trimmed) return { regex: null, error: null }
  if (trimmed.length > 160) {
    return { regex: null, error: 'Regex muito longa (máximo 160 caracteres).' }
  }

  try {
    return { regex: new RegExp(trimmed, 'i'), error: null }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Regex inválida.'
    return { regex: null, error: message }
  }
}

function readTargetValue(
  item: CodeReviewItemDTO,
  target: CorrelationTargetField,
): string {
  if (target === 'title') return item.title
  if (target === 'branch') return item.sourceBranch
  return item.description
}

export function resolveCorrelationKey(
  item: CodeReviewItemDTO,
  config: CodeReviewCorrelationConfig,
  compiledCustom: RegExp | null,
): string | null {
  if (compiledCustom) {
    for (const target of config.customTargets) {
      const text = readTargetValue(item, target)
      if (!text) continue

      const match = compiledCustom.exec(text)
      if (!match) continue

      let captured = match[0]
      if (match[1] && match[1].trim().length > 0) {
        captured = match[1]
      }

      const clean = captured.trim()
      if (!clean) continue

      const prefix = config.customPrefix.trim()
      if (prefix && !clean.startsWith(prefix)) {
        return `${prefix}${clean}`
      }
      return clean
    }
  }

  if (config.enableTicketKey) {
    const titleKey = TICKET_KEY_RE.exec(item.title)
    if (titleKey && titleKey[1]) return titleKey[1].toUpperCase()

    const branchKey = TICKET_KEY_RE.exec(item.sourceBranch)
    if (branchKey && branchKey[1]) return branchKey[1].toUpperCase()
  }

  if (config.enableHashNumber) {
    const titleHash = HASH_NUMBER_RE.exec(item.title)
    if (titleHash && titleHash[1]) return `#${titleHash[1]}`

    const branchNum = BRANCH_NUMBER_RE.exec(item.sourceBranch)
    if (branchNum && branchNum[1]) return `#${branchNum[1]}`
  }

  if (config.enableDescriptionIssueRef && item.description) {
    const urlMatch = ISSUE_URL_RE.exec(item.description)
    if (urlMatch && urlMatch[1]) return `#${urlMatch[1]}`

    const descHash = HASH_NUMBER_RE.exec(item.description)
    if (descHash && descHash[1]) return `#${descHash[1]}`
  }

  if (config.enableSameBranchFallback) {
    const branch = item.sourceBranch.trim().toLowerCase()
    if (branch.length > 0 && !GENERIC_BRANCHES.has(branch)) {
      return `branch:${branch}`
    }
  }

  if (item.correlationKey) return item.correlationKey
  return null
}

export function findRelatedCodeReviewItems(
  selected: CodeReviewItemDTO,
  allItems: readonly CodeReviewItemDTO[],
  config: CodeReviewCorrelationConfig,
): readonly CodeReviewItemDTO[] {
  const { regex } = parseUserRegExp(config.customRegex)
  const targetKey = resolveCorrelationKey(selected, config, regex)
  if (!targetKey) return []

  return allItems.filter((candidate) => {
    if (candidate.id === selected.id) return false
    const candidateKey = resolveCorrelationKey(candidate, config, regex)
    return candidateKey === targetKey
  })
}

const STORAGE_PREFIX = 'rastro:code-review:correlation:'

function isPlainObject(
  value: object | string | number | boolean | null,
): value is {
  readonly [key: string]: string | boolean | readonly string[] | undefined
} {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export function loadCorrelationConfig(
  workspaceId: string,
): CodeReviewCorrelationConfig {
  if (typeof window === 'undefined') return DEFAULT_CORRELATION_CONFIG

  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${workspaceId}`)
    if (!raw) return DEFAULT_CORRELATION_CONFIG

    const parsed = JSON.parse(raw)
    if (!isPlainObject(parsed)) {
      return DEFAULT_CORRELATION_CONFIG
    }

    const targets: CorrelationTargetField[] = []
    const rawTargets = parsed['customTargets']
    if (Array.isArray(rawTargets)) {
      for (const entry of rawTargets) {
        if (
          entry === 'title' ||
          entry === 'branch' ||
          entry === 'description'
        ) {
          targets.push(entry)
        }
      }
    }

    let enableHashNumber = DEFAULT_CORRELATION_CONFIG.enableHashNumber
    if (typeof parsed['enableHashNumber'] === 'boolean') {
      enableHashNumber = parsed['enableHashNumber']
    }

    let enableTicketKey = DEFAULT_CORRELATION_CONFIG.enableTicketKey
    if (typeof parsed['enableTicketKey'] === 'boolean') {
      enableTicketKey = parsed['enableTicketKey']
    }

    let enableDescriptionIssueRef =
      DEFAULT_CORRELATION_CONFIG.enableDescriptionIssueRef
    if (typeof parsed['enableDescriptionIssueRef'] === 'boolean') {
      enableDescriptionIssueRef = parsed['enableDescriptionIssueRef']
    }

    let enableSameBranchFallback =
      DEFAULT_CORRELATION_CONFIG.enableSameBranchFallback
    if (typeof parsed['enableSameBranchFallback'] === 'boolean') {
      enableSameBranchFallback = parsed['enableSameBranchFallback']
    }

    let customRegex = ''
    if (typeof parsed['customRegex'] === 'string') {
      customRegex = parsed['customRegex']
    }

    let customPrefix = ''
    if (typeof parsed['customPrefix'] === 'string') {
      customPrefix = parsed['customPrefix']
    }

    return {
      enableHashNumber,
      enableTicketKey,
      enableDescriptionIssueRef,
      enableSameBranchFallback,
      customRegex,
      customTargets:
        targets.length > 0 ? targets : DEFAULT_CORRELATION_CONFIG.customTargets,
      customPrefix,
    }
  } catch {
    return DEFAULT_CORRELATION_CONFIG
  }
}

export function saveCorrelationConfig(
  workspaceId: string,
  config: CodeReviewCorrelationConfig,
): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(
    `${STORAGE_PREFIX}${workspaceId}`,
    JSON.stringify(config),
  )
}
