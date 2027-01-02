import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { AddonEventEmitter } from '@/main/services/addons/loader/AddonLoader'

const electron = vi.hoisted(() => ({
  fromWebContents: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
}))

vi.mock('electron', () => ({
  BrowserWindow: { fromWebContents: electron.fromWebContents },
  ipcMain: { on: electron.on, off: electron.off },
}))

import { DesktopLicenseEvents } from './DesktopLicenseEvents'

describe('DesktopLicenseEvents', () => {
  let emitNetworkAvailable: (event: { sender: object }) => void

  beforeEach(() => {
    vi.clearAllMocks()
    electron.on.mockImplementation(
      (channel: string, listener: typeof emitNetworkAvailable) => {
        expect(channel).toBe('system:network-available')
        emitNetworkAvailable = listener
      },
    )
  })

  it('repassa uma vez a rede disponível, mesmo com várias janelas abertas', () => {
    const handler = vi.fn()
    const events = new DesktopLicenseEvents({} as unknown as AddonEventEmitter)
    const unsubscribe = events.subscribeNetworkAvailable(handler)

    for (const windowType of ['runtime', 'main', 'widget']) {
      electron.fromWebContents.mockReturnValue({ windowType })
      emitNetworkAvailable({ sender: {} })
    }

    expect(handler).toHaveBeenCalledTimes(1)
    unsubscribe()
    expect(electron.off).toHaveBeenCalledWith(
      'system:network-available',
      emitNetworkAvailable,
    )
  })
})
