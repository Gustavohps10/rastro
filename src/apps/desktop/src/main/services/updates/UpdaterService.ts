import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { finished } from 'node:stream/promises'

import { AppError, Either } from '@rastrokit/shared/helpers'
import { app, BrowserWindow, net } from 'electron'
import pkg, { type UpdateInfo } from 'electron-updater'
import semver from 'semver'

import { getSettings } from '@/main/settings'

import { GitHubMonorepoProvider } from './GitHubMonorepoProvider'

const { autoUpdater } = pkg

const UPDATE_TEMP_DIR_NAME = 'rastro-update'
const UNINSTALLER_FILE_NAME = 'Uninstall Rastro.exe'
const UPDATER_BINARY_NAME = 'updater.exe'

export function resolveUpdateBaseUrl(): string {
  const envBaseUrl = process.env.RASTRO_UPDATE_BASE_URL?.trim()
  if (!envBaseUrl) return 'https://github.com'
  return envBaseUrl.replace(/\/+$/, '')
}

export interface DesktopEnvironmentInfo {
  isDevelopment: boolean
  platform: NodeJS.Platform
  isPortable: boolean
  installPath: string
  isTest: boolean
}

export interface UpdaterProgressPayload {
  percent: number
  transferred: number
  total: number
  bytesPerSecond: number
}

export interface UpdaterVersionPayload {
  version: string | undefined
  releaseDate: string
  releaseNotes?: UpdateInfo['releaseNotes']
}

type UpdaterBroadcastPayload =
  UpdaterVersionPayload | UpdaterProgressPayload | string | undefined

/**
 * Detects whether the desktop executable runs from an installed Setup or a Portable folder.
 */
export function detectDesktopEnvironment(): DesktopEnvironmentInfo {
  const isTest = Boolean(
    process.env.PLAYWRIGHT_TEST === '1' || process.env.NODE_ENV === 'test',
  )

  if (!app.isPackaged) {
    return {
      isDevelopment: true,
      platform: process.platform,
      isPortable: false,
      installPath: process.cwd(),
      isTest,
    }
  }

  const installPath = path.dirname(process.execPath)
  const hasUninstaller = fs.existsSync(
    path.join(installPath, UNINSTALLER_FILE_NAME),
  )
  const isPortable = process.platform === 'win32' && !hasUninstaller

  return {
    isDevelopment: false,
    platform: process.platform,
    isPortable,
    installPath,
    isTest,
  }
}

export class UpdaterService {
  private isPortable = false
  private latestUpdateInfo: UpdateInfo | null = null
  private portableZipPath: string | null = null
  private checkStartupTimer: NodeJS.Timeout | null = null
  private checkPeriodicInterval: NodeJS.Timeout | null = null

  public init(): void {
    const environment = detectDesktopEnvironment()
    this.isPortable = environment.isPortable

    console.log(
      `[UpdaterService] Mode detected: ${this.isPortable ? 'Portable' : 'Setup'}`,
    )

    autoUpdater.setFeedURL({
      provider: 'custom',
      updateProvider: GitHubMonorepoProvider,
      owner: 'Gustavohps10',
      repo: 'rastro',
    })

    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false
    autoUpdater.logger = console

    const settings = getSettings()
    autoUpdater.allowPrerelease = Boolean(settings.allowBeta)
    autoUpdater.allowDowngrade = false

    this.registerAutoUpdaterEvents()
    this.startAutoCheck()
  }

  private registerAutoUpdaterEvents(): void {
    autoUpdater.on('checking-for-update', () => {
      console.log('[UpdaterService] checking-for-update event fired')
      this.broadcast('updater:checking', undefined)
    })

    autoUpdater.on('update-available', (info: UpdateInfo) => {
      console.log('[UpdaterService] update-available event fired:', info)
      this.latestUpdateInfo = info
      this.broadcast('updater:update-available', {
        version: info.version,
        releaseDate: info.releaseDate,
        releaseNotes: info.releaseNotes,
      })
    })

    autoUpdater.on('update-not-available', (info: UpdateInfo) => {
      console.log('[UpdaterService] update-not-available event fired:', info)
      this.broadcast('updater:update-not-available', {
        version: info.version,
        releaseDate: info.releaseDate,
      })
    })

    autoUpdater.on('error', (err: Error) => {
      console.error('[UpdaterService] error event fired:', err)
      const rawMsg = this.formatErrorMessage(err, '')

      if (rawMsg.includes('No published versions on GitHub')) {
        console.log(
          '[UpdaterService] No published versions found. Treating as update-not-available.',
        )
        this.broadcast('updater:update-not-available', {
          version: app.getVersion(),
          releaseDate: new Date().toISOString(),
        })
        return
      }

      if (
        rawMsg.includes('Cannot find latest.yml') ||
        rawMsg.includes('Cannot find beta.yml') ||
        rawMsg.includes('HttpError: 404')
      ) {
        this.broadcast(
          'updater:error',
          'Manifesto da versão não encontrado no repositório. Verifique se o arquivo latest.yml ou beta.yml foi publicado com a release.',
        )
        return
      }

      this.broadcast('updater:error', rawMsg)
    })

    let lastAutoUpdaterPercent = 0

    autoUpdater.on('download-progress', (progressObj) => {
      if (this.isPortable) return

      const rawPercent = Math.round(progressObj.percent)
      if (rawPercent < lastAutoUpdaterPercent && rawPercent !== 0) return
      lastAutoUpdaterPercent = rawPercent

      console.log('[UpdaterService] download-progress event fired:', rawPercent)
      this.broadcast('updater:download-progress', {
        percent: rawPercent,
        transferred: progressObj.transferred,
        total: progressObj.total,
        bytesPerSecond: progressObj.bytesPerSecond,
      })
    })

    autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
      if (this.isPortable) return

      console.log('[UpdaterService] update-downloaded event fired:', info)
      this.broadcast('updater:update-downloaded', {
        version: info.version,
        releaseDate: info.releaseDate,
      })
    })
  }

  public startAutoCheck(): void {
    this.stopAutoCheck()

    this.checkStartupTimer = setTimeout(() => {
      console.log(
        '[UpdaterService] Running automatic background check on startup',
      )
      void this.checkForUpdates().then((result) => {
        if (result.isFailure()) {
          console.warn(
            '[UpdaterService] Background startup check failed:',
            result.failure.messageKey,
          )
        }
      })
    }, 5000)

    const fourHoursMs = 4 * 60 * 60 * 1000
    this.checkPeriodicInterval = setInterval(() => {
      console.log('[UpdaterService] Running periodic background update check')
      void this.checkForUpdates().then((result) => {
        if (result.isFailure()) {
          console.warn(
            '[UpdaterService] Periodic background check failed:',
            result.failure.messageKey,
          )
        }
      })
    }, fourHoursMs)
  }

  public stopAutoCheck(): void {
    if (this.checkStartupTimer) {
      clearTimeout(this.checkStartupTimer)
      this.checkStartupTimer = null
    }

    if (this.checkPeriodicInterval) {
      clearInterval(this.checkPeriodicInterval)
      this.checkPeriodicInterval = null
    }
  }

  private broadcast(channel: string, data: UpdaterBroadcastPayload): void {
    console.log(`[UpdaterService] Broadcasting ${channel}`)
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, data)
      }
    }
  }

  private formatErrorMessage(
    error: Error | string | number | boolean | null | undefined,
    fallback: string,
  ): string {
    if (error instanceof Error && error.message.trim().length > 0) {
      return error.message
    }

    if (typeof error === 'string' && error.trim().length > 0) {
      return error
    }

    return fallback
  }

  public async checkForUpdates(): Promise<Either<AppError, void>> {
    console.log('[UpdaterService] checkForUpdates called')
    const settings = getSettings()
    const currentVer = app.getVersion()
    const isBeta = Boolean(settings.allowBeta)

    autoUpdater.allowPrerelease = isBeta
    autoUpdater.allowDowngrade = false
    console.log('[UpdaterService] allowBeta =', autoUpdater.allowPrerelease)

    if (!app.isPackaged) {
      this.simulateDevCheck(currentVer, isBeta)
      return Either.success()
    }

    try {
      await autoUpdater.checkForUpdates()
      console.log('[UpdaterService] checkForUpdates finished')
      return Either.success()
    } catch (err) {
      console.error('[UpdaterService] checkForUpdates threw an error:', err)
      const rawMsg =
        err instanceof Error
          ? err.message
          : 'Erro desconhecido ao verificar atualizações.'

      if (rawMsg.includes('No published versions on GitHub')) {
        console.log(
          '[UpdaterService] Caught No published versions in checkForUpdates, treating as update-not-available.',
        )
        this.broadcast('updater:update-not-available', {
          version: app.getVersion(),
          releaseDate: new Date().toISOString(),
        })
        return Either.success()
      }

      return Either.failure(AppError.Internal(rawMsg))
    }
  }

  private simulateDevCheck(currentVer: string, isBeta: boolean): void {
    console.log(
      '[UpdaterService] Dev mode: Simulating update-available in 1.5s. allowBeta =',
      autoUpdater.allowPrerelease,
    )

    setTimeout(() => {
      const mockVersion = this.resolveDevMockVersion(currentVer, isBeta)
      const mockInfo: UpdateInfo = {
        version: mockVersion,
        files: [],
        path: '',
        sha512: '',
        releaseDate: new Date().toISOString(),
        releaseNotes: [
          '<ul>',
          `<li><strong>Status:</strong> ${isBeta ? 'Versão BETA de teste experimental.' : 'Versão STABLE estável de produção.'}</li>`,
          `<li><strong>Info:</strong> Mock gerado dinamicamente para teste em desenvolvimento (${currentVer} ➔ ${mockVersion}).</li>`,
          '<li><strong>Core:</strong> Rewrote the entire universe in Rust for performance. (<em>JohnDoe</em>)</li>',
          '<li><strong>UI:</strong> Added 50 new animations to the settings tab. (<em>JaneDoe</em>)</li>',
          '<li><strong>Fix:</strong> Corrected a typo in the word "update".</li>',
          '<li><strong>Misc:</strong> Lots of other minor fixes and improvements.</li>',
          '</ul>',
        ].join(''),
      }

      this.latestUpdateInfo = mockInfo
      this.broadcast('updater:update-available', {
        version: `${mockVersion} (Dev Mock)`,
        releaseDate: mockInfo.releaseDate,
        releaseNotes: mockInfo.releaseNotes,
      })
    }, 1500)
  }

  private resolveDevMockVersion(currentVer: string, isBeta: boolean): string {
    if (!isBeta) {
      const patchVersion = semver.inc(currentVer, 'patch')
      if (patchVersion) return patchVersion
      return '1.0.0'
    }

    if (semver.prerelease(currentVer)) {
      const nextPre = semver.inc(currentVer, 'prerelease', 'beta')
      if (nextPre) return nextPre
      return `${currentVer}-beta.1`
    }

    const nextPreMinor = semver.inc(currentVer, 'preminor', 'beta')
    if (nextPreMinor) return nextPreMinor
    return `${currentVer}-beta.0`
  }

  public async downloadUpdate(): Promise<Either<AppError, void>> {
    if (!app.isPackaged) {
      this.simulateDevDownload()
      return Either.success()
    }

    if (!this.isPortable) {
      try {
        await autoUpdater.downloadUpdate()
        return Either.success()
      } catch (err) {
        const errorMsg =
          err instanceof Error
            ? err.message
            : 'Falha ao baixar atualização do instalador.'
        this.broadcast('updater:error', errorMsg)
        return Either.failure(AppError.Internal(errorMsg))
      }
    }

    return this.downloadPortableUpdate()
  }

  private simulateDevDownload(): void {
    console.log(
      '[UpdaterService] Dev mode: Simulating smooth download progress',
    )
    let simPercent = 0

    const timer = setInterval(() => {
      simPercent += 4
      if (simPercent > 100) simPercent = 100

      this.broadcast('updater:download-progress', {
        percent: simPercent,
        transferred: simPercent * 1024 * 1024,
        total: 100 * 1024 * 1024,
        bytesPerSecond: 2 * 1024 * 1024,
      })

      if (simPercent >= 100) {
        clearInterval(timer)
        setTimeout(() => {
          this.broadcast('updater:update-downloaded', {
            version: this.latestUpdateInfo?.version,
            releaseDate:
              this.latestUpdateInfo?.releaseDate ?? new Date().toISOString(),
          })
        }, 300)
      }
    }, 70)
  }

  private getUpdateWorkDir(): string {
    return path.join(app.getPath('temp'), UPDATE_TEMP_DIR_NAME)
  }

  private cleanUpdateWorkDir(workDir: string): void {
    if (!fs.existsSync(workDir)) {
      fs.mkdirSync(workDir, { recursive: true })
      return
    }

    for (const entry of fs.readdirSync(workDir, { withFileTypes: true })) {
      const entryPath = path.join(workDir, entry.name)
      try {
        fs.rmSync(entryPath, { recursive: true, force: true })
      } catch (err) {
        console.warn(
          `[UpdaterService] Could not clean stale temp entry ${entryPath}:`,
          err,
        )
      }
    }
  }

  private async downloadPortableUpdate(): Promise<Either<AppError, void>> {
    if (!this.latestUpdateInfo) {
      const message = 'Informações da atualização não disponíveis.'
      this.broadcast('updater:error', message)
      return Either.failure(AppError.Internal(message))
    }

    const version = this.latestUpdateInfo.version
    const fileName = `rastro-${version}-portable.zip`
    const tag = encodeURIComponent(`@rastrokit/desktop@${version}`)
    const url = `${resolveUpdateBaseUrl()}/Gustavohps10/rastro/releases/download/${tag}/${fileName}`

    const workDir = this.getUpdateWorkDir()
    this.cleanUpdateWorkDir(workDir)

    const zipPath = path.join(workDir, fileName)
    this.portableZipPath = zipPath
    console.log('[UpdaterService] Downloading portable zip from:', url)

    try {
      const response = await net.fetch(url, { redirect: 'follow' })
      if (!response.ok) {
        throw new Error(
          `Falha no download (HTTP ${response.status}: ${response.statusText})`,
        )
      }

      const reader = response.body?.getReader()
      if (!reader) {
        throw new Error('Não foi possível ler o fluxo de download.')
      }

      const total = Number(response.headers.get('content-length'))
      const validTotal = Number.isFinite(total) && total > 0 ? total : 0
      const dest = fs.createWriteStream(zipPath)
      const transferred = await this.writeDownloadStream(
        reader,
        dest,
        validTotal,
      )

      dest.end()
      await finished(dest)

      this.broadcast('updater:download-progress', {
        percent: 100,
        transferred,
        total: validTotal > 0 ? validTotal : transferred,
        bytesPerSecond: 0,
      })

      this.broadcast('updater:update-downloaded', {
        version,
        releaseDate: this.latestUpdateInfo.releaseDate,
      })
      console.log('[UpdaterService] Portable download complete.')
      return Either.success()
    } catch (err) {
      console.error('[UpdaterService] Portable download error:', err)
      const errorMsg =
        err instanceof Error ? err.message : 'Erro desconhecido no download.'
      this.broadcast(
        'updater:error',
        `Falha ao baixar atualização portátil: ${errorMsg}`,
      )
      return Either.failure(AppError.Internal(errorMsg))
    }
  }

  private async writeDownloadStream(
    reader: ReadableStreamDefaultReader<Uint8Array>,
    dest: fs.WriteStream,
    total: number,
  ): Promise<number> {
    let transferred = 0
    let lastBroadcastTime = 0
    let lastPercent = 0

    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break

      if (!dest.write(chunk.value)) {
        await once(dest, 'drain')
      }

      transferred += chunk.value.length

      if (total <= 0) continue

      const rawPercent = Math.min(100, Math.round((transferred / total) * 100))
      const percent = Math.max(lastPercent, rawPercent)
      const now = Date.now()

      if (
        percent > lastPercent &&
        (now - lastBroadcastTime >= 60 || percent === 100)
      ) {
        lastPercent = percent
        lastBroadcastTime = now
        this.broadcast('updater:download-progress', {
          percent,
          transferred,
          total,
          bytesPerSecond: 0,
        })
      }
    }

    return transferred
  }

  public async quitAndInstall(): Promise<Either<AppError, void>> {
    if (!this.isPortable) {
      try {
        console.log('[UpdaterService] quitAndInstall invoked')
        autoUpdater.quitAndInstall(false, true)
        return Either.success()
      } catch (err) {
        console.error('[UpdaterService] quitAndInstall error:', err)
        const errorMsg =
          err instanceof Error
            ? err.message
            : 'Erro desconhecido ao instalar atualização.'
        this.broadcast(
          'updater:error',
          `Falha ao reiniciar e instalar: ${errorMsg}`,
        )
        return Either.failure(AppError.Internal(errorMsg))
      }
    }

    return this.installPortableUpdate()
  }

  private async installPortableUpdate(): Promise<Either<AppError, void>> {
    try {
      console.log('[UpdaterService] quitAndInstall portable invoked')

      if (!this.portableZipPath || !fs.existsSync(this.portableZipPath)) {
        throw new Error('Arquivo ZIP da atualização não encontrado.')
      }

      const workDir = this.getUpdateWorkDir()
      fs.mkdirSync(workDir, { recursive: true })

      const extractDir = fs.mkdtempSync(path.join(workDir, 'extracted-'))
      console.log(`[UpdaterService] Extracting zip to ${extractDir}...`)

      await this.extractPortableZip(this.portableZipPath, extractDir)

      const sourceUpdaterPath = this.resolveBundledUpdaterPath()
      if (!fs.existsSync(sourceUpdaterPath)) {
        throw new Error(`Updater nativo não encontrado em ${sourceUpdaterPath}`)
      }

      // Copy updater.exe outside targetDir so it never locks its own binary during overwrite.
      const stagedUpdaterPath = path.join(workDir, UPDATER_BINARY_NAME)
      fs.copyFileSync(sourceUpdaterPath, stagedUpdaterPath)

      const targetDir = path.dirname(process.execPath)
      const exePath = process.execPath
      const pid = process.pid.toString()

      console.log('[UpdaterService] Spawning staged native C updater.')
      const updaterChild = spawn(
        stagedUpdaterPath,
        [pid, targetDir, extractDir, exePath, this.portableZipPath],
        {
          detached: true,
          stdio: 'ignore',
        },
      )

      if (updaterChild.pid === undefined) {
        throw new Error('Não foi possível iniciar o processo do updater.')
      }

      updaterChild.unref()
      app.quit()
      return Either.success()
    } catch (err) {
      console.error('[UpdaterService] quitAndInstall portable error:', err)
      const errorMsg =
        err instanceof Error
          ? err.message
          : 'Erro desconhecido na instalação portátil.'
      this.broadcast(
        'updater:error',
        `Falha na instalação portátil: ${errorMsg}`,
      )
      return Either.failure(AppError.Internal(errorMsg))
    }
  }

  private resolveBundledUpdaterPath(): string {
    if (app.isPackaged) {
      return path.join(
        process.resourcesPath,
        'native-prebuilds',
        UPDATER_BINARY_NAME,
      )
    }

    return path.join(__dirname, '../../native-prebuilds', UPDATER_BINARY_NAME)
  }

  private extractPortableZip(
    zipPath: string,
    extractDir: string,
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const tarProcess = spawn('tar', ['-xf', zipPath, '-C', extractDir], {
        stdio: 'ignore',
      })

      tarProcess.on('close', (code) => {
        if (code === 0) {
          resolve()
          return
        }

        reject(new Error(`Falha na extração (tar exit code: ${String(code)})`))
      })

      tarProcess.on('error', reject)
    })
  }
}
