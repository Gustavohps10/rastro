import { AppError, Either } from '@rastrokit/shared/helpers'
import { describe, expect, it, vi } from 'vitest'

import { UpdaterHandler } from '@/main/handlers/UpdaterHandler'
import { UpdaterService } from '@/main/services/updates/UpdaterService'

describe('UpdaterHandler', () => {
  it('awaits quitAndInstall and maps success Either to ViewModel', async () => {
    const mockService = {
      checkForUpdates: vi.fn(async () => Either.success()),
      downloadUpdate: vi.fn(async () => Either.success()),
      quitAndInstall: vi.fn(async () => Either.success()),
    } as unknown as UpdaterService

    const handler = new UpdaterHandler(mockService)

    const res = await handler.quitAndInstall()

    expect(mockService.quitAndInstall).toHaveBeenCalledOnce()
    expect(res.isSuccess).toBe(true)
    expect(res.statusCode).toBe(200)
  })

  it('returns failure ViewModel when quitAndInstall fails', async () => {
    const mockService = {
      checkForUpdates: vi.fn(async () => Either.success()),
      downloadUpdate: vi.fn(async () => Either.success()),
      quitAndInstall: vi.fn(async () =>
        Either.failure(AppError.Internal('Arquivo ZIP não encontrado.')),
      ),
    } as unknown as UpdaterService

    const handler = new UpdaterHandler(mockService)

    const res = await handler.quitAndInstall()

    expect(res.isSuccess).toBe(false)
    expect(res.error).toBe('Arquivo ZIP não encontrado.')
  })
})
