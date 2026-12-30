import {
  AddonManifestViewModel,
  IHostBridge,
  MemberViewModel,
  MetadataViewModel,
  PaginatedViewModel,
  TaskViewModel,
  TimeEntryViewModel,
  ViewModel,
  WorkspaceViewModel,
} from '@rastrokit/application'
import {
  AppRail,
  Header,
  PageHeaderBreadcrumb,
  TitleBar,
  UltimateTimeTracker,
} from '@rastrokit/ui/components'
import { useCurrentWidgetPosition } from '@rastrokit/ui/hooks'
import { queryClient } from '@rastrokit/ui/lib'
import { TimeEntries } from '@rastrokit/ui/pages/time-entries'
import {
  DataSourceConnectionsProvider,
  EnvironmentProvider,
  HostBridgeProvider,
  SidebarProvider,
  SyncProvider,
  TimeEntryProvider,
  TooltipProvider,
  WorkspaceProvider,
} from '@rastrokit/ui/providers'
import { Tooltip, TooltipContent, TooltipTrigger } from '@rastrokit/ui/tooltip'
import { QueryClientProvider } from '@tanstack/react-query'
import {
  Bolt,
  ChartColumnBig,
  Eye,
  Fingerprint,
  Hourglass,
  ListChecks,
  PanelLeft,
  Search,
  User,
} from 'lucide-react'
import * as React from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { createDemoSession } from '@/lib/demo-session'

// Mock environment for HostBridge/RxDB fallback in web (injected as darwin for macOS traffic lights)
const mockEnvironment = { isDevelopment: false, platform: 'darwin' }

const mockMember: MemberViewModel = {
  id: 1,
  login: 'gustavo.santos',
  firstname: 'Gustavo',
  lastname: 'Santos',
  admin: true,
  createdOn: '2026-01-01T00:00:00Z',
  lastLoginOn: '2026-01-01T00:00:00Z',
  avatarUrl: '',
  customFields: [],
}

// Mock workspace data model with Jira and Redmine connections and user credentials
const mockWorkspace: WorkspaceViewModel = {
  id: 'default',
  name: 'RASTRO CORE WORKSPACE',
  status: 'configured',
  description: 'Engineering Productivity Hub',
  avatarUrl: '',
  connections: [
    {
      id: 'conn-1',
      addonId: 'redmine',
      connectionProfileId: 'redmine-instance',
      cardinality: 'multi',
      status: 'connected',
      member: {
        id: 'member-1',
        name: 'Gustavo Santos',
        login: 'gustavo.santos',
        avatarUrl: '',
      },
    },
    {
      id: 'conn-2',
      addonId: 'jira',
      connectionProfileId: 'jira-instance',
      cardinality: 'multi',
      status: 'connected',
      member: {
        id: 'member-2',
        name: 'Gustavo Santos',
        login: 'gustavo@empresa.com',
        avatarUrl: '',
      },
    },
  ],
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
}

// Installed Addon Plugins list for DataSources
const mockInstalledPlugins: AddonManifestViewModel[] = [
  {
    id: 'redmine',
    name: 'Redmine',
    version: '1.2.0',
    capabilities: ['dataSource'],
    logo: '/ui/temp-plugins-icons/redmine.png',
    creator: 'Rastro',
    description: 'Redmine integration',
    path: '',
    downloads: 100,
    stars: 5,
    installed: true,
  },
  {
    id: 'jira',
    name: 'Jira Software',
    version: '2.4.1',
    capabilities: ['dataSource'],
    logo: '/ui/temp-plugins-icons/jira.png',
    creator: 'Rastro',
    description: 'Jira integration',
    path: '',
    downloads: 200,
    stars: 5,
    installed: true,
  },
]

const neutralColors = {
  badge: '#64748b',
  background: 'rgba(100, 116, 139, 0.12)',
  text: '#64748b',
}

const mockMetadata: MetadataViewModel = {
  activities: [
    { id: '1', name: 'Desenvolvimento', icon: 'code', colors: neutralColors },
    {
      id: '2',
      name: 'Revisão de Código',
      icon: 'git-pull-request',
      colors: neutralColors,
    },
    { id: '3', name: 'Reunião', icon: 'users', colors: neutralColors },
    { id: '4', name: 'Análise', icon: 'search', colors: neutralColors },
  ],
  taskStatuses: [
    { id: '1', name: 'Em andamento', icon: 'play', colors: neutralColors },
    { id: '2', name: 'Em revisão', icon: 'eye', colors: neutralColors },
  ],
  taskPriorities: [
    { id: '1', name: 'Normal', icon: 'minus', colors: neutralColors },
  ],
  trackStatuses: [],
  participantRoles: [],
  estimationTypes: [],
}

function createDayTime(daysAgo: number, hours: number, minutes: number): Date {
  const date = new Date()
  date.setDate(date.getDate() - daysAgo)
  date.setHours(hours, minutes, 0, 0)
  return date
}

function buildDemoSeed(): {
  tasksByConnection: Record<string, TaskViewModel[]>
  entriesByConnection: Record<string, TimeEntryViewModel[]>
} {
  const baseDate = createDayTime(1, 8, 0)
  const todayUpdated = createDayTime(0, 17, 15)
  const yesterdayUpdated = createDayTime(1, 17, 30)

  const redmineTasks: TaskViewModel[] = [
    {
      id: '79499',
      title: 'ERP Financeiro · Conciliação de lotes',
      projectName: 'Core ERP',
      status: { id: '1', name: 'Em andamento' },
      createdAt: baseDate,
      updatedAt: todayUpdated,
    },
    {
      id: '81162',
      title: 'API Sync · Validação de contratos',
      projectName: 'Integrações',
      status: { id: '2', name: 'Em revisão' },
      createdAt: baseDate,
      updatedAt: todayUpdated,
    },
  ]

  const jiraTasks: TaskViewModel[] = [
    {
      id: 'ENG-104',
      title: 'Checkout · Prevenção de cobrança duplicada',
      projectName: 'Plataforma',
      status: { id: '1', name: 'Em andamento' },
      createdAt: baseDate,
      updatedAt: todayUpdated,
    },
    {
      id: 'ENG-118',
      title: 'Daily e Alinhamento de Sprint',
      projectName: 'Squad Core',
      status: { id: '1', name: 'Em andamento' },
      createdAt: baseDate,
      updatedAt: todayUpdated,
    },
  ]

  const redmineEntries: TimeEntryViewModel[] = [
    {
      id: 'demo-rm-1',
      task: { id: '79499' },
      activity: { id: '1', name: 'Desenvolvimento' },
      user: { id: 'member-1', name: 'Gustavo Santos' },
      startDate: createDayTime(0, 8, 30),
      endDate: createDayTime(0, 11, 0),
      timeSpent: 2.5,
      comments:
        'Refatoração da conciliação em lote e cobertura de testes unitários',
      createdAt: createDayTime(0, 11, 0),
      updatedAt: createDayTime(0, 11, 5),
    },
    {
      id: 'demo-rm-2',
      task: { id: '81162' },
      activity: { id: '2', name: 'Revisão de Código' },
      user: { id: 'member-1', name: 'Gustavo Santos' },
      startDate: createDayTime(0, 13, 30),
      endDate: createDayTime(0, 15, 0),
      timeSpent: 1.5,
      comments: 'Revisão de MR e ajuste na validação de payloads da API',
      createdAt: createDayTime(0, 15, 0),
      updatedAt: createDayTime(0, 15, 5),
    },
    {
      id: 'demo-rm-3',
      task: { id: '79499' },
      activity: { id: '1', name: 'Desenvolvimento' },
      user: { id: 'member-1', name: 'Gustavo Santos' },
      startDate: createDayTime(1, 9, 0),
      endDate: createDayTime(1, 12, 0),
      timeSpent: 3,
      comments: 'Mapeamento de regras de conciliação e testes de integração',
      createdAt: yesterdayUpdated,
      updatedAt: yesterdayUpdated,
    },
  ]

  const jiraEntries: TimeEntryViewModel[] = [
    {
      id: 'demo-jr-1',
      task: { id: 'ENG-104' },
      activity: { id: '1', name: 'Desenvolvimento' },
      user: { id: 'member-2', name: 'Gustavo Santos' },
      startDate: createDayTime(0, 15, 15),
      endDate: createDayTime(0, 17, 0),
      timeSpent: 1.75,
      comments:
        'Implementação de idempotência no envio e validação de retentativas',
      createdAt: createDayTime(0, 17, 0),
      updatedAt: createDayTime(0, 17, 5),
    },
    {
      id: 'demo-jr-2',
      task: { id: 'ENG-118' },
      activity: { id: '3', name: 'Reunião' },
      user: { id: 'member-2', name: 'Gustavo Santos' },
      startDate: createDayTime(0, 11, 0),
      endDate: createDayTime(0, 11, 30),
      timeSpent: 0.5,
      comments: 'Alinhamento técnico da sprint e revisão de bloqueios',
      createdAt: createDayTime(0, 11, 30),
      updatedAt: createDayTime(0, 11, 32),
    },
  ]

  return {
    tasksByConnection: {
      'conn-1': redmineTasks,
      'conn-2': jiraTasks,
    },
    entriesByConnection: {
      'conn-1': redmineEntries,
      'conn-2': jiraEntries,
    },
  }
}

const demoSeed = buildDemoSeed()

function mockSuccess<T>(data: T): ViewModel<T> {
  return {
    isSuccess: true,
    statusCode: 200,
    data,
  }
}

function mockPaginated<T>(data: T): PaginatedViewModel<T> {
  return {
    isSuccess: true,
    statusCode: 200,
    data,
    totalItems: Array.isArray(data) ? data.length : 0,
    totalPages: 1,
    currentPage: 1,
  }
}

const mockBridgeClient: IHostBridge = {
  localCommands: {
    available: false,
    run: async () => ({
      isSuccess: false,
      statusCode: 501,
      error: 'LOCAL_COMMAND_DESKTOP_REQUIRED',
    }),
    cancel: async () => undefined,
  },
  diagnostics: {
    getSnapshot: async () => ({
      isSuccess: false,
      statusCode: 501,
      error: 'DIAGNOSTICS_NOT_SUPPORTED_IN_WEB_DEMO',
    }),
    runChecks: async () => ({
      isSuccess: false,
      statusCode: 501,
      error: 'DIAGNOSTICS_NOT_SUPPORTED_IN_WEB_DEMO',
    }),
    generateReport: async () => ({
      isSuccess: false,
      statusCode: 501,
      error: 'DIAGNOSTICS_NOT_SUPPORTED_IN_WEB_DEMO',
    }),
    openDataDirectory: async () => ({
      isSuccess: false,
      statusCode: 501,
      error: 'DIAGNOSTICS_NOT_SUPPORTED_IN_WEB_DEMO',
    }),
    removeOrphanAnalyticsStorage: async () => ({
      isSuccess: false,
      statusCode: 501,
      error: 'DIAGNOSTICS_NOT_SUPPORTED_IN_WEB_DEMO',
    }),
  },
  workspaces: {
    getById: async () => mockSuccess(mockWorkspace),
    listAll: async () => mockPaginated([mockWorkspace]),
    create: async () => mockSuccess(mockWorkspace),
    updateIdentity: async () => mockSuccess(mockWorkspace),
    delete: async () => mockSuccess(undefined),
    markWorkspaceAsConfigured: async () => mockSuccess(undefined),
    linkDataSource: async () => mockSuccess(mockWorkspace),
    unlinkDataSource: async () => mockSuccess(mockWorkspace),
    submitCredentials: async () =>
      mockSuccess({
        isSuccess: true,
        message: 'Connected',
        member: mockMember,
      }),
    disconnectDataSource: async () => mockSuccess(undefined),
  },
  addons: {
    listAvailable: async () => mockPaginated(mockInstalledPlugins),
    listInstalled: async () => mockPaginated(mockInstalledPlugins),
    getInstalledById: async () => mockSuccess(mockInstalledPlugins[0]),
    updateLocal: async () => mockSuccess(undefined),
    import: async () => mockSuccess(undefined),
    getInstaller: async () =>
      mockSuccess({
        id: 'mock',
        packages: [],
      }),
    install: async () => mockSuccess({ jobId: 'mock-job' }),
    update: async () => mockSuccess({ jobId: 'mock-job' }),
    uninstall: async () => mockSuccess(undefined),
    reload: async () => mockSuccess({ reloaded: true }),
    reloadAll: async () => mockSuccess({ reloadedCount: 0, total: 0 }),
    getSidebarMenus: async () => mockSuccess([]),
    listViews: async () => mockSuccess([]),
    invokeViewRpc: async () => mockSuccess(null),
    listCodeReviewProviders: async () => mockSuccess([]),
    listCodeReviewRepositories: async () => mockSuccess([]),
    listCodeReviewItems: async () => mockSuccess([]),
    getCodeReviewDetail: async () => ({
      isSuccess: false,
      statusCode: 404,
      error: 'NOT_FOUND',
    }),
    getTimerbarMenus: async () => mockSuccess([]),
    executeCommand: async () => mockSuccess(undefined),
    showToast: async () => mockSuccess('toast-1'),
    dismissToast: async () => mockSuccess(undefined),
    getSchema: async () => mockSuccess([]),
    getConnectionSchema: async () => mockSuccess([]),
    getConnectionProfiles: async () =>
      mockSuccess([
        {
          connectionProfileId: 'redmine-instance',
          cardinality: 'multi',
          default: true,
          capabilities: ['dataSource', 'analytics'],
        },
      ]),
    getMappingFields: async () => mockSuccess([]),
    listAnalyticsDatasets: async () => mockSuccess([]),
    loadAnalyticsDataset: async () => ({
      isSuccess: false,
      statusCode: 404,
      error: 'ANALYTICS_PROVIDER_NOT_AVAILABLE',
    }),
    queryAnalytics: async () => ({
      isSuccess: false,
      statusCode: 404,
      error: 'ANALYTICS_PUBLICATION_NOT_AVAILABLE',
    }),
    getAnalyticsFilterOptions: async () => mockSuccess([]),
    hydrateAnalytics: async () => mockSuccess({ publications: [] }),
    saveAnalyticsWorkspaceState: async () =>
      mockSuccess({
        workspaceId: 'mock-workspace',
        pollingIntervalMinutes: 5,
        updatedAt: '2026-11-10T00:00:00Z',
      }),
    resetAnalyticsStorage: async () =>
      mockSuccess({ workspaceId: 'mock-workspace', removed: false }),
    fetchAnalyticsDataset: async () => ({
      isSuccess: false,
      statusCode: 404,
      error: 'ANALYTICS_PROVIDER_NOT_AVAILABLE',
    }),
    getSettings: async () =>
      mockSuccess({
        schemaVersion: 1,
        revision: 0,
        values: {},
        credentialStates: {},
      }),
    saveSettings: async () =>
      mockSuccess({
        schemaVersion: 1,
        revision: 0,
        values: {},
        credentialStates: {},
      }),
    resolveSettingsOptions: async () =>
      mockSuccess({ availability: 'empty', options: [], hasMore: false }),
    getOperationalList: async () => mockSuccess({ items: [], hasMore: false }),
    getObserverSnapshots: async () => mockSuccess([]),
    getObserverTimeline: async ({ body }) =>
      mockSuccess({ date: body.date, tracks: [], idleIntervals: [] }),
    executeOperationalAction: async () => mockSuccess(undefined),
    evaluateSettingsForm: async () => mockSuccess({}),
    reapplySettings: async () =>
      mockSuccess({
        schemaVersion: 1,
        revision: 0,
        values: {},
        credentialStates: {},
        applicationStatus: 'applied',
      }),
    executeAction: async () => mockSuccess({ isSuccess: true }),
    setActiveWorkspace: async () => mockSuccess(undefined),
    getActiveTheme: async () => mockSuccess(null),
    listThemes: async () => mockSuccess([]),
    setActiveTheme: async () => mockSuccess(undefined),
    getLoadFailures: async () => mockSuccess({ revision: 0, failures: [] }),
  },
  system: {
    getEnvironment: async () => mockEnvironment,
    getAppVersion: async () => '0.1.1',
    getSdkVersion: async () => '0.5.0',
    getSettings: async () => ({}),
    saveSettings: async () => {},
    getDisplays: async () => [],
    moveToDisplay: async () => {},
    hideWindow: async () => {},
    showWindow: async () => {},
    minimizeWindow: async () => {},
    maximizeWindow: async () => {},
    unmaximizeWindow: async () => {},
    closeWindow: async () => {},
    isMaximized: async () => false,
    setIgnoreMouseEvents: async () => {},
    startKeyboardInterception: async () => {},
    stopKeyboardInterception: async () => {},
    toggleTheme: async () => {},
    forceTopmost: async () => {},
  },
  updater: {
    checkForUpdates: async () => {},
    downloadUpdate: async () => {},
    quitAndInstall: async () => {},
  },
  tasks: {
    cancelSearch: async () => {},
    listTasks: async (request) => {
      const connectionId = request.body.connectionInstanceId

      if (connectionId && connectionId in demoSeed.tasksByConnection) {
        return mockPaginated(demoSeed.tasksByConnection[connectionId])
      }

      return mockPaginated([
        ...demoSeed.tasksByConnection['conn-1'],
        ...demoSeed.tasksByConnection['conn-2'],
      ])
    },
    pull: async (request) => {
      if (request.body.checkpoint.id) {
        return mockSuccess([])
      }

      const connectionId = request.body.connectionInstanceId

      if (connectionId && connectionId in demoSeed.tasksByConnection) {
        return mockSuccess(demoSeed.tasksByConnection[connectionId])
      }

      return mockSuccess([])
    },
  },
  timeEntries: {
    listTimeEntries: async (request) => {
      const connectionId = request.body.connectionInstanceId

      if (connectionId && connectionId in demoSeed.entriesByConnection) {
        return mockPaginated(demoSeed.entriesByConnection[connectionId])
      }

      return mockPaginated([
        ...demoSeed.entriesByConnection['conn-1'],
        ...demoSeed.entriesByConnection['conn-2'],
      ])
    },
    pull: async (request) => {
      if (request.body.checkpoint.id) {
        return mockSuccess({
          items: [],
          checkpoint: request.body.checkpoint,
          hasMore: false,
          snapshotId: 'mock-demo-snapshot',
        })
      }

      const connectionId = request.body.connectionInstanceId
      const items =
        connectionId && connectionId in demoSeed.entriesByConnection
          ? demoSeed.entriesByConnection[connectionId]
          : []
      const lastItem = items.at(-1)

      return mockSuccess({
        items,
        checkpoint:
          lastItem && lastItem.id
            ? { id: lastItem.id, updatedAt: lastItem.updatedAt }
            : request.body.checkpoint,
        hasMore: false,
        snapshotId: 'mock-demo-snapshot',
      })
    },
    push: async (request) => {
      const saved = request.body.entries.map((entry) => {
        const localId = entry.id ? entry.id : crypto.randomUUID()

        return {
          ...entry,
          id: entry.remoteId
            ? entry.remoteId
            : `demo-saved-${localId.slice(0, 8)}`,
          originalId: localId,
          correlationId: localId,
          updatedAt: new Date(),
        }
      })

      return mockSuccess(saved)
    },
  },
  metadata: {
    pull: async () => mockSuccess(mockMetadata),
  },
  vault: {
    saveToken: async () => mockSuccess(undefined),
    getToken: async () => mockSuccess(null),
    deleteToken: async () => mockSuccess(undefined),
  },
  licensing: {
    getStatus: async () =>
      mockSuccess({
        state: 'inactive',
        tier: 'free',
        isPlusActive: false,
        entitlements: [],
      }),
    activate: async () =>
      mockSuccess({
        state: 'active',
        tier: 'plus',
        isPlusActive: true,
        entitlements: ['plus', 'plus_addons'],
      }),
    refresh: async () =>
      mockSuccess({
        state: 'inactive',
        tier: 'free',
        isPlusActive: false,
        entitlements: [],
      }),
    deactivate: async () =>
      mockSuccess({
        state: 'inactive',
        tier: 'free',
        isPlusActive: false,
        entitlements: [],
      }),
  },
  headers: {
    setDefaultHeaders: () => {},
    getDefaultHeaders: () => ({}),
  },
  localRuntime: {
    request: async () => ({
      ok: false,
      error: {
        messageKey: 'Operação indisponível na demonstração visual',
        statusCode: 503,
      },
    }),
  },
  localPersistence: {
    request: async () => ({
      ok: false,
      error: {
        messageKey: 'Operação indisponível na demonstração visual',
        statusCode: 503,
      },
    }),
  },
  localSync: {
    request: async (request) => {
      if (request.action === 'status') return { ok: true, statuses: [] }
      return {
        ok: false,
        error: {
          messageKey: 'Operação indisponível na demonstração visual',
          statusCode: 503,
        },
      }
    },
  },
  core: {
    listTaskReferences: async () => mockSuccess([]),
    getLocalMetadata: async () =>
      mockSuccess({
        values: {
          taskStatuses: [],
          taskPriorities: [],
          activities: [],
          trackStatuses: [],
          participantRoles: [],
          estimationTypes: [],
        },
        revision: 'demo',
      }),
    saveLocalMetadata: async () => ({
      isSuccess: false,
      statusCode: 503,
      error: 'A edição de metadados não está disponível nesta demonstração.',
    }),
    listConnections: async () => ({
      isSuccess: true,
      statusCode: 200,
      data: [],
    }),
    listTasks: async () => ({
      isSuccess: true,
      statusCode: 200,
      data: { tasks: [], hasMore: false },
    }),
    getTask: async () => ({
      isSuccess: false,
      statusCode: 404,
      error: 'TASK_NOT_FOUND',
    }),
    getMetadata: async ({ body }) => ({
      isSuccess: true,
      statusCode: 200,
      data: {
        workspaceId: body.workspaceId,
        connectionInstanceId: body.connectionInstanceId,
        dataSourceId: 'demo',
        lastPulledAt: null,
        values: {
          taskStatuses: [],
          taskPriorities: [],
          activities: [],
          trackStatuses: [],
          participantRoles: [],
          estimationTypes: [],
        },
      },
    }),
    punchGetDay: async ({ body }) =>
      mockSuccess({
        date: body.date,
        marks: [],
        workedSeconds: 0,
        breakSeconds: 0,
        dayStatus: 'normal',
      }),
    punchListDays: async () => mockSuccess([]),
    punchRecordMark: async ({ body }) =>
      mockSuccess({
        date: body.date,
        marks: [],
        workedSeconds: 0,
        breakSeconds: 0,
        dayStatus: 'normal',
      }),
    punchDeleteMark: async ({ body }) =>
      mockSuccess({
        date: body.date,
        marks: [],
        workedSeconds: 0,
        breakSeconds: 0,
        dayStatus: 'normal',
      }),
    punchListProviders: async () => mockSuccess([]),
    punchSyncRange: async () => mockSuccess([]),
    punchGetBalance: async () => mockSuccess(null),
    punchTriggerRemote: async () => ({
      isSuccess: false,
      statusCode: 503,
      error: 'REMOTE_PUNCH_NOT_SUPPORTED',
    }),
  },
  events: {
    on: () => () => {},
    emit: () => {},
  },
}

const MOCK_ADDONS_TRAIL = [
  { id: 'redmine', name: 'Redmine', src: '/ui/temp-plugins-icons/redmine.png' },
  { id: 'jira', name: 'Jira', src: '/ui/temp-plugins-icons/jira.png' },
  { id: 'discord', name: 'Discord', src: '/ui/temp-plugins-icons/discord.png' },
  { id: 'ahgora', name: 'Ahgora', src: '/ui/temp-plugins-icons/ahgora.png' },
  { id: 'git', name: 'Git', src: '/ui/temp-plugins-icons/git.png' },
  { id: 'mcp', name: 'MCP', src: '/ui/temp-plugins-icons/mcp.png' },
]

// Mock Sidebar aligned with the real Rastro Desktop app sidebar
function MockSidebar({ isOpen = false }: { isOpen?: boolean }) {
  // MODO ÍCONES (Sidebar Colapsada - 48px igual ao --sidebar-width-icon real)
  if (!isOpen) {
    return (
      <aside className="border-border/60 bg-sidebar text-sidebar-foreground flex h-full w-12 shrink-0 flex-col items-center justify-between border-r py-2 transition-[width] duration-200 ease-in-out select-none">
        <div className="flex w-full flex-col items-center gap-1.5">
          {/* Header Icon */}
          <Tooltip delayDuration={150}>
            <TooltipTrigger asChild>
              <div className="hover:bg-muted/60 flex size-8 cursor-pointer items-center justify-center rounded-md transition-colors">
                <img
                  src="/logo-icon.svg"
                  alt="Rastro"
                  className="size-5.5 object-contain"
                />
              </div>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs">
              Rastro Kit
            </TooltipContent>
          </Tooltip>

          {/* Quick Actions (Busca + Bolt Configurações) */}
          <div className="flex flex-col items-center gap-1">
            <Tooltip delayDuration={150}>
              <TooltipTrigger asChild>
                <div className="hover:bg-muted/60 text-muted-foreground hover:text-foreground flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors">
                  <Search className="size-3.5" />
                </div>
              </TooltipTrigger>
              <TooltipContent side="right" className="text-xs">
                Busca (⌘K)
              </TooltipContent>
            </Tooltip>

            <Tooltip delayDuration={150}>
              <TooltipTrigger asChild>
                <div className="hover:bg-muted/60 text-muted-foreground hover:text-foreground flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors">
                  <Bolt className="size-3.5" />
                </div>
              </TooltipTrigger>
              <TooltipContent side="right" className="text-xs">
                Configurações
              </TooltipContent>
            </Tooltip>
          </div>

          <div className="bg-border/50 my-0.5 h-px w-6" />

          {/* Pessoal (menus reais do app) */}
          <div className="flex flex-col items-center gap-1">
            <Tooltip delayDuration={150}>
              <TooltipTrigger asChild>
                <div className="bg-muted/80 text-primary flex size-8 cursor-pointer items-center justify-center rounded-md font-medium shadow-2xs">
                  <Hourglass className="size-4" />
                </div>
              </TooltipTrigger>
              <TooltipContent side="right" className="text-xs">
                Entrada de Tempo
              </TooltipContent>
            </Tooltip>

            <Tooltip delayDuration={150}>
              <TooltipTrigger asChild>
                <div className="text-muted-foreground hover:bg-muted/60 hover:text-foreground flex size-8 cursor-pointer items-center justify-center rounded-md transition-colors">
                  <Eye className="size-4 opacity-80" />
                </div>
              </TooltipTrigger>
              <TooltipContent side="right" className="text-xs">
                Observar
              </TooltipContent>
            </Tooltip>

            <Tooltip delayDuration={150}>
              <TooltipTrigger asChild>
                <div className="text-muted-foreground hover:bg-muted/60 hover:text-foreground flex size-8 cursor-pointer items-center justify-center rounded-md transition-colors">
                  <ListChecks className="size-4 opacity-80" />
                </div>
              </TooltipTrigger>
              <TooltipContent side="right" className="text-xs">
                Tarefas
              </TooltipContent>
            </Tooltip>

            <Tooltip delayDuration={150}>
              <TooltipTrigger asChild>
                <div className="text-muted-foreground hover:bg-muted/60 hover:text-foreground flex size-8 cursor-pointer items-center justify-center rounded-md transition-colors">
                  <Fingerprint className="size-4 opacity-80" />
                </div>
              </TooltipTrigger>
              <TooltipContent side="right" className="text-xs">
                Ponto
              </TooltipContent>
            </Tooltip>

            <Tooltip delayDuration={150}>
              <TooltipTrigger asChild>
                <div className="text-muted-foreground hover:bg-muted/60 hover:text-foreground flex size-8 cursor-pointer items-center justify-center rounded-md transition-colors">
                  <ChartColumnBig className="size-4 opacity-80" />
                </div>
              </TooltipTrigger>
              <TooltipContent side="right" className="text-xs">
                Análises
              </TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Footer Icon (igual ao AppSidebarWorkspacesFooter real) */}
        <div className="border-border/40 flex w-full items-center justify-center border-t p-2">
          <Tooltip delayDuration={150}>
            <TooltipTrigger asChild>
              <div className="bg-muted/70 flex size-6 cursor-pointer items-center justify-center rounded-sm">
                <User className="text-muted-foreground size-3.5" />
              </div>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs">
              Conta — Modo Local
            </TooltipContent>
          </Tooltip>
        </div>
      </aside>
    )
  }

  // MODO EXPANDIDO (alinhado ao AppSidebar real)
  return (
    <aside className="border-border/60 bg-sidebar text-sidebar-foreground flex h-full w-52 shrink-0 flex-col justify-between border-r transition-[width] duration-200 ease-in-out select-none">
      <div className="space-y-2 p-2">
        {/* Header com a logo oficial */}
        <div className="hover:bg-muted/40 flex items-center justify-between gap-2 rounded-lg p-1.5 transition-colors">
          <div className="flex flex-col leading-none">
            <img
              src="/logo.svg"
              alt="Rastro Kit"
              className="h-auto w-24 object-contain dark:hidden"
            />
            <img
              src="/logo-dark.svg"
              alt="Rastro Kit"
              className="hidden h-auto w-24 object-contain dark:block"
            />
            <a
              href="https://github.com/gustavohps10/rastro"
              target="_blank"
              rel="noreferrer"
              className="text-muted-foreground hover:text-foreground mt-0.5 font-mono text-[9px]"
            >
              gustavohps10/rastro
            </a>
          </div>
        </div>

        {/* Quick Actions Bar (Busca + Bolt Configurações) */}
        <div className="flex items-center gap-1.5 px-1">
          <div className="bg-muted/40 text-muted-foreground border-border/50 flex h-7 flex-1 items-center justify-between rounded-md border px-2 text-xs">
            <div className="flex items-center gap-1.5 truncate">
              <Search className="size-3 opacity-70" />
              <span className="text-[11px] font-medium">Buscar</span>
            </div>
            <span className="bg-muted/80 border-border/50 rounded border px-1 font-mono text-[8px]">
              ⌘K
            </span>
          </div>
          <div className="hover:bg-muted/60 text-muted-foreground flex size-7 cursor-pointer items-center justify-center rounded-md">
            <Bolt className="size-3.5" />
          </div>
        </div>

        {/* Grupos de Navegação (exatamente como no AppSidebarWorkspacesContent real) */}
        <div className="space-y-2 pt-1 text-xs">
          <div>
            <div className="text-muted-foreground/60 px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wider uppercase">
              Pessoal
            </div>
            <nav className="mt-1 space-y-0.5">
              <div className="bg-muted/80 text-foreground flex h-7.5 cursor-pointer items-center gap-2 rounded-md px-2 text-xs font-medium shadow-2xs">
                <Hourglass className="size-3.5 opacity-80" />
                <span className="text-[11px]">Entrada de Tempo</span>
              </div>

              <div className="text-muted-foreground hover:bg-muted/40 hover:text-foreground flex h-7.5 cursor-pointer items-center gap-2 rounded-md px-2 transition-colors">
                <Eye className="size-3.5 opacity-70" />
                <span className="text-[11px]">Observar</span>
              </div>

              <div className="text-muted-foreground hover:bg-muted/40 hover:text-foreground flex h-7.5 cursor-pointer items-center gap-2 rounded-md px-2 transition-colors">
                <ListChecks className="size-3.5 opacity-70" />
                <span className="text-[11px]">Tarefas</span>
              </div>

              <div className="text-muted-foreground hover:bg-muted/40 hover:text-foreground flex h-7.5 cursor-pointer items-center gap-2 rounded-md px-2 transition-colors">
                <Fingerprint className="size-3.5 opacity-70" />
                <span className="text-[11px]">Ponto</span>
              </div>

              <div className="text-muted-foreground hover:bg-muted/40 hover:text-foreground flex h-7.5 cursor-pointer items-center gap-2 rounded-md px-2 transition-colors">
                <ChartColumnBig className="size-3.5 opacity-70" />
                <span className="text-[11px]">Análises</span>
              </div>
            </nav>
          </div>
        </div>
      </div>

      {/* Footer (igual ao AppSidebarWorkspacesFooter real) */}
      <div className="border-border/40 text-muted-foreground hover:bg-muted/50 flex items-center gap-2 border-t p-2 transition-colors">
        <div className="bg-muted/70 flex size-6.5 shrink-0 items-center justify-center rounded-sm">
          <User className="size-3.5 opacity-80" />
        </div>
        <div className="min-w-0 flex-1 leading-none">
          <p className="text-foreground truncate text-[11px] font-medium">
            Conta
          </p>
          <p className="text-muted-foreground/70 mt-0.5 truncate text-[10px]">
            Modo Local
          </p>
        </div>
      </div>
    </aside>
  )
}

function MockDesktopShell() {
  const [isSidebarOpen, setIsSidebarOpen] = React.useState(false)
  const [widgetPosition] = useCurrentWidgetPosition()

  return (
    <div className="bg-background text-foreground flex h-full w-full flex-col overflow-hidden select-none">
      <TitleBar title="Rastro">
        <Header />
      </TitleBar>

      <main className="bg-background relative mt-1.5 flex min-h-0 w-full flex-1 overflow-hidden">
        {/* 1. AppRail Oficial na Extrema Esquerda */}
        <AppRail onNewWorkspaceClick={() => {}} onSettingsClick={() => {}} />

        {/* 2. Seção Interna do Workspace com Borda Superior/Esquerda Arredondada */}
        <section className="border-border bg-background relative flex h-full min-h-0 flex-1 overflow-hidden rounded-tl-md border-t border-l">
          {/* Mock Sidebar Exclusiva da Landing Page */}
          <MockSidebar isOpen={isSidebarOpen} />

          {/* Layout Oficial: Barra Twenty Colada ao Topo + 4 Modos de Ancoragem da Timerbar */}
          <div className="bg-background flex h-full min-h-0 flex-1 flex-col overflow-hidden">
            {/* Barra Superior Twenty com Sidebar Trigger e Breadcrumbs */}
            <div className="border-border/60 bg-background/95 z-20 flex h-9 shrink-0 items-center justify-between border-b px-3 backdrop-blur-sm select-none">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                  className="hover:bg-muted/70 text-muted-foreground hover:text-foreground flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-md transition-colors"
                  aria-label="Toggle Sidebar"
                >
                  <PanelLeft className="size-4" />
                </button>
                <div className="bg-border/60 h-3.5 w-px" />
                <PageHeaderBreadcrumb
                  items={[
                    { label: 'Workspace' },
                    { label: 'Pessoal' },
                    { label: 'Entrada de Tempo', icon: Hourglass },
                  ]}
                />
              </div>
            </div>

            {/* 1. TOPO */}
            {widgetPosition === 'top' && (
              <div
                data-widget-drag-boundary
                className="bg-background z-10 shrink-0 border-b px-2 py-2 shadow-sm"
              >
                <UltimateTimeTracker />
              </div>
            )}

            <div className="flex min-h-0 flex-1 overflow-hidden">
              {/* 2. ESQUERDA */}
              {widgetPosition === 'left' && (
                <div
                  data-widget-drag-boundary
                  className="bg-background z-10 flex h-full shrink-0 border-r shadow-sm"
                >
                  <UltimateTimeTracker />
                </div>
              )}

              {/* CENTRO: CONTEÚDO OFICIAL COM SCROLL REAL E SEM CORTE */}
              <div className="bg-muted/10 min-h-0 min-w-0 flex-1 overflow-y-auto p-4 pb-12">
                <Routes>
                  <Route
                    path="/workspaces/:workspaceId/time-entries"
                    element={<TimeEntries />}
                  />
                  <Route path="*" element={<TimeEntries />} />
                </Routes>
              </div>

              {/* 3. DIREITA */}
              {widgetPosition === 'right' && (
                <div
                  data-widget-drag-boundary
                  className="bg-background z-10 flex h-full shrink-0 border-l shadow-sm"
                >
                  <UltimateTimeTracker />
                </div>
              )}

              {/* Addons Trail Dock na Extrema Direita (igual ao WorkspaceLayout real) */}
              <aside className="border-border/60 bg-sidebar/50 hidden w-9 shrink-0 flex-col items-center gap-2 border-l py-2.5 sm:flex">
                {MOCK_ADDONS_TRAIL.map((addon) => (
                  <Tooltip key={addon.id} delayDuration={150}>
                    <TooltipTrigger asChild>
                      <div className="border-border/60 bg-background/80 hover:border-foreground/30 flex size-6.5 cursor-pointer items-center justify-center rounded-md border transition-colors">
                        <img
                          src={addon.src}
                          alt={addon.name}
                          className="size-3.5 object-contain"
                        />
                      </div>
                    </TooltipTrigger>
                    <TooltipContent side="left" className="text-xs">
                      {addon.name}
                    </TooltipContent>
                  </Tooltip>
                ))}
              </aside>
            </div>

            {/* 4. RODAPÉ */}
            {widgetPosition === 'bottom' && (
              <div
                data-widget-drag-boundary
                className="bg-background z-10 shrink-0 border-t px-2 py-2 shadow-sm"
              >
                <UltimateTimeTracker />
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  )
}

export function DesktopAppMockup() {
  const [session] = React.useState(() =>
    createDemoSession(mockWorkspace, mockBridgeClient),
  )
  const [mounted, setMounted] = React.useState(false)

  React.useEffect(() => {
    setMounted(true)
  }, [])

  if (!mounted) {
    return (
      <div className="border-border bg-card mx-auto mt-12 aspect-[16/9] w-full max-w-5xl animate-pulse rounded-lg border" />
    )
  }

  return (
    <div className="mx-auto mt-12 w-full max-w-5xl text-left">
      {/* Moldura da Janela Desktop com Proporção 16:9 e Escala Real de Desktop (~1365px -> 75%) */}
      <div className="border-border bg-card text-foreground relative aspect-[16/9] w-full overflow-hidden rounded-lg border shadow-2xl transition-all">
        {/* Canvas do App em resolução desktop real escalado para caber sem scroll horizontal nem botões gigantes */}
        <div className="relative h-[133.333%] w-[133.333%] origin-top-left scale-75 overflow-hidden">
          <div className="relative flex h-full w-full flex-col overflow-hidden">
            <MemoryRouter
              initialEntries={[
                '/workspaces/' + session.workspace.id + '/time-entries',
              ]}
            >
              <HostBridgeProvider bridge={session.bridge}>
                <EnvironmentProvider environment={mockEnvironment}>
                  <QueryClientProvider client={queryClient}>
                    <WorkspaceProvider workspaceId={session.workspace.id}>
                      <DataSourceConnectionsProvider>
                        <SyncProvider useMemoryStorage={true}>
                          <TimeEntryProvider>
                            <TooltipProvider>
                              <SidebarProvider>
                                <MockDesktopShell />
                              </SidebarProvider>
                            </TooltipProvider>
                          </TimeEntryProvider>
                        </SyncProvider>
                      </DataSourceConnectionsProvider>
                    </WorkspaceProvider>
                  </QueryClientProvider>
                </EnvironmentProvider>
              </HostBridgeProvider>
            </MemoryRouter>
          </div>
        </div>
      </div>
    </div>
  )
}
