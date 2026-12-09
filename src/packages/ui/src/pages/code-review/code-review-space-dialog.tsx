import type { CodeReviewRepositoryDTO } from '@rastrokit/application'
import { Check, FolderGit2, Loader2, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useHostBridge } from '@/hooks'
import { cn } from '@/lib/utils'
import type {
  CodeReviewSpaceRepoRef,
  CodeReviewSpaceRxDBDTO,
} from '@/local-db/schemas/code-review-spaces-schema'

export interface ActiveCodeReviewConnection {
  readonly id: string
  readonly addonId: string
  readonly label: string
}

interface ConnectionReposGroup {
  readonly connection: ActiveCodeReviewConnection
  readonly repos: readonly CodeReviewRepositoryDTO[]
  readonly error: string | null
}

interface CodeReviewSpaceDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly workspaceId: string
  readonly connections: readonly ActiveCodeReviewConnection[]
  readonly initialSpace: CodeReviewSpaceRxDBDTO | null
  readonly onSave: (input: {
    readonly id?: string
    readonly name: string
    readonly repos: CodeReviewSpaceRepoRef[]
  }) => Promise<void>
}

function repoSelectionKey(
  connectionInstanceId: string,
  repoId: string,
): string {
  return `${connectionInstanceId}::${repoId}`
}

export function CodeReviewSpaceDialog({
  open,
  onOpenChange,
  workspaceId,
  connections,
  initialSpace,
  onSave,
}: CodeReviewSpaceDialogProps) {
  const bridge = useHostBridge()

  const [name, setName] = useState('')
  const [search, setSearch] = useState('')
  const [loadingRepos, setLoadingRepos] = useState(false)
  const [saving, setSaving] = useState(false)
  const [groups, setGroups] = useState<ConnectionReposGroup[]>([])
  const [selectedMap, setSelectedMap] = useState<
    Map<string, CodeReviewSpaceRepoRef>
  >(new Map())

  useEffect(() => {
    if (!open) return

    setSearch('')
    if (initialSpace) {
      setName(initialSpace.name)
      const nextMap = new Map<string, CodeReviewSpaceRepoRef>()
      for (const ref of initialSpace.repos) {
        nextMap.set(repoSelectionKey(ref.connectionInstanceId, ref.repoId), ref)
      }
      setSelectedMap(nextMap)
    }
    if (!initialSpace) {
      setName('')
      setSelectedMap(new Map())
    }
  }, [initialSpace, open])

  useEffect(() => {
    let active = true
    if (!open || connections.length === 0) return

    setLoadingRepos(true)

    void Promise.all(
      connections.map(async (connection): Promise<ConnectionReposGroup> => {
        const res = await bridge.addons.listCodeReviewRepositories({
          body: {
            workspaceId,
            connectionInstanceId: connection.id,
          },
        })

        if (res.isSuccess && Array.isArray(res.data)) {
          return {
            connection,
            repos: res.data,
            error: null,
          }
        }

        let errorText = 'Falha ao carregar repositórios'
        if (!res.isSuccess && res.error) {
          errorText = res.error
        }

        return {
          connection,
          repos: [],
          error: errorText,
        }
      }),
    ).then((resolvedGroups) => {
      if (!active) return
      setGroups(resolvedGroups)
      setLoadingRepos(false)
    })

    return () => {
      active = false
    }
  }, [bridge, connections, open, workspaceId])

  const filteredGroups = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return groups

    return groups.map((group) => ({
      ...group,
      repos: group.repos.filter(
        (repo) =>
          repo.name.toLowerCase().includes(query) ||
          repo.pathWithNamespace.toLowerCase().includes(query),
      ),
    }))
  }, [groups, search])

  const toggleRepo = (repo: CodeReviewRepositoryDTO) => {
    const key = repoSelectionKey(repo.connectionInstanceId, repo.id)
    setSelectedMap((prev) => {
      const next = new Map(prev)
      if (next.has(key)) {
        next.delete(key)
        return next
      }

      next.set(key, {
        connectionInstanceId: repo.connectionInstanceId,
        repoId: repo.id,
        repoName: repo.name,
        repoPath: repo.pathWithNamespace,
      })
      return next
    })
  }

  const handleSave = async () => {
    const trimmed = name.trim()
    if (!trimmed || selectedMap.size === 0) return

    setSaving(true)
    await onSave({
      id: initialSpace?.id,
      name: trimmed,
      repos: Array.from(selectedMap.values()),
    })
    setSaving(false)
    onOpenChange(false)
  }

  const isEditing = initialSpace !== null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[82vh] max-w-2xl flex-col">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? 'Editar área de análise' : 'Nova área de análise'}
          </DialogTitle>
          <DialogDescription>
            Agrupe repositórios de uma ou mais conexões (ex: ERP, Desktop &
            Mobile) para acompanhar MRs/PRs correlacionados no mesmo painel.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <div className="space-y-1.5">
            <label
              htmlFor="code-review-space-name"
              className="text-foreground text-xs font-medium"
            >
              Nome da área
            </label>
            <Input
              id="code-review-space-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ex: ERP, Desktop & Mobile, Plataforma..."
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-foreground text-xs font-medium">
                Repositórios por conexão
              </span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {selectedMap.size} selecionado(s)
              </span>
            </div>

            <div className="relative">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Filtrar repositórios..."
                className="h-8 pl-8 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="border-border/70 bg-muted/20 min-h-[220px] flex-1 space-y-4 overflow-y-auto rounded-lg border p-3">
          {loadingRepos && (
            <div className="text-muted-foreground flex h-40 items-center justify-center gap-2 text-xs">
              <Loader2 className="size-4 animate-spin" />
              Buscando repositórios das conexões...
            </div>
          )}

          {!loadingRepos &&
            filteredGroups.map((group) => (
              <div key={group.connection.id} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <FolderGit2 className="text-muted-foreground size-3.5" />
                    <span>{group.connection.label}</span>
                  </div>
                  <span className="text-muted-foreground text-[11px] tabular-nums">
                    {group.repos.length} repositório(s)
                  </span>
                </div>

                {group.error && (
                  <div className="border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-2.5 py-1.5 text-xs">
                    {group.error}
                  </div>
                )}

                {!group.error && group.repos.length === 0 && (
                  <p className="text-muted-foreground text-xs">
                    Nenhum repositório encontrado nesta conexão.
                  </p>
                )}

                {group.repos.length > 0 && (
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {group.repos.map((repo) => {
                      const key = repoSelectionKey(
                        repo.connectionInstanceId,
                        repo.id,
                      )
                      const checked = selectedMap.has(key)

                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => toggleRepo(repo)}
                          className={cn(
                            'flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors',
                            checked
                              ? 'border-primary bg-primary/10 text-foreground'
                              : 'border-border/70 bg-background hover:bg-muted/60 text-foreground/90',
                          )}
                        >
                          <span
                            className={cn(
                              'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border',
                              checked
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-muted-foreground/40 bg-background',
                            )}
                          >
                            {checked && <Check className="size-3" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-medium">
                              {repo.name}
                            </span>
                            <span className="text-muted-foreground block truncate font-mono text-[11px]">
                              {repo.pathWithNamespace}
                            </span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            ))}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            size="sm"
            disabled={saving || !name.trim() || selectedMap.size === 0}
            onClick={() => void handleSave()}
          >
            {saving && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
            Salvar área
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
