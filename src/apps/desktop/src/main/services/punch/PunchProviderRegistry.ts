import type { IPunchProvider } from '@rastrokit/application'
import { AppError, Either, isNonEmptyString } from '@rastrokit/shared/helpers'

export interface RegisteredPunchProvider {
  readonly addonId: string
  readonly provider: IPunchProvider
}

export interface IPunchProviderRegistry {
  register(addonId: string, provider: IPunchProvider): Either<AppError, void>
  unregister(addonId: string, providerId: string): void
  unregisterByAddon(addonId: string): void
  get(providerId: string): RegisteredPunchProvider | undefined
  list(): readonly RegisteredPunchProvider[]
}

export class PunchProviderRegistry implements IPunchProviderRegistry {
  private readonly providers = new Map<string, RegisteredPunchProvider>()

  public register(
    addonId: string,
    provider: IPunchProvider,
  ): Either<AppError, void> {
    if (!isNonEmptyString(addonId)) {
      return Either.failure(AppError.ValidationError('ADDON_ID_REQUIRED'))
    }

    if (!isNonEmptyString(provider.id) || !isNonEmptyString(provider.name)) {
      return Either.failure(AppError.ValidationError('PUNCH_PROVIDER_INVALID'))
    }

    const existing = this.providers.get(provider.id)
    if (existing !== undefined && existing.addonId !== addonId) {
      return Either.failure(
        AppError.ValidationError('PUNCH_PROVIDER_ALREADY_REGISTERED'),
      )
    }

    this.providers.set(provider.id, { addonId, provider })
    return Either.success()
  }

  public unregister(addonId: string, providerId: string): void {
    const existing = this.providers.get(providerId)
    if (existing === undefined) return
    if (existing.addonId !== addonId) return
    this.providers.delete(providerId)
  }

  public unregisterByAddon(addonId: string): void {
    for (const [providerId, entry] of this.providers.entries()) {
      if (entry.addonId === addonId) {
        this.providers.delete(providerId)
      }
    }
  }

  public get(providerId: string): RegisteredPunchProvider | undefined {
    return this.providers.get(providerId)
  }

  public list(): readonly RegisteredPunchProvider[] {
    return Array.from(this.providers.values())
  }
}
