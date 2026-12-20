import { describe, expect, it, vi } from 'vitest'

import { createLoader } from './capabilities/AddonLoader.Capabilities.fixture'

describe('AddonLoader background boot and on-demand activation', () => {
  it('activates prioritized addons before deferred addons and yields between loads', async () => {
    const loader = createLoader()
    const loadOrder: string[] = []

    vi.spyOn(loader, 'loadAndActivateFromDisk').mockImplementation(
      async (addonId) => {
        loadOrder.push(addonId)
        return true
      },
    )

    await loader.loadInstalledAddonsInBackground(
      [
        { id: 'heavy-ai', path: '/addons/heavy-ai' },
        { id: 'redmine-ds', path: '/addons/redmine-ds' },
        { id: 'theme-dark', path: '/addons/theme-dark' },
        { id: 'discord-rpc', path: '/addons/discord-rpc' },
      ],
      ['theme-dark', 'redmine-ds'],
    )

    expect(loadOrder).toEqual([
      'theme-dark',
      'redmine-ds',
      'heavy-ai',
      'discord-rpc',
    ])
  })

  it('activates a pending boot addon immediately when ensureAddonActivated is called', async () => {
    const loader = createLoader()
    const spy = vi
      .spyOn(loader, 'loadAndActivateFromDisk')
      .mockResolvedValue(true)

    loader.registerPendingBootAddons([
      { id: 'redmine-ds', path: '/addons/redmine-ds' },
    ])

    const activated = await loader.ensureAddonActivated('redmine-ds')
    const missing = await loader.ensureAddonActivated('unknown-addon')

    expect(activated).toBe(true)
    expect(missing).toBe(false)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('redmine-ds', '/addons/redmine-ds')
  })
})
