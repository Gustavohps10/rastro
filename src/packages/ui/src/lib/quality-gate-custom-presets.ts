import {
  type BillingBlueprint,
  parseBillingBlueprintJson,
  serializeBillingBlueprint,
} from '@rastrokit/application'

export interface QualityGateCustomPreset {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly blueprint: BillingBlueprint
}

interface StoredCustomPresetRecord {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly blueprintJson: string
}

const CUSTOM_PRESETS_STORAGE_PREFIX = 'rastro:quality-gate:custom-presets:'

function buildStorageKey(scopeKey: string): string {
  const normalized = scopeKey.trim().length > 0 ? scopeKey.trim() : 'default'
  return `${CUSTOM_PRESETS_STORAGE_PREFIX}${normalized}`
}

function isStoredRecord(value: object): value is StoredCustomPresetRecord {
  return (
    'id' in value &&
    'name' in value &&
    'description' in value &&
    'blueprintJson' in value &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.description === 'string' &&
    typeof value.blueprintJson === 'string'
  )
}

function slugifyPresetName(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return slug.length > 0 ? slug : 'modelo'
}

export function readCustomQualityGatePresets(
  scopeKey: string,
): readonly QualityGateCustomPreset[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return []
  }

  const raw = window.localStorage.getItem(buildStorageKey(scopeKey))

  if (!raw || raw.trim().length === 0) {
    return []
  }

  let parsedList: object[] = []

  try {
    const candidate = JSON.parse(raw)

    if (!Array.isArray(candidate)) {
      return []
    }

    parsedList = candidate.filter(
      (item): item is object => item !== null && typeof item === 'object',
    )
  } catch {
    return []
  }

  const presets: QualityGateCustomPreset[] = []

  for (const item of parsedList) {
    if (!isStoredRecord(item)) {
      continue
    }

    const parsedBlueprint = parseBillingBlueprintJson(item.blueprintJson)

    if (parsedBlueprint.isFailure()) {
      continue
    }

    presets.push({
      id: item.id,
      name: item.name,
      description: item.description,
      blueprint: parsedBlueprint.success,
    })
  }

  return presets
}

function writeCustomQualityGatePresets(
  scopeKey: string,
  presets: readonly QualityGateCustomPreset[],
): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return
  }

  const records: StoredCustomPresetRecord[] = presets.map((preset) => ({
    id: preset.id,
    name: preset.name,
    description: preset.description,
    blueprintJson: serializeBillingBlueprint(preset.blueprint),
  }))

  window.localStorage.setItem(
    buildStorageKey(scopeKey),
    JSON.stringify(records),
  )
}

export function saveCustomQualityGatePreset(
  scopeKey: string,
  input: {
    readonly name: string
    readonly description: string
    readonly blueprint: BillingBlueprint
  },
): {
  readonly created: QualityGateCustomPreset
  readonly presets: readonly QualityGateCustomPreset[]
} {
  const existing = readCustomQualityGatePresets(scopeKey)
  const trimmedName = input.name.trim()
  const trimmedDescription = input.description.trim()
  const id = `custom-${slugifyPresetName(trimmedName)}-${Date.now()}`

  const nextBlueprint: BillingBlueprint = {
    ...input.blueprint,
    id,
    name: trimmedName,
    description:
      trimmedDescription.length > 0
        ? trimmedDescription
        : input.blueprint.description,
    enabled: true,
  }

  const created: QualityGateCustomPreset = {
    id,
    name: trimmedName,
    description: nextBlueprint.description,
    blueprint: nextBlueprint,
  }

  const presets = [...existing, created]
  writeCustomQualityGatePresets(scopeKey, presets)

  return { created, presets }
}

export function deleteCustomQualityGatePreset(
  scopeKey: string,
  presetId: string,
): readonly QualityGateCustomPreset[] {
  const existing = readCustomQualityGatePresets(scopeKey)
  const next = existing.filter((item) => item.id !== presetId)
  writeCustomQualityGatePresets(scopeKey, next)
  return next
}
