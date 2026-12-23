import type {
  LocalCommandRequest,
  LocalCommandResult,
} from '@rastrokit/application'
import type { ViewModel } from '@rastrokit/shared/view-models'

import type { DayCloseAgentKind } from '@/pages/time-entries/lib/day-close-command'

export const MODELS_DEV_API_URL = 'https://models.dev/api.json'
export const MODELS_DEV_CACHE_KEY = 'rastro:models-dev-fast-catalog:v1'
export const MODELS_DEV_CACHE_TTL_MS = 24 * 60 * 60 * 1000
export const FAST_MODELS_CATALOG_QUERY_KEY: readonly string[] = [
  'agent-fast-models-catalog',
]
const MODELS_DEV_FETCH_TIMEOUT_MS = 4000

const TRACKED_PROVIDERS: readonly string[] = [
  'openai',
  'anthropic',
  'opencode',
  'antigravity',
]

const EXCLUDED_MODEL_ID_PATTERN =
  /-(healthcare|audio|realtime|tts|transcribe|image|search|embedding)/i

export interface FastCatalogModel {
  readonly id: string
  readonly family: string
  readonly releaseDate: string
  readonly status: string
  readonly toolCall: boolean
  readonly structuredOutput: boolean
  readonly costInput: number
  readonly costOutput: number
}

export type FastModelsCatalog = Readonly<
  Record<string, readonly FastCatalogModel[]>
>

export type LocalModelsCommandRunner = (
  request: LocalCommandRequest,
) => Promise<ViewModel<LocalCommandResult>>

export interface EnsureFastModelsCatalogOptions {
  readonly nowMs?: number
  readonly runLocalCommand?: LocalModelsCommandRunner
}

interface CachedFastCatalogPayload {
  readonly fetchedAt: number
  readonly providers: FastModelsCatalog
}

type JsonScalarOrObject = object | string | number | boolean | null | undefined

let inMemoryCatalog: CachedFastCatalogPayload | null = null
let activeFetchPromise: Promise<FastModelsCatalog | null> | null = null

function isPlainObject(value: JsonScalarOrObject): value is object {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function getProperty(obj: object, targetKey: string): JsonScalarOrObject {
  for (const [key, value] of Object.entries(obj)) {
    if (key === targetKey) {
      return value
    }
  }

  return undefined
}

function readStringProp(
  obj: object,
  targetKey: string,
  fallback: string,
): string {
  const value = getProperty(obj, targetKey)
  if (typeof value === 'string') {
    return value
  }

  return fallback
}

function readBooleanProp(
  obj: object,
  targetKey: string,
  fallback: boolean,
): boolean {
  const value = getProperty(obj, targetKey)
  if (typeof value === 'boolean') {
    return value
  }

  return fallback
}

function readFiniteNumberProp(obj: object, targetKey: string): number | null {
  const value = getProperty(obj, targetKey)
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  return null
}

function parseApiModelEntry(
  modelId: string,
  rawModel: JsonScalarOrObject,
): FastCatalogModel | null {
  if (!isPlainObject(rawModel)) {
    return null
  }

  const rawCost = getProperty(rawModel, 'cost')
  if (!isPlainObject(rawCost)) {
    return null
  }

  const costOutput = readFiniteNumberProp(rawCost, 'output')
  if (costOutput === null || costOutput < 0) {
    return null
  }

  const rawInput = readFiniteNumberProp(rawCost, 'input')
  let costInput = costOutput
  if (rawInput !== null && rawInput >= 0) {
    costInput = rawInput
  }

  const id = readStringProp(rawModel, 'id', modelId).trim()
  if (id.length === 0) {
    return null
  }

  return {
    id,
    family: readStringProp(rawModel, 'family', ''),
    releaseDate: readStringProp(rawModel, 'release_date', ''),
    status: readStringProp(rawModel, 'status', ''),
    toolCall: readBooleanProp(rawModel, 'tool_call', true),
    structuredOutput: readBooleanProp(rawModel, 'structured_output', false),
    costInput,
    costOutput,
  }
}

function parseCachedModelEntry(
  rawModel: JsonScalarOrObject,
): FastCatalogModel | null {
  if (!isPlainObject(rawModel)) {
    return null
  }

  const id = readStringProp(rawModel, 'id', '').trim()
  const costInput = readFiniteNumberProp(rawModel, 'costInput')
  const costOutput = readFiniteNumberProp(rawModel, 'costOutput')

  if (id.length === 0 || costInput === null || costOutput === null) {
    return null
  }

  return {
    id,
    family: readStringProp(rawModel, 'family', ''),
    releaseDate: readStringProp(rawModel, 'releaseDate', ''),
    status: readStringProp(rawModel, 'status', ''),
    toolCall: readBooleanProp(rawModel, 'toolCall', true),
    structuredOutput: readBooleanProp(rawModel, 'structuredOutput', false),
    costInput,
    costOutput,
  }
}

export function extractCompactCatalog(
  rawApiRoot: JsonScalarOrObject,
): FastModelsCatalog {
  if (!isPlainObject(rawApiRoot)) {
    return {}
  }

  const result: Record<string, FastCatalogModel[]> = {}

  for (const providerId of TRACKED_PROVIDERS) {
    const rawProvider = getProperty(rawApiRoot, providerId)
    if (!isPlainObject(rawProvider)) {
      continue
    }

    const rawModels = getProperty(rawProvider, 'models')
    if (!isPlainObject(rawModels)) {
      continue
    }

    const parsedModels: FastCatalogModel[] = []

    for (const [modelKey, rawModel] of Object.entries(rawModels)) {
      const parsed = parseApiModelEntry(modelKey, rawModel)
      if (parsed) {
        parsedModels.push(parsed)
      }
    }

    if (parsedModels.length > 0) {
      result[providerId] = parsedModels
    }
  }

  return result
}

function hasDatedSuffix(modelId: string): boolean {
  return /-\d{8}$/.test(modelId)
}

function compareFastModelCandidates(
  left: FastCatalogModel,
  right: FastCatalogModel,
): number {
  if (left.costOutput !== right.costOutput) {
    return left.costOutput - right.costOutput
  }

  if (left.costInput !== right.costInput) {
    return left.costInput - right.costInput
  }

  const dateOrder = right.releaseDate.localeCompare(left.releaseDate)
  if (dateOrder !== 0) {
    return dateOrder
  }

  const leftDated = hasDatedSuffix(left.id) ? 1 : 0
  const rightDated = hasDatedSuffix(right.id) ? 1 : 0
  if (leftDated !== rightDated) {
    return leftDated - rightDated
  }

  return left.id.localeCompare(right.id)
}

export function selectCheapestFastModel(
  catalog: FastModelsCatalog,
  providerId: string,
): FastCatalogModel | null {
  const models = catalog[providerId]
  if (!models || models.length === 0) {
    return null
  }

  const allowZeroCost = providerId === 'opencode'
  const validCandidates: FastCatalogModel[] = []

  for (const model of models) {
    if (model.status === 'deprecated' || !model.toolCall) {
      continue
    }

    if (!allowZeroCost && model.costOutput <= 0) {
      continue
    }

    if (
      EXCLUDED_MODEL_ID_PATTERN.test(model.id) ||
      model.family.toLowerCase().includes('embedding')
    ) {
      continue
    }

    validCandidates.push(model)
  }

  if (validCandidates.length === 0) {
    return null
  }

  const structuredCandidates = validCandidates.filter(
    (model) => model.structuredOutput,
  )
  let pool = validCandidates
  if (structuredCandidates.length > 0) {
    pool = structuredCandidates
  }

  const sorted = [...pool].sort(compareFastModelCandidates)
  const [cheapest] = sorted
  if (!cheapest) {
    return null
  }

  return cheapest
}

export function resolveFastPresetCommand(
  kind: DayCloseAgentKind,
  catalog: FastModelsCatalog | null,
): string {
  switch (kind) {
    case 'codex': {
      if (!catalog) return 'codex'
      const model = selectCheapestFastModel(catalog, 'openai')
      if (!model) return 'codex'
      return `codex --model ${model.id}`
    }

    case 'claude': {
      if (!catalog) return 'claude'
      const model = selectCheapestFastModel(catalog, 'anthropic')
      if (!model) return 'claude'
      return `claude --model ${model.id}`
    }

    case 'opencode': {
      if (!catalog) return 'opencode'
      const model = selectCheapestFastModel(catalog, 'opencode')
      if (!model) return 'opencode'
      return `opencode --model opencode/${model.id}`
    }

    case 'agy': {
      if (!catalog) return 'agy'
      const model = selectCheapestFastModel(catalog, 'antigravity')
      if (!model) return 'agy'
      return `agy --model ${model.id}`
    }

    case 'custom':
      return ''
  }
}

function readCachedPayloadFromStorage(): CachedFastCatalogPayload | null {
  if (typeof window === 'undefined') {
    return null
  }

  try {
    const raw = window.localStorage.getItem(MODELS_DEV_CACHE_KEY)
    if (!raw) {
      return null
    }

    const parsed: JsonScalarOrObject = JSON.parse(raw)
    if (!isPlainObject(parsed)) {
      return null
    }

    const fetchedAt = readFiniteNumberProp(parsed, 'fetchedAt')
    const rawProviders = getProperty(parsed, 'providers')
    if (fetchedAt === null || !isPlainObject(rawProviders)) {
      return null
    }

    const providers: Record<string, FastCatalogModel[]> = {}

    for (const [providerId, rawList] of Object.entries(rawProviders)) {
      if (!Array.isArray(rawList)) {
        continue
      }

      const items: FastCatalogModel[] = []

      for (const item of rawList) {
        const model = parseCachedModelEntry(item)
        if (model) {
          items.push(model)
        }
      }

      if (items.length > 0) {
        providers[providerId] = items
      }
    }

    return { fetchedAt, providers }
  } catch {
    return null
  }
}

function writeCachedPayloadToStorage(payload: CachedFastCatalogPayload): void {
  if (typeof window === 'undefined') {
    return
  }

  try {
    window.localStorage.setItem(MODELS_DEV_CACHE_KEY, JSON.stringify(payload))
  } catch {
    // Cache persistence is best-effort.
  }
}

export function getCachedFastModelsCatalog(): FastModelsCatalog | null {
  if (inMemoryCatalog) {
    return inMemoryCatalog.providers
  }

  const stored = readCachedPayloadFromStorage()
  if (stored) {
    inMemoryCatalog = stored
    return stored.providers
  }

  return null
}

export function getCachedFastModelsCatalogUpdatedAt(): number {
  let cached = inMemoryCatalog
  if (!cached) {
    cached = readCachedPayloadFromStorage()
  }

  if (!cached) {
    return 0
  }

  if (cached.providers['antigravity'] === undefined) {
    return 0
  }

  return cached.fetchedAt
}

export function resetFastModelsCatalogCacheForTests(): void {
  inMemoryCatalog = null
  activeFetchPromise = null
}

function scoreAgyModelCost(modelId: string, label: string): number {
  const combined = `${modelId} ${label}`.toLowerCase()

  if (combined.includes('orchestrator') || combined.includes('xhigh')) {
    return 60
  }

  if (combined.includes('opus')) {
    return 40
  }

  if (combined.includes('high')) {
    return 30
  }

  if (combined.includes('medium')) {
    return 15
  }

  if (combined.includes('flash') || combined.includes('lite')) {
    if (combined.includes('low')) return 0.05
    return 0.2
  }

  if (combined.includes('low')) {
    if (combined.includes('hydrogen')) return 0.1
    if (combined.includes('helium')) return 0.15
    if (combined.includes('gemini')) return 0.25
    return 1.0
  }

  return 20
}

export function parseAgyModelsOutput(stdout: string): FastCatalogModel[] {
  const models: FastCatalogModel[] = []
  const seen = new Set<string>()

  for (const rawLine of stdout.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (trimmed.length === 0) {
      continue
    }

    const parts = trimmed.split(/\s+/)
    const [id] = parts
    if (!id || !/^[a-z0-9][a-z0-9._-]+$/i.test(id)) {
      continue
    }

    if (seen.has(id)) {
      continue
    }

    seen.add(id)
    const label = parts.slice(1).join(' ')
    const cost = scoreAgyModelCost(id, label)

    models.push({
      id,
      family: 'antigravity',
      releaseDate: '',
      status: '',
      toolCall: true,
      structuredOutput: true,
      costInput: cost,
      costOutput: cost,
    })
  }

  return models
}

function createUuid(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID()
  }

  return '00000000-0000-4000-8000-000000000000'
}

async function discoverAgyModels(
  runLocalCommand: LocalModelsCommandRunner,
): Promise<readonly FastCatalogModel[] | null> {
  try {
    const runId = createUuid()
    const result = await runLocalCommand({
      runId,
      executable: 'agy',
      args: ['models'],
      stdin: '',
    })

    if (!result.isSuccess || !result.data || result.data.exitCode !== 0) {
      return null
    }

    const parsed = parseAgyModelsOutput(result.data.stdout)
    if (parsed.length === 0) {
      return null
    }

    return parsed
  } catch {
    return null
  }
}

export async function ensureFastModelsCatalog(
  options: EnsureFastModelsCatalogOptions = {},
): Promise<FastModelsCatalog | null> {
  const nowMs = options.nowMs !== undefined ? options.nowMs : Date.now()

  let existing = inMemoryCatalog
  if (!existing) {
    existing = readCachedPayloadFromStorage()
  }

  if (existing) {
    inMemoryCatalog = existing
    const isFresh = nowMs - existing.fetchedAt < MODELS_DEV_CACHE_TTL_MS
    const needsAgyDiscovery =
      options.runLocalCommand !== undefined &&
      existing.providers['antigravity'] === undefined

    if (isFresh && !needsAgyDiscovery) {
      return existing.providers
    }
  }

  if (activeFetchPromise) {
    return activeFetchPromise
  }

  activeFetchPromise = (async () => {
    let nextProviders: Record<string, readonly FastCatalogModel[]> = {}
    if (existing) {
      nextProviders = { ...existing.providers }
    }

    let updated = false
    const isCacheStale =
      !existing || nowMs - existing.fetchedAt >= MODELS_DEV_CACHE_TTL_MS

    if (isCacheStale && typeof fetch === 'function') {
      try {
        const response = await fetch(MODELS_DEV_API_URL, {
          signal: AbortSignal.timeout(MODELS_DEV_FETCH_TIMEOUT_MS),
        })

        if (response.ok) {
          const rawJson: JsonScalarOrObject = await response.json()
          const remoteProviders = extractCompactCatalog(rawJson)
          if (Object.keys(remoteProviders).length > 0) {
            nextProviders = {
              ...nextProviders,
              ...remoteProviders,
            }
            updated = true
          }
        }
      } catch {
        // Keep cached providers on offline fetch failure.
      }
    }

    const shouldDiscoverAgy =
      options.runLocalCommand !== undefined &&
      (isCacheStale || nextProviders['antigravity'] === undefined)

    if (shouldDiscoverAgy && options.runLocalCommand) {
      const agyModels = await discoverAgyModels(options.runLocalCommand)
      if (agyModels) {
        nextProviders['antigravity'] = agyModels
        updated = true
      }
    }

    if (Object.keys(nextProviders).length === 0) {
      return null
    }

    if (updated) {
      const payload: CachedFastCatalogPayload = {
        fetchedAt: nowMs,
        providers: nextProviders,
      }
      inMemoryCatalog = payload
      writeCachedPayloadToStorage(payload)
    }

    return nextProviders
  })()

  try {
    return await activeFetchPromise
  } finally {
    activeFetchPromise = null
  }
}
