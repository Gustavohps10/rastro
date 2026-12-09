export type AddonCapability =
  | 'auth'
  | 'dataSource'
  | 'analytics'
  | 'observer'
  | 'calendar'
  | 'punch'
  | 'theme'
  | 'codeReview'

export const VALID_ADDON_CAPABILITIES: readonly AddonCapability[] = [
  'auth',
  'dataSource',
  'analytics',
  'observer',
  'calendar',
  'punch',
  'theme',
  'codeReview',
]

export function isAddonCapability(value: string): value is AddonCapability {
  return VALID_ADDON_CAPABILITIES.some((capability) => capability === value)
}

export function hasCapability(
  capabilities: readonly AddonCapability[] | undefined | null,
  capability: AddonCapability,
): boolean {
  if (!capabilities) return false
  return capabilities.includes(capability)
}

export function isDataSource(
  capabilities: readonly AddonCapability[] | undefined | null,
): boolean {
  return hasCapability(capabilities, 'dataSource')
}

export function isObserver(
  capabilities: readonly AddonCapability[] | undefined | null,
): boolean {
  return hasCapability(capabilities, 'observer')
}

export function isTheme(
  capabilities: readonly AddonCapability[] | undefined | null,
): boolean {
  return hasCapability(capabilities, 'theme')
}

export function isAnalytics(
  capabilities: readonly AddonCapability[] | undefined | null,
): boolean {
  return hasCapability(capabilities, 'analytics')
}
