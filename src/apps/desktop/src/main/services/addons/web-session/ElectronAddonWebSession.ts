import type {
  IAddonWebSessionAPI,
  WebSessionAuthRequest,
  WebSessionAuthResult,
  WebSessionFetchRequest,
  WebSessionFetchResponse,
} from '@rastrokit/application'
import { AppError, Either, isNonEmptyString } from '@rastrokit/shared/helpers'
import { BrowserWindow, session } from 'electron'

const SAFE_SEGMENT_PATTERN = /[^a-zA-Z0-9._-]/g

function sanitizePartitionSegment(value: string): string {
  const cleaned = value.replace(SAFE_SEGMENT_PATTERN, '_')
  if (cleaned.length === 0) return 'default'
  return cleaned
}

export function buildWebSessionPartition(
  addonId: string,
  connectionId: string,
): string {
  return `persist:rastro-addon-${sanitizePartitionSegment(addonId)}-${sanitizePartitionSegment(connectionId)}`
}

export function normalizeAllowedDomain(rawDomain: string): string | null {
  const trimmed = rawDomain.trim().toLowerCase()
  if (trimmed.length === 0) return null

  if (
    trimmed.includes('://') ||
    trimmed.includes('/') ||
    trimmed.includes('*')
  ) {
    return null
  }

  return trimmed
}

export function isUrlAllowedByDomains(
  rawUrl: string,
  allowedDomains: readonly string[],
): boolean {
  if (allowedDomains.length === 0) return false

  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return false
  }

  const isHttps = parsed.protocol === 'https:'
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')

  if (!isHttps && !isLocalHttp) return false

  const hostname = parsed.hostname.toLowerCase()

  for (const rawDomain of allowedDomains) {
    const domain = normalizeAllowedDomain(rawDomain)
    if (domain === null) continue
    if (hostname === domain) return true
    if (hostname.endsWith(`.${domain}`)) return true
  }

  return false
}

function matchesAnyPrefix(
  currentUrl: string,
  prefixes: readonly string[],
): boolean {
  for (const prefix of prefixes) {
    if (currentUrl.startsWith(prefix)) return true
  }

  return false
}

export interface WebSessionPartitionHandle {
  fetch(
    url: string,
    init: {
      method: string
      headers?: Record<string, string>
      body?: string
    },
  ): Promise<Response>
  hasCookiesForDomains(domains: readonly string[]): Promise<boolean>
  clearStorageData(): Promise<void>
}

export interface WebSessionAuthWindowFactory {
  authenticate(input: {
    readonly partition: string
    readonly loginUrl: string
    readonly successUrlPrefixes: readonly string[]
    readonly title: string
  }): Promise<Either<AppError, WebSessionAuthResult>>
}

export interface WebSessionRuntimeAdapter {
  getPartition(partition: string): WebSessionPartitionHandle
  authenticateWindow: WebSessionAuthWindowFactory
}

function createElectronPartitionHandle(
  partition: string,
): WebSessionPartitionHandle {
  const partitionSession = session.fromPartition(partition)

  return {
    fetch: (url, init) => partitionSession.fetch(url, init),
    hasCookiesForDomains: async (domains) => {
      for (const rawDomain of domains) {
        const domain = normalizeAllowedDomain(rawDomain)
        if (domain === null) continue
        const cookies = await partitionSession.cookies.get({ domain })
        if (cookies.length > 0) return true
      }

      return false
    },
    clearStorageData: () => partitionSession.clearStorageData(),
  }
}

function createElectronAuthWindowFactory(): WebSessionAuthWindowFactory {
  return {
    authenticate: ({ partition, loginUrl, successUrlPrefixes, title }) => {
      return new Promise<Either<AppError, WebSessionAuthResult>>((resolve) => {
        let settled = false

        const finish = (
          result: Either<AppError, WebSessionAuthResult>,
        ): void => {
          if (settled) return
          settled = true
          resolve(result)
        }

        const authWindow = new BrowserWindow({
          width: 520,
          height: 700,
          title,
          autoHideMenuBar: true,
          webPreferences: {
            partition,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        })

        authWindow.windowType = 'auth'

        const checkUrl = (url: string): void => {
          if (!matchesAnyPrefix(url, successUrlPrefixes)) return
          finish(Either.success({ authenticated: true, finalUrl: url }))
          if (!authWindow.isDestroyed()) authWindow.close()
        }

        authWindow.webContents.on('did-navigate', (event, url) => {
          if (event) checkUrl(url)
        })

        authWindow.webContents.on('did-navigate-in-page', (event, url) => {
          if (event) checkUrl(url)
        })

        authWindow.on('closed', () => {
          finish(
            Either.failure(AppError.Unauthorized('WEB_SESSION_AUTH_CANCELLED')),
          )
        })

        void authWindow.loadURL(loginUrl).catch(() => {
          finish(Either.failure(AppError.Http(503, 'WEB_SESSION_LOAD_FAILED')))
          if (!authWindow.isDestroyed()) authWindow.close()
        })
      })
    },
  }
}

export function createElectronWebSessionRuntimeAdapter(): WebSessionRuntimeAdapter {
  return {
    getPartition: createElectronPartitionHandle,
    authenticateWindow: createElectronAuthWindowFactory(),
  }
}

export class ElectronAddonWebSession implements IAddonWebSessionAPI {
  constructor(
    private readonly addonId: string,
    private readonly allowedDomains: readonly string[],
    private readonly runtime: WebSessionRuntimeAdapter,
  ) {}

  public async authenticate(
    request: WebSessionAuthRequest,
  ): Promise<Either<AppError, WebSessionAuthResult>> {
    if (!isNonEmptyString(request.connectionId)) {
      return Either.failure(AppError.ValidationError('CONNECTION_ID_REQUIRED'))
    }

    if (!isUrlAllowedByDomains(request.loginUrl, this.allowedDomains)) {
      return Either.failure(
        AppError.Http(403, 'WEB_SESSION_DOMAIN_NOT_ALLOWED'),
      )
    }

    if (request.successUrlPrefixes.length === 0) {
      return Either.failure(
        AppError.ValidationError('WEB_SESSION_SUCCESS_URL_REQUIRED'),
      )
    }

    for (const prefix of request.successUrlPrefixes) {
      if (!isUrlAllowedByDomains(prefix, this.allowedDomains)) {
        return Either.failure(
          AppError.Http(403, 'WEB_SESSION_DOMAIN_NOT_ALLOWED'),
        )
      }
    }

    const partition = buildWebSessionPartition(
      this.addonId,
      request.connectionId,
    )
    let title = 'Autenticação'

    if (isNonEmptyString(request.title)) {
      title = request.title
    }

    return this.runtime.authenticateWindow.authenticate({
      partition,
      loginUrl: request.loginUrl,
      successUrlPrefixes: request.successUrlPrefixes,
      title,
    })
  }

  public async hasSession(
    connectionId: string,
  ): Promise<Either<AppError, boolean>> {
    if (!isNonEmptyString(connectionId)) {
      return Either.failure(AppError.ValidationError('CONNECTION_ID_REQUIRED'))
    }

    if (this.allowedDomains.length === 0) {
      return Either.success(false)
    }

    const partition = buildWebSessionPartition(this.addonId, connectionId)

    try {
      const hasCookies = await this.runtime
        .getPartition(partition)
        .hasCookiesForDomains(this.allowedDomains)
      return Either.success(hasCookies)
    } catch {
      return Either.failure(AppError.Internal('WEB_SESSION_CHECK_FAILED'))
    }
  }

  public async clearSession(
    connectionId: string,
  ): Promise<Either<AppError, void>> {
    if (!isNonEmptyString(connectionId)) {
      return Either.failure(AppError.ValidationError('CONNECTION_ID_REQUIRED'))
    }

    const partition = buildWebSessionPartition(this.addonId, connectionId)

    try {
      await this.runtime.getPartition(partition).clearStorageData()
      return Either.success()
    } catch {
      return Either.failure(AppError.Internal('WEB_SESSION_CLEAR_FAILED'))
    }
  }

  public async fetch(
    request: WebSessionFetchRequest,
  ): Promise<Either<AppError, WebSessionFetchResponse>> {
    if (!isNonEmptyString(request.connectionId)) {
      return Either.failure(AppError.ValidationError('CONNECTION_ID_REQUIRED'))
    }

    if (!isUrlAllowedByDomains(request.url, this.allowedDomains)) {
      return Either.failure(
        AppError.Http(403, 'WEB_SESSION_DOMAIN_NOT_ALLOWED'),
      )
    }

    const partition = buildWebSessionPartition(
      this.addonId,
      request.connectionId,
    )
    const handle = this.runtime.getPartition(partition)

    const headers: Record<string, string> = {}
    if (request.headers !== undefined) {
      for (const [key, value] of Object.entries(request.headers)) {
        headers[key] = value
      }
    }

    try {
      const response = await handle.fetch(request.url, {
        method: request.method,
        headers,
        body: request.body,
      })

      const responseHeaders: Record<string, string> = {}
      response.headers.forEach((value, key) => {
        responseHeaders[key] = value
      })

      const bodyText = await response.text()
      const finalUrl = response.url
      const redirectedToLogin =
        response.status === 401 ||
        response.status === 403 ||
        (finalUrl.length > 0 &&
          finalUrl !== request.url &&
          !isUrlAllowedByDomains(finalUrl, this.allowedDomains))

      return Either.success({
        status: response.status,
        ok: response.ok,
        headers: responseHeaders,
        bodyText,
        redirectedToLogin,
      })
    } catch {
      return Either.failure(AppError.Http(503, 'WEB_SESSION_FETCH_FAILED'))
    }
  }
}
