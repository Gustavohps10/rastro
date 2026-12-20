import { format, parseISO } from 'date-fns'
import {
  Activity,
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Ban,
  BarChart2,
  BookOpen,
  Boxes,
  Briefcase,
  Bug,
  CalendarCheck,
  CheckCircle,
  CheckSquare,
  ClipboardCheck,
  Clock,
  Code,
  Code2,
  Coffee,
  Compass,
  Cpu,
  Database,
  Eye,
  File,
  FileCode,
  FileText,
  Flame,
  FlaskConical,
  Folder,
  FolderGit2,
  GitBranch,
  GitCommit,
  GitMerge,
  GitPullRequest,
  GraduationCap,
  Handshake,
  Hash,
  HelpCircle,
  History,
  icons,
  Inbox,
  Laptop,
  Layers,
  LifeBuoy,
  ListTodo,
  MessageSquare,
  MinusCircle,
  Monitor,
  Package,
  Palette,
  Play,
  Rocket,
  Search,
  SearchCode,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  Tag,
  Target,
  Terminal,
  TerminalSquare,
  TestTube,
  Timer,
  UserCog,
  Users,
  Workflow,
  Wrench,
  Zap,
} from 'lucide-react'
import type { ElementType } from 'react'

import { Row } from '@/components/time-entries-table/columns'

export interface SuggestionRow extends Row {
  isSuggestion?: boolean
  isDraft?: boolean
  subRows?: SuggestionRow[]
}

export const decimalToHMS = (decimalHours: number): string => {
  const totalSeconds = Math.round(decimalHours * 3600)
  const h = Math.floor(totalSeconds / 3600)
    .toString()
    .padStart(2, '0')
  const m = Math.floor((totalSeconds % 3600) / 60)
    .toString()
    .padStart(2, '0')
  const s = (totalSeconds % 60).toString().padStart(2, '0')
  return `${h}:${m}:${s}`
}

export const formatSecondsToHMDisplay = (totalSeconds: number): string => {
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  return `${h}h ${m.toString().padStart(2, '0')}m`
}

export const formatHours = (decimalHours: number): string => {
  const totalSeconds = Math.round((decimalHours || 0) * 3600)
  return formatSecondsToHMDisplay(totalSeconds)
}

export const activityIconMap: Record<string, ElementType> = {
  Activity,
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Ban,
  BarChart2,
  BookOpen,
  Boxes,
  Briefcase,
  Bug,
  Bugfix: Bug,
  CalendarCheck,
  CheckCircle,
  CheckSquare,
  ClipboardCheck,
  Clock,
  Code,
  Code2,
  Coding: Code,
  CodeReview: GitMerge,
  Coffee,
  Compass,
  Cpu,
  Database,
  Design: Palette,
  Dev: Code,
  Development: Code,
  Eye,
  File,
  FileCode,
  FileText,
  Flame,
  FlaskConical,
  Folder,
  FolderGit2,
  GitBranch,
  GitCommit,
  GitMerge,
  GitPullRequest,
  GraduationCap,
  Handshake,
  Hash,
  HelpCircle,
  History,
  Inbox,
  Laptop,
  Layers,
  LifeBuoy,
  ListTodo,
  Meeting: Users,
  MessageSquare,
  MinusCircle,
  Monitor,
  Package,
  Palette,
  Play,
  Review: Eye,
  Rocket,
  Search,
  SearchCode,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  Tag,
  Target,
  Terminal,
  TerminalSquare,
  Testing: TestTube,
  TestTube,
  Timer,
  UserCog,
  Users,
  Workflow,
  Wrench,
  Zap,
}

const lucideIconsCatalog: Record<string, ElementType> = icons
const activityIconCache = new Map<string, ElementType | undefined>()

export function getActivityIcon(
  iconName?: string | null,
): ElementType | undefined {
  if (!iconName || iconName === 'none') return undefined

  const normalized = iconName.trim()
  if (normalized === '') return undefined

  if (activityIconCache.has(normalized)) {
    return activityIconCache.get(normalized)
  }

  let resolved: ElementType | undefined =
    activityIconMap[normalized] || lucideIconsCatalog[normalized]

  if (!resolved) {
    const pascalName = normalized
      .split(/[-_\s]+/)
      .map(
        (segment) =>
          segment.charAt(0).toUpperCase() + segment.slice(1).toLowerCase(),
      )
      .join('')

    resolved = activityIconMap[pascalName] || lucideIconsCatalog[pascalName]
  }

  if (!resolved) {
    const lowerIcon = normalized.toLowerCase()
    const matchedKey = Object.keys(activityIconMap).find(
      (key) => key.toLowerCase() === lowerIcon,
    )

    if (matchedKey) resolved = activityIconMap[matchedKey]

    if (!resolved) {
      const matchedLucideKey = Object.keys(lucideIconsCatalog).find(
        (key) => key.toLowerCase() === lowerIcon,
      )

      if (matchedLucideKey) resolved = lucideIconsCatalog[matchedLucideKey]
    }
  }

  activityIconCache.set(normalized, resolved)
  return resolved
}

export function getLocalDayKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getEntryLocalDayKey(
  item?: Partial<SuggestionRow> | null,
): string | null {
  if (!item) return null

  const raw = item.startDate || item.createdAt
  if (!raw) return null

  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) {
    const fallback = parseISO(raw)
    if (Number.isNaN(fallback.getTime())) return null

    return getLocalDayKey(fallback)
  }

  return getLocalDayKey(parsed)
}

function getItemTimestamp(item?: Partial<SuggestionRow> | null): number {
  if (!item) return Date.now()

  const raw = item.startDate || item.createdAt
  if (raw) {
    const ms = Date.parse(raw)
    if (!Number.isNaN(ms)) return ms
  }

  return Date.now()
}

export function hasNoTask(item?: Partial<SuggestionRow> | null): boolean {
  if (!item) return true
  const pureId = extractPureTaskId(item.task?.id)
  return pureId === ''
}

export function getItemDateIso(item?: Partial<SuggestionRow> | null): string {
  if (!item) return new Date().toISOString()
  const raw = item.startDate || item.createdAt
  if (raw) {
    try {
      const parsed = parseISO(raw)
      if (!isNaN(parsed.getTime())) {
        return raw
      }
    } catch {
      // fallback
    }
  }
  return new Date().toISOString()
}

export function sortSubRows(items: SuggestionRow[]): SuggestionRow[] {
  const timestamps = new Map<SuggestionRow, number>()
  const unassignedFlags = new Map<SuggestionRow, boolean>()

  for (const item of items) {
    timestamps.set(item, getItemTimestamp(item))
    unassignedFlags.set(item, hasNoTask(item))
  }

  return [...items].sort((a, b) => {
    // 1. Running timers always at the top of the group
    if (a.timeStatus === 'running' && b.timeStatus !== 'running') return -1
    if (a.timeStatus !== 'running' && b.timeStatus === 'running') return 1

    // 2. Paused timers second (top priority)
    if (a.timeStatus === 'paused' && b.timeStatus !== 'paused') return -1
    if (a.timeStatus !== 'paused' && b.timeStatus === 'paused') return 1

    // 3. Drafts being added stay pinned at the top of the list / master group
    const aDraft = Boolean(a.isDraft)
    const bDraft = Boolean(b.isDraft)
    if (aDraft && !bDraft) return -1
    if (!aDraft && bDraft) return 1

    // 4. Unassigned tasks at the top
    const aNoTask = unassignedFlags.get(a)
    const bNoTask = unassignedFlags.get(b)
    if (aNoTask && !bNoTask) return -1
    if (!aNoTask && bNoTask) return 1

    // 5. Pending suggestions above confirmed entries
    const aSuggestion = Boolean(a.isSuggestion)
    const bSuggestion = Boolean(b.isSuggestion)
    if (aSuggestion && !bSuggestion) return -1
    if (!aSuggestion && bSuggestion) return 1

    // 6. Date descending
    return (timestamps.get(b) || 0) - (timestamps.get(a) || 0)
  })
}

export function sortFlatEntries(data: SuggestionRow[]): SuggestionRow[] {
  const cloned = data.map((item) => ({ ...item, subRows: [] }))
  return sortSubRows(cloned)
}

export function groupByIssue(data: SuggestionRow[]): SuggestionRow[] {
  const metadata = data.map((item) => {
    const dateIso = getItemDateIso(item)
    const parsedDate = new Date(dateIso)
    const dayKey = Number.isNaN(parsedDate.getTime())
      ? format(parseISO(dateIso), 'yyyy-MM-dd')
      : getLocalDayKey(parsedDate)
    const pureId = extractPureTaskId(item.task?.id)
    const key = `${dayKey}-${pureId || 'no-task'}`

    return { item, dateIso, key }
  })

  const counts: Record<string, number> = {}
  for (const entry of metadata) {
    counts[entry.key] = (counts[entry.key] || 0) + 1
  }

  const groups: Record<string, SuggestionRow> = {}
  const result: SuggestionRow[] = []

  for (const { item, dateIso, key } of metadata) {
    if (counts[key] <= 1) {
      result.push({ ...item, subRows: [] })
      continue
    }

    if (!groups[key]) {
      groups[key] = {
        ...item,
        id: key,
        startDate: dateIso,
        isSuggestion: false,
        isDraft: false,
        timeStatus: 'finished',
        timeSpent: 0,
        comments: '',
        subRows: [],
      }

      result.push(groups[key])
    }

    if (!item.isSuggestion) {
      groups[key].timeSpent += item.timeSpent
    }

    groups[key].subRows?.push(item)
  }

  // Sort subRows inside each group:
  // Running first, paused second, unassigned at top
  for (const row of result) {
    if (!row.subRows || row.subRows.length === 0) continue

    row.subRows = sortSubRows(row.subRows)

    const hasRunning = row.subRows.some((s) => s.timeStatus === 'running')
    if (hasRunning) {
      row.timeStatus = 'running'
      continue
    }

    const hasPaused = row.subRows.some((s) => s.timeStatus === 'paused')
    if (hasPaused) {
      row.timeStatus = 'paused'
    }
  }

  const timestamps = new Map<SuggestionRow, number>()
  const runningFlags = new Map<SuggestionRow, boolean>()
  const pausedFlags = new Map<SuggestionRow, boolean>()
  const unassignedFlags = new Map<SuggestionRow, boolean>()
  const suggestionFlags = new Map<SuggestionRow, boolean>()

  for (const row of result) {
    timestamps.set(row, getItemTimestamp(row))
    runningFlags.set(
      row,
      row.timeStatus === 'running' ||
        Boolean(row.subRows?.some((s) => s.timeStatus === 'running')),
    )
    pausedFlags.set(
      row,
      row.timeStatus === 'paused' ||
        Boolean(row.subRows?.some((s) => s.timeStatus === 'paused')),
    )
    unassignedFlags.set(row, hasNoTask(row))
    suggestionFlags.set(
      row,
      Boolean(row.isSuggestion) ||
        Boolean(row.subRows?.some((s) => Boolean(s.isSuggestion))),
    )
  }

  // Sort top-level groups and standalone items:
  return result.sort((a, b) => {
    const aHasRunning = runningFlags.get(a)
    const bHasRunning = runningFlags.get(b)
    if (aHasRunning && !bHasRunning) return -1
    if (!aHasRunning && bHasRunning) return 1

    const aHasPaused = pausedFlags.get(a)
    const bHasPaused = pausedFlags.get(b)
    if (aHasPaused && !bHasPaused) return -1
    if (!aHasPaused && bHasPaused) return 1

    const aDraft = Boolean(a.isDraft)
    const bDraft = Boolean(b.isDraft)
    if (aDraft && !bDraft) return -1
    if (!aDraft && bDraft) return 1

    const aNoTask = unassignedFlags.get(a)
    const bNoTask = unassignedFlags.get(b)
    if (aNoTask && !bNoTask) return -1
    if (!aNoTask && bNoTask) return 1

    const aSuggestion = suggestionFlags.get(a)
    const bSuggestion = suggestionFlags.get(b)
    if (aSuggestion && !bSuggestion) return -1
    if (!aSuggestion && bSuggestion) return 1

    return (timestamps.get(b) || 0) - (timestamps.get(a) || 0)
  })
}

export function extractPureTaskId(rawId?: string | null): string {
  if (!rawId) return ''
  const trimmed = rawId.trim()
  if (!trimmed) return ''

  let pureId = trimmed
  if (pureId.includes('::')) {
    const parts = pureId.split('::')
    if (parts[1]) pureId = parts[1]
  }

  if (pureId.startsWith('#')) {
    pureId = pureId.slice(1).trim()
  }

  return pureId
}

export const cleanTaskId = extractPureTaskId
