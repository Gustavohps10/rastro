import { describe, expect, it } from 'vitest'

import {
  hasCapability,
  isAddonCapability,
  isAnalytics,
  isDataSource,
  isObserver,
  isTheme,
} from './addonCapabilities'

describe('canonical addon capabilities', () => {
  it('uses exact capability names and rejects aliases and custom labels', () => {
    expect(isAddonCapability('observer')).toBe(true)
    expect(isAddonCapability('Observer')).toBe(false)
    expect(isAddonCapability('watcher')).toBe(false)
    expect(isAddonCapability('auth')).toBe(true)
    expect(isAddonCapability('analytics')).toBe(true)
    expect(isAddonCapability('custom')).toBe(false)
  })
  it('selects declared capabilities independently', () => {
    expect(isAnalytics(['auth', 'analytics'])).toBe(true)
    expect(isDataSource(['auth', 'analytics'])).toBe(false)
    expect(isAnalytics(['dataSource'])).toBe(false)
    expect(isDataSource(['observer'])).toBe(false)
    expect(isDataSource(['theme', 'dataSource'])).toBe(true)
    expect(isObserver(['observer', 'theme'])).toBe(true)
    expect(isTheme(['observer', 'theme'])).toBe(true)
    expect(hasCapability(['calendar', 'punch'], 'punch')).toBe(true)
  })
  it('treats missing metadata as absence of capabilities', () => {
    expect(isDataSource(undefined)).toBe(false)
    expect(isDataSource(null)).toBe(false)
    expect(isDataSource([])).toBe(false)
  })
})
