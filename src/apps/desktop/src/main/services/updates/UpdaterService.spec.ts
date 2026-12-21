import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { AppError } from '@rastrokit/shared/helpers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockApp,
  mockAutoUpdater,
  mockBrowserWindow,
  mockNetFetch,
  mockSpawn,
  mockGetSettings,
} = vi.hoisted(() => {
  const listeners = new Map<string, (...args: unknown[]) => void>()

  return {
    mockApp: {
      isPackaged: true,
      getVersion: vi.fn(() => '0.22.4'),
      getPath: vi.fn(() => os.tmpdir()),
      quit: vi.fn(),
    },
    mockAutoUpdater: {
      setFeedURL: vi.fn(),
      autoDownload: true,
      autoInstallOnAppQuit: true,
      logger: null,
      allowPrerelease: false,
      allowDowngrade: false,
      on: vi.fn((event: string, cb: (...args: unknown[]) => void) => {
        listeners.set(event, cb)
      }),
      emitForTest: (event: string, ...args: unknown[]) => {
        listeners.get(event)?.(...args)
      },
      checkForUpdates: vi.fn(),
      downloadUpdate: vi.fn(),
      quitAndInstall: vi.fn(),
    },
    mockBrowserWindow: {
      getAllWindows: vi.fn((): Electron.BrowserWindow[] => []),
    },
    mockNetFetch: vi.fn(),
    mockSpawn: vi.fn(),
    mockGetSettings: vi.fn(() => ({ allowBeta: false })),
  }
})

vi.mock('electron', () => ({
  app: mockApp,
  BrowserWindow: mockBrowserWindow,
  net: { fetch: mockNetFetch },
}))

vi.mock('electron-updater', () => ({
  Provider: class {},
  default: { autoUpdater: mockAutoUpdater },
}))

vi.mock('node:child_process', () => ({
  spawn: mockSpawn,
}))

vi.mock('@/main/settings', () => ({
  getSettings: mockGetSettings,
}))

import {
  detectDesktopEnvironment,
  resolveUpdateBaseUrl,
  UpdaterService,
} from '@/main/services/updates/UpdaterService'

describe('UpdaterService (Portable & Environment Detection)', () => {
  let tempRoot: string
  let targetDir: string
  let resourcesDir: string
  let tempWorkBase: string
  let originalExecPath: string
  let originalResourcesPath: string

  beforeEach(() => {
    vi.clearAllMocks()
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rastro-updater-test-'))
    targetDir = path.join(tempRoot, 'app')
    resourcesDir = path.join(targetDir, 'resources')
    tempWorkBase = path.join(tempRoot, 'temp')

    fs.mkdirSync(path.join(resourcesDir, 'native-prebuilds'), {
      recursive: true,
    })
    fs.mkdirSync(tempWorkBase, { recursive: true })
    fs.writeFileSync(path.join(targetDir, 'rastro.exe'), 'dummy-exe')
    fs.writeFileSync(
      path.join(resourcesDir, 'native-prebuilds', 'updater.exe'),
      'dummy-updater-binary',
    )

    originalExecPath = process.execPath
    originalResourcesPath = process.resourcesPath
    Object.defineProperty(process, 'execPath', {
      value: path.join(targetDir, 'rastro.exe'),
      configurable: true,
    })
    Object.defineProperty(process, 'resourcesPath', {
      value: resourcesDir,
      configurable: true,
    })

    mockApp.isPackaged = true
    mockApp.getPath.mockReturnValue(tempWorkBase)
  })

  afterEach(() => {
    Object.defineProperty(process, 'execPath', {
      value: originalExecPath,
      configurable: true,
    })
    Object.defineProperty(process, 'resourcesPath', {
      value: originalResourcesPath,
      configurable: true,
    })
    fs.rmSync(tempRoot, { recursive: true, force: true })
  })

  it('resolveUpdateBaseUrl defaults to github.com and honors RASTRO_UPDATE_BASE_URL', () => {
    const previous = process.env.RASTRO_UPDATE_BASE_URL
    try {
      delete process.env.RASTRO_UPDATE_BASE_URL
      expect(resolveUpdateBaseUrl()).toBe('https://github.com')

      process.env.RASTRO_UPDATE_BASE_URL = 'http://127.0.0.1:4567///'
      expect(resolveUpdateBaseUrl()).toBe('http://127.0.0.1:4567')
    } finally {
      if (previous === undefined) {
        delete process.env.RASTRO_UPDATE_BASE_URL
      } else {
        process.env.RASTRO_UPDATE_BASE_URL = previous
      }
    }
  })

  it('detectDesktopEnvironment returns non-portable when uninstaller exists on win32', () => {
    if (process.platform !== 'win32') return

    fs.writeFileSync(
      path.join(targetDir, 'Uninstall Rastro.exe'),
      'uninstaller',
    )
    const env = detectDesktopEnvironment()

    expect(env.isDevelopment).toBe(false)
    expect(env.isPortable).toBe(false)
    expect(env.installPath).toBe(targetDir)
  })

  it('detectDesktopEnvironment returns portable when uninstaller is absent on win32', () => {
    if (process.platform !== 'win32') return

    const env = detectDesktopEnvironment()

    expect(env.isDevelopment).toBe(false)
    expect(env.isPortable).toBe(true)
    expect(env.installPath).toBe(targetDir)
  })

  it('downloads portable zip, cleans stale temp entries, stages updater.exe outside targetDir, and quits', async () => {
    if (process.platform !== 'win32') return

    const sentEvents: Array<{ channel: string; payload: unknown }> = []
    mockBrowserWindow.getAllWindows.mockReturnValue([
      {
        isDestroyed: () => false,
        webContents: {
          send: (channel: string, payload: unknown) => {
            sentEvents.push({ channel, payload })
          },
        },
      } as unknown as Electron.BrowserWindow,
    ])

    const updateWorkDir = path.join(tempWorkBase, 'rastro-update')
    fs.mkdirSync(path.join(updateWorkDir, 'stale-extracted'), {
      recursive: true,
    })
    fs.writeFileSync(path.join(updateWorkDir, 'stale.zip'), 'old')

    const zipBytes = new TextEncoder().encode('PK-fake-zip-content')
    mockNetFetch.mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: {
        get: (header: string) =>
          header.toLowerCase() === 'content-length'
            ? String(zipBytes.length)
            : null,
      },
      body: {
        getReader: () => {
          let readOnce = false
          return {
            read: async () => {
              if (!readOnce) {
                readOnce = true
                return { done: false, value: zipBytes }
              }
              return { done: true, value: undefined }
            },
          }
        },
      },
    })

    const unrefSpy = vi.fn()
    mockSpawn.mockImplementation((cmd: string) => {
      if (cmd === 'tar') {
        return {
          on: (event: string, cb: (code: number) => void) => {
            if (event === 'close') queueMicrotask(() => cb(0))
          },
        }
      }
      return {
        pid: 4242,
        unref: unrefSpy,
      }
    })

    const service = new UpdaterService()
    service.init()
    service.stopAutoCheck()

    mockAutoUpdater.emitForTest('update-available', {
      version: '0.22.5',
      releaseDate: '2026-12-21T00:00:00.000Z',
      files: [],
      path: '',
      sha512: '',
    })

    const downloadResult = await service.downloadUpdate()
    expect(downloadResult.isSuccess()).toBe(true)

    const downloadedZip = path.join(updateWorkDir, 'rastro-0.22.5-portable.zip')
    expect(fs.existsSync(downloadedZip)).toBe(true)
    expect(fs.existsSync(path.join(updateWorkDir, 'stale.zip'))).toBe(false)
    expect(
      sentEvents.some((e) => e.channel === 'updater:update-downloaded'),
    ).toBe(true)

    const installResult = await service.quitAndInstall()
    expect(installResult.isSuccess()).toBe(true)

    const stagedUpdater = path.join(updateWorkDir, 'updater.exe')
    expect(fs.existsSync(stagedUpdater)).toBe(true)
    expect(fs.readFileSync(stagedUpdater, 'utf8')).toBe('dummy-updater-binary')

    expect(mockSpawn).toHaveBeenCalledTimes(2)
    const updaterSpawnCall = mockSpawn.mock.calls[1]
    expect(updaterSpawnCall[0]).toBe(stagedUpdater)
    expect(updaterSpawnCall[1][0]).toBe(String(process.pid))
    expect(updaterSpawnCall[1][1]).toBe(targetDir)
    expect(updaterSpawnCall[1][3]).toBe(path.join(targetDir, 'rastro.exe'))
    expect(updaterSpawnCall[1][4]).toBe(downloadedZip)
    expect(updaterSpawnCall[2]).toEqual({ detached: true, stdio: 'ignore' })
    expect(unrefSpy).toHaveBeenCalledOnce()
    expect(mockApp.quit).toHaveBeenCalledOnce()
  })

  it('returns failure Either when quitAndInstall is called without downloaded zip', async () => {
    if (process.platform !== 'win32') return

    const service = new UpdaterService()
    service.init()
    service.stopAutoCheck()

    const result = await service.quitAndInstall()

    expect(result.isFailure()).toBe(true)
    if (result.isFailure()) {
      expect(result.failure).toBeInstanceOf(AppError)
    }
    expect(mockApp.quit).not.toHaveBeenCalled()
  })
})
