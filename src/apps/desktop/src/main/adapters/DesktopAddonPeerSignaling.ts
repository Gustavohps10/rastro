import type {
  AddonPeerSignalCommand,
  AddonPeerSignalState,
  IAddonPeerSignalingAPI,
  ILicensingStateRepository,
} from '@rastrokit/application'
import { AppError, Either } from '@rastrokit/shared/helpers'
import { z } from 'zod'

const state = z.object({
  approved: z.boolean(),
  joined: z.boolean(),
  signal: z
    .object({
      id: z.string().uuid(),
      offer: z.string().max(20_000),
      answer: z.string().max(20_000).nullable(),
    })
    .nullable(),
})
const failure = z.object({ code: z.string() })

export class DesktopAddonPeerSignaling implements IAddonPeerSignalingAPI {
  constructor(
    private readonly licensingStateRepository: ILicensingStateRepository,
    private readonly baseUrl: string,
  ) {}

  async exchange(
    command: AddonPeerSignalCommand,
  ): Promise<Either<AppError, AddonPeerSignalState>> {
    const stored = await this.licensingStateRepository.readState()
    if (stored.isFailure()) return stored.forwardFailure()
    if (stored.success === null)
      return Either.failure(AppError.Unauthorized('PLUS_REQUIRED'))

    try {
      const response = await fetch(
        new URL('/addons/observer-peers/signal', this.baseUrl),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(8_000),
          body: JSON.stringify({
            activationKey: stored.success.licenseKey,
            installationId: stored.success.installationId,
            command,
          }),
        },
      )
      const body = await response.json()
      if (!response.ok) {
        const error = failure.safeParse(body)
        if (error.success)
          return Either.failure(AppError.Http(response.status, error.data.code))
        return Either.failure(
          AppError.Http(response.status, 'PEER_SIGNALLING_FAILED'),
        )
      }
      const parsed = state.safeParse(body)
      if (!parsed.success)
        return Either.failure(
          AppError.Http(502, 'PEER_SIGNAL_RESPONSE_INVALID'),
        )
      return Either.success(parsed.data)
    } catch {
      return Either.failure(AppError.Http(503, 'PEER_SIGNALLING_UNAVAILABLE'))
    }
  }
}

export class NoOpAddonPeerSignaling implements IAddonPeerSignalingAPI {
  async exchange(): Promise<Either<AppError, AddonPeerSignalState>> {
    return Either.failure(AppError.Unauthorized('PEER_SIGNALLING_UNAVAILABLE'))
  }
}
