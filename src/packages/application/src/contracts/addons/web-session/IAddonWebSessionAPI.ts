import type { AppError, Either } from '@rastrokit/shared/helpers'

export interface WebSessionAuthRequest {
  readonly connectionId: string
  readonly loginUrl: string
  readonly successUrlPrefixes: readonly string[]
  readonly title?: string
}

export interface WebSessionAuthResult {
  readonly authenticated: true
  readonly finalUrl: string
}

export type WebSessionHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface WebSessionFetchRequest {
  readonly connectionId: string
  readonly url: string
  readonly method: WebSessionHttpMethod
  readonly headers?: Readonly<Record<string, string>>
  readonly body?: string
}

export interface WebSessionFetchResponse {
  readonly status: number
  readonly ok: boolean
  readonly headers: Readonly<Record<string, string>>
  readonly bodyText: string
  readonly redirectedToLogin: boolean
}

export interface IAddonWebSessionAPI {
  authenticate(
    request: WebSessionAuthRequest,
  ): Promise<Either<AppError, WebSessionAuthResult>>
  hasSession(connectionId: string): Promise<Either<AppError, boolean>>
  clearSession(connectionId: string): Promise<Either<AppError, void>>
  fetch(
    request: WebSessionFetchRequest,
  ): Promise<Either<AppError, WebSessionFetchResponse>>
}
