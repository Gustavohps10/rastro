import type {
  CodeReviewItemDetailDTO,
  CodeReviewItemDTO,
  CodeReviewPipelineStatus,
  CodeReviewProviderSummary,
} from '@rastrokit/application'
import { useQuery } from '@tanstack/react-query'
import {
  ChevronRight,
  Clock,
  ExternalLink,
  FolderKanban,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useDataSourceConnections } from '@/contexts/DataSourceConnectionsContext'
import { useHostBridge } from '@/hooks'
import { useFieldMappings } from '@/hooks/use-field-mappings'
import { cn } from '@/lib/utils'
import type {
  CodeReviewSpaceRepoRef,
  CodeReviewSpaceRxDBDTO,
} from '@/local-db/schemas/code-review-spaces-schema'
import { useSyncStore } from '@/stores/sync-store'

import {
  type CodeReviewCorrelationConfig,
  DEFAULT_CORRELATION_CONFIG,
  findRelatedCodeReviewItems,
  loadCorrelationConfig,
  saveCorrelationConfig,
} from './code-review-correlation'
import { CodeReviewCorrelationDialog } from './code-review-correlation-dialog'
import { CodeReviewDiffViewer } from './code-review-diff-viewer'
import {
  CodeReviewInboxItem,
  type ResolvedRelatedTask,
} from './code-review-inbox-item'
import {
  type ActiveCodeReviewConnection,
  CodeReviewSpaceDialog,
} from './code-review-space-dialog'
import {
  type CodeReviewQuickFilter,
  CodeReviewSummaryStrip,
} from './code-review-summary-strip'
import {
  type CodeReviewTasksConfig,
  DEFAULT_TASKS_CONFIG,
  type ExtractedTaskRef,
  extractRelatedTaskRefs,
  loadTasksConfig,
  saveTasksConfig,
} from './code-review-tasks'
import { CodeReviewTasksDialog } from './code-review-tasks-dialog'

type DetailTab = 'summary' | 'commits' | 'changes' | 'pipelines'

function formatDuration(seconds: number | null): string {
  if (seconds === null || seconds < 0) return ''
  if (seconds < 60) return `${seconds}s`
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}m${String(secs).padStart(2, '0')}s`
}

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return ''
  const diffMin = Math.max(1, Math.floor((Date.now() - ts) / 60000))
  if (diffMin < 60) return `${diffMin}m`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `${diffHours}h`
  const diffDays = Math.floor(diffHours / 24)
  return `${diffDays}d`
}

function isSameLocalDay(iso: string | null): boolean {
  if (!iso) return false
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return false
  const now = new Date()
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  )
}

function pipelineStatusLabel(status: CodeReviewPipelineStatus): string {
  if (status === 'success') return 'Passou'
  if (status === 'failed') return 'Falhou'
  if (status === 'running') return 'Rodando'
  if (status === 'pending') return 'Pendente'
  if (status === 'canceled') return 'Cancelado'
  if (status === 'manual') return 'Manual'
  return 'Sem CI'
}

export function CodeReview() {
  const { workspaceId } = useParams<{ workspaceId: string }>()
  const navigate = useNavigate()
  const bridge = useHostBridge()
  const db = useSyncStore((state) => state.db)
  const { dataSourceConnections } = useDataSourceConnections()
  const { mappings } = useFieldMappings(workspaceId)

  const { data: installedAddons = [] } = useQuery({
    queryKey: ['plugins', 'installed'],
    queryFn: async () => {
      const res = await bridge.addons.listInstalled()
      if (!res.isSuccess) return []
      if (!res.data) return []
      return res.data
    },
  })

  const addonLogoById = useMemo(() => {
    const map = new Map<string, string>()
    for (const addon of installedAddons) {
      if (addon.logo) map.set(addon.id, addon.logo)
    }
    return map
  }, [installedAddons])

  const dataSourceLogoByConnectionId = useMemo(() => {
    const map = new Map<string, string>()
    for (const conn of dataSourceConnections) {
      const logo = conn.addon?.logo
      if (logo) map.set(conn.connectionId, logo)
    }
    return map
  }, [dataSourceConnections])

  const [providers, setProviders] = useState<CodeReviewProviderSummary[]>([])
  const [connections, setConnections] = useState<ActiveCodeReviewConnection[]>(
    [],
  )
  const [items, setItems] = useState<CodeReviewItemDTO[]>([])
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)

  const [search, setSearch] = useState('')
  const [connectionFilter, setConnectionFilter] = useState('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<DetailTab>('summary')

  const [detail, setDetail] = useState<CodeReviewItemDetailDTO | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [quickFilter, setQuickFilter] = useState<CodeReviewQuickFilter>('all')

  const [correlationDialogOpen, setCorrelationDialogOpen] = useState(false)
  const [correlationConfig, setCorrelationConfig] =
    useState<CodeReviewCorrelationConfig>(() => {
      if (!workspaceId) return DEFAULT_CORRELATION_CONFIG
      return loadCorrelationConfig(workspaceId)
    })

  const [tasksDialogOpen, setTasksDialogOpen] = useState(false)
  const [tasksConfig, setTasksConfig] = useState<CodeReviewTasksConfig>(() => {
    if (!workspaceId) return DEFAULT_TASKS_CONFIG
    return loadTasksConfig(workspaceId)
  })
  const [resolvedTasks, setResolvedTasks] = useState<
    Map<string, ResolvedRelatedTask>
  >(new Map())
  const [loadingTasks, setLoadingTasks] = useState(false)

  useEffect(() => {
    if (!workspaceId) return
    setCorrelationConfig(loadCorrelationConfig(workspaceId))
    setTasksConfig(loadTasksConfig(workspaceId))
  }, [workspaceId])

  const [spaces, setSpaces] = useState<CodeReviewSpaceRxDBDTO[]>([])
  const [activeSpaceId, setActiveSpaceId] = useState<string>('all')
  const [spaceDialogOpen, setSpaceDialogOpen] = useState(false)
  const [editingSpace, setEditingSpace] =
    useState<CodeReviewSpaceRxDBDTO | null>(null)

  const activeSpace = useMemo(() => {
    if (activeSpaceId === 'all') return null
    const found = spaces.find((space) => space.id === activeSpaceId)
    if (!found) return null
    return found
  }, [activeSpaceId, spaces])

  const syncAllConnections = useCallback(
    async (
      activeConnections: readonly ActiveCodeReviewConnection[],
      targetSpace: CodeReviewSpaceRxDBDTO | null,
    ) => {
      if (!workspaceId || activeConnections.length === 0) {
        setItems([])
        return
      }

      setSyncing(true)
      const collected: CodeReviewItemDTO[] = []

      const requests: Array<{
        readonly connection: ActiveCodeReviewConnection
        readonly repoIds?: readonly string[]
      }> = []

      if (targetSpace && targetSpace.repos.length > 0) {
        const repoIdsByConn = new Map<string, string[]>()
        for (const ref of targetSpace.repos) {
          const existing = repoIdsByConn.get(ref.connectionInstanceId)
          if (existing) {
            existing.push(ref.repoId)
          }
          if (!existing) {
            repoIdsByConn.set(ref.connectionInstanceId, [ref.repoId])
          }
        }

        for (const conn of activeConnections) {
          const repoIds = repoIdsByConn.get(conn.id)
          if (!repoIds || repoIds.length === 0) continue
          requests.push({ connection: conn, repoIds })
        }
      }

      if (!targetSpace || targetSpace.repos.length === 0) {
        for (const conn of activeConnections) {
          requests.push({ connection: conn })
        }
      }

      const results = await Promise.all(
        requests.map((req) =>
          bridge.addons.listCodeReviewItems({
            body: {
              workspaceId,
              connectionInstanceId: req.connection.id,
              repoIds: req.repoIds,
              includeRecentlyMerged: true,
            },
          }),
        ),
      )

      for (const res of results) {
        if (res.isSuccess && Array.isArray(res.data)) {
          collected.push(...res.data)
          continue
        }

        if (!res.isSuccess && res.error) {
          toast.error(`Erro ao sincronizar Code Review: ${res.error}`)
        }
      }

      collected.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      setItems((prev) => {
        if (!targetSpace) return collected
        const map = new Map<string, CodeReviewItemDTO>()
        for (const existing of prev) map.set(existing.id, existing)
        for (const fresh of collected) map.set(fresh.id, fresh)
        return Array.from(map.values()).sort((a, b) =>
          b.updatedAt.localeCompare(a.updatedAt),
        )
      })
      if (db && collected.length > 0) {
        void db.codeReviews.bulkUpsert(collected)
      }
      setSelectedId((prev) => {
        if (prev && collected.some((item) => item.id === prev)) return prev
        const first = collected[0]
        if (first) return first.id
        return null
      })
      setSyncing(false)
    },
    [bridge, db, workspaceId],
  )

  useEffect(() => {
    let active = true
    if (!db || !workspaceId) return

    void db.codeReviewSpaces
      .find({ selector: { workspaceId } })
      .exec()
      .then((docs) => {
        if (!active) return
        const loaded = docs
          .map((doc) => doc.toMutableJSON())
          .sort((a, b) => a.name.localeCompare(b.name))
        setSpaces(loaded)
        if (loaded.length > 0 && activeSpaceId === 'all') {
          const firstSpace = loaded[0]
          if (firstSpace) setActiveSpaceId(firstSpace.id)
        }
      })

    return () => {
      active = false
    }
  }, [db, workspaceId])

  const handleSaveSpace = useCallback(
    async (input: {
      readonly id?: string
      readonly name: string
      readonly repos: CodeReviewSpaceRepoRef[]
    }) => {
      if (!db || !workspaceId) return
      const nowIso = new Date().toISOString()

      let existingCreatedAt = nowIso
      let spaceId = `cr-space-${Date.now()}`
      if (input.id) {
        spaceId = input.id
        const existing = spaces.find((s) => s.id === input.id)
        if (existing) existingCreatedAt = existing.createdAt
      }

      const doc: CodeReviewSpaceRxDBDTO = {
        id: spaceId,
        workspaceId,
        name: input.name,
        repos: input.repos,
        createdAt: existingCreatedAt,
        updatedAt: nowIso,
      }

      await db.codeReviewSpaces.upsert(doc)

      setSpaces((prev) => {
        const filtered = prev.filter((s) => s.id !== doc.id)
        return [...filtered, doc].sort((a, b) => a.name.localeCompare(b.name))
      })
      setActiveSpaceId(doc.id)
      toast.success(`Área "${doc.name}" salva com ${doc.repos.length} repo(s).`)

      if (connections.length > 0) {
        await syncAllConnections(connections, doc)
      }
    },
    [connections, db, spaces, syncAllConnections, workspaceId],
  )

  const handleDeleteActiveSpace = useCallback(async () => {
    if (!db || !activeSpace) return
    const doc = await db.codeReviewSpaces.findOne(activeSpace.id).exec()
    if (doc) await doc.remove()

    setSpaces((prev) => prev.filter((s) => s.id !== activeSpace.id))
    setActiveSpaceId('all')
    toast.success(`Área "${activeSpace.name}" removida.`)
  }, [activeSpace, db])

  useEffect(() => {
    let active = true
    if (!db || !workspaceId) return

    void db.codeReviews
      .find({ selector: { workspaceId } })
      .exec()
      .then((docs) => {
        if (!active || docs.length === 0) return
        const cached: CodeReviewItemDTO[] = docs
          .map((doc) => doc.toJSON())
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

        setItems((prev) => {
          if (prev.length > 0) return prev
          return cached
        })
        setSelectedId((prev) => {
          if (prev) return prev
          const first = cached[0]
          if (first) return first.id
          return null
        })
      })

    return () => {
      active = false
    }
  }, [db, workspaceId])

  useEffect(() => {
    let mounted = true
    setLoading(true)

    async function bootstrap() {
      if (!workspaceId) {
        setLoading(false)
        return
      }

      const [providersRes, wsRes] = await Promise.all([
        bridge.addons.listCodeReviewProviders(),
        bridge.workspaces.getById({ body: { workspaceId } }),
      ])
      if (!mounted) return

      const registeredProviders =
        providersRes.isSuccess && Array.isArray(providersRes.data)
          ? providersRes.data
          : []
      setProviders(registeredProviders)

      const matchedConnections: ActiveCodeReviewConnection[] = []
      if (wsRes.isSuccess && wsRes.data) {
        for (const conn of wsRes.data.connections) {
          if (conn.status !== 'connected') continue
          const hasProvider = registeredProviders.some(
            (provider) =>
              provider.providerId === conn.addonId &&
              provider.connectionProfileId === conn.connectionProfileId,
          )
          if (!hasProvider) continue

          let label = conn.addonId
          if (conn.identity?.displayName) {
            label = conn.identity.displayName
          }

          matchedConnections.push({
            id: conn.id,
            addonId: conn.addonId,
            label,
          })
        }
      }

      setConnections(matchedConnections)
      setLoading(false)

      if (matchedConnections.length > 0) {
        await syncAllConnections(matchedConnections, activeSpace)
      }
    }

    void bootstrap()

    return () => {
      mounted = false
    }
  }, [activeSpace, bridge, syncAllConnections, workspaceId])

  const selectedItem = useMemo(() => {
    if (!selectedId) return null
    const found = items.find((item) => item.id === selectedId)
    if (!found) return null
    return found
  }, [items, selectedId])

  useEffect(() => {
    let active = true
    if (!selectedItem || !workspaceId) {
      setDetail(null)
      return
    }

    setLoadingDetail(true)

    void bridge.addons
      .getCodeReviewDetail({
        body: {
          workspaceId,
          connectionInstanceId: selectedItem.connectionInstanceId,
          repoId: selectedItem.repoId,
          number: selectedItem.number,
        },
      })
      .then((res) => {
        if (!active) return
        setLoadingDetail(false)
        if (res.isSuccess && res.data) {
          setDetail(res.data)
          return
        }
        setDetail(null)
      })

    return () => {
      active = false
    }
  }, [bridge, selectedItem, workspaceId])

  const spaceScopedItems = useMemo(() => {
    const spaceRepoKeys = new Set<string>()
    if (activeSpace) {
      for (const ref of activeSpace.repos) {
        spaceRepoKeys.add(`${ref.connectionInstanceId}::${ref.repoId}`)
      }
    }

    return items.filter((item) => {
      if (
        activeSpace &&
        !spaceRepoKeys.has(`${item.connectionInstanceId}::${item.repoId}`)
      ) {
        return false
      }

      if (
        connectionFilter !== 'all' &&
        item.connectionInstanceId !== connectionFilter
      ) {
        return false
      }

      return true
    })
  }, [activeSpace, connectionFilter, items])

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase()

    return spaceScopedItems.filter((item) => {
      if (quickFilter === 'open' && item.state !== 'open') return false
      if (
        quickFilter === 'needs-review' &&
        !(item.state === 'open' && !item.isAuthoredByMe)
      ) {
        return false
      }
      if (
        quickFilter === 'ci-failed' &&
        !(item.state === 'open' && item.pipelineStatus === 'failed')
      ) {
        return false
      }
      if (
        quickFilter === 'reviewed-today' &&
        !(
          item.myReviewDecision !== null &&
          isSameLocalDay(item.myReviewDecidedAt)
        )
      ) {
        return false
      }
      if (quickFilter === 'merged' && item.state !== 'merged') return false

      if (!query) return true

      return (
        item.title.toLowerCase().includes(query) ||
        item.repoName.toLowerCase().includes(query) ||
        item.displayNumber.toLowerCase().includes(query) ||
        item.authorName.toLowerCase().includes(query) ||
        item.sourceBranch.toLowerCase().includes(query) ||
        item.webUrl.toLowerCase().includes(query)
      )
    })
  }, [quickFilter, search, spaceScopedItems])

  const inboxSections = useMemo(() => {
    const needsReview: CodeReviewItemDTO[] = []
    const reviewedToday: CodeReviewItemDTO[] = []
    const authored: CodeReviewItemDTO[] = []
    const recentlyMerged: CodeReviewItemDTO[] = []

    for (const item of filteredItems) {
      if (item.state === 'merged') {
        recentlyMerged.push(item)
        continue
      }

      if (
        item.myReviewDecision !== null &&
        isSameLocalDay(item.myReviewDecidedAt)
      ) {
        reviewedToday.push(item)
        continue
      }

      if (item.isAuthoredByMe) {
        authored.push(item)
        continue
      }

      needsReview.push(item)
    }

    return [
      {
        key: 'needs-review',
        title: 'Precisa da minha revisão',
        items: needsReview,
      },
      { key: 'reviewed-today', title: 'Revisados hoje', items: reviewedToday },
      { key: 'authored', title: 'De minha autoria', items: authored },
      { key: 'merged', title: 'Mesclados recentemente', items: recentlyMerged },
    ]
  }, [filteredItems])

  const relatedItems = useMemo(() => {
    if (!selectedItem) return []
    return findRelatedCodeReviewItems(selectedItem, items, correlationConfig)
  }, [correlationConfig, items, selectedItem])

  const extractedTaskRefs = useMemo(() => {
    if (!selectedItem) return []
    return extractRelatedTaskRefs(selectedItem, detail, tasksConfig)
  }, [detail, selectedItem, tasksConfig])

  const inboxTaskRefsByItem = useMemo(() => {
    const map = new Map<string, readonly ExtractedTaskRef[]>()
    for (const item of spaceScopedItems) {
      map.set(item.id, extractRelatedTaskRefs(item, null, tasksConfig))
    }
    return map
  }, [spaceScopedItems, tasksConfig])

  const relatedItemsByItemId = useMemo(() => {
    const map = new Map<string, readonly CodeReviewItemDTO[]>()
    for (const item of spaceScopedItems) {
      map.set(
        item.id,
        findRelatedCodeReviewItems(item, items, correlationConfig),
      )
    }
    return map
  }, [correlationConfig, items, spaceScopedItems])

  const allNeededTaskIds = useMemo(() => {
    const set = new Set<string>()
    for (const refs of inboxTaskRefsByItem.values()) {
      for (const ref of refs) {
        set.add(ref.lookupId)
      }
    }
    for (const ref of extractedTaskRefs) {
      set.add(ref.lookupId)
    }
    return Array.from(set)
  }, [extractedTaskRefs, inboxTaskRefsByItem])

  useEffect(() => {
    let active = true
    if (allNeededTaskIds.length === 0) {
      setResolvedTasks(new Map())
      setLoadingTasks(false)
      return
    }

    async function resolveTasks() {
      setLoadingTasks(true)
      const nextMap = new Map<string, ResolvedRelatedTask>()
      const trackerNameById = new Map<string, string>()

      if (db) {
        const metadataDocs = await db.metadata
          .find({ selector: { _deleted: false } })
          .exec()
        for (const metaDoc of metadataDocs) {
          const meta = metaDoc.toJSON()
          for (const tr of meta.trackStatuses) {
            if (!trackerNameById.has(tr.id)) {
              trackerNameById.set(tr.id, tr.name)
            }
          }
        }

        const cachedDocs = await db.tasks
          .find({
            selector: {
              sourceId: { $in: allNeededTaskIds },
              _deleted: false,
            },
          })
          .exec()

        for (const doc of cachedDocs) {
          const data = doc.toJSON()
          if (nextMap.has(data.sourceId)) continue

          let resolvedProject: string | null = null
          if (data.projectName) resolvedProject = data.projectName

          let resolvedUrl: string | null = null
          if (data.url) resolvedUrl = data.url

          let priorityId: string | null = null
          let priorityName: string | null = null
          if (data.priority) {
            if (data.priority.id) priorityId = data.priority.id
            if (data.priority.name) priorityName = data.priority.name
          }

          let trackerId: string | null = null
          let trackerName: string | null = null
          if (data.tracker?.id) {
            trackerId = data.tracker.id
            const foundName = trackerNameById.get(data.tracker.id)
            if (foundName) trackerName = foundName
          }

          let assignedToName: string | null = null
          if (data.assignedTo?.name) assignedToName = data.assignedTo.name

          let authorName: string | null = null
          if (data.author?.name) authorName = data.author.name

          nextMap.set(data.sourceId, {
            sourceId: data.sourceId,
            connectionInstanceId: data.connectionInstanceId,
            title: data.title,
            statusId: data.status.id,
            statusName: data.status.name,
            priorityId,
            priorityName,
            trackerId,
            trackerName,
            assignedToName,
            authorName,
            projectName: resolvedProject,
            url: resolvedUrl,
            origin: 'cache',
          })
        }
      }

      if (!active) return
      setResolvedTasks(new Map(nextMap))

      const missingIds = allNeededTaskIds.filter((id) => !nextMap.has(id))
      const connectedDataSources = dataSourceConnections.filter(
        (conn) => conn.status === 'connected',
      )

      if (
        missingIds.length > 0 &&
        workspaceId &&
        connectedDataSources.length > 0
      ) {
        const batchIds = missingIds.slice(0, 60)
        for (const conn of connectedDataSources) {
          const remaining = batchIds.filter((id) => !nextMap.has(id))
          if (remaining.length === 0) break

          const res = await bridge.tasks.listTasks({
            body: {
              workspaceId,
              connectionInstanceId: conn.connectionId,
              ids: remaining,
              pageSize: remaining.length,
            },
          })

          if (res.isSuccess && Array.isArray(res.data)) {
            for (const task of res.data) {
              if (nextMap.has(task.id)) continue
              let resolvedProject: string | null = null
              if (task.projectName) resolvedProject = task.projectName

              let resolvedUrl: string | null = null
              if (task.url) resolvedUrl = task.url

              let priorityId: string | null = null
              let priorityName: string | null = null
              if (task.priority) {
                if (task.priority.id) priorityId = task.priority.id
                if (task.priority.name) priorityName = task.priority.name
              }

              let trackerId: string | null = null
              let trackerName: string | null = null
              if (task.tracker?.id) {
                trackerId = task.tracker.id
                const foundName = trackerNameById.get(task.tracker.id)
                if (foundName) trackerName = foundName
              }

              let assignedToName: string | null = null
              if (task.assignedTo?.name) assignedToName = task.assignedTo.name

              let authorName: string | null = null
              if (task.author?.name) authorName = task.author.name

              nextMap.set(task.id, {
                sourceId: task.id,
                connectionInstanceId: conn.connectionId,
                title: task.title,
                statusId: task.status.id,
                statusName: task.status.name,
                priorityId,
                priorityName,
                trackerId,
                trackerName,
                assignedToName,
                authorName,
                projectName: resolvedProject,
                url: resolvedUrl,
                origin: 'remote',
              })
            }
          }
        }
      }

      if (!active) return
      setResolvedTasks(new Map(nextMap))
      setLoadingTasks(false)
    }

    void resolveTasks()

    return () => {
      active = false
    }
  }, [allNeededTaskIds, bridge, dataSourceConnections, db, workspaceId])

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-6rem)] w-full items-center justify-center">
        <Loader2 className="text-muted-foreground size-5 animate-spin" />
      </div>
    )
  }

  if (connections.length === 0) {
    return (
      <div className="flex h-[calc(100vh-6rem)] w-full flex-col items-center justify-center p-8 text-center">
        <div className="bg-card border-border/60 flex max-w-md flex-col items-center gap-4 rounded-xl border p-8">
          <div className="bg-muted flex size-12 items-center justify-center rounded-xl">
            <GitPullRequest className="text-foreground size-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-foreground text-base font-semibold">
              Code Review
            </h1>
            <p className="text-muted-foreground text-xs leading-relaxed">
              Conecte um ou mais provedores (como GitLab ou GitHub) para
              acompanhar MRs/PRs de múltiplos repositórios, pipelines de CI e
              capturar automaticamente suas revisões na linha do tempo do
              Observar.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {providers.length === 0 && (
              <Button
                size="sm"
                onClick={() => navigate(`/workspaces/${workspaceId}/addons`)}
              >
                Explorar catálogo de addons
              </Button>
            )}
            {providers.length > 0 && (
              <Button
                size="sm"
                onClick={() => navigate(`/workspaces/${workspaceId}/settings`)}
              >
                Conectar provedor de Code Review
              </Button>
            )}
          </div>
        </div>
      </div>
    )
  }

  let displayAdditions = 0
  let displayDeletions = 0
  if (selectedItem) {
    displayAdditions = selectedItem.additions
    displayDeletions = selectedItem.deletions
    if (detail && detail.item.id === selectedItem.id) {
      displayAdditions = detail.item.additions
      displayDeletions = detail.item.deletions
    }
  }

  return (
    <div className="flex h-[calc(100vh-5.5rem)] w-full flex-col overflow-hidden">
      {/* TOP SPACES BAR (estilo Analytics) */}
      <div className="border-border/70 bg-card/40 flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3">
        <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
          <FolderKanban className="text-muted-foreground mr-1 size-3.5 shrink-0" />
          <button
            type="button"
            onClick={() => setActiveSpaceId('all')}
            className={cn(
              'shrink-0 cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
              activeSpaceId === 'all'
                ? 'bg-accent text-foreground'
                : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
            )}
          >
            Todos
          </button>

          {spaces.map((space) => (
            <button
              key={space.id}
              type="button"
              onClick={() => setActiveSpaceId(space.id)}
              className={cn(
                'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                activeSpaceId === space.id
                  ? 'bg-accent text-foreground'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
            >
              <span>{space.name}</span>
              <span className="bg-muted text-muted-foreground rounded px-1 py-0.5 text-[10px] tabular-nums">
                {space.repos.length}
              </span>
            </button>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {activeSpace && (
            <>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => {
                  setEditingSpace(activeSpace)
                  setSpaceDialogOpen(true)
                }}
              >
                <Pencil className="size-3" />
                Editar área
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-destructive h-7 px-2 text-xs"
                onClick={() => void handleDeleteActiveSpace()}
                title="Remover área"
              >
                <Trash2 className="size-3.5" />
              </Button>
            </>
          )}
          <Button
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2.5 text-xs"
            onClick={() => {
              setEditingSpace(null)
              setSpaceDialogOpen(true)
            }}
          >
            <Plus className="size-3.5" />
            Nova área
          </Button>
        </div>
      </div>

      {/* AREA SUMMARY KPI CARDS */}
      <CodeReviewSummaryStrip
        items={spaceScopedItems}
        quickFilter={quickFilter}
        onSelectFilter={setQuickFilter}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT: Inbox */}
        <aside className="border-border/70 bg-sidebar/40 flex w-72 shrink-0 flex-col border-r">
          <div className="border-border/70 space-y-2 border-b p-3">
            <div className="relative">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Pesquise ou cole um link..."
                className="h-8 pl-8 text-xs"
              />
            </div>

            {connections.length > 1 && (
              <Select
                value={connectionFilter}
                onValueChange={setConnectionFilter}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Filtrar por conta"
                  className="w-full text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">
                      Todas as contas ({connections.length})
                    </SelectItem>
                    {connections.map((conn) => (
                      <SelectItem key={conn.id} value={conn.id}>
                        {conn.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5">
            {inboxSections.map((section) => (
              <Collapsible
                key={section.key}
                defaultOpen={section.key === 'needs-review'}
              >
                <CollapsibleTrigger className="group/review-section text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:ring-ring flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left text-xs font-medium focus-visible:ring-2 focus-visible:outline-none">
                  <ChevronRight
                    aria-hidden="true"
                    className="size-3.5 shrink-0 transition-transform group-data-[state=open]/review-section:rotate-90 motion-reduce:transition-none"
                  />
                  <span className="min-w-0 flex-1">{section.title}</span>
                  <span className="shrink-0 tabular-nums">
                    {section.items.length}
                  </span>
                </CollapsibleTrigger>

                <CollapsibleContent className="space-y-1 pt-1">
                  {section.items.length === 0 && (
                    <div className="text-muted-foreground/60 px-2 py-1 text-xs">
                      Nenhum item
                    </div>
                  )}

                  {section.items.map((item) => {
                    let itemTaskRefs: readonly ExtractedTaskRef[] = []
                    const foundRefs = inboxTaskRefsByItem.get(item.id)
                    if (foundRefs) itemTaskRefs = foundRefs

                    let itemRelated: readonly CodeReviewItemDTO[] = []
                    const foundRelated = relatedItemsByItemId.get(item.id)
                    if (foundRelated) itemRelated = foundRelated

                    let itemProviderLogo: string | null = null
                    const providerLogo = addonLogoById.get(item.providerId)
                    if (providerLogo) itemProviderLogo = providerLogo

                    return (
                      <CodeReviewInboxItem
                        key={item.id}
                        item={item}
                        isSelected={item.id === selectedId}
                        taskRefs={itemTaskRefs}
                        resolvedTasks={resolvedTasks}
                        relatedItems={itemRelated}
                        mappings={mappings}
                        providerLogo={itemProviderLogo}
                        dataSourceLogoByConnectionId={
                          dataSourceLogoByConnectionId
                        }
                        relativeTime={formatRelativeTime(item.updatedAt)}
                        onSelect={setSelectedId}
                      />
                    )
                  })}
                </CollapsibleContent>
              </Collapsible>
            ))}
          </div>
        </aside>

        {/* CENTER + RIGHT */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Bar */}
          <header className="border-border/70 bg-card/50 flex h-12 shrink-0 items-center justify-between gap-3 border-b px-4">
            <nav className="bg-muted/60 flex items-center gap-1 rounded-lg p-1">
              <button
                type="button"
                onClick={() => setActiveTab('summary')}
                className={cn(
                  'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  activeTab === 'summary'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Resumo
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('commits')}
                className={cn(
                  'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  activeTab === 'commits'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Commits
                {detail && (
                  <span className="ml-1 tabular-nums">
                    ({detail.commits.length})
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('changes')}
                className={cn(
                  'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  activeTab === 'changes'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Alterações
                {selectedItem && (
                  <span className="ml-1.5 font-mono text-[11px] tabular-nums">
                    <span className="text-emerald-500">
                      +{displayAdditions}
                    </span>{' '}
                    <span className="text-destructive">
                      -{displayDeletions}
                    </span>
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('pipelines')}
                className={cn(
                  'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  activeTab === 'pipelines'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Pipelines
                {detail && (
                  <span className="ml-1 tabular-nums">
                    ({detail.pipelines.length})
                  </span>
                )}
              </button>
            </nav>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 px-2.5 text-xs"
                disabled={syncing}
                onClick={() =>
                  void syncAllConnections(connections, activeSpace)
                }
              >
                <RefreshCw
                  className={cn('size-3.5', syncing && 'animate-spin')}
                />
                Atualizar
              </Button>
              {selectedItem && selectedItem.webUrl && (
                <Button
                  size="sm"
                  className="h-7 gap-1.5 px-2.5 text-xs"
                  onClick={() =>
                    window.open(
                      selectedItem.webUrl,
                      '_blank',
                      'noopener,noreferrer',
                    )
                  }
                >
                  Abrir
                  <ExternalLink className="size-3.5" />
                </Button>
              )}
            </div>
          </header>

          {!selectedItem && (
            <div className="text-muted-foreground flex flex-1 items-center justify-center text-xs">
              Selecione um Merge Request ou Pull Request na lista à esquerda.
            </div>
          )}

          {selectedItem && (
            <div className="flex min-h-0 flex-1 overflow-hidden">
              {/* Center Detail */}
              <main
                className={cn(
                  'min-w-0 flex-1',
                  activeTab === 'changes'
                    ? 'flex flex-col overflow-hidden'
                    : 'overflow-y-auto p-6',
                )}
              >
                {activeTab === 'summary' && (
                  <div className="mx-auto max-w-2xl space-y-6">
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <span className="bg-primary/15 text-primary inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium">
                          {selectedItem.state === 'merged' ? (
                            <GitMerge className="size-3" />
                          ) : (
                            <GitPullRequest className="size-3" />
                          )}
                          {selectedItem.state === 'merged'
                            ? 'Mesclado'
                            : 'Aberto'}
                        </span>
                        <span className="text-muted-foreground inline-flex items-center gap-1.5 font-mono text-xs">
                          {addonLogoById.get(selectedItem.providerId) && (
                            <img
                              src={addonLogoById.get(selectedItem.providerId)}
                              alt=""
                              className="size-3.5 rounded-xs object-contain"
                            />
                          )}
                          {selectedItem.repoPath} {selectedItem.displayNumber}
                        </span>
                      </div>

                      <h1 className="text-lg leading-snug font-semibold tracking-tight">
                        {selectedItem.title}
                      </h1>

                      <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-foreground font-medium">
                          {selectedItem.authorName}
                        </span>
                        <span>·</span>
                        <span>
                          há {formatRelativeTime(selectedItem.updatedAt)}
                        </span>
                        <span>·</span>
                        <span className="bg-muted inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px]">
                          <GitBranch className="size-3" />
                          {selectedItem.sourceBranch} →{' '}
                          {selectedItem.targetBranch}
                        </span>
                      </div>

                      {selectedItem.description.trim().length > 0 && (
                        <p className="text-foreground/90 pt-2 text-xs leading-relaxed whitespace-pre-wrap">
                          {selectedItem.description}
                        </p>
                      )}
                    </div>

                    <section className="border-border/70 space-y-3 border-t pt-5">
                      <div className="flex items-center justify-between">
                        <h2 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                          Atividade
                        </h2>
                        {loadingDetail && (
                          <Loader2 className="text-muted-foreground size-3.5 animate-spin" />
                        )}
                      </div>

                      {detail && detail.activity.length === 0 && (
                        <p className="text-muted-foreground text-xs">
                          Nenhuma atividade registrada neste item.
                        </p>
                      )}

                      {detail && detail.activity.length > 0 && (
                        <div className="space-y-2">
                          {detail.activity.map((event) => (
                            <div
                              key={event.id}
                              className="border-border/70 bg-card/60 flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="text-xs">
                                  <span className="font-medium">
                                    {event.actorName}
                                  </span>
                                  <span className="text-muted-foreground">
                                    {' '}
                                    · {formatRelativeTime(event.timestamp)}
                                  </span>
                                </div>
                                <div className="text-foreground/90 text-xs whitespace-pre-wrap">
                                  {event.body}
                                </div>
                              </div>
                              {event.commitSha && (
                                <span className="text-muted-foreground shrink-0 font-mono text-[11px]">
                                  {event.commitSha.slice(0, 8)}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                )}

                {activeTab === 'commits' && (
                  <div className="mx-auto max-w-2xl space-y-3">
                    <h2 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                      Commits
                    </h2>

                    {loadingDetail && (
                      <div className="flex items-center justify-center py-10">
                        <Loader2 className="text-muted-foreground size-5 animate-spin" />
                      </div>
                    )}

                    {!loadingDetail &&
                      (!detail || detail.commits.length === 0) && (
                        <p className="text-muted-foreground text-xs">
                          Nenhum commit listado para este MR/PR.
                        </p>
                      )}

                    {!loadingDetail && detail && detail.commits.length > 0 && (
                      <div className="space-y-2">
                        {detail.commits.map((commit) => {
                          const trimmedMsg = commit.message.trim()
                          const trimmedTitle = commit.title.trim()
                          let extraBody = ''
                          if (
                            trimmedMsg.length > trimmedTitle.length &&
                            trimmedMsg.startsWith(trimmedTitle)
                          ) {
                            extraBody = trimmedMsg
                              .slice(trimmedTitle.length)
                              .trim()
                          }

                          return (
                            <div
                              key={commit.id}
                              className="border-border bg-card flex items-start justify-between gap-3 rounded-xl border p-3.5"
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-start gap-2">
                                  <GitCommitHorizontal className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                                  <span className="text-foreground text-xs leading-snug font-medium">
                                    {commit.title}
                                  </span>
                                </div>

                                {extraBody.length > 0 && (
                                  <pre className="text-muted-foreground border-border/60 ml-6 border-l-2 pl-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
                                    {extraBody}
                                  </pre>
                                )}

                                <div className="text-muted-foreground ml-6 flex items-center gap-1.5 text-[11px]">
                                  <span className="text-foreground/90 font-medium">
                                    {commit.authorName}
                                  </span>
                                  {commit.createdAt && (
                                    <>
                                      <span>·</span>
                                      <span>
                                        há{' '}
                                        {formatRelativeTime(commit.createdAt)}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard.writeText(commit.id)
                                  toast.success(
                                    `SHA ${commit.shortId} copiado!`,
                                  )
                                }}
                                className="border-border bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground shrink-0 cursor-pointer rounded border px-2 py-0.5 font-mono text-[11px]"
                                title="Copiar SHA completo"
                              >
                                {commit.shortId}
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'changes' && (
                  <>
                    {loadingDetail && (
                      <div className="flex flex-1 items-center justify-center py-12">
                        <Loader2 className="text-muted-foreground size-5 animate-spin" />
                      </div>
                    )}

                    {!loadingDetail && (
                      <CodeReviewDiffViewer
                        files={detail ? detail.files : []}
                      />
                    )}
                  </>
                )}

                {activeTab === 'pipelines' && (
                  <div className="mx-auto max-w-2xl space-y-3">
                    <h2 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                      Pipelines / CI
                    </h2>

                    {loadingDetail && (
                      <div className="flex items-center justify-center py-10">
                        <Loader2 className="text-muted-foreground size-5 animate-spin" />
                      </div>
                    )}

                    {!loadingDetail &&
                      (!detail || detail.pipelines.length === 0) && (
                        <p className="text-muted-foreground text-xs">
                          Nenhum pipeline reportado para este MR/PR.
                        </p>
                      )}

                    {!loadingDetail &&
                      detail &&
                      detail.pipelines.map((pipe) => (
                        <div
                          key={pipe.id}
                          className="border-border bg-card flex items-center justify-between gap-3 rounded-xl border p-3.5"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold">
                                #{pipe.id}
                              </span>
                              <span
                                className={cn(
                                  'rounded-full px-2 py-0.5 text-[11px] font-medium',
                                  pipe.status === 'failed'
                                    ? 'bg-destructive/15 text-destructive'
                                    : pipe.status === 'success'
                                      ? 'bg-emerald-500/15 text-emerald-500'
                                      : 'bg-muted text-muted-foreground',
                                )}
                              >
                                {pipelineStatusLabel(pipe.status)}
                              </span>
                              <span className="text-muted-foreground text-xs">
                                há {formatRelativeTime(pipe.createdAt)}
                              </span>
                            </div>
                            {pipe.summary && (
                              <div className="text-muted-foreground text-xs">
                                {pipe.summary}
                              </div>
                            )}
                          </div>
                          <div className="text-right font-mono text-xs tabular-nums">
                            {pipe.durationSec !== null && (
                              <div className="flex items-center gap-1">
                                <Clock className="text-muted-foreground size-3" />
                                {formatDuration(pipe.durationSec)}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </main>

              {/* Right Inspector (oculto na aba Alterações para dar largura total à árvore + diffs) */}
              {activeTab !== 'changes' && (
                <aside className="border-border/70 bg-card/30 w-64 shrink-0 space-y-5 overflow-y-auto border-l p-4 text-xs">
                  {/* Rastro Signal */}
                  <section className="border-border/70 bg-background space-y-1.5 rounded-lg border p-3">
                    <div className="text-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
                      Rastro · Sinal do Dia
                    </div>
                    {selectedItem.myReviewDecision ? (
                      <div className="text-foreground font-medium">
                        {selectedItem.myReviewDecision === 'approved'
                          ? 'Aprovado por você'
                          : selectedItem.myReviewDecision ===
                              'changes_requested'
                            ? 'Alterações pedidas'
                            : 'Comentado por você'}
                      </div>
                    ) : (
                      <div className="text-muted-foreground">
                        Sem decisão registrada ainda
                      </div>
                    )}
                    {selectedItem.myReviewDecidedAt && (
                      <div className="text-muted-foreground text-[11px]">
                        Registrado em{' '}
                        {new Date(
                          selectedItem.myReviewDecidedAt,
                        ).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    )}
                  </section>

                  {/* Related Tasks (Cache RxDB -> Remote DataSources) */}
                  <section className="border-border/70 space-y-2 border-t pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-muted-foreground text-[11px] font-medium">
                        Tarefas Relacionadas
                      </div>
                      <div className="flex items-center gap-1">
                        {loadingTasks && (
                          <Loader2 className="text-muted-foreground size-3 animate-spin" />
                        )}
                        <button
                          type="button"
                          onClick={() => setTasksDialogOpen(true)}
                          className="text-muted-foreground hover:text-foreground cursor-pointer rounded p-0.5 transition-colors"
                          title="Configurar regras de tarefas relacionadas"
                        >
                          <Settings2 className="size-3.5" />
                        </button>
                      </div>
                    </div>

                    {extractedTaskRefs.length === 0 ? (
                      <div className="text-muted-foreground">
                        Nenhuma tarefa identificada
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {extractedTaskRefs.map((ref) => {
                          const task = resolvedTasks.get(ref.lookupId)
                          if (!task) {
                            return (
                              <div
                                key={ref.lookupId}
                                className="border-border/70 bg-background/60 rounded-lg border px-2.5 py-1.5"
                              >
                                <div className="text-primary font-mono text-xs font-semibold">
                                  {ref.displayKey}
                                </div>
                                <div className="text-muted-foreground text-[11px]">
                                  {loadingTasks
                                    ? 'Buscando nos DataSources...'
                                    : 'Não encontrada nos DataSources'}
                                </div>
                              </div>
                            )
                          }

                          let taskFooterLabel =
                            task.origin === 'cache' ? 'Cache local' : 'Remoto'
                          if (task.projectName) {
                            taskFooterLabel = task.projectName
                          }
                          const taskExternalUrl = task.url

                          return (
                            <div
                              key={ref.lookupId}
                              className="border-border bg-background space-y-1 rounded-lg border p-2.5"
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-primary font-mono text-xs font-semibold">
                                  {ref.displayKey}
                                </span>
                                <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-[10px]">
                                  {task.statusName}
                                </span>
                              </div>
                              <div className="text-foreground line-clamp-2 text-[11px] leading-snug font-medium">
                                {task.title}
                              </div>
                              <div className="text-muted-foreground flex items-center justify-between gap-2 text-[10px]">
                                <span className="truncate">
                                  {taskFooterLabel}
                                </span>
                                {taskExternalUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      window.open(
                                        taskExternalUrl,
                                        '_blank',
                                        'noopener,noreferrer',
                                      )
                                    }
                                    className="text-primary inline-flex shrink-0 cursor-pointer items-center gap-0.5 hover:underline"
                                  >
                                    Abrir
                                    <ExternalLink className="size-2.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    <div className="text-muted-foreground text-[11px]">
                      Conta: {selectedItem.connectionLabel}
                    </div>
                  </section>

                  {/* Related Multi-Repo PRs */}
                  <section className="border-border/70 space-y-2 border-t pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-muted-foreground text-[11px] font-medium">
                        PRs Relacionados
                      </div>
                      <button
                        type="button"
                        onClick={() => setCorrelationDialogOpen(true)}
                        className="text-muted-foreground hover:text-foreground cursor-pointer rounded p-0.5 transition-colors"
                        title="Configurar regras de correlação de PRs"
                      >
                        <Settings2 className="size-3.5" />
                      </button>
                    </div>
                    {relatedItems.length === 0 ? (
                      <div className="text-muted-foreground">
                        Nenhum outro repositório
                      </div>
                    ) : (
                      relatedItems.map((rel) => (
                        <button
                          key={rel.id}
                          type="button"
                          onClick={() => setSelectedId(rel.id)}
                          className="border-border bg-background hover:border-primary w-full cursor-pointer rounded-lg border p-2 text-left transition-colors"
                        >
                          <div className="flex items-center justify-between gap-1.5 font-medium">
                            <span className="truncate">
                              {rel.repoName} {rel.displayNumber}
                            </span>
                            <span>→</span>
                          </div>
                          <div className="text-muted-foreground mt-0.5 flex items-center justify-between gap-1.5 text-[11px]">
                            <span className="truncate font-mono text-[10px]">
                              → {rel.targetBranch}
                            </span>
                            <span className="shrink-0">
                              {pipelineStatusLabel(rel.pipelineStatus)}
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </section>

                  {/* Reviewers */}
                  <section className="border-border/70 space-y-2 border-t pt-4">
                    <div className="text-muted-foreground text-[11px] font-medium">
                      Revisores
                    </div>
                    {!detail || detail.reviewers.length === 0 ? (
                      <div className="text-muted-foreground">Sem revisores</div>
                    ) : (
                      detail.reviewers.map((reviewer) => (
                        <div key={reviewer.username} className="space-y-0.5">
                          <div className="font-medium">{reviewer.name}</div>
                          <div className="text-muted-foreground text-[11px]">
                            {reviewer.decision === 'approved'
                              ? 'Aprovado'
                              : reviewer.decision === 'changes_requested'
                                ? 'Alterações pedidas'
                                : 'Aguardando'}
                          </div>
                        </div>
                      ))
                    )}
                  </section>

                  {/* CI Check */}
                  <section className="border-border/70 space-y-1.5 border-t pt-4">
                    <div className="text-muted-foreground text-[11px] font-medium">
                      Verificações
                    </div>
                    <div
                      className={cn(
                        'font-medium',
                        selectedItem.pipelineStatus === 'failed'
                          ? 'text-destructive'
                          : selectedItem.pipelineStatus === 'success'
                            ? 'text-emerald-500'
                            : 'text-muted-foreground',
                      )}
                    >
                      {pipelineStatusLabel(selectedItem.pipelineStatus)}
                      {selectedItem.pipelineDurationSec !== null
                        ? ` · ${formatDuration(selectedItem.pipelineDurationSec)}`
                        : ''}
                    </div>
                  </section>
                </aside>
              )}
            </div>
          )}
        </div>

        {workspaceId && (
          <CodeReviewSpaceDialog
            open={spaceDialogOpen}
            onOpenChange={setSpaceDialogOpen}
            workspaceId={workspaceId}
            connections={connections}
            initialSpace={editingSpace}
            onSave={handleSaveSpace}
          />
        )}

        <CodeReviewCorrelationDialog
          open={correlationDialogOpen}
          onOpenChange={setCorrelationDialogOpen}
          config={correlationConfig}
          sampleItems={items}
          onSave={(nextConfig) => {
            setCorrelationConfig(nextConfig)
            if (workspaceId) {
              saveCorrelationConfig(workspaceId, nextConfig)
            }
            toast.success('Regras de correlação atualizadas!')
          }}
        />

        <CodeReviewTasksDialog
          open={tasksDialogOpen}
          onOpenChange={setTasksDialogOpen}
          config={tasksConfig}
          selectedItem={selectedItem}
          selectedDetail={detail}
          sampleItems={items}
          onSave={(nextConfig) => {
            setTasksConfig(nextConfig)
            if (workspaceId) {
              saveTasksConfig(workspaceId, nextConfig)
            }
            toast.success('Regras de tarefas relacionadas atualizadas!')
          }}
        />
      </div>
    </div>
  )
}
