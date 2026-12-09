import type {
  CodeReviewItemDetailDTO,
  CodeReviewItemDTO,
} from '@rastrokit/application'

import { parseUserRegExp } from './code-review-correlation'

export type TaskTargetField = 'title' | 'branch' | 'description' | 'commits'

export interface CodeReviewTasksConfig {
  readonly enableHashNumber: boolean
  readonly enableTicketKey: boolean
  readonly enableDescriptionIssueRef: boolean
  readonly targets: readonly TaskTargetField[]
  readonly customRegex: string
  readonly customPrefix: string
}

export const DEFAULT_TASKS_CONFIG: CodeReviewTasksConfig = {
  enableHashNumber: true,
  enableTicketKey: true,
  enableDescriptionIssueRef: true,
  targets: ['title', 'branch', 'description', 'commits'],
  customRegex: '',
  customPrefix: '',
}

export interface ExtractedTaskRef {
  readonly displayKey: string
  readonly lookupId: string
}

const HASH_GLOBAL_RE = /#(\d{2,8})\b/g
const TICKET_KEY_GLOBAL_RE = /\b([A-Z]{2,10}-\d{1,8})\b/gi
const BRANCH_NUM_GLOBAL_RE = /(?:^|[\s([/#-])#?(\d{3,8})(?:$|[\s)\]/,.:_-])/g
const ISSUE_URL_GLOBAL_RE = /\/issues\/(\d{2,8})\b/gi

export function normalizeTaskLookupId(displayKey: string): string {
  const trimmed = displayKey.trim()
  if (trimmed.startsWith('#')) return trimmed.slice(1)
  return trimmed
}

function addUniqueRef(
  out: ExtractedTaskRef[],
  seen: Set<string>,
  displayKey: string,
): void {
  const clean = displayKey.trim()
  if (!clean) return
  const lookupId = normalizeTaskLookupId(clean)
  if (!lookupId) return
  if (seen.has(lookupId)) return
  seen.add(lookupId)
  out.push({ displayKey: clean, lookupId })
}

function collectTargetTexts(
  item: CodeReviewItemDTO,
  detail: CodeReviewItemDetailDTO | null,
  targets: readonly TaskTargetField[],
): Array<{ readonly kind: TaskTargetField; readonly text: string }> {
  const chunks: Array<{
    readonly kind: TaskTargetField
    readonly text: string
  }> = []

  if (targets.includes('title') && item.title) {
    chunks.push({ kind: 'title', text: item.title })
  }
  if (targets.includes('branch') && item.sourceBranch) {
    chunks.push({ kind: 'branch', text: item.sourceBranch })
  }
  if (targets.includes('description') && item.description) {
    chunks.push({ kind: 'description', text: item.description })
  }
  if (targets.includes('commits') && detail && detail.commits.length > 0) {
    const joined = detail.commits
      .map((commit) => `${commit.title}\n${commit.message}`)
      .join('\n')
    if (joined.trim().length > 0) {
      chunks.push({ kind: 'commits', text: joined })
    }
  }

  return chunks
}

export function extractRelatedTaskRefs(
  item: CodeReviewItemDTO,
  detail: CodeReviewItemDetailDTO | null,
  config: CodeReviewTasksConfig,
): readonly ExtractedTaskRef[] {
  const refs: ExtractedTaskRef[] = []
  const seen = new Set<string>()
  const chunks = collectTargetTexts(item, detail, config.targets)

  const parsedCustom = parseUserRegExp(config.customRegex)
  if (parsedCustom.regex) {
    const globalFlags = parsedCustom.regex.flags.includes('g')
      ? parsedCustom.regex.flags
      : `${parsedCustom.regex.flags}g`
    const globalCustom = new RegExp(parsedCustom.regex.source, globalFlags)
    const prefix = config.customPrefix.trim()

    for (const chunk of chunks) {
      globalCustom.lastIndex = 0
      let match = globalCustom.exec(chunk.text)
      while (match) {
        let captured = match[0]
        if (match[1] && match[1].trim().length > 0) {
          captured = match[1]
        }

        const clean = captured.trim()
        if (clean) {
          const formatted =
            prefix && !clean.startsWith(prefix) ? `${prefix}${clean}` : clean
          addUniqueRef(refs, seen, formatted)
        }

        if (match[0].length === 0) break
        match = globalCustom.exec(chunk.text)
      }
    }
  }

  for (const chunk of chunks) {
    if (config.enableTicketKey) {
      TICKET_KEY_GLOBAL_RE.lastIndex = 0
      let match = TICKET_KEY_GLOBAL_RE.exec(chunk.text)
      while (match) {
        if (match[1]) addUniqueRef(refs, seen, match[1].toUpperCase())
        match = TICKET_KEY_GLOBAL_RE.exec(chunk.text)
      }
    }

    if (config.enableHashNumber) {
      HASH_GLOBAL_RE.lastIndex = 0
      let match = HASH_GLOBAL_RE.exec(chunk.text)
      while (match) {
        if (match[1]) addUniqueRef(refs, seen, `#${match[1]}`)
        match = HASH_GLOBAL_RE.exec(chunk.text)
      }

      if (chunk.kind === 'branch') {
        BRANCH_NUM_GLOBAL_RE.lastIndex = 0
        let branchMatch = BRANCH_NUM_GLOBAL_RE.exec(chunk.text)
        while (branchMatch) {
          if (branchMatch[1]) addUniqueRef(refs, seen, `#${branchMatch[1]}`)
          branchMatch = BRANCH_NUM_GLOBAL_RE.exec(chunk.text)
        }
      }
    }

    if (config.enableDescriptionIssueRef) {
      ISSUE_URL_GLOBAL_RE.lastIndex = 0
      let urlMatch = ISSUE_URL_GLOBAL_RE.exec(chunk.text)
      while (urlMatch) {
        if (urlMatch[1]) addUniqueRef(refs, seen, `#${urlMatch[1]}`)
        urlMatch = ISSUE_URL_GLOBAL_RE.exec(chunk.text)
      }
    }
  }

  return refs
}

const STORAGE_PREFIX = 'rastro:code-review:tasks-config:'

function isPlainObject(
  value: object | string | number | boolean | null,
): value is {
  readonly [key: string]: string | boolean | readonly string[] | undefined
} {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export function loadTasksConfig(workspaceId: string): CodeReviewTasksConfig {
  if (typeof window === 'undefined') return DEFAULT_TASKS_CONFIG

  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${workspaceId}`)
    if (!raw) return DEFAULT_TASKS_CONFIG

    const parsed = JSON.parse(raw)
    if (!isPlainObject(parsed)) return DEFAULT_TASKS_CONFIG

    const targets: TaskTargetField[] = []
    const rawTargets = parsed['targets']
    if (Array.isArray(rawTargets)) {
      for (const entry of rawTargets) {
        if (
          entry === 'title' ||
          entry === 'branch' ||
          entry === 'description' ||
          entry === 'commits'
        ) {
          targets.push(entry)
        }
      }
    }

    let enableHashNumber = DEFAULT_TASKS_CONFIG.enableHashNumber
    if (typeof parsed['enableHashNumber'] === 'boolean') {
      enableHashNumber = parsed['enableHashNumber']
    }

    let enableTicketKey = DEFAULT_TASKS_CONFIG.enableTicketKey
    if (typeof parsed['enableTicketKey'] === 'boolean') {
      enableTicketKey = parsed['enableTicketKey']
    }

    let enableDescriptionIssueRef =
      DEFAULT_TASKS_CONFIG.enableDescriptionIssueRef
    if (typeof parsed['enableDescriptionIssueRef'] === 'boolean') {
      enableDescriptionIssueRef = parsed['enableDescriptionIssueRef']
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
      targets: targets.length > 0 ? targets : DEFAULT_TASKS_CONFIG.targets,
      customRegex,
      customPrefix,
    }
  } catch {
    return DEFAULT_TASKS_CONFIG
  }
}

export function saveTasksConfig(
  workspaceId: string,
  config: CodeReviewTasksConfig,
): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(
    `${STORAGE_PREFIX}${workspaceId}`,
    JSON.stringify(config),
  )
}
