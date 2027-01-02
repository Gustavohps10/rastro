import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import type {
  AddonObserverSectionSummary,
  AddonObserverSnapshotProvider,
  AddonObserverTimelineItem,
  AddonObserverTimelineProvider,
  AddonObserverTimelineSnapshot,
  AddonObserverTimelineTrackSummary,
  AddonViewDescriptor,
  AddonViewJsonValue,
  AddonViewRpcPayload,
  CodeReviewGetDetailInput,
  CodeReviewItemDetailDTO,
  CodeReviewItemDTO,
  CodeReviewListItemsInput,
  CodeReviewListRepositoriesInput,
  CodeReviewProviderSummary,
  CodeReviewRepositoryDTO,
  CoreAddonUpdateSettingsRequest,
  CoreObserverAppendTimelineRequest,
  CoreObserverTimelineRequest,
  IAddonPunchAPI,
  IAddonWebSessionAPI,
  ICoreAddonsAPI,
  ICoreObserverAPI,
  ICorePunchAPI,
  IPunchProvider,
  SystemIdleIntervalSummary,
} from '@rastrokit/application'
import {
  AddonCapabilityOwnershipValidator,
  AddonConnectionAuthenticator,
  AddonScopedStorage,
  AddonSettingsView,
  CoreAddonScopeOwnershipValidator,
  GetAddonSettingsService,
  IAddonAccessService,
  IAddonAuthenticatorRegistry,
  IAddonConnectionProfilesRegistry,
  IAddonSettingsRepository,
  IAddonStorageRepository,
  isAddonBlockedByLicense,
  isFlatSettingsFieldList,
  SaveAddonSettingsService,
} from '@rastrokit/application'
import {
  IAddonReloader,
  IConnectionCredentialsVault,
  ICoreAddonCapabilities,
  ICredentialsVault,
  IHttpClientFactory,
  ILicensingFacade,
  ILocalRuntimeAPI,
  IOAuthAttemptCoordinator,
  IWorkspaceCredentialReferenceRegistry,
} from '@rastrokit/application'
import { isValidConnectionProfileDescriptors } from '@rastrokit/domain'
import type {
  AddonViewDefinition,
  AddonViewRpcHandler,
  IAddonAnalyticsAPI,
  IAddonCodeReviewAPI,
  IAddonViewsAPI,
  IAnalyticsSource,
  ICodeReviewProvider,
} from '@rastrokit/sdk'
import {
  AddonActionResponse,
  AddonCapability,
  AddonContext,
  AddonEvaluateFormRequest,
  AddonExecuteOperationalActionRequest,
  AddonFormEvaluationResponse,
  AddonOperationalListRequest,
  AddonOperationalListResponse,
  AddonResolveOptionsRequest,
  AddonResolveOptionsResponse,
  AddonRuntimeCapabilities,
  AddonSettingsApplyHandler,
  AddonSettingsFormEvaluatorHandler,
  AddonSettingsOperationalActionHandler,
  AddonSettingsOperationalListProviderHandler,
  AddonSettingsOptionsProviderHandler,
  AddonSettingsRegisterOptions,
  AddonSettingsSchema,
  AddonSettingsSchemaProvider,
  AddonSettingsTab,
  AddonSettingsValidateHandler,
  AddonSettingsValues,
  AddonTheme,
  AddonTimerControlLock,
  AddonVaultScope,
  CommandArgument,
  CommandHandler,
  CommandResult,
  generateOAuthState,
  generatePKCE,
  IAddon,
  IAddonCommandsAPI,
  IAddonConnectionsContributionAPI,
  IAddonDataSourcesAPI,
  IAddonEventsAPI,
  IAddonManifest,
  IAddonMenusAPI,
  IAddonNotificationsAPI,
  IAddonOAuthAPI,
  IAddonSettingsAPI,
  IDataSource,
  IRegistry,
  isAddonCapability,
  OAuthAuthorizeOptions,
  OAuthResult,
  SidebarMenuItem,
  TimerbarMenuItem,
} from '@rastrokit/sdk'
import {
  AppError,
  Either,
  hasProperty,
  isApiVersionCompatible,
  isBoolean,
  isFunction,
  isNonEmptyString,
  isRecord,
  isString,
} from '@rastrokit/shared/helpers'
import { ISystemEvents } from '@rastrokit/shared/transport'
import {
  AddonLoadFailureReason,
  AddonLoadFailuresSnapshot,
  AddonLoadFailureStage,
  AddonLoadFailureViewModel,
} from '@rastrokit/shared/view-models'
import { app, BrowserWindow, Notification, shell } from 'electron'
import yaml from 'js-yaml'

import {
  isValidLocalDevViewUrl,
  RASTRO_ADDON_PROTOCOL,
} from '@/main/rastro-protocol'
import { parseRastroDeepLink } from '@/main/rastro-protocol'
import { getSettings, saveSettings } from '@/main/settings'

import sdkPkg from '../../../../../../sdk/package.json'
import { CorePunchService } from '../../punch/CorePunchService'
import { OsGeolocationProvider } from '../../punch/OsGeolocationProvider'
import { PunchProviderRegistry } from '../../punch/PunchProviderRegistry'
import { GuardedAnalyticsProvider } from '../analytics/GuardedAnalyticsProvider'
import type { IAddonCatalogGateway } from '../core/IAddonCatalogGateway'
import {
  GuardedMemberProvider,
  GuardedMetadataProvider,
  GuardedTaskProvider,
  GuardedTimeEntryProvider,
} from '../data-sources/GuardedDataSourceProviders'
import { AddonBindingLifetime, AddonLifetime } from '../lifecycle/AddonLifetime'
import {
  FileObserverTimelineRepository,
  type IObserverTimelineRepository,
  isLiveObserverItem,
} from '../observer-timeline/FileObserverTimelineRepository'
import { AddonScopedVault } from '../vault/AddonScopedVault'
import {
  createElectronWebSessionRuntimeAdapter,
  ElectronAddonWebSession,
} from '../web-session/ElectronAddonWebSession'
import { isLocalSdkDevelopmentAddon } from './is-local-sdk-development-addon'

export class MemoryRegistry<T extends { id?: string }> implements IRegistry<T> {
  private items = new Map<string, T>()

  register(item: T): void {
    if (item && item.id) {
      this.items.set(item.id, item)
    }
  }

  unregister(id: string): void {
    this.items.delete(id)
  }

  getItems(): T[] {
    return Array.from(this.items.values())
  }
}

export class CommandRegistry implements IAddonCommandsAPI {
  private handlers = new Map<string, CommandHandler>()
  private readonly aliases = new Map<string, Set<string>>()

  register(id: string, handler: CommandHandler): void {
    this.handlers.set(id, handler)
  }

  registerOwned(owner: string, id: string, handler: CommandHandler): void {
    const qualified = `${owner}:${id}`
    this.handlers.set(qualified, handler)
    let aliases = this.aliases.get(id)
    if (aliases === undefined) {
      aliases = new Set()
      this.aliases.set(id, aliases)
    }
    aliases.add(qualified)
  }

  unregisterOwned(owner: string, id: string): void {
    const qualified = `${owner}:${id}`
    this.handlers.delete(qualified)
    const aliases = this.aliases.get(id)
    aliases?.delete(qualified)
    if (aliases?.size === 0) this.aliases.delete(id)
  }

  unregister(id: string): void {
    this.handlers.delete(id)
  }

  private resolve(id: string): CommandHandler | undefined {
    const direct = this.handlers.get(id)
    if (direct !== undefined) return direct
    const aliases = this.aliases.get(id)
    if (aliases?.size !== 1) return undefined
    for (const qualified of aliases) return this.handlers.get(qualified)
    return undefined
  }

  async execute(
    id: string,
    ...args: CommandArgument[]
  ): Promise<CommandResult> {
    const handler = this.resolve(id)
    if (handler === undefined)
      return { isSuccess: false, error: 'COMMAND_NOT_FOUND_OR_AMBIGUOUS' }
    return await handler(...args)
  }

  getItems(): Array<{ id: string }> {
    return Array.from(this.handlers.keys()).map((id) => ({ id }))
  }

  has(id: string): boolean {
    return this.resolve(id) !== undefined
  }
}

export type AddonToastEventData =
  | {
      action: 'show'
      type: 'info' | 'success' | 'warning' | 'error' | 'loading'
      message: string
      title?: string
      toastId: string
    }
  | {
      action: 'dismiss'
      toastId: string
    }

export interface ActiveAddonInfo {
  addonId: string
  instance: IAddon & { metadata?: { name?: string; iconUrl?: string } }
}

export class AddonEventEmitter implements IAddonEventsAPI {
  private emitter = new EventEmitter()

  on<K extends keyof ISystemEvents>(
    event: K,
    handler: (payload: ISystemEvents[K]) => void,
  ): () => void
  on<T = void>(channel: string, handler: (data: T) => void): () => void
  on(
    channel: string,
    handler: (data: ISystemEvents[keyof ISystemEvents]) => void,
  ): () => void {
    const listener = (data: ISystemEvents[keyof ISystemEvents]) => {
      handler(data)
    }
    this.emitter.on(channel, listener)
    return () => {
      this.emitter.off(channel, listener)
    }
  }

  once<K extends keyof ISystemEvents>(
    event: K,
    handler: (payload: ISystemEvents[K]) => void,
  ): void
  once<T = void>(channel: string, handler: (data: T) => void): void
  once(
    channel: string,
    handler: (data: ISystemEvents[keyof ISystemEvents]) => void,
  ): void {
    const listener = (data: ISystemEvents[keyof ISystemEvents]) => {
      handler(data)
    }
    this.emitter.once(channel, listener)
  }

  emit<K extends keyof ISystemEvents>(event: K, payload: ISystemEvents[K]): void
  emit<T = void>(channel: string, payload?: T): void
  emit(channel: string, payload?: ISystemEvents[keyof ISystemEvents]): void {
    this.emitter.emit(channel, payload)
  }

  off<K extends keyof ISystemEvents>(
    event: K,
    handler: (payload: ISystemEvents[K]) => void,
  ): void
  off<T = void>(channel: string, handler: (data: T) => void): void
  off(
    channel: string,
    handler: (data: ISystemEvents[keyof ISystemEvents]) => void,
  ): void {
    const listener = (data: ISystemEvents[keyof ISystemEvents]) => {
      handler(data)
    }
    this.emitter.off(channel, listener)
  }
}

export type OnLoadFailuresChangedNotifier = (
  snapshot: AddonLoadFailuresSnapshot,
) => void

export const NoOpLoadFailuresNotifier: OnLoadFailuresChangedNotifier = () => {}

class AddonActivationError extends AppError {
  public readonly stage: AddonLoadFailureStage
  public readonly reason: AddonLoadFailureReason
  public readonly technicalMessage: string

  constructor(
    stage: AddonLoadFailureStage,
    reason: AddonLoadFailureReason,
    technicalMessage: string,
  ) {
    super(technicalMessage, 500)
    this.stage = stage
    this.reason = reason
    this.technicalMessage = technicalMessage
  }
}

export class AddonLoader implements IAddonReloader {
  private activeAddons = new Map<string, ActiveAddonInfo>()
  private loadingAddons = new Map<string, Promise<boolean>>()
  private addonMetadata = new Map<string, { name?: string; iconUrl?: string }>()
  private readonly timerControlLock = new AddonTimerControlLock()
  private toastListeners: Array<(toastData: AddonToastEventData) => void> = []
  private licensingFacade: ILicensingFacade | null = null

  public readonly sidebarRegistry = new MemoryRegistry<SidebarMenuItem>()
  private addonTimerbarItems = new Map<string, TimerbarMenuItem>()
  private addonSettingsSchemas = new Map<string, AddonSettingsSchemaProvider>()
  private addonSettingsApplyHandlers = new Map<
    string,
    AddonSettingsApplyHandler
  >()
  private addonSettingsValidateHandlers = new Map<
    string,
    AddonSettingsValidateHandler
  >()
  private addonSettingsOptionsProviders = new Map<
    string,
    Record<string, AddonSettingsOptionsProviderHandler>
  >()
  private addonSettingsOperationalListProviders = new Map<
    string,
    Record<string, AddonSettingsOperationalListProviderHandler>
  >()
  private addonSettingsOperationalActionHandlers = new Map<
    string,
    Record<string, AddonSettingsOperationalActionHandler>
  >()
  private addonSettingsFormEvaluators = new Map<
    string,
    Record<string, AddonSettingsFormEvaluatorHandler>
  >()
  private addonObserverSnapshotProviders = new Map<
    string,
    AddonObserverSnapshotProvider
  >()
  private addonObserverTimelineProviders = new Map<
    string,
    AddonObserverTimelineProvider
  >()
  private static readonly OBSERVER_TIMELINE_REFRESH_TTL_MS = 10 * 60_000
  private readonly observerTimelineRefreshes = new Map<string, Promise<void>>()
  private readonly observerSnapshotRequests = new Map<
    string,
    Promise<Either<AppError, readonly AddonObserverSectionSummary[]>>
  >()
  private readonly observerTimelineLastRefreshedAt = new Map<string, number>()
  private readonly liveObserverTracks = new Map<
    string,
    { date: string; tracks: Map<string, AddonObserverTimelineTrackSummary> }
  >()
  private activeIdleStartedAtMs: number | null = null
  private readonly recordedIdleIntervals: SystemIdleIntervalSummary[] = []
  private readonly observerTimelineRepository: IObserverTimelineRepository
  private readonly addonAllowedDomains = new Map<string, readonly string[]>()
  private readonly punchProviderRegistry = new PunchProviderRegistry()
  private readonly punchService: CorePunchService
  private readonly webSessionRuntime = createElectronWebSessionRuntimeAdapter()
  public readonly dataSourceRegistry = new MemoryRegistry<
    IDataSource & { id?: string }
  >()
  private readonly analyticsSources = new Map<string, IAnalyticsSource>()
  private readonly addonDirectories = new Map<string, string>()
  private readonly localDevAddonIds = new Set<string>()
  private readonly registeredViews = new Map<
    string,
    {
      readonly addonId: string
      readonly definition: AddonViewDefinition
      readonly handler: AddonViewRpcHandler
      readonly revision: string
    }
  >()
  private readonly codeReviewProviders = new Map<
    string,
    {
      readonly addonId: string
      readonly provider: ICodeReviewProvider
    }
  >()

  public readonly themesRegistry = new MemoryRegistry<AddonTheme>()
  private activeThemeId: string | null = null
  public readonly commandRegistry = new CommandRegistry()
  public readonly systemEventEmitter = new AddonEventEmitter()
  private pendingOAuthRequests = new Map<
    string,
    {
      addonId: string
      resolve: (val: OAuthResult) => void
      reject: (err: Error) => void
      timeoutId: NodeJS.Timeout
    }
  >()

  private readonly getAddonSettingsService: GetAddonSettingsService
  private readonly saveAddonSettingsService: SaveAddonSettingsService
  private readonly ownershipValidator: CoreAddonScopeOwnershipValidator
  /** Addons que só carregaram porque a licença do Plus liberou o acesso. */
  private readonly licensedAddonIds = new Set<string>()
  private readonly failedAddons = new Map<string, AddonLoadFailureViewModel>()
  private loadFailuresRevision = 0
  private readonly pendingBootAddons = new Map<string, string>()
  private backgroundLoadPromise: Promise<void> | null = null

  constructor(
    private credentialsVault: ICredentialsVault & IConnectionCredentialsVault,
    private readonly localRuntime: ILocalRuntimeAPI,
    private readonly hostSdkVersion: string,
    private readonly coreForAddon: (addonId: string) => ICoreAddonCapabilities,
    private readonly addonAccessService: IAddonAccessService,
    private readonly workspaceReferenceRegistry: IWorkspaceCredentialReferenceRegistry,
    private readonly addonSettingsRepository: IAddonSettingsRepository,
    private readonly authenticatorRegistry: IAddonAuthenticatorRegistry,
    private readonly profilesResolver: IAddonConnectionProfilesRegistry,
    private readonly oauthAttemptCoordinator: IOAuthAttemptCoordinator,
    private readonly httpClientFactory: IHttpClientFactory,
    private readonly addonStorageRepository: IAddonStorageRepository,
    private readonly onLoadFailuresChanged: OnLoadFailuresChangedNotifier,
    private readonly addonCatalogGateway: IAddonCatalogGateway,
  ) {
    const capabilityOwnershipValidator = new AddonCapabilityOwnershipValidator(
      (addonId, capabilityId) => {
        if (this.disabledCapabilities.has(`${addonId}:${capabilityId}`)) {
          return undefined
        }
        const caps = this.addonCapabilities.get(addonId)
        if (!caps) return undefined
        if (!caps.some((capability) => capability === capabilityId))
          return undefined
        return {
          capabilityId,
          authRequirement: { kind: 'none' },
        }
      },
    )
    const ownershipValidator = new CoreAddonScopeOwnershipValidator(
      (addonId) => this.coreForAddon(addonId).connections,
      capabilityOwnershipValidator,
    )
    this.ownershipValidator = ownershipValidator
    this.getAddonSettingsService = new GetAddonSettingsService(
      (addonId) => this.vaultFor(addonId),
      ownershipValidator,
    )
    this.saveAddonSettingsService = new SaveAddonSettingsService(
      (addonId) => this.vaultFor(addonId),
      ownershipValidator,
    )
    let observerTimelineBaseDir = join(os.tmpdir(), 'rastro-observer-timeline')
    try {
      observerTimelineBaseDir = join(
        app.getPath('userData'),
        'observer-timeline',
      )
    } catch {
      // Fallback for unit-test environments where Electron app is unavailable
    }
    this.observerTimelineRepository = new FileObserverTimelineRepository(
      observerTimelineBaseDir,
    )
    this.punchService = new CorePunchService(
      this.punchProviderRegistry,
      new OsGeolocationProvider(),
    )
    this.registerThemeCommands()
    this.restoreActiveTheme()
    this.systemEventEmitter.on('system:idle', (payload) => {
      if (this.activeIdleStartedAtMs !== null) return
      const idleMs = Math.max(0, (payload?.idleMinutes ?? 1) * 60_000)
      this.activeIdleStartedAtMs = Date.now() - idleMs
      this.emitObserverTimelineUpdated(
        this.activeWorkspaceId ?? undefined,
        this.toLocalDateKey(Date.now()),
      )
    })
    this.systemEventEmitter.on('system:active', () => {
      if (this.activeIdleStartedAtMs === null) return
      const startedAtMs = this.activeIdleStartedAtMs
      const endedAtMs = Date.now()
      this.activeIdleStartedAtMs = null
      const durationSeconds = Math.max(
        1,
        Math.round((endedAtMs - startedAtMs) / 1000),
      )
      const idleInterval: SystemIdleIntervalSummary = {
        startedAt: new Date(startedAtMs).toISOString(),
        endedAt: new Date(endedAtMs).toISOString(),
        durationSeconds,
      }
      this.recordedIdleIntervals.push(idleInterval)
      if (this.recordedIdleIntervals.length > 200) {
        this.recordedIdleIntervals.shift()
      }
      const dateKey = this.toLocalDateKey(startedAtMs)
      if (this.activeWorkspaceId) {
        void this.observerTimelineRepository.appendIdleInterval(
          this.activeWorkspaceId,
          dateKey,
          idleInterval,
        )
      }
      this.emitObserverTimelineUpdated(
        this.activeWorkspaceId ?? undefined,
        dateKey,
      )
    })
    this.systemEventEmitter.on('connection:disconnected', (payload) => {
      if (payload && payload.workspaceId && payload.connectionInstanceId) {
        this.notifyConnectionBindingChanged(
          payload.workspaceId,
          payload.connectionInstanceId,
          'stop',
        )
      }
    })
    this.systemEventEmitter.on('connection:archived', (payload) => {
      if (payload && payload.workspaceId && payload.connectionInstanceId) {
        this.notifyConnectionBindingChanged(
          payload.workspaceId,
          payload.connectionInstanceId,
          'cancel',
        )
      }
    })
    this.systemEventEmitter.on('connection:removed', (payload) => {
      if (payload && payload.workspaceId && payload.connectionInstanceId) {
        this.notifyConnectionBindingChanged(
          payload.workspaceId,
          payload.connectionInstanceId,
          'cancel',
        )
      }
    })
  }

  public getLoadFailures(): AddonLoadFailuresSnapshot {
    return {
      revision: this.loadFailuresRevision,
      failures: Array.from(this.failedAddons.values()),
    }
  }

  /** Informa se algum addon deixou de carregar por causa da licença. */
  public hasAddonBlockedByLicense(): boolean {
    return Array.from(this.failedAddons.values()).some(
      (failure) =>
        failure.reason === 'AUTHORIZATION_FAILED' &&
        isAddonBlockedByLicense(failure.technicalMessage),
    )
  }

  /** Informa se algum addon que depende do Plus está carregado ou carregando. */
  public hasLoadedLicensedAddon(): boolean {
    return Array.from(this.licensedAddonIds).some(
      (addonId) =>
        this.activeAddons.has(addonId) || this.loadingAddons.has(addonId),
    )
  }

  public recordLoadFailure(
    addonId: string,
    folderPath: string,
    entryPath: string | undefined,
    stage: AddonLoadFailureStage,
    reason: AddonLoadFailureReason,
    technicalMessage: string,
    meta?: { name?: string; iconUrl?: string },
  ): void {
    let resolvedName = meta?.name
    let resolvedIconUrl = meta?.iconUrl
    if (!resolvedName || !resolvedIconUrl) {
      const storedMeta = this.addonMetadata.get(addonId)
      if (!resolvedName && storedMeta?.name) {
        resolvedName = storedMeta.name
      }
      if (!resolvedIconUrl && storedMeta?.iconUrl) {
        resolvedIconUrl = storedMeta.iconUrl
      }
    }

    const failure: AddonLoadFailureViewModel = {
      addonId,
      addonName: resolvedName,
      iconUrl: resolvedIconUrl,
      folderPath,
      entryPath,
      stage,
      reason,
      technicalMessage,
      timestamp: Date.now(),
    }

    this.failedAddons.set(addonId, failure)
    this.loadFailuresRevision += 1
    this.onLoadFailuresChanged(this.getLoadFailures())
  }

  public clearLoadFailure(addonId: string): void {
    if (this.failedAddons.has(addonId)) {
      this.failedAddons.delete(addonId)
      this.loadFailuresRevision += 1
      this.onLoadFailuresChanged(this.getLoadFailures())
    }
  }

  public setLicensingFacade(licensingFacade: ILicensingFacade): void {
    this.licensingFacade = licensingFacade
  }

  public getHostSdkVersion(): string {
    return this.hostSdkVersion
  }

  public getConnectionAuthenticator(
    addonId: string,
    authProfileId: string,
  ): AddonConnectionAuthenticator | undefined {
    return this.authenticatorRegistry.getAuthenticator(addonId, authProfileId)
  }

  private registerThemeCommands(): void {
    this.commandRegistry.register('theme:set', async (themeId) => {
      let targetThemeId: string | null = null
      if (isNonEmptyString(themeId)) {
        targetThemeId = themeId
      }
      this.setActiveTheme(targetThemeId)
      return { status: 'success', themeId: targetThemeId }
    })
  }

  private restoreActiveTheme(): void {
    try {
      const savedSettings = getSettings()
      if (savedSettings?.activeThemeId) {
        this.activeThemeId = savedSettings.activeThemeId
        console.log(
          `🎨 [AddonLoader] Tema ativo restaurado das configurações: ${this.activeThemeId}`,
        )
      }
    } catch (err) {
      console.error(
        '❌ [AddonLoader] Erro ao restaurar tema das configurações:',
        err,
      )
    }
  }

  public showToast(
    type: 'info' | 'success' | 'warning' | 'error' | 'loading',
    message: string,
    title?: string,
    toastId?: string,
  ): string {
    let generatedId = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
    if (toastId) {
      generatedId = toastId
    }
    const toastData: AddonToastEventData = {
      action: 'show',
      type,
      message,
      title,
      toastId: generatedId,
    }
    let displayTitle = ''
    if (title) {
      displayTitle = title
    }
    console.log(
      `🔔 [AddonLoader] Broadcasting toast [${type}]: "${message}" (${displayTitle})`,
    )
    this.toastListeners.forEach((listener) => listener(toastData))

    try {
      if (
        typeof Notification !== 'undefined' &&
        Notification.isSupported &&
        Notification.isSupported()
      ) {
        new Notification({
          title: title || 'Rastro',
          body: message,
        }).show()
      }
    } catch (notifErr) {
      console.warn(
        '[AddonLoader] Falha ao exibir notificação nativa:',
        notifErr,
      )
    }

    try {
      const windows = BrowserWindow.getAllWindows()
      windows.forEach((win) => {
        if (!win.isDestroyed()) {
          win.webContents.send('addons:toast', toastData)
        }
      })
    } catch (err) {
      console.error('❌ [AddonLoader] Erro ao enviar IPC de toast:', err)
    }

    return generatedId
  }

  public dismissToast(toastId: string): void {
    const toastData: AddonToastEventData = { action: 'dismiss', toastId }
    console.log(`🔔 [AddonLoader] Dismissing toast: ${toastId}`)
    this.toastListeners.forEach((listener) => listener(toastData))

    try {
      const windows = BrowserWindow.getAllWindows()
      windows.forEach((win) => {
        if (!win.isDestroyed()) {
          win.webContents.send('addons:toast', toastData)
        }
      })
    } catch (err) {
      console.error(
        '❌ [AddonLoader] Erro ao enviar IPC de dismiss toast:',
        err,
      )
    }
  }

  public onToast(
    listener: (toastData: AddonToastEventData) => void,
  ): () => void {
    this.toastListeners.push(listener)
    return () => {
      this.toastListeners = this.toastListeners.filter((l) => l !== listener)
    }
  }

  private readonly addonCapabilities = new Map<string, AddonCapability[]>()
  private readonly disabledCapabilities = new Set<string>()

  public notifyConnectionBindingChanged(
    workspaceId: string,
    connectionInstanceId: string,
    action: 'stop' | 'cancel' | 'restart',
    capabilityId?: string,
  ): void {
    for (const lifetime of this.lifetimes.values()) {
      if (action === 'stop' || action === 'cancel') {
        lifetime.stopConnectionBindings(workspaceId, connectionInstanceId)
      }
      if (action === 'restart') {
        lifetime
          .binding(workspaceId, connectionInstanceId, capabilityId)
          .startNextGeneration()
      }
    }
  }

  public getAddonBindingLifetime(
    addonId: string,
    workspaceId: string,
    connectionInstanceId: string,
    capabilityId?: string,
  ): AddonBindingLifetime | undefined {
    const lifetime = this.lifetimes.get(addonId)
    if (!lifetime) return undefined
    return lifetime.binding(workspaceId, connectionInstanceId, capabilityId)
  }

  public registerManifestCapabilities(
    addonId: string,
    capabilities?: readonly AddonCapability[],
  ): Either<AppError, void> {
    const validation = validateManifestCapabilities(capabilities)
    if (validation.isFailure()) return validation.forwardFailure()
    this.applyManifestCapabilities(addonId, capabilities)
    return Either.success()
  }

  private applyManifestCapabilities(
    addonId: string,
    capabilities: readonly AddonCapability[] | undefined,
  ): void {
    if (!capabilities) return
    for (const key of Array.from(this.disabledCapabilities)) {
      if (key.startsWith(`${addonId}:`)) {
        this.disabledCapabilities.delete(key)
      }
    }
    this.addonCapabilities.set(addonId, [...capabilities])
  }

  public getPunchService(): ICorePunchAPI {
    return this.punchService
  }

  public disableCapability(addonId: string, capabilityId: string): void {
    this.disabledCapabilities.add(`${addonId}:${capabilityId}`)
  }

  public enableCapability(addonId: string, capabilityId: string): void {
    this.disabledCapabilities.delete(`${addonId}:${capabilityId}`)
  }

  public isOperationSupported(
    addonId: string,
    capabilityId: string,
    operation: string,
  ): boolean {
    if (this.disabledCapabilities.has(`${addonId}:${capabilityId}`)) {
      return false
    }
    const caps = this.addonCapabilities.get(addonId)
    if (caps === undefined) return false
    if (operation.trim().length === 0) return false
    return caps.some((capability) => capability === capabilityId)
  }

  private readonly addonVaults = new Map<string, AddonScopedVault>()
  private readonly addonStorages = new Map<string, AddonScopedStorage>()
  private readonly lifetimes = new Map<string, AddonLifetime>()
  private vaultFor(addonId: string): AddonScopedVault {
    const existing = this.addonVaults.get(addonId)
    if (existing !== undefined) return existing
    const vault = new AddonScopedVault(
      addonId,
      this.credentialsVault,
      this.credentialsVault,
      this.workspaceReferenceRegistry,
      this.addonSettingsRepository,
    )
    this.addonVaults.set(addonId, vault)
    return vault
  }

  private storageFor(addonId: string): AddonScopedStorage {
    const existing = this.addonStorages.get(addonId)
    if (existing !== undefined) return existing
    const storage = new AddonScopedStorage(addonId, this.addonStorageRepository)
    this.addonStorages.set(addonId, storage)
    return storage
  }

  private activeWorkspaceId: string | null = null
  private readonly appliedSettingsRevisions = new Map<string, number>()
  private readonly latestStartedSettingsRevisions = new Map<string, number>()
  private readonly settingsApplicationStatus = new Map<
    string,
    {
      revision: number
      status: 'applied' | 'pending' | 'failed'
      error?: string
    }
  >()

  public getAppliedSettingsRevision(
    addonId: string,
    scope: AddonVaultScope,
  ): number | undefined {
    return this.appliedSettingsRevisions.get(
      this.buildSettingsRevisionKey(addonId, scope),
    )
  }

  private buildSettingsRevisionKey(
    addonId: string,
    scope: AddonVaultScope,
  ): string {
    if (scope.kind === 'addon') {
      return `${addonId}:addon`
    }
    if (scope.kind === 'workspace') {
      return `${addonId}:workspace:${scope.workspaceId}`
    }
    if (scope.kind === 'connection') {
      return `${addonId}:connection:${scope.workspaceId}:${scope.connectionInstanceId}`
    }
    return `${addonId}:capability:${scope.workspaceId}:${scope.connectionInstanceId}:${scope.capabilityId}`
  }

  public setActiveWorkspace(workspaceId: string): void {
    if (workspaceId && workspaceId !== this.activeWorkspaceId) {
      const previousWorkspaceId = this.activeWorkspaceId
      this.activeWorkspaceId = workspaceId
      let prevDisplay = 'Nenhum'
      let prevValue: string | undefined
      if (previousWorkspaceId) {
        prevDisplay = previousWorkspaceId
        prevValue = previousWorkspaceId
      }
      for (const [addonId, caps] of this.addonCapabilities.entries()) {
        const enabledCaps = caps.filter(
          (cap) => !this.disabledCapabilities.has(`${addonId}:${cap}`),
        )
        const lifetime = this.lifetimes.get(addonId)
        for (const cap of enabledCaps) {
          if (cap === 'observer' && previousWorkspaceId) {
            lifetime?.stopWorkspaceCapabilityBindings(previousWorkspaceId, cap)
          }
        }
      }
      console.log(
        `[AddonLoader] 🔄 Workspace alterado de "${prevDisplay}" para "${workspaceId}"`,
      )
      this.systemEventEmitter.emit('workspace:changed', {
        previousWorkspaceId: prevValue,
        currentWorkspaceId: workspaceId,
      })
    }
  }

  public createOAuthAPI(addonId: string): IAddonOAuthAPI {
    return {
      generatePKCE: () => generatePKCE(),
      generateState: (prefix?: string) => generateOAuthState(prefix),
      authorize: (options: OAuthAuthorizeOptions) => {
        return new Promise<OAuthResult>((resolve, reject) => {
          try {
            if (!options || !options.authUrl) {
              return reject(
                new Error('URL de autorização (authUrl) é obrigatória.'),
              )
            }

            let parsedUrl: URL
            try {
              parsedUrl = new URL(options.authUrl)
            } catch {
              return reject(
                new Error(`URL de autorização inválida: "${options.authUrl}"`),
              )
            }

            const isHttps = parsedUrl.protocol === 'https:'
            const isLocalDevelopment =
              parsedUrl.protocol === 'http:' &&
              (parsedUrl.hostname === 'localhost' ||
                parsedUrl.hostname === '127.0.0.1')

            if (!isHttps && !isLocalDevelopment) {
              return reject(
                new Error(
                  'Protocolo de URL inválido. Utilize HTTPS ou HTTP somente para localhost/127.0.0.1 em desenvolvimento.',
                ),
              )
            }

            let state = generateOAuthState()
            if (options.state) state = options.state
            const existingStateInUrl = parsedUrl.searchParams.get('state')

            if (existingStateInUrl && existingStateInUrl !== state) {
              return reject(
                new Error(
                  'Inconsistência de state: o state da authUrl não corresponde ao state esperado.',
                ),
              )
            }

            parsedUrl.searchParams.set('state', state)

            let timeoutMs = 120000
            if (options.timeoutMs && options.timeoutMs > 0) {
              timeoutMs = options.timeoutMs
            }

            const timeoutId = setTimeout(() => {
              this.pendingOAuthRequests.delete(state)
              reject(new Error('Tempo limite de autenticação esgotado.'))
            }, timeoutMs)

            this.pendingOAuthRequests.set(state, {
              addonId,
              resolve,
              reject,
              timeoutId,
            })

            const finalUrl = parsedUrl.toString()
            Promise.resolve(shell.openExternal(finalUrl)).catch((err) => {
              clearTimeout(timeoutId)
              this.pendingOAuthRequests.delete(state)
              let errText = String(err)
              if (err instanceof Error) {
                errText = err.message
              }
              reject(
                new Error(
                  `Falha ao abrir navegador para autorização: ${errText}`,
                ),
              )
            })
          } catch (err) {
            if (err instanceof Error) {
              reject(err)
              return
            }
            reject(new Error(String(err)))
          }
        })
      },
    }
  }

  public createContext(addonId: string): AddonContext {
    const addonCore = this.coreForAddon(addonId)
    const caps = this.addonCapabilities.get(addonId)
    const hasObserverCapability =
      caps !== undefined && caps.includes('observer')
    const peerSignaling = hasObserverCapability
      ? addonCore.peerSignaling
      : undefined
    const lifetime = new AddonLifetime()
    this.lifetimes.get(addonId)?.dispose()
    this.lifetimes.set(addonId, lifetime)
    const vault = this.vaultFor(addonId)

    const addonTimerbarRegistry: IRegistry<TimerbarMenuItem> = {
      register: (item: TimerbarMenuItem) => {
        const itemWithAddon = { ...item, addonId }
        if (!lifetime.isActive()) return
        this.addonTimerbarItems.set(addonId, itemWithAddon)
        lifetime.track(() => this.addonTimerbarItems.delete(addonId))
      },
      unregister: (id: string) => {
        if (!lifetime.isActive()) return
        const item = this.addonTimerbarItems.get(addonId)
        if (item?.id !== id) return
        this.addonTimerbarItems.delete(addonId)
      },
      getItems: () => {
        const item = this.addonTimerbarItems.get(addonId)
        if (!item) return []
        return [item]
      },
    }

    const menusRegistry: IAddonMenusAPI = {
      sidebar: lifetime.registry(addonId, this.sidebarRegistry),
      timerbar: addonTimerbarRegistry,
    }

    const notifications: IAddonNotificationsAPI = {
      info: async (message, title) => this.showToast('info', message, title),
      success: async (message, title) =>
        this.showToast('success', message, title),
      warning: async (message, title) =>
        this.showToast('warning', message, title),
      error: async (message, title) => this.showToast('error', message, title),
      loading: async (message, title) =>
        this.showToast('loading', message, title),
      dismiss: async (toastId) => this.dismissToast(toastId),
    }

    const capabilities = new AddonRuntimeCapabilities(
      this.localRuntime,
      this.getAddonSourceInfo(addonId),
      this.timerControlLock,
    )
    const timer = capabilities.timer
    const timeEntries = capabilities.timeEntries
    const oauth = this.createOAuthAPI(addonId)

    const settingsRegistry: IAddonSettingsAPI = {
      register: (
        schema: AddonSettingsSchemaProvider,
        options?: AddonSettingsRegisterOptions,
      ) => {
        if (!lifetime.isActive()) return
        this.addonSettingsSchemas.set(addonId, schema)
        if (options?.onApply !== undefined) {
          this.addonSettingsApplyHandlers.set(addonId, options.onApply)
        }
        if (options?.onValidate !== undefined) {
          this.addonSettingsValidateHandlers.set(addonId, options.onValidate)
        }
        if (options?.optionsProviders !== undefined) {
          this.addonSettingsOptionsProviders.set(
            addonId,
            options.optionsProviders,
          )
        }
        if (options?.operationalListProviders !== undefined) {
          this.addonSettingsOperationalListProviders.set(
            addonId,
            options.operationalListProviders,
          )
        }
        if (options?.operationalActionHandlers !== undefined) {
          this.addonSettingsOperationalActionHandlers.set(
            addonId,
            options.operationalActionHandlers,
          )
        }
        if (options?.formEvaluators !== undefined) {
          this.addonSettingsFormEvaluators.set(addonId, options.formEvaluators)
        }
        if (options?.observerSnapshotProvider !== undefined) {
          this.addonObserverSnapshotProviders.set(
            addonId,
            options.observerSnapshotProvider,
          )
        }
        if (options?.observerTimelineProvider !== undefined) {
          this.addonObserverTimelineProviders.set(
            addonId,
            options.observerTimelineProvider,
          )
        }
        lifetime.track(() => {
          this.addonSettingsSchemas.delete(addonId)
          this.addonSettingsApplyHandlers.delete(addonId)
          this.addonSettingsValidateHandlers.delete(addonId)
          this.addonSettingsOptionsProviders.delete(addonId)
          this.addonSettingsOperationalListProviders.delete(addonId)
          this.addonSettingsOperationalActionHandlers.delete(addonId)
          this.addonSettingsFormEvaluators.delete(addonId)
          this.addonObserverSnapshotProviders.delete(addonId)
          this.addonObserverTimelineProviders.delete(addonId)
          this.clearObserverRefreshTimestamps(addonId)
        })
      },
      getSchema: (context) => {
        const item = this.addonSettingsSchemas.get(addonId)
        if (!item) return undefined
        if (Array.isArray(item)) return item
        if (typeof item === 'function') return item(context)
        return undefined
      },
    }

    const dataSourceRegistryProxy: IAddonDataSourcesAPI = {
      register: (item: IDataSource) => {
        if (!lifetime.isActive()) return
        const hasDsCap = this.addonCapabilities
          .get(addonId)
          ?.includes('dataSource')
        if (
          !hasDsCap ||
          this.disabledCapabilities.has(`${addonId}:dataSource`)
        ) {
          return
        }
        const itemWithId: IDataSource & { id: string } = {
          id: addonId,
          createInstance: (context) => {
            const isScopeValid = Boolean(
              context.scope &&
              isNonEmptyString(context.scope.workspaceId) &&
              isNonEmptyString(context.scope.connectionInstanceId),
            )
            let workspaceId = ''
            let connectionInstanceId = ''
            if (context.scope && isScopeValid) {
              workspaceId = context.scope.workspaceId
              connectionInstanceId = context.scope.connectionInstanceId
            }
            const binding = lifetime.binding(
              workspaceId,
              connectionInstanceId,
              'dataSource',
            )
            const capturedGen = binding.getGeneration()
            const isOpSupported = (operation: string): boolean => {
              return this.isOperationSupported(addonId, 'dataSource', operation)
            }
            const rawInstance = item.createInstance({
              ...context,
              oauth: context.oauth ?? oauth,
            })
            return {
              tasksProvider: new GuardedTaskProvider(
                rawInstance.tasksProvider,
                binding,
                capturedGen,
                isOpSupported,
                isScopeValid,
              ),
              timeEntriesProvider: new GuardedTimeEntryProvider(
                rawInstance.timeEntriesProvider,
                binding,
                capturedGen,
                isOpSupported,
                isScopeValid,
              ),
              membersProvider: new GuardedMemberProvider(
                rawInstance.membersProvider,
                binding,
                capturedGen,
                isOpSupported,
                isScopeValid,
              ),
              metadataProvider: new GuardedMetadataProvider(
                rawInstance.metadataProvider,
                binding,
                capturedGen,
                isOpSupported,
                isScopeValid,
              ),
            }
          },
        }
        if (item.getStaticMappingFields !== undefined) {
          const rawGetStaticMappingFields =
            item.getStaticMappingFields.bind(item)
          itemWithId.getStaticMappingFields = () => {
            if (
              !this.isOperationSupported(
                addonId,
                'dataSource',
                'getMappingFields',
              )
            ) {
              return []
            }
            return rawGetStaticMappingFields()
          }
        }
        if (item.getMappingFields !== undefined) {
          const rawGetMappingFields = item.getMappingFields.bind(item)
          itemWithId.getMappingFields = async (scope: {
            workspaceId: string
            connectionInstanceId: string
          }) => {
            if (
              !scope ||
              !isNonEmptyString(scope.workspaceId) ||
              !isNonEmptyString(scope.connectionInstanceId)
            ) {
              return Either.failure(
                AppError.ValidationError('CONNECTION_SCOPE_REQUIRED'),
              )
            }
            if (
              !this.isOperationSupported(
                addonId,
                'dataSource',
                'getMappingFields',
              )
            ) {
              return Either.failure(
                AppError.Http(403, 'OPERATION_NOT_SUPPORTED'),
              )
            }
            const binding = lifetime.findScopedBinding(
              scope.workspaceId,
              scope.connectionInstanceId,
              'dataSource',
            )
            if (binding === undefined || !binding.isActive()) {
              return Either.failure(
                AppError.Unauthorized('CONNECTION_DISCONNECTED_OR_CHANGED'),
              )
            }
            const gen = binding.getGeneration()
            if (!binding.isCurrentGeneration(gen)) {
              return Either.failure(
                AppError.Unauthorized('CONNECTION_DISCONNECTED_OR_CHANGED'),
              )
            }
            const res = await rawGetMappingFields(scope)
            if (!binding.isCurrentGeneration(gen)) {
              return Either.failure(
                AppError.Unauthorized('CONNECTION_DISCONNECTED_OR_CHANGED'),
              )
            }
            return res
          }
        }
        this.dataSourceRegistry.register(itemWithId)
        lifetime.track(() => {
          this.dataSourceRegistry.unregister(addonId)
        })
      },
      unregister: (id: string) => {
        if (lifetime.isActive() && id === addonId) {
          this.dataSourceRegistry.unregister(addonId)
        }
      },
      getItems: () => this.dataSourceRegistry.getItems(),
    }

    const analyticsContributions: IAddonAnalyticsAPI = {
      register: (source) => {
        if (!lifetime.isActive())
          return Either.failure(AppError.Unauthorized('ADDON_INACTIVE'))
        if (!this.isOperationSupported(addonId, 'analytics', 'register'))
          return Either.failure(
            AppError.Http(403, 'ANALYTICS_CAPABILITY_REQUIRED'),
          )
        if (this.analyticsSources.has(addonId))
          return Either.failure(
            AppError.ValidationError('ANALYTICS_PROVIDER_ALREADY_REGISTERED'),
          )
        const registered: IAnalyticsSource = {
          createInstance: (context) => {
            const binding = lifetime.binding(
              context.scope.workspaceId,
              context.scope.connectionInstanceId,
              'analytics',
            )
            return new GuardedAnalyticsProvider(
              source.createInstance(context),
              binding,
              binding.getGeneration(),
              (operation) =>
                this.isOperationSupported(addonId, 'analytics', operation),
              context.scope,
            )
          },
        }
        this.analyticsSources.set(addonId, registered)
        lifetime.track(() => {
          if (this.analyticsSources.get(addonId) === registered)
            this.analyticsSources.delete(addonId)
        })
        return Either.success()
      },
      unregister: () => {
        if (!lifetime.isActive()) return
        this.analyticsSources.delete(addonId)
        lifetime.stopCapabilityBindings('analytics')
      },
    }

    const connectionContributions: IAddonConnectionsContributionAPI = {
      registerProfiles: (profiles) => {
        if (!lifetime.isActive())
          return Either.failure(AppError.Unauthorized('ADDON_INACTIVE'))

        if (!this.isOperationSupported(addonId, 'auth', 'registerProfiles'))
          return Either.failure(
            AppError.Unauthorized('AUTH_CAPABILITY_REQUIRED'),
          )

        if (!isValidConnectionProfileDescriptors([...profiles]))
          return Either.failure(
            AppError.ValidationError('CONNECTION_PROFILES_INVALID'),
          )

        const declaredCaps = this.addonCapabilities.get(addonId) ?? []

        for (const profile of profiles) {
          for (const cap of profile.capabilities) {
            if (!declaredCaps.includes(cap)) {
              return Either.failure(
                AppError.Unauthorized(
                  'CONNECTION_PROFILE_CAPABILITY_NOT_DECLARED',
                ),
              )
            }
          }
        }

        this.profilesResolver.registerProfiles(addonId, profiles)
        lifetime.track(() => {
          this.profilesResolver.unregisterProfiles(addonId)
        })
        return Either.success()
      },
      unregisterProfiles: () => {
        if (lifetime.isActive()) {
          this.profilesResolver.unregisterProfiles(addonId)
        }
      },
      registerSchema: (connectionProfileId, schema) => {
        if (!lifetime.isActive())
          return Either.failure(AppError.Unauthorized('ADDON_INACTIVE'))
        if (!this.isOperationSupported(addonId, 'auth', 'registerSchema'))
          return Either.failure(
            AppError.Unauthorized('AUTH_CAPABILITY_REQUIRED'),
          )
        const result = this.profilesResolver.registerSchema(
          addonId,
          connectionProfileId,
          schema,
        )
        if (result.isFailure()) return result
        lifetime.track(() =>
          this.profilesResolver.unregisterSchema(addonId, connectionProfileId),
        )
        return Either.success()
      },
      unregisterSchema: (connectionProfileId) => {
        if (lifetime.isActive())
          this.profilesResolver.unregisterSchema(addonId, connectionProfileId)
      },
      registerAuthenticator: (authenticator) => {
        if (!lifetime.isActive())
          return Either.failure(AppError.Unauthorized('ADDON_INACTIVE'))

        if (
          !this.isOperationSupported(addonId, 'auth', 'registerAuthenticator')
        )
          return Either.failure(
            AppError.Unauthorized('AUTH_CAPABILITY_REQUIRED'),
          )

        if (!isNonEmptyString(authenticator.authProfileId))
          return Either.failure(
            AppError.ValidationError('AUTH_PROFILE_ID_REQUIRED'),
          )

        if (
          authenticator.method !== 'credentials' &&
          authenticator.method !== 'oauth' &&
          authenticator.method !== 'webSession'
        )
          return Either.failure(
            AppError.ValidationError('UNSUPPORTED_AUTHENTICATION_METHOD'),
          )

        this.authenticatorRegistry.register(addonId, authenticator)
        lifetime.track(() => {
          this.authenticatorRegistry.unregister(
            addonId,
            authenticator.authProfileId,
          )
        })
        return Either.success()
      },
      unregisterAuthenticator: (authProfileId: string) => {
        if (lifetime.isActive()) {
          this.authenticatorRegistry.unregister(addonId, authProfileId)
        }
      },
    }

    const scopedCommands: IAddonCommandsAPI = {
      register: (id: string, handler: CommandHandler) => {
        if (!lifetime.isActive()) return
        this.commandRegistry.registerOwned(addonId, id, handler)
        lifetime.track(() => this.commandRegistry.unregisterOwned(addonId, id))
      },
      unregister: (id: string) => {
        if (lifetime.isActive())
          this.commandRegistry.unregisterOwned(addonId, id)
      },
      execute: (id: string, ...args: CommandArgument[]) => {
        if (id === 'theme:set') {
          const [themeId] = args
          if (isString(themeId) && themeId.length > 0)
            return this.commandRegistry.execute(id, `${addonId}:${themeId}`)
          return this.commandRegistry.execute(id, ...args)
        }
        return this.commandRegistry.execute(`${addonId}:${id}`, ...args)
      },
      has: (id: string) => {
        if (id === 'theme:set') return this.commandRegistry.has(id)
        return this.commandRegistry.has(`${addonId}:${id}`)
      },
    }

    const addonHttpClient = this.httpClientFactory.createClient({})

    const observerApi: ICoreObserverAPI = {
      getTimeline: async (request: CoreObserverTimelineRequest) => {
        const snapshotResult = await this.getObserverTimeline(
          request.workspaceId,
          request.date,
          request.localOnly,
          request.addonId,
        )
        if (snapshotResult.isFailure()) return snapshotResult

        if (!request.addonId) return snapshotResult

        const filteredTracks = snapshotResult.success.tracks.filter(
          (track) => track.addonId === request.addonId,
        )

        return Either.success({
          ...snapshotResult.success,
          tracks: filteredTracks,
        })
      },
      appendTimeline: async (request: CoreObserverAppendTimelineRequest) => {
        if (
          !lifetime.isActive() ||
          !this.addonObserverTimelineProviders.has(addonId)
        )
          return Either.failure(
            AppError.Unauthorized('OBSERVER_PROVIDER_REQUIRED'),
          )

        if (!/^\d{4}-\d{2}-\d{2}$/.test(request.date))
          return Either.failure(
            AppError.ValidationError('OBSERVER_DATE_INVALID'),
          )

        const workspace = await addonCore.workspaces.get(request.workspaceId)
        if (workspace.isFailure()) return workspace.forwardFailure()
        if (!lifetime.isActive())
          return Either.failure(AppError.Unauthorized('ADDON_INACTIVE'))

        try {
          await this.persistObserverTimelineItems(
            request.workspaceId,
            request.date,
            addonId,
            request.items,
          )
          return Either.success()
        } catch {
          return Either.failure(
            AppError.Internal('OBSERVER_TIMELINE_WRITE_FAILED'),
          )
        }
      },
    }

    const addonsApi: ICoreAddonsAPI = {
      listInstalled: () => this.addonCatalogGateway.listInstalled(),
      listCatalog: () => this.addonCatalogGateway.listCatalog(),
      install: (targetAddonId: string) =>
        this.addonCatalogGateway.install(targetAddonId),
      uninstall: (targetAddonId: string) =>
        this.addonCatalogGateway.uninstall(targetAddonId),
      getSettings: (targetAddonId: string, scope: AddonVaultScope) =>
        this.getAddonSettings(targetAddonId, scope),
      updateSettings: (request: CoreAddonUpdateSettingsRequest) =>
        this.saveAddonSettings(
          request.addonId,
          request.scope,
          request.expectedRevision,
          request.values,
        ),
    }

    const punchContributions: IAddonPunchAPI = {
      register: (provider: IPunchProvider) => {
        if (!lifetime.isActive()) {
          return Either.failure(AppError.Unauthorized('ADDON_INACTIVE'))
        }

        if (!this.isOperationSupported(addonId, 'punch', 'register')) {
          return Either.failure(AppError.Http(403, 'PUNCH_CAPABILITY_REQUIRED'))
        }

        const result = this.punchProviderRegistry.register(addonId, provider)
        if (result.isFailure()) return result

        lifetime.track(() => {
          this.punchProviderRegistry.unregister(addonId, provider.id)
        })
        return Either.success()
      },
      unregister: (providerId: string) => {
        if (!lifetime.isActive()) return
        this.punchProviderRegistry.unregister(addonId, providerId)
      },
    }

    const declaredDomains = this.addonAllowedDomains.get(addonId)
    const allowedDomains: readonly string[] =
      declaredDomains !== undefined ? declaredDomains : []
    const webSession: IAddonWebSessionAPI = new ElectronAddonWebSession(
      addonId,
      allowedDomains,
      this.webSessionRuntime,
    )

    const codeReviewContributions: IAddonCodeReviewAPI = {
      registerProvider: (provider: ICodeReviewProvider) => {
        if (!lifetime.isActive()) {
          return { dispose: () => undefined }
        }

        const providerId = provider.id.trim()
        if (!providerId) {
          return { dispose: () => undefined }
        }

        this.codeReviewProviders.set(providerId, {
          addonId,
          provider,
        })

        const dispose = (): void => {
          const current = this.codeReviewProviders.get(providerId)
          if (current?.addonId === addonId) {
            this.codeReviewProviders.delete(providerId)
          }
        }

        lifetime.track(dispose)
        return { dispose }
      },
    }

    const viewsContributions: IAddonViewsAPI = {
      register: (
        definition: AddonViewDefinition,
        handler: AddonViewRpcHandler,
      ) => {
        if (!lifetime.isActive()) {
          return { dispose: () => undefined }
        }

        const viewId = definition.id.trim()
        if (!viewId) {
          return { dispose: () => undefined }
        }

        const key = `${addonId}:${viewId}`
        this.registeredViews.set(key, {
          addonId,
          definition: { ...definition, id: viewId },
          handler,
          revision: randomUUID(),
        })

        const dispose = (): void => {
          this.registeredViews.delete(key)
        }

        lifetime.track(dispose)
        return { dispose }
      },
    }

    return {
      core: {
        runtime: lifetime.availability(addonCore.runtime),
        workspaces: addonCore.workspaces,
        connections: addonCore.connections,
        tasks: addonCore.tasks,
        metadata: addonCore.metadata,
        members: addonCore.members,
        timer,
        timeEntries,
        observer: observerApi,
        punch: this.punchService,
        addons: addonsApi,
      },
      contributions: {
        commands: scopedCommands,
        menus: menusRegistry,
        settings: settingsRegistry,
        dataSources: dataSourceRegistryProxy,
        analytics: analyticsContributions,
        codeReview: codeReviewContributions,
        connections: connectionContributions,
        punch: punchContributions,
        themes: lifetime.registry(addonId, this.themesRegistry),
        views: viewsContributions,
      },
      host: {
        events: lifetime.events(this.systemEventEmitter),
        notifications,
        vault,
        storage: this.storageFor(addonId),
        oauth,
        webSession,
        http: addonHttpClient,
        ...(peerSignaling !== undefined && {
          peerSignaling: {
            exchange: (command) => {
              if (!lifetime.isActive())
                return Promise.resolve(
                  Either.failure(AppError.Unauthorized('ADDON_INACTIVE')),
                )
              return peerSignaling.exchange(command)
            },
          },
        }),
      },
      http: addonHttpClient,
    }
  }

  public isOAuthAuthenticator(addonId: string, authProfileId: string): boolean {
    const authenticator = this.authenticatorRegistry.getAuthenticator(
      addonId,
      authProfileId,
    )
    return authenticator?.method === 'oauth'
  }

  public async authorizeConnectionOAuth(input: {
    workspaceId: string
    connectionInstanceId: string
    addonId: string
    authorizationRole: string
    configuration: Readonly<Record<string, string | number | boolean>>
  }): Promise<
    Either<
      AppError,
      {
        identity?: {
          kind: string
          providerId: string
          tenantId?: string
          providerSubjectId: string
          displayName: string
        }
      }
    >
  > {
    const core = this.coreForAddon(input.addonId)
    const requestResult = await core.connections.createAuthorizationRequest({
      workspaceId: input.workspaceId,
      connectionInstanceId: input.connectionInstanceId,
      authorizationRole: input.authorizationRole,
    })
    if (requestResult.isFailure()) return requestResult.forwardFailure()

    let state = ''
    try {
      const parsedUrl = new URL(requestResult.success.authUrl)
      state = parsedUrl.searchParams.get('state') ?? ''
    } catch {
      return Either.failure(AppError.ValidationError('INVALID_OAUTH_AUTH_URL'))
    }

    if (!state)
      return Either.failure(AppError.ValidationError('OAUTH_STATE_MISSING'))

    const timeoutMs =
      requestResult.success.timeoutMs > 0
        ? requestResult.success.timeoutMs
        : 120_000

    let callbackResult: OAuthResult
    try {
      callbackResult = await new Promise<OAuthResult>((resolve, reject) => {
        const timeoutId = setTimeout(() => {
          this.pendingOAuthRequests.delete(state)
          reject(new Error('Tempo limite de autenticação esgotado.'))
        }, timeoutMs)

        this.pendingOAuthRequests.set(state, {
          addonId: input.addonId,
          resolve,
          reject,
          timeoutId,
        })

        Promise.resolve(
          shell.openExternal(requestResult.success.authUrl),
        ).catch((err) => {
          clearTimeout(timeoutId)
          this.pendingOAuthRequests.delete(state)
          const errText = err instanceof Error ? err.message : String(err)
          reject(
            new Error(`Falha ao abrir navegador para autorização: ${errText}`),
          )
        })
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'OAUTH_FLOW_FAILED'
      return Either.failure(AppError.Internal(message))
    }

    const completeResult = await core.connections.completeAuthentication(
      {
        workspaceId: input.workspaceId,
        connectionInstanceId: input.connectionInstanceId,
        authorizationRole: input.authorizationRole,
      },
      {
        code: callbackResult.code,
        state: callbackResult.state ?? state,
        configuration: input.configuration,
      },
    )
    if (completeResult.isFailure()) return completeResult.forwardFailure()

    const identity = completeResult.success.identity
    if (!identity) return Either.success({})

    return Either.success({
      identity: {
        kind: identity.kind,
        providerId: input.addonId,
        providerSubjectId: input.connectionInstanceId,
        displayName: identity.displayName,
      },
    })
  }

  public handleOAuthCallbackUrl(rawUrl: string): boolean {
    try {
      const link = parseRastroDeepLink(rawUrl, app.isPackaged)
      if (link?.kind !== 'oauth') return false

      console.log(
        '[AddonLoader] 🔗 Deep Link OAuth recebido em /oauth/callback',
      )
      const params: Record<string, string> = {}
      link.url.searchParams.forEach((val, key) => {
        params[key] = val
      })

      const state = params.state
      const code = params.code
      let error = params.error
      if (!error && params.error_description) {
        error = params.error_description
      }

      if (!state) {
        console.warn(
          '[AddonLoader] ⚠️ Callback OAuth ignorado: state ausente no Deep Link.',
        )
        return false
      }

      const req = this.pendingOAuthRequests.get(state)
      if (!req) {
        console.warn(
          '[AddonLoader] ⚠️ Callback OAuth ignorado: state desconhecido ou expirado.',
        )
        return false
      }

      clearTimeout(req.timeoutId)
      this.pendingOAuthRequests.delete(state)

      if (error) {
        let errorDesc = error
        if (params.error && params.error_description) {
          errorDesc = `${params.error}: ${params.error_description}`
        }
        req.reject(new Error(errorDesc))
        return true
      }

      if (code) {
        req.resolve({ code, state, ...params })
        return true
      }

      req.reject(new Error('Código de autorização não retornado.'))
      return true
    } catch (err) {
      console.error(
        '❌ [AddonLoader] Erro ao processar callback OAuth deep link:',
        err,
      )
      return false
    }
  }

  public async activateAddon(
    addonId: string,
    addonInstance: IAddon,
    manifest?: IAddonManifest,
  ): Promise<boolean> {
    const outcome = await this.performActivation(
      addonId,
      addonInstance,
      manifest,
    )
    return outcome.isSuccess()
  }

  private async performActivation(
    addonId: string,
    addonInstance: IAddon,
    manifest?: IAddonManifest,
  ): Promise<Either<AddonActivationError, void>> {
    if (manifest && manifest.capabilities) {
      const capResult = validateManifestCapabilities(manifest.capabilities)
      if (capResult.isFailure()) {
        const msg = capResult.failure.messageKey
        console.error(
          `[AddonLoader] Addon ${addonId} recusado por capacidade incompatível: ${msg}`,
        )
        return Either.failure(
          new AddonActivationError(
            'manifest',
            'CONTRACT_VIOLATION',
            `Capabilities inválidas: ${msg}`,
          ),
        )
      }
    }

    if (this.activeAddons.has(addonId)) await this.deactivateAddon(addonId)
    this.applyManifestCapabilities(addonId, manifest?.capabilities)
    if (Array.isArray(manifest?.allowedDomains)) {
      this.addonAllowedDomains.set(addonId, [...manifest.allowedDomains])
    }
    const context = this.createContext(addonId)

    try {
      await addonInstance.activate(context)
    } catch (error) {
      let technicalMessage = String(error)
      if (error instanceof Error) {
        technicalMessage = error.message
      }
      if (isString(error)) {
        technicalMessage = error
      }
      if (isRecord(error)) {
        const candidateMsg = error['message']
        if (isString(candidateMsg)) {
          technicalMessage = candidateMsg
        }
      }

      try {
        await addonInstance.deactivate()
      } catch (cleanupError) {
        console.error(
          '[AddonLoader] Partial activation cleanup failed:',
          cleanupError,
        )
      }
      await this.deactivateAddon(addonId)
      console.error('[AddonLoader] Activation failed:', error)
      return Either.failure(
        new AddonActivationError(
          'activate',
          'INITIALIZATION_FAILED',
          technicalMessage,
        ),
      )
    }

    this.activeAddons.set(addonId, { addonId, instance: addonInstance })
    this.clearLoadFailure(addonId)
    console.log(`✅ [AddonLoader] Addon ativado com sucesso: ${addonId}`)
    if (this.activeWorkspaceId) {
      this.systemEventEmitter.emit('workspace:changed', {
        previousWorkspaceId: this.activeWorkspaceId,
        currentWorkspaceId: this.activeWorkspaceId,
      })
    }
    return Either.success()
  }

  public async deactivateAddon(addonId: string): Promise<void> {
    this.timerControlLock.release(addonId)
    this.oauthAttemptCoordinator.invalidateForAddon(addonId)
    this.addonCapabilities.delete(addonId)
    for (const key of Array.from(this.disabledCapabilities)) {
      if (key.startsWith(`${addonId}:`)) {
        this.disabledCapabilities.delete(key)
      }
    }
    for (const [state, req] of this.pendingOAuthRequests.entries()) {
      if (req.addonId === addonId) {
        clearTimeout(req.timeoutId)
        this.pendingOAuthRequests.delete(state)
        req.reject(
          new Error(`Addon '${addonId}' desativado durante a autenticação.`),
        )
      }
    }
    const item = this.activeAddons.get(addonId)
    try {
      if (item !== undefined) await item.instance.deactivate()
    } finally {
      this.timerControlLock.release(addonId)
      this.lifetimes.get(addonId)?.dispose()
      this.lifetimes.delete(addonId)
      this.activeAddons.delete(addonId)
      this.addonDirectories.delete(addonId)
      this.localDevAddonIds.delete(addonId)
      this.addonSettingsSchemas.delete(addonId)
      this.clearLoadFailure(addonId)

      if (this.activeThemeId !== null) {
        const themeBelongsToAddon =
          this.activeThemeId === addonId ||
          this.activeThemeId.startsWith(`${addonId}:`)
        const activeTheme = this.getActiveTheme()

        if (themeBelongsToAddon || activeTheme === null) {
          this.setActiveTheme(null)
        }
      }
    }
  }

  public hasActiveAddon(addonId: string): boolean {
    return this.activeAddons.has(addonId)
  }

  public async reloadFromDisk(
    addonId: string,
    addonFolderPath: string,
  ): Promise<boolean> {
    const inFlight = this.loadingAddons.get(addonId)
    if (inFlight !== undefined) {
      await inFlight
    }

    if (this.hasActiveAddon(addonId)) {
      await this.deactivateAddon(addonId)
    }

    const loadPromise = this.performLoadAndActivateFromDisk(
      addonId,
      addonFolderPath,
      true,
    )
    this.loadingAddons.set(addonId, loadPromise)
    try {
      return await loadPromise
    } finally {
      this.loadingAddons.delete(addonId)
    }
  }

  public async loadAndActivateFromDisk(
    addonId: string,
    addonFolderPath: string,
  ): Promise<boolean> {
    if (this.hasActiveAddon(addonId)) return true
    const inFlight = this.loadingAddons.get(addonId)
    if (inFlight !== undefined) {
      return await inFlight
    }

    const loadPromise = this.performLoadAndActivateFromDisk(
      addonId,
      addonFolderPath,
      false,
    )
    this.loadingAddons.set(addonId, loadPromise)
    try {
      return await loadPromise
    } finally {
      this.loadingAddons.delete(addonId)
    }
  }

  private async performLoadAndActivateFromDisk(
    addonId: string,
    addonFolderPath: string,
    forceReload = false,
  ): Promise<boolean> {
    let currentStage: AddonLoadFailureStage = 'authorize'
    let currentTargetEntry: string | undefined = undefined
    let metaName: string | undefined
    let metaIconUrl: string | undefined

    try {
      currentStage = 'authorize'
      this.licensedAddonIds.delete(addonId)
      const authorization = await this.addonAccessService.authorizeDirectory(
        addonId,
        addonFolderPath,
        'load',
      )
      if (authorization.isFailure()) {
        if (this.hasActiveAddon(addonId)) await this.deactivateAddon(addonId)
        console.warn(
          '[AddonLoader] Pacote bloqueado:',
          addonId,
          authorization.failure.messageKey,
          authorization.failure.details,
        )
        this.recordLoadFailure(
          addonId,
          addonFolderPath,
          currentTargetEntry,
          'authorize',
          'AUTHORIZATION_FAILED',
          authorization.failure.messageKey,
        )
        return false
      }
      if (authorization.success.classification !== 'free')
        this.licensedAddonIds.add(addonId)
      if (this.hasActiveAddon(addonId)) return true
      const requiredApiVersion = authorization.success.requiredApiVersion

      const isPlaywrightE2E = process.env.PLAYWRIGHT_TEST === '1'

      let currentVersion = sdkPkg.version
      if (this.hostSdkVersion) {
        currentVersion = this.hostSdkVersion
      }
      if (isPlaywrightE2E) {
        currentVersion = '-1'
      }

      if (isLocalSdkDevelopmentAddon(addonFolderPath, app.isPackaged)) {
        currentVersion = '-1'
      }

      currentStage = 'apiVersion'
      if (!isApiVersionCompatible(requiredApiVersion, currentVersion)) {
        let reqDisplay = 'desconhecida'
        if (requiredApiVersion) {
          reqDisplay = requiredApiVersion
        }
        const msg = `Requer API ${reqDisplay}, mas o aplicativo suporta a API ${currentVersion}`
        console.warn(
          `⚠️ [AddonLoader] Addon "${addonId}" ignorado: requer API ${reqDisplay}, mas o aplicativo suporta a API ${currentVersion}`,
        )
        this.recordLoadFailure(
          addonId,
          addonFolderPath,
          currentTargetEntry,
          'apiVersion',
          'API_VERSION_INCOMPATIBLE',
          msg,
        )
        return false
      }

      currentStage = 'entry'
      const possibleEntries = [
        join(addonFolderPath, 'dist', 'index.js'),
        join(addonFolderPath, 'dist', 'index.mjs'),
        join(addonFolderPath, 'index.js'),
      ]

      let targetEntry: string | null = null
      for (const entry of possibleEntries) {
        if (existsSync(entry)) {
          targetEntry = entry
          break
        }
      }

      if (!targetEntry) {
        const msg = `Ponto de entrada JS não encontrado para o addon "${addonId}" em: ${addonFolderPath}`
        console.warn(`⚠️ [AddonLoader] ${msg}`)
        this.recordLoadFailure(
          addonId,
          addonFolderPath,
          undefined,
          'entry',
          'ENTRY_NOT_FOUND',
          msg,
        )
        return false
      }

      currentTargetEntry = targetEntry
      let fileUrl = pathToFileURL(targetEntry).href
      if (forceReload) {
        fileUrl = `${fileUrl}?reload=${Date.now()}`
      }

      let parsedCapabilities: AddonCapability[] | undefined
      let parsedAllowedDomains: string[] | undefined
      const manifestPathYaml = join(addonFolderPath, 'manifest.yaml')
      const manifestPathYml = join(addonFolderPath, 'manifest.yml')
      const manifestPathJson = join(addonFolderPath, 'manifest.json')

      currentStage = 'manifest'
      try {
        if (existsSync(manifestPathYaml)) {
          const parsed = yaml.load(readFileSync(manifestPathYaml, 'utf-8'))
          if (isRecord(parsed)) {
            if (isString(parsed.name)) metaName = parsed.name
            if (isString(parsed.iconUrl)) metaIconUrl = parsed.iconUrl
            const capabilitiesResult = parseDiskManifestCapabilities(parsed)
            if (capabilitiesResult.isFailure()) {
              console.error(
                '[AddonLoader] Manifesto inválido:',
                capabilitiesResult.failure.messageKey,
              )
              this.recordLoadFailure(
                addonId,
                addonFolderPath,
                currentTargetEntry,
                'manifest',
                'CONTRACT_VIOLATION',
                `Capabilities inválidas: ${capabilitiesResult.failure.messageKey}`,
                { name: metaName, iconUrl: metaIconUrl },
              )
              return false
            }
            parsedCapabilities = capabilitiesResult.success
            if (Array.isArray(parsed.allowedDomains)) {
              parsedAllowedDomains = parsed.allowedDomains.filter(
                (entry): entry is string => isNonEmptyString(entry),
              )
            }
          }
        }
        if (!metaName && existsSync(manifestPathYml)) {
          const parsed = yaml.load(readFileSync(manifestPathYml, 'utf-8'))
          if (isRecord(parsed)) {
            if (isString(parsed.name)) metaName = parsed.name
            if (isString(parsed.iconUrl)) metaIconUrl = parsed.iconUrl
            const capabilitiesResult = parseDiskManifestCapabilities(parsed)
            if (capabilitiesResult.isFailure()) {
              console.error(
                '[AddonLoader] Manifesto inválido:',
                capabilitiesResult.failure.messageKey,
              )
              this.recordLoadFailure(
                addonId,
                addonFolderPath,
                currentTargetEntry,
                'manifest',
                'CONTRACT_VIOLATION',
                `Capabilities inválidas: ${capabilitiesResult.failure.messageKey}`,
                { name: metaName, iconUrl: metaIconUrl },
              )
              return false
            }
            parsedCapabilities = capabilitiesResult.success
            if (Array.isArray(parsed.allowedDomains)) {
              parsedAllowedDomains = parsed.allowedDomains.filter(
                (entry): entry is string => isNonEmptyString(entry),
              )
            }
          }
        }
        if (!metaName && existsSync(manifestPathJson)) {
          const parsed = yaml.load(readFileSync(manifestPathJson, 'utf-8'))
          if (isRecord(parsed)) {
            if (isString(parsed.name)) metaName = parsed.name
            if (isString(parsed.iconUrl)) metaIconUrl = parsed.iconUrl
            const capabilitiesResult = parseDiskManifestCapabilities(parsed)
            if (capabilitiesResult.isFailure()) {
              console.error(
                '[AddonLoader] Manifesto inválido:',
                capabilitiesResult.failure.messageKey,
              )
              this.recordLoadFailure(
                addonId,
                addonFolderPath,
                currentTargetEntry,
                'manifest',
                'CONTRACT_VIOLATION',
                `Capabilities inválidas: ${capabilitiesResult.failure.messageKey}`,
                { name: metaName, iconUrl: metaIconUrl },
              )
              return false
            }
            parsedCapabilities = capabilitiesResult.success
            if (Array.isArray(parsed.allowedDomains)) {
              parsedAllowedDomains = parsed.allowedDomains.filter(
                (entry): entry is string => isNonEmptyString(entry),
              )
            }
          }
        }
      } catch (manifestReadErr) {
        let manifestErrMsg = 'Manifesto ilegível ou estrutura inválida'
        if (manifestReadErr instanceof Error) {
          manifestErrMsg = manifestReadErr.message
        }
        this.recordLoadFailure(
          addonId,
          addonFolderPath,
          currentTargetEntry,
          'manifest',
          'MANIFEST_INVALID',
          manifestErrMsg,
          { name: metaName, iconUrl: metaIconUrl },
        )
        return false
      }

      if (!metaIconUrl) {
        metaIconUrl = this.resolveLocalIconUrl(addonFolderPath)
      }

      if (metaName || metaIconUrl) {
        this.addonMetadata.set(addonId, {
          name: metaName,
          iconUrl: metaIconUrl,
        })
      }

      let diskManifest: IAddonManifest | undefined
      if (parsedCapabilities !== undefined) {
        let manifestName = addonId
        if (metaName) {
          manifestName = metaName
        }
        diskManifest = {
          id: addonId,
          name: manifestName,
          version: '1.0.0',
          author: '',
          shortDescription: '',
          description: '',
          capabilities: parsedCapabilities,
          allowedDomains: parsedAllowedDomains,
        }
      }

      currentStage = 'import'
      let loadedModule: object
      try {
        loadedModule = await import(fileUrl)
      } catch (importErr) {
        let importErrMsg = String(importErr)
        if (importErr instanceof Error) {
          importErrMsg = importErr.message
        }
        this.recordLoadFailure(
          addonId,
          addonFolderPath,
          currentTargetEntry,
          'import',
          'IMPORT_FAILED',
          importErrMsg,
          { name: metaName, iconUrl: metaIconUrl },
        )
        return false
      }

      currentStage = 'contract'
      let exportedCandidate: object | Function = loadedModule
      if (isRecord(loadedModule) && hasProperty(loadedModule, 'default')) {
        const defaultExport = loadedModule.default
        if (isRecord(defaultExport) || isFunction(defaultExport)) {
          exportedCandidate = defaultExport
        }
      }

      if (isAddonConstructor(exportedCandidate)) {
        currentStage = 'instantiate'
        let addonInstance: IAddon
        try {
          addonInstance = new exportedCandidate()
        } catch (instantiateErr) {
          let instMsg = String(instantiateErr)
          if (instantiateErr instanceof Error) {
            instMsg = instantiateErr.message
          }
          this.recordLoadFailure(
            addonId,
            addonFolderPath,
            currentTargetEntry,
            'instantiate',
            'INSTANTIATION_FAILED',
            instMsg,
            { name: metaName, iconUrl: metaIconUrl },
          )
          return false
        }

        currentStage = 'activate'
        this.addonDirectories.set(addonId, addonFolderPath)
        if (isLocalSdkDevelopmentAddon(addonFolderPath, app.isPackaged)) {
          this.localDevAddonIds.add(addonId)
        }

        const activationOutcome = await this.performActivation(
          addonId,
          addonInstance,
          diskManifest,
        )
        if (activationOutcome.isFailure()) {
          this.recordLoadFailure(
            addonId,
            addonFolderPath,
            currentTargetEntry,
            activationOutcome.failure.stage,
            activationOutcome.failure.reason,
            activationOutcome.failure.technicalMessage,
            { name: metaName, iconUrl: metaIconUrl },
          )
          return false
        }
        return true
      }

      if (isAddonInstance(exportedCandidate)) {
        currentStage = 'activate'
        this.addonDirectories.set(addonId, addonFolderPath)
        if (isLocalSdkDevelopmentAddon(addonFolderPath, app.isPackaged)) {
          this.localDevAddonIds.add(addonId)
        }

        const activationOutcome = await this.performActivation(
          addonId,
          exportedCandidate,
          diskManifest,
        )
        if (activationOutcome.isFailure()) {
          this.recordLoadFailure(
            addonId,
            addonFolderPath,
            currentTargetEntry,
            activationOutcome.failure.stage,
            activationOutcome.failure.reason,
            activationOutcome.failure.technicalMessage,
            { name: metaName, iconUrl: metaIconUrl },
          )
          return false
        }
        return true
      }

      console.warn(
        `⚠️ [AddonLoader] Exportação padrão inválida para o addon "${addonId}" em: ${targetEntry}`,
      )
      this.recordLoadFailure(
        addonId,
        addonFolderPath,
        currentTargetEntry,
        'contract',
        'INVALID_DEFAULT_EXPORT',
        `Exportação padrão inválida em ${targetEntry}`,
        { name: metaName, iconUrl: metaIconUrl },
      )
      return false
    } catch (err) {
      let message = String(err)
      if (err instanceof Error) {
        message = err.message
      }
      console.error(
        `❌ [AddonLoader] Erro inesperado ao carregar addon "${addonId}" do disco (${addonFolderPath}):`,
        message,
      )
      this.recordLoadFailure(
        addonId,
        addonFolderPath,
        currentTargetEntry,
        currentStage,
        'UNEXPECTED_ERROR',
        message,
        { name: metaName, iconUrl: metaIconUrl },
      )
      return false
    }
  }

  public async loadInstalledAddons(
    addons: Array<{ id: string; path: string }>,
  ): Promise<void> {
    for (const addon of addons) {
      if (!addon.id || !addon.path) continue
      try {
        await this.loadAndActivateFromDisk(addon.id, addon.path)
      } catch (err) {
        let errMessage = String(err)
        if (err instanceof Error) {
          errMessage = err.message
        }
        console.error(
          `❌ [AddonLoader] Falha ao inicializar addon instalado "${addon.id}":`,
          errMessage,
        )
      }
    }
  }

  public getConfiguredActiveThemeAddonId(): string | null {
    if (this.activeThemeId === null) return null
    const prefix = this.activeThemeId.split(':')[0]
    if (!prefix) return null
    return prefix
  }

  public registerPendingBootAddons(
    addons: Array<{ id: string; path: string }>,
  ): void {
    for (const addon of addons) {
      if (!addon.id || !addon.path) continue
      if (this.hasActiveAddon(addon.id)) continue
      this.pendingBootAddons.set(addon.id, addon.path)
    }
  }

  public async ensureAddonActivated(addonId: string): Promise<boolean> {
    if (!addonId) return false
    if (this.hasActiveAddon(addonId)) return true

    const inFlight = this.loadingAddons.get(addonId)
    if (inFlight !== undefined) {
      return await inFlight
    }

    const pendingPath = this.pendingBootAddons.get(addonId)
    if (pendingPath === undefined) return false

    this.pendingBootAddons.delete(addonId)
    return await this.loadAndActivateFromDisk(addonId, pendingPath)
  }

  public async loadInstalledAddonsInBackground(
    addons: Array<{ id: string; path: string }>,
    priorityAddonIds: readonly string[],
    onAddonLoaded?: (addonId: string, loaded: boolean) => void,
  ): Promise<void> {
    if (this.backgroundLoadPromise !== null) {
      return await this.backgroundLoadPromise
    }

    this.registerPendingBootAddons(addons)

    const priorityOrder = new Map<string, number>()
    for (let i = 0; i < priorityAddonIds.length; i += 1) {
      const id = priorityAddonIds[i]
      if (!priorityOrder.has(id)) priorityOrder.set(id, i)
    }

    const prioritized: Array<{ id: string; path: string }> = []
    const deferred: Array<{ id: string; path: string }> = []

    for (const addon of addons) {
      if (!addon.id || !addon.path) continue

      if (priorityOrder.has(addon.id)) {
        prioritized.push(addon)
        continue
      }

      deferred.push(addon)
    }

    prioritized.sort(
      (a, b) => (priorityOrder.get(a.id) ?? 0) - (priorityOrder.get(b.id) ?? 0),
    )

    const ordered = [...prioritized, ...deferred]

    const run = async (): Promise<void> => {
      for (const addon of ordered) {
        if (this.hasActiveAddon(addon.id)) {
          this.pendingBootAddons.delete(addon.id)
          continue
        }

        let loaded = false
        try {
          this.pendingBootAddons.delete(addon.id)
          loaded = await this.loadAndActivateFromDisk(addon.id, addon.path)
        } catch (err) {
          let errMessage = String(err)
          if (err instanceof Error) {
            errMessage = err.message
          }
          console.error(
            `❌ [AddonLoader] Falha ao inicializar addon instalado "${addon.id}":`,
            errMessage,
          )
        }

        if (loaded && this.activeThemeId !== null) {
          const activeTheme = this.getActiveTheme()
          const matchesAddon =
            activeTheme !== null &&
            (activeTheme.id === addon.id ||
              activeTheme.id.startsWith(`${addon.id}:`) ||
              this.activeThemeId === addon.id)

          if (matchesAddon) {
            this.broadcastActiveThemeChanged(activeTheme)
          }
        }

        if (onAddonLoaded) {
          onAddonLoaded(addon.id, loaded)
        }

        await new Promise<void>((resolve) => {
          setImmediate(resolve)
        })
      }
    }

    this.backgroundLoadPromise = run().finally(() => {
      this.backgroundLoadPromise = null
    })

    return await this.backgroundLoadPromise
  }

  private broadcastActiveThemeChanged(activeTheme: AddonTheme | null): void {
    try {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('addons:theme-changed', activeTheme)
        }
      }
    } catch (err) {
      console.error(
        '❌ [AddonLoader] Erro ao enviar IPC de theme-changed:',
        err,
      )
    }
  }

  public getActiveWorkspaceId(): string | null {
    return this.activeWorkspaceId
  }

  public async getSettingsSchema(
    addonId: string,
    scope?: AddonVaultScope,
  ): Promise<AddonSettingsSchema> {
    const item = this.activeAddons.get(addonId)
    if (!item?.instance) return []

    let schema: AddonSettingsSchema = []

    const resolvedScope = scope
    let resolvedWorkspaceId: string | undefined = undefined
    if (resolvedScope?.kind === 'workspace') {
      resolvedWorkspaceId = resolvedScope.workspaceId
    }

    const provider = this.addonSettingsSchemas.get(addonId)
    if (Array.isArray(provider)) {
      schema = provider
    }
    if (typeof provider === 'function') {
      schema = await provider({
        scope: resolvedScope,
        workspaceId: resolvedWorkspaceId,
      })
    }

    const dataSources = this.dataSourceRegistry.getItems()
    const isDataSource = dataSources.some((d) => d.id === addonId)

    if (isDataSource) {
      const instancesTab: AddonSettingsTab = {
        id: 'instances',
        label: 'Instâncias',
        fields: [
          {
            id: 'connection-manager',
            type: 'datasource-instances',
            label: 'Instâncias Conectadas',
          },
        ],
      }

      if (!Array.isArray(schema)) {
        return [instancesTab]
      }

      if (isFlatSettingsFieldList(schema)) {
        return [
          instancesTab,
          {
            id: 'general',
            label: 'Geral',
            fields: schema,
          },
        ]
      }

      if (!isFlatSettingsFieldList(schema)) {
        const filteredTabs = schema.filter(
          (tab) => !this.disabledCapabilities.has(`${addonId}:${tab.id}`),
        )
        return [instancesTab, ...filteredTabs]
      }

      return [instancesTab, ...schema]
    }

    if (Array.isArray(schema) && !isFlatSettingsFieldList(schema)) {
      return schema.filter(
        (tab) => !this.disabledCapabilities.has(`${addonId}:${tab.id}`),
      )
    }

    return schema
  }

  public async getAddonSettings(
    addonId: string,
    scope: AddonVaultScope,
  ): Promise<Either<AppError, AddonSettingsView>> {
    const schema = await this.getSettingsSchema(addonId, scope)
    const result = await this.getAddonSettingsService.execute({
      addonId,
      scope,
      schema,
    })
    if (result.isFailure()) return result
    const revKey = this.buildSettingsRevisionKey(addonId, scope)
    const appState = this.settingsApplicationStatus.get(revKey)
    if (
      appState !== undefined &&
      appState.revision === result.success.revision
    ) {
      return Either.success({
        ...result.success,
        applicationStatus: appState.status,
        applicationError: appState.error,
      })
    }
    if (result.success.revision > 0) {
      return Either.success({
        ...result.success,
        applicationStatus: 'applied',
      })
    }
    return result
  }

  private resolveSettingsScopeBinding(
    addonId: string,
    scope: AddonVaultScope,
  ): AddonBindingLifetime | undefined {
    const lifetime = this.lifetimes.get(addonId)
    if (!lifetime) return undefined
    if (scope.kind === 'capability') {
      return lifetime.binding(
        scope.workspaceId,
        scope.connectionInstanceId,
        scope.capabilityId,
      )
    }
    if (scope.kind === 'connection') {
      return lifetime.binding(scope.workspaceId, scope.connectionInstanceId)
    }
    if (scope.kind === 'workspace') {
      return lifetime.getBinding(`workspace:${scope.workspaceId}`)
    }
    return lifetime.getBinding('addon')
  }

  public async saveAddonSettings(
    addonId: string,
    scope: AddonVaultScope,
    expectedRevision: number,
    settings: AddonSettingsValues,
    credentials?: Record<string, string | null>,
  ): Promise<Either<AppError, AddonSettingsView>> {
    const schema = await this.getSettingsSchema(addonId, scope)
    const validateHandler = this.addonSettingsValidateHandlers.get(addonId)
    if (validateHandler !== undefined) {
      const currentRes = await this.vaultFor(addonId).getSettings(scope)
      let currentValues: AddonSettingsValues = {}
      if (currentRes.isSuccess()) {
        currentValues = currentRes.success.values
      }
      const mergedValues: AddonSettingsValues = {
        ...currentValues,
        ...settings,
      }
      const validateResult = await validateHandler({
        scope,
        values: mergedValues,
      })
      if (validateResult.isFailure()) {
        return validateResult.forwardFailure()
      }
    }
    const result = await this.saveAddonSettingsService.execute({
      addonId,
      scope,
      expectedRevision,
      schema,
      patch: settings,
      credentials,
    })

    let persistedRevision: number | undefined
    let persistedValues: AddonSettingsValues | undefined

    if (result.isSuccess()) {
      persistedRevision = result.success.revision
      persistedValues = result.success.values
    }
    if (
      result.isFailure() &&
      result.failure.statusCode === 207 &&
      result.failure.messageKey === 'ADDON_CREDENTIAL_PARTIAL_FAILURE'
    ) {
      const snapshotRes = await this.vaultFor(addonId).getSettings(scope)
      if (snapshotRes.isSuccess()) {
        persistedRevision = snapshotRes.success.revision
        persistedValues = snapshotRes.success.values
      }
    }

    if (persistedRevision === undefined || persistedValues === undefined) {
      return result
    }

    const revKey = this.buildSettingsRevisionKey(addonId, scope)
    const prevStartedRev = this.latestStartedSettingsRevisions.get(revKey)
    if (prevStartedRev !== undefined && persistedRevision <= prevStartedRev) {
      return result
    }
    this.latestStartedSettingsRevisions.set(revKey, persistedRevision)
    this.settingsApplicationStatus.set(revKey, {
      revision: persistedRevision,
      status: 'pending',
    })

    const binding = this.resolveSettingsScopeBinding(addonId, scope)
    const applyHandler = this.addonSettingsApplyHandlers.get(addonId)

    if (applyHandler !== undefined && binding !== undefined) {
      const capturedGen = binding.startNextGeneration()
      const applyResult = await applyHandler({
        scope,
        revision: persistedRevision,
        values: persistedValues,
        events: binding.eventsForGeneration(
          this.systemEventEmitter,
          capturedGen,
        ),
        track: (cleanup) => binding.trackForGeneration(capturedGen, cleanup),
      })

      const latestStartedAfterAwait =
        this.latestStartedSettingsRevisions.get(revKey)
      const currentAppliedAfterAwait = this.appliedSettingsRevisions.get(revKey)
      const isSuperseded =
        (latestStartedAfterAwait !== undefined &&
          latestStartedAfterAwait > persistedRevision) ||
        (currentAppliedAfterAwait !== undefined &&
          currentAppliedAfterAwait >= persistedRevision)

      if (isSuperseded) {
        if (result.isFailure()) {
          return result
        }
        if (applyResult.isFailure()) {
          return applyResult.forwardFailure()
        }
        return result
      }

      if (!binding.isCurrentGeneration(capturedGen)) {
        binding.stopIfGeneration(capturedGen)
        this.settingsApplicationStatus.set(revKey, {
          revision: persistedRevision,
          status: 'failed',
          error: 'CONNECTION_DISCONNECTED_OR_CHANGED',
        })
        if (result.isFailure()) {
          return result
        }
        return Either.failure(
          AppError.Unauthorized('CONNECTION_DISCONNECTED_OR_CHANGED'),
        )
      }

      if (applyResult.isFailure()) {
        binding.stopIfGeneration(capturedGen)
        this.settingsApplicationStatus.set(revKey, {
          revision: persistedRevision,
          status: 'failed',
          error: applyResult.failure.messageKey,
        })
        if (result.isFailure()) {
          return result
        }
        return applyResult.forwardFailure()
      }
    }

    this.settingsApplicationStatus.set(revKey, {
      revision: persistedRevision,
      status: 'applied',
    })
    const latestApplied = this.appliedSettingsRevisions.get(revKey)
    if (latestApplied === undefined || persistedRevision > latestApplied) {
      this.appliedSettingsRevisions.set(revKey, persistedRevision)
      this.systemEventEmitter.emit('addon:settings:saved', {
        addonId,
        scope,
        revision: persistedRevision,
        values: persistedValues,
      })
    }

    if (result.isSuccess()) {
      return Either.success({
        ...result.success,
        applicationStatus: 'applied',
      })
    }
    return result
  }

  public async resolveSettingsOptions(
    addonId: string,
    request: AddonResolveOptionsRequest,
  ): Promise<Either<AppError, AddonResolveOptionsResponse>> {
    if (!this.hasActiveAddon(addonId)) {
      return Either.failure(AppError.NotFound('ADDON_NOT_FOUND'))
    }
    const scopeCheck = await this.ownershipValidator.validateScope(
      addonId,
      request.scope,
    )
    if (scopeCheck.isFailure()) return scopeCheck.forwardFailure()
    const providers = this.addonSettingsOptionsProviders.get(addonId)
    const handler = providers?.[request.providerId]
    if (!handler) {
      return Either.failure(AppError.NotFound('OPTIONS_PROVIDER_NOT_FOUND'))
    }
    try {
      const result = await handler(request)
      return result
    } catch (err) {
      if (err instanceof Error) {
        return Either.failure(AppError.Internal(err.message))
      }
      return Either.failure(AppError.Internal('RESOLVE_OPTIONS_FAILED'))
    }
  }

  public async getObserverSnapshots(
    workspaceId: string,
  ): Promise<Either<AppError, readonly AddonObserverSectionSummary[]>> {
    const inFlight = this.observerSnapshotRequests.get(workspaceId)
    if (inFlight) return inFlight

    const entries = Array.from(this.addonObserverSnapshotProviders.entries())
    const request = Promise.all(
      entries.map(
        async ([
          addonId,
          provider,
        ]): Promise<AddonObserverSectionSummary | null> => {
          if (!this.hasActiveAddon(addonId)) return null

          const meta = this.addonMetadata.get(addonId)
          const addonName = meta?.name ?? addonId
          const addonIconUrl = meta?.iconUrl

          try {
            const result = await provider({
              scope: { kind: 'workspace', workspaceId },
            })
            if (result.isFailure()) return null

            return {
              addonId,
              addonName,
              ...(addonIconUrl !== undefined ? { addonIconUrl } : {}),
              status: result.success.status,
              statusLabel: result.success.statusLabel,
              items: result.success.items,
              ...(result.success.recentItems !== undefined
                ? { recentItems: result.success.recentItems }
                : {}),
            }
          } catch {
            return {
              addonId,
              addonName,
              ...(addonIconUrl !== undefined ? { addonIconUrl } : {}),
              status: 'error',
              statusLabel: 'Erro ao consultar',
              items: [],
            }
          }
        },
      ),
    )
      .then((results) => {
        const sections: AddonObserverSectionSummary[] = []

        for (const section of results) {
          if (section !== null) sections.push(section)
        }

        return Either.success<readonly AddonObserverSectionSummary[], AppError>(
          sections,
        )
      })
      .finally(() => {
        this.observerSnapshotRequests.delete(workspaceId)
      })

    this.observerSnapshotRequests.set(workspaceId, request)
    return request
  }

  private toLocalDateKey(ms: number): string {
    const date = new Date(ms)
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  private emitObserverTimelineUpdated(
    workspaceId?: string,
    date?: string,
  ): void {
    try {
      const windows = BrowserWindow.getAllWindows()
      for (const win of windows) {
        if (!win.isDestroyed()) {
          win.webContents.send('addons:observer-updated', {
            workspaceId,
            date,
          })
        }
      }
    } catch {
      // Ignore broadcast errors when Electron windows are unavailable
    }
  }

  public async getObserverTimeline(
    workspaceId: string,
    date: string,
    localOnly = false,
    addonId?: string,
    forceRefresh = false,
  ): Promise<Either<AppError, AddonObserverTimelineSnapshot>> {
    if (!localOnly) {
      await this.refreshObserverTimeline(
        workspaceId,
        date,
        addonId,
        forceRefresh,
      )
    }

    const persisted = await this.observerTimelineRepository.readDay(
      workspaceId,
      date,
    )
    const tracks = new Map<string, AddonObserverTimelineTrackSummary>()

    for (const track of persisted.tracks) {
      const addonIconUrl =
        track.addonIconUrl ?? this.addonMetadata.get(track.addonId)?.iconUrl
      const superseded = new Set(
        track.items.flatMap((item) => item.supersedesItemIds ?? []),
      )
      const items = track.items.filter((item) => !superseded.has(item.itemId))
      tracks.set(track.addonId, {
        ...track,
        ...(addonIconUrl !== undefined ? { addonIconUrl } : {}),
        items,
        totalSeconds: items.reduce(
          (seconds, item) => seconds + item.durationSeconds,
          0,
        ),
      })
    }

    const live = this.liveObserverTracks.get(workspaceId)
    if (live?.date === date) {
      for (const [addonId, track] of live.tracks) {
        if (!this.hasActiveAddon(addonId)) continue
        const previous = tracks.get(addonId)
        if (!previous) {
          tracks.set(addonId, track)
          continue
        }

        const superseded = new Set(
          previous.items.flatMap((item) => item.supersedesItemIds ?? []),
        )
        const liveItems = track.items.filter(
          (item) => !superseded.has(item.itemId),
        )
        tracks.set(addonId, {
          ...previous,
          items: [...previous.items, ...liveItems].sort(
            (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt),
          ),
          totalSeconds:
            previous.totalSeconds +
            liveItems.reduce(
              (seconds, item) => seconds + item.durationSeconds,
              0,
            ),
        })
      }
    }

    const idleByKey = new Map<string, SystemIdleIntervalSummary>()
    for (const interval of persisted.idleIntervals) {
      idleByKey.set(`${interval.startedAt}:${interval.endedAt}`, interval)
    }
    for (const interval of this.recordedIdleIntervals) {
      const keyDate = this.toLocalDateKey(
        new Date(interval.startedAt).getTime(),
      )
      if (keyDate !== date) continue
      idleByKey.set(`${interval.startedAt}:${interval.endedAt}`, interval)
    }

    const idleIntervals = Array.from(idleByKey.values()).sort(
      (a, b) =>
        new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime(),
    )

    if (this.activeIdleStartedAtMs !== null) {
      if (this.toLocalDateKey(this.activeIdleStartedAtMs) === date) {
        const nowMs = Date.now()
        idleIntervals.push({
          startedAt: new Date(this.activeIdleStartedAtMs).toISOString(),
          endedAt: new Date(nowMs).toISOString(),
          durationSeconds: Math.max(
            1,
            Math.round((nowMs - this.activeIdleStartedAtMs) / 1000),
          ),
        })
      }
    }

    return Either.success({
      date,
      tracks: Array.from(tracks.values()),
      idleIntervals,
    })
  }

  private observerRefreshCacheKey(
    workspaceId: string,
    date: string,
    addonId: string,
  ): string {
    return JSON.stringify([workspaceId, date, addonId])
  }

  private clearObserverRefreshTimestamps(addonId: string): void {
    const suffix = `${JSON.stringify(addonId)}]`

    for (const key of this.observerTimelineLastRefreshedAt.keys()) {
      if (key.endsWith(suffix)) {
        this.observerTimelineLastRefreshedAt.delete(key)
      }
    }
  }

  private shouldSkipObserverRefresh(
    workspaceId: string,
    date: string,
    addonId: string,
  ): boolean {
    const live = this.liveObserverTracks.get(workspaceId)
    if (live?.date === date && live.tracks.has(addonId)) {
      return false
    }

    const cacheKey = this.observerRefreshCacheKey(workspaceId, date, addonId)
    const lastRefreshedAt = this.observerTimelineLastRefreshedAt.get(cacheKey)
    if (lastRefreshedAt === undefined) {
      return false
    }

    if (date !== this.toLocalDateKey(Date.now())) {
      return true
    }

    return (
      Date.now() - lastRefreshedAt <
      AddonLoader.OBSERVER_TIMELINE_REFRESH_TTL_MS
    )
  }

  private refreshObserverTimeline(
    workspaceId: string,
    date: string,
    selectedAddonId?: string,
    forceRefresh = false,
  ): Promise<void> {
    const key = JSON.stringify([
      workspaceId,
      date,
      selectedAddonId,
      forceRefresh,
    ])
    const pending = this.observerTimelineRefreshes.get(key)
    if (pending) return pending

    const refresh = Promise.all(
      Array.from(
        this.addonObserverTimelineProviders,
        async ([addonId, provider]) => {
          if (selectedAddonId !== undefined && addonId !== selectedAddonId)
            return
          if (!this.hasActiveAddon(addonId)) return
          if (
            !forceRefresh &&
            this.shouldSkipObserverRefresh(workspaceId, date, addonId)
          ) {
            return
          }

          try {
            const result = await provider({
              scope: { kind: 'workspace', workspaceId },
              date,
            })
            if (result.isFailure()) return
            if (this.addonObserverTimelineProviders.get(addonId) !== provider)
              return

            this.observerTimelineLastRefreshedAt.set(
              this.observerRefreshCacheKey(workspaceId, date, addonId),
              Date.now(),
            )

            const items = result.success.items
            const liveChanged = this.updateLiveObserverTrack(
              workspaceId,
              date,
              addonId,
              items,
            )
            const changed = await this.persistObserverTimelineItems(
              workspaceId,
              date,
              addonId,
              items,
            )
            if (liveChanged && !changed)
              this.emitObserverTimelineUpdated(workspaceId, date)
          } catch {
            // Keep the saved timeline available if an individual provider fails.
          }
        },
      ),
    )
      .then(() => undefined)
      .finally(() => {
        this.observerTimelineRefreshes.delete(key)
      })

    this.observerTimelineRefreshes.set(key, refresh)
    return refresh
  }

  private updateLiveObserverTrack(
    workspaceId: string,
    date: string,
    addonId: string,
    items: readonly AddonObserverTimelineItem[],
  ): boolean {
    if (date !== this.toLocalDateKey(Date.now())) return false

    let live = this.liveObserverTracks.get(workspaceId)
    if (live?.date !== date) {
      live = { date, tracks: new Map() }
      this.liveObserverTracks.set(workspaceId, live)
    }

    const liveItems = items.filter(isLiveObserverItem)
    if (liveItems.length === 0) return live.tracks.delete(addonId)

    const meta = this.addonMetadata.get(addonId)
    const track: AddonObserverTimelineTrackSummary = {
      addonId,
      addonName: meta?.name ?? addonId,
      ...(meta?.iconUrl !== undefined ? { addonIconUrl: meta.iconUrl } : {}),
      items: liveItems,
      totalSeconds: liveItems.reduce(
        (seconds, item) => seconds + item.durationSeconds,
        0,
      ),
    }

    if (JSON.stringify(live.tracks.get(addonId)) === JSON.stringify(track))
      return false

    live.tracks.set(addonId, track)
    return true
  }

  private async persistObserverTimelineItems(
    workspaceId: string,
    date: string,
    addonId: string,
    items: readonly AddonObserverTimelineItem[],
  ): Promise<boolean> {
    const meta = this.addonMetadata.get(addonId)
    const changed = await this.observerTimelineRepository.appendBlocks(
      workspaceId,
      date,
      addonId,
      meta?.name ?? addonId,
      meta?.iconUrl,
      items,
    )

    if (changed) this.emitObserverTimelineUpdated(workspaceId, date)
    return changed
  }

  public async getOperationalList(
    addonId: string,
    request: AddonOperationalListRequest,
  ): Promise<Either<AppError, AddonOperationalListResponse>> {
    if (!this.hasActiveAddon(addonId)) {
      return Either.failure(AppError.NotFound('ADDON_NOT_FOUND'))
    }
    const scopeCheck = await this.ownershipValidator.validateScope(
      addonId,
      request.scope,
    )
    if (scopeCheck.isFailure()) return scopeCheck.forwardFailure()
    const providers = this.addonSettingsOperationalListProviders.get(addonId)
    const handler = providers?.[request.providerId]
    if (!handler) {
      return Either.failure(
        AppError.NotFound('OPERATIONAL_LIST_PROVIDER_NOT_FOUND'),
      )
    }
    try {
      const result = await handler(request)
      return result
    } catch (err) {
      if (err instanceof Error) {
        return Either.failure(AppError.Internal(err.message))
      }
      return Either.failure(AppError.Internal('GET_OPERATIONAL_LIST_FAILED'))
    }
  }

  public async executeOperationalAction(
    addonId: string,
    request: AddonExecuteOperationalActionRequest,
  ): Promise<Either<AppError, void>> {
    if (!this.hasActiveAddon(addonId)) {
      return Either.failure(AppError.NotFound('ADDON_NOT_FOUND'))
    }
    const scopeCheck = await this.ownershipValidator.validateScope(
      addonId,
      request.scope,
    )
    if (scopeCheck.isFailure()) return scopeCheck.forwardFailure()
    const handlers = this.addonSettingsOperationalActionHandlers.get(addonId)
    let handler = handlers?.[request.actionId]
    if (handler === undefined) {
      handler = handlers?.[request.providerId]
    }
    if (!handler) {
      return Either.failure(
        AppError.NotFound('OPERATIONAL_ACTION_HANDLER_NOT_FOUND'),
      )
    }
    try {
      const result = await handler(request)
      return result
    } catch (err) {
      if (err instanceof Error) {
        return Either.failure(AppError.Internal(err.message))
      }
      return Either.failure(
        AppError.Internal('EXECUTE_OPERATIONAL_ACTION_FAILED'),
      )
    }
  }

  public async evaluateSettingsForm(
    addonId: string,
    request: AddonEvaluateFormRequest,
  ): Promise<Either<AppError, AddonFormEvaluationResponse>> {
    if (!this.hasActiveAddon(addonId)) {
      return Either.failure(AppError.NotFound('ADDON_NOT_FOUND'))
    }
    const scopeCheck = await this.ownershipValidator.validateScope(
      addonId,
      request.scope,
    )
    if (scopeCheck.isFailure()) return scopeCheck.forwardFailure()
    const evaluators = this.addonSettingsFormEvaluators.get(addonId)
    const handler = evaluators?.[request.evaluatorId]
    if (!handler) {
      return Either.failure(AppError.NotFound('FORM_EVALUATOR_NOT_FOUND'))
    }
    try {
      const result = await handler(request)
      return result
    } catch (err) {
      if (err instanceof Error) {
        return Either.failure(AppError.Internal(err.message))
      }
      return Either.failure(AppError.Internal('FORM_EVALUATOR_FAILED'))
    }
  }

  public async reapplySettings(
    addonId: string,
    scope: AddonVaultScope,
    revision: number,
  ): Promise<Either<AppError, AddonSettingsView>> {
    if (!this.hasActiveAddon(addonId)) {
      return Either.failure(AppError.NotFound('ADDON_NOT_FOUND'))
    }
    const scopeCheck = await this.ownershipValidator.validateScope(
      addonId,
      scope,
    )
    if (scopeCheck.isFailure()) return scopeCheck.forwardFailure()
    const snapshotRes = await this.vaultFor(addonId).getSettings(scope)
    if (snapshotRes.isFailure()) return snapshotRes.forwardFailure()
    if (snapshotRes.success.revision !== revision) {
      return Either.failure(AppError.Http(409, 'SETTINGS_REVISION_CONFLICT'))
    }

    const revKey = this.buildSettingsRevisionKey(addonId, scope)
    const binding = this.resolveSettingsScopeBinding(addonId, scope)
    const applyHandler = this.addonSettingsApplyHandlers.get(addonId)

    if (applyHandler !== undefined && binding !== undefined) {
      const capturedGen = binding.startNextGeneration()
      const applyResult = await applyHandler({
        scope,
        revision,
        values: snapshotRes.success.values,
        events: binding.eventsForGeneration(
          this.systemEventEmitter,
          capturedGen,
        ),
        track: (cleanup) => binding.trackForGeneration(capturedGen, cleanup),
      })
      if (applyResult.isFailure()) {
        binding.stopIfGeneration(capturedGen)
        this.settingsApplicationStatus.set(revKey, {
          revision,
          status: 'failed',
          error: applyResult.failure.messageKey,
        })
        return applyResult.forwardFailure()
      }
    }

    this.settingsApplicationStatus.set(revKey, {
      revision,
      status: 'applied',
    })
    this.appliedSettingsRevisions.set(revKey, revision)
    return this.getAddonSettings(addonId, scope)
  }

  public async executeAction(
    addonId: string,
    actionId: string,
    payload?: Record<string, string | number | boolean>,
    scope?: AddonVaultScope,
    workspaceId?: string,
  ): Promise<AddonActionResponse> {
    const item = this.activeAddons.get(addonId)
    if (!item) {
      return { isSuccess: false, error: 'ADDON_NOT_ACTIVE' }
    }
    const targetCommandId = `${addonId}:${actionId}`

    if (this.commandRegistry.has(targetCommandId)) {
      let commandPayload: Record<string, string | number | boolean> = {}
      if (payload) {
        commandPayload = { ...payload }
      }
      const effectiveWorkspaceId =
        workspaceId ||
        (scope?.kind === 'workspace' ? scope.workspaceId : undefined)

      if (effectiveWorkspaceId && !commandPayload.workspaceId) {
        commandPayload.workspaceId = effectiveWorkspaceId
      }
      const result = await this.commandRegistry.execute(
        targetCommandId,
        commandPayload,
      )
      if (isRecord(result) && isBoolean(result.isSuccess)) {
        let display: AddonActionResponse['display']
        if (isRecord(result.display)) {
          let title: string | undefined
          if (isString(result.display.title)) {
            title = result.display.title
          }
          let message: string | undefined
          if (isString(result.display.message)) {
            message = result.display.message
          }
          let avatarUrl: string | undefined
          if (isString(result.display.avatarUrl)) {
            avatarUrl = result.display.avatarUrl
          }
          let data: Record<string, string> | undefined
          if (isRecord(result.display.data)) {
            data = extractStringMap(result.display.data)
          }
          display = { title, message, avatarUrl, data }
        }
        let errorText: string | undefined
        if (isString(result.error)) {
          errorText = result.error
        }
        const response: AddonActionResponse = {
          isSuccess: result.isSuccess,
          error: errorText,
          display,
        }
        return response
      }
      return { isSuccess: true }
    }

    return { isSuccess: false, error: 'ACTION_NOT_FOUND' }
  }

  public getSidebarMenus(): SidebarMenuItem[] {
    return this.sidebarRegistry.getItems()
  }

  public getAddonDirectory(addonId: string): string | undefined {
    return this.addonDirectories.get(addonId)
  }

  public listViews(): AddonViewDescriptor[] {
    const views: AddonViewDescriptor[] = []

    for (const entry of this.registeredViews.values()) {
      const normalizedEntry = entry.definition.entry.replace(/^\/+/, '')
      let entryUrl = `${RASTRO_ADDON_PROTOCOL}://${entry.addonId}/${normalizedEntry}`

      const devServerUrl = entry.definition.devServerUrl
      if (
        !app.isPackaged &&
        this.localDevAddonIds.has(entry.addonId) &&
        devServerUrl !== undefined &&
        isValidLocalDevViewUrl(devServerUrl)
      ) {
        entryUrl = devServerUrl
      }

      let scope: 'workspace' | 'global' = 'workspace'
      if (entry.definition.scope === 'global') {
        scope = 'global'
      }

      views.push({
        addonId: entry.addonId,
        viewId: entry.definition.id,
        title: entry.definition.title,
        entryUrl,
        scope,
        sidebar: entry.definition.sidebar,
        revision: entry.revision,
      })
    }

    return views
  }

  public async invokeViewRpc(
    payload: AddonViewRpcPayload,
  ): Promise<Either<AppError, AddonViewJsonValue>> {
    const key = `${payload.addonId}:${payload.viewId}`
    const registered = this.registeredViews.get(key)
    if (!registered) {
      return Either.failure(AppError.NotFound('ADDON_VIEW_NOT_FOUND'))
    }

    let params = payload.params
    if (params === undefined) {
      params = {}
    }

    try {
      return await registered.handler(payload.method, params, {
        workspaceId: payload.workspaceId,
        addonId: payload.addonId,
        viewId: payload.viewId,
      })
    } catch {
      return Either.failure(AppError.Internal('ADDON_VIEW_RPC_FAILED'))
    }
  }

  public listCodeReviewProviders(): CodeReviewProviderSummary[] {
    const providers: CodeReviewProviderSummary[] = []

    for (const entry of this.codeReviewProviders.values()) {
      providers.push({
        providerId: entry.provider.id,
        name: entry.provider.name,
        connectionProfileId: entry.provider.connectionProfileId,
      })
    }

    return providers
  }

  private async resolveCodeReviewProviderForConnection(
    workspaceId: string,
    connectionInstanceId: string,
  ): Promise<
    Either<
      AppError,
      {
        readonly provider: ICodeReviewProvider
        readonly connectionLabel: string
      }
    >
  > {
    for (const entry of this.codeReviewProviders.values()) {
      const connResult = await this.coreForAddon(entry.addonId).connections.get(
        { workspaceId, connectionInstanceId },
        { scope: 'own' },
      )
      if (connResult.isSuccess() && connResult.success !== null) {
        let connectionLabel = entry.provider.name
        if (connResult.success.identity?.displayName) {
          connectionLabel = connResult.success.identity.displayName
        }

        return Either.success({
          provider: entry.provider,
          connectionLabel,
        })
      }
    }

    return Either.failure(AppError.NotFound('CODE_REVIEW_PROVIDER_NOT_FOUND'))
  }

  public async listCodeReviewRepositories(
    input: CodeReviewListRepositoriesInput,
  ): Promise<Either<AppError, CodeReviewRepositoryDTO[]>> {
    const resolved = await this.resolveCodeReviewProviderForConnection(
      input.workspaceId,
      input.connectionInstanceId,
    )
    if (resolved.isFailure()) return resolved.forwardFailure()

    const { provider, connectionLabel } = resolved.success
    const result = await provider.listRepositories(
      {
        workspaceId: input.workspaceId,
        connectionInstanceId: input.connectionInstanceId,
        connectionLabel,
        providerId: provider.id,
      },
      { search: input.search },
    )
    if (result.isFailure()) return result.forwardFailure()

    return Either.success([...result.success])
  }

  public async listCodeReviewItems(
    input: CodeReviewListItemsInput,
  ): Promise<Either<AppError, CodeReviewItemDTO[]>> {
    const resolved = await this.resolveCodeReviewProviderForConnection(
      input.workspaceId,
      input.connectionInstanceId,
    )
    if (resolved.isFailure()) return resolved.forwardFailure()

    const { provider, connectionLabel } = resolved.success
    const result = await provider.listItems(
      {
        workspaceId: input.workspaceId,
        connectionInstanceId: input.connectionInstanceId,
        connectionLabel,
        providerId: provider.id,
      },
      {
        repoIds: input.repoIds,
        includeRecentlyMerged: input.includeRecentlyMerged,
      },
    )
    if (result.isFailure()) return result.forwardFailure()

    return Either.success([...result.success])
  }

  public async getCodeReviewDetail(
    input: CodeReviewGetDetailInput,
  ): Promise<Either<AppError, CodeReviewItemDetailDTO>> {
    const resolved = await this.resolveCodeReviewProviderForConnection(
      input.workspaceId,
      input.connectionInstanceId,
    )
    if (resolved.isFailure()) return resolved.forwardFailure()

    const { provider, connectionLabel } = resolved.success
    return provider.getItemDetail(
      {
        workspaceId: input.workspaceId,
        connectionInstanceId: input.connectionInstanceId,
        connectionLabel,
        providerId: provider.id,
      },
      input.repoId,
      input.number,
    )
  }

  public getTimerbarMenus(): TimerbarMenuItem[] {
    return Array.from(this.addonTimerbarItems.values())
  }

  public getAnalytics(addonId: string): IAnalyticsSource | undefined {
    if (!this.isOperationSupported(addonId, 'analytics', 'resolve'))
      return undefined
    return this.analyticsSources.get(addonId)
  }

  public getDataSource(dataSourceId: string): IDataSource | undefined {
    return this.dataSourceRegistry
      .getItems()
      .find((ds) => ds.id === dataSourceId)
  }

  public getThemes(): AddonTheme[] {
    return this.themesRegistry.getItems()
  }

  public getActiveTheme(): AddonTheme | null {
    if (this.activeThemeId === null) return null
    const themes = this.themesRegistry.getItems()
    const exact = themes.find((theme) => theme.id === this.activeThemeId)
    if (exact !== undefined) return exact
    const matches: AddonTheme[] = []
    for (const addonId of this.activeAddons.keys()) {
      const candidate = themes.find(
        (theme) => theme.id === `${addonId}:${this.activeThemeId}`,
      )
      if (candidate !== undefined) matches.push(candidate)
    }
    if (matches.length === 1) return matches[0]

    const byAddon = themes.filter((theme) =>
      theme.id.startsWith(`${this.activeThemeId}:`),
    )
    if (byAddon.length === 1) return byAddon[0]

    return null
  }

  public setActiveTheme(themeId: string | null): void {
    this.activeThemeId = themeId

    try {
      const currentSettings = getSettings()
      saveSettings({
        ...currentSettings,
        activeThemeId: themeId,
      })
    } catch (err) {
      console.error('❌ [AddonLoader] Erro ao salvar tema ativo:', err)
    }

    const activeTheme = this.getActiveTheme()
    let themeDisplay = 'Padrão (Nenhum)'
    if (themeId) {
      themeDisplay = themeId
    }
    console.log(`🎨 [AddonLoader] Tema ativo alterado para: ${themeDisplay}`)
    try {
      const windows = BrowserWindow.getAllWindows()
      windows.forEach((win) => {
        if (!win.isDestroyed()) {
          win.webContents.send('addons:theme-changed', activeTheme)
        }
      })
    } catch (err) {
      console.error(
        '❌ [AddonLoader] Erro ao enviar IPC de theme-changed:',
        err,
      )
    }
  }

  public async executeCommand(
    commandId: string,
    ...args: CommandArgument[]
  ): Promise<CommandResult> {
    return await this.commandRegistry.execute(commandId, ...args)
  }

  private getAddonSourceInfo(addonId: string): {
    id: string
    name: string
    imageUrl?: string
  } {
    const diskMeta = this.addonMetadata.get(addonId)

    let name = addonId
    const lastSegment = addonId.split('/').pop()
    if (lastSegment) {
      name = lastSegment
    }
    if (diskMeta?.name) {
      name = diskMeta.name
    }

    let imageUrl: string | undefined = undefined
    if (diskMeta?.iconUrl) {
      imageUrl = diskMeta.iconUrl
    }

    return {
      id: addonId,
      name,
      imageUrl,
    }
  }

  private resolveLocalIconUrl(addonFolderPath: string): string | undefined {
    const candidates: ReadonlyArray<{ path: string; mime: string }> = [
      { path: 'icon.png', mime: 'image/png' },
      { path: 'icon.jpg', mime: 'image/jpeg' },
      { path: 'icon.jpeg', mime: 'image/jpeg' },
      { path: 'icon.svg', mime: 'image/svg+xml' },
      { path: join('dist', 'icon.png'), mime: 'image/png' },
      { path: join('dist', 'icon.jpg'), mime: 'image/jpeg' },
      { path: join('dist', 'icon.jpeg'), mime: 'image/jpeg' },
      { path: join('dist', 'icon.svg'), mime: 'image/svg+xml' },
      { path: join('src', 'icon.png'), mime: 'image/png' },
      { path: join('src', 'icon.jpg'), mime: 'image/jpeg' },
      { path: join('src', 'icon.jpeg'), mime: 'image/jpeg' },
      { path: join('src', 'icon.svg'), mime: 'image/svg+xml' },
    ]

    for (const candidate of candidates) {
      const iconPath = join(addonFolderPath, candidate.path)
      if (!existsSync(iconPath)) continue

      try {
        const iconBuffer = readFileSync(iconPath)
        return `data:${candidate.mime};base64,${iconBuffer.toString('base64')}`
      } catch {
        // Ignora erro de leitura de ícone
      }
    }

    return undefined
  }
}

function isAddonConstructor(
  candidate: object | Function,
): candidate is new () => IAddon {
  return isFunction(candidate)
}

function isAddonInstance(candidate: object | Function): candidate is IAddon {
  if (!isRecord(candidate)) return false
  return (
    hasProperty(candidate, 'onActivate') || hasProperty(candidate, 'activate')
  )
}

function extractStringMap(data: object): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(data)) {
    if (isString(value)) result[key] = value
  }
  return result
}

function parseDiskManifestCapabilities(
  parsed: object,
): Either<AppError, AddonCapability[]> {
  if (
    !hasProperty(parsed, 'capabilities') ||
    !Array.isArray(parsed.capabilities)
  )
    return Either.failure(
      AppError.ValidationError('ADDON_CAPABILITIES_REQUIRED'),
    )
  const result: AddonCapability[] = []
  for (const capability of parsed.capabilities) {
    if (!isString(capability) || !isAddonCapability(capability))
      return Either.failure(
        AppError.ValidationError('ADDON_CAPABILITY_INVALID'),
      )
    if (result.includes(capability))
      return Either.failure(
        AppError.ValidationError(`CAPABILITY_DUPLICATE_ID:${capability}`),
      )
    result.push(capability)
  }
  return Either.success(result)
}

function validateManifestCapabilities(
  capabilities: readonly AddonCapability[] | undefined,
): Either<AppError, void> {
  if (!capabilities) return Either.success()
  const seen = new Set<AddonCapability>()
  for (const cap of capabilities) {
    if (seen.has(cap)) {
      return Either.failure(
        AppError.ValidationError(`CAPABILITY_DUPLICATE_ID:${cap}`),
      )
    }
    seen.add(cap)
  }
  return Either.success()
}
