import type { CodeReviewFileChangeDTO } from '@rastrokit/application'
import {
  ChevronDown,
  ChevronRight,
  Columns2,
  Copy,
  FileCode2,
  Folder,
  FolderOpen,
  Rows3,
  Search,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type DiffViewMode = 'unified' | 'split'

interface ParsedDiffLine {
  readonly kind: 'hunk' | 'add' | 'del' | 'context'
  readonly oldLine: number | null
  readonly newLine: number | null
  readonly content: string
}

interface SplitDiffRow {
  readonly kind: 'hunk' | 'pair'
  readonly hunkText?: string
  readonly left?: ParsedDiffLine | null
  readonly right?: ParsedDiffLine | null
}

interface FileTreeNode {
  readonly name: string
  readonly fullPath: string
  readonly kind: 'folder' | 'file'
  readonly file?: CodeReviewFileChangeDTO
  readonly children: FileTreeNode[]
}

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/

function parseUnifiedDiff(diff: string): ParsedDiffLine[] {
  if (!diff.trim()) return []
  const rawLines = diff.split('\n')
  const parsed: ParsedDiffLine[] = []
  let oldNum = 0
  let newNum = 0

  for (const raw of rawLines) {
    if (raw.startsWith('@@')) {
      const match = HUNK_HEADER_RE.exec(raw)
      if (match && match[1] && match[2]) {
        oldNum = Number(match[1])
        newNum = Number(match[2])
      }
      parsed.push({
        kind: 'hunk',
        oldLine: null,
        newLine: null,
        content: raw,
      })
      continue
    }

    if (raw.startsWith('\\ No newline')) continue

    if (raw.startsWith('+')) {
      parsed.push({
        kind: 'add',
        oldLine: null,
        newLine: newNum,
        content: raw.slice(1),
      })
      newNum += 1
      continue
    }

    if (raw.startsWith('-')) {
      parsed.push({
        kind: 'del',
        oldLine: oldNum,
        newLine: null,
        content: raw.slice(1),
      })
      oldNum += 1
      continue
    }

    const content = raw.startsWith(' ') ? raw.slice(1) : raw
    parsed.push({
      kind: 'context',
      oldLine: oldNum,
      newLine: newNum,
      content,
    })
    oldNum += 1
    newNum += 1
  }

  return parsed
}

function buildSplitRows(lines: readonly ParsedDiffLine[]): SplitDiffRow[] {
  const rows: SplitDiffRow[] = []
  let index = 0

  while (index < lines.length) {
    const current = lines[index]
    if (!current) break

    if (current.kind === 'hunk') {
      rows.push({ kind: 'hunk', hunkText: current.content })
      index += 1
      continue
    }

    if (current.kind === 'context') {
      rows.push({ kind: 'pair', left: current, right: current })
      index += 1
      continue
    }

    const dels: ParsedDiffLine[] = []
    const adds: ParsedDiffLine[] = []

    while (index < lines.length && lines[index]?.kind === 'del') {
      const line = lines[index]
      if (line) dels.push(line)
      index += 1
    }

    while (index < lines.length && lines[index]?.kind === 'add') {
      const line = lines[index]
      if (line) adds.push(line)
      index += 1
    }

    const maxLen = Math.max(dels.length, adds.length)
    for (let i = 0; i < maxLen; i += 1) {
      let leftLine: ParsedDiffLine | null = null
      const delItem = dels[i]
      if (delItem) leftLine = delItem

      let rightLine: ParsedDiffLine | null = null
      const addItem = adds[i]
      if (addItem) rightLine = addItem

      rows.push({
        kind: 'pair',
        left: leftLine,
        right: rightLine,
      })
    }
  }

  return rows
}

function compressTree(node: FileTreeNode): FileTreeNode {
  const compressedChildren = node.children.map(compressTree)
  if (
    node.kind === 'folder' &&
    node.name !== '' &&
    compressedChildren.length === 1 &&
    compressedChildren[0]?.kind === 'folder'
  ) {
    const onlyChild = compressedChildren[0]
    return {
      name: `${node.name}/${onlyChild.name}`,
      fullPath: onlyChild.fullPath,
      kind: 'folder',
      children: onlyChild.children,
    }
  }

  compressedChildren.sort((a, b) => {
    if (a.kind !== b.kind) {
      if (a.kind === 'folder') return -1
      return 1
    }
    return a.name.localeCompare(b.name)
  })

  return {
    ...node,
    children: compressedChildren,
  }
}

function buildFileTree(
  files: readonly CodeReviewFileChangeDTO[],
): FileTreeNode[] {
  const root: FileTreeNode = {
    name: '',
    fullPath: '',
    kind: 'folder',
    children: [],
  }

  for (const file of files) {
    const parts = file.path.split('/').filter((part) => part.length > 0)
    let cursor = root
    let currentPath = ''

    for (let idx = 0; idx < parts.length; idx += 1) {
      const segment = parts[idx]
      if (!segment) continue
      currentPath = currentPath ? `${currentPath}/${segment}` : segment
      const isLast = idx === parts.length - 1

      if (isLast) {
        cursor.children.push({
          name: segment,
          fullPath: file.path,
          kind: 'file',
          file,
          children: [],
        })
        continue
      }

      let folder = cursor.children.find(
        (child) => child.kind === 'folder' && child.name === segment,
      )
      if (!folder) {
        folder = {
          name: segment,
          fullPath: currentPath,
          kind: 'folder',
          children: [],
        }
        cursor.children.push(folder)
      }
      cursor = folder
    }
  }

  return compressTree(root).children
}

interface TreeBranchProps {
  readonly nodes: readonly FileTreeNode[]
  readonly depth: number
  readonly activePath: string | null
  readonly collapsedFolders: ReadonlySet<string>
  readonly onToggleFolder: (path: string) => void
  readonly onSelectFile: (path: string) => void
}

function TreeBranch({
  nodes,
  depth,
  activePath,
  collapsedFolders,
  onToggleFolder,
  onSelectFile,
}: TreeBranchProps) {
  return (
    <div className="space-y-0.5">
      {nodes.map((node) => {
        if (node.kind === 'folder') {
          const isCollapsed = collapsedFolders.has(node.fullPath)
          return (
            <div key={node.fullPath}>
              <button
                type="button"
                onClick={() => onToggleFolder(node.fullPath)}
                style={{ paddingLeft: `${depth * 12 + 6}px` }}
                className="text-muted-foreground hover:bg-muted/60 hover:text-foreground flex w-full cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-left text-xs"
              >
                {isCollapsed ? (
                  <ChevronRight className="size-3 shrink-0" />
                ) : (
                  <ChevronDown className="size-3 shrink-0" />
                )}
                {isCollapsed ? (
                  <Folder className="size-3.5 shrink-0 text-amber-500/80" />
                ) : (
                  <FolderOpen className="size-3.5 shrink-0 text-amber-500/80" />
                )}
                <span className="truncate font-mono text-[11px]">
                  {node.name}
                </span>
              </button>

              {!isCollapsed && (
                <TreeBranch
                  nodes={node.children}
                  depth={depth + 1}
                  activePath={activePath}
                  collapsedFolders={collapsedFolders}
                  onToggleFolder={onToggleFolder}
                  onSelectFile={onSelectFile}
                />
              )}
            </div>
          )
        }

        const file = node.file
        if (!file) return null
        const isActive = activePath === file.path

        return (
          <button
            key={file.path}
            type="button"
            onClick={() => onSelectFile(file.path)}
            style={{ paddingLeft: `${depth * 12 + 10}px` }}
            className={cn(
              'flex w-full cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-xs transition-colors',
              isActive
                ? 'bg-accent text-foreground font-medium'
                : 'text-foreground/85 hover:bg-muted/60',
            )}
            title={file.path}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <FileCode2 className="text-muted-foreground size-3.5 shrink-0" />
              <span className="truncate font-mono text-[11px]">
                {node.name}
              </span>
            </span>
            <span className="shrink-0 font-mono text-[10px] tabular-nums">
              {file.additions > 0 && (
                <span className="text-emerald-500">+{file.additions}</span>
              )}
              {file.deletions > 0 && (
                <span className="text-destructive ml-1">-{file.deletions}</span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}

interface CodeReviewDiffViewerProps {
  readonly files: readonly CodeReviewFileChangeDTO[]
}

export function CodeReviewDiffViewer({ files }: CodeReviewDiffViewerProps) {
  const [treeSearch, setTreeSearch] = useState('')
  const [viewMode, setViewMode] = useState<DiffViewMode>('unified')
  const [activePath, setActivePath] = useState<string | null>(null)
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(
    new Set(),
  )
  const [collapsedFiles, setCollapsedFiles] = useState<Set<string>>(new Set())

  const fileCardRefs = useRef<Map<string, HTMLDivElement>>(new Map())

  useEffect(() => {
    const initialCollapsed = new Set<string>()
    for (const file of files) {
      if (file.isGeneratedOrLockfile) {
        initialCollapsed.add(file.path)
      }
    }
    setCollapsedFiles(initialCollapsed)
    setCollapsedFolders(new Set())
    const first = files[0]
    if (first) setActivePath(first.path)
    if (!first) setActivePath(null)
  }, [files])

  const filteredFiles = useMemo(() => {
    const query = treeSearch.trim().toLowerCase()
    if (!query) return files
    return files.filter((file) => file.path.toLowerCase().includes(query))
  }, [files, treeSearch])

  const treeNodes = useMemo(() => buildFileTree(filteredFiles), [filteredFiles])

  const totals = useMemo(() => {
    let additions = 0
    let deletions = 0
    for (const file of files) {
      additions += file.additions
      deletions += file.deletions
    }
    return { additions, deletions }
  }, [files])

  const handleToggleFolder = (path: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev)
      if (next.has(path)) {
        next.delete(path)
        return next
      }
      next.add(path)
      return next
    })
  }

  const handleToggleFile = (path: string) => {
    setCollapsedFiles((prev) => {
      const next = new Set(prev)
      if (next.has(path)) {
        next.delete(path)
        return next
      }
      next.add(path)
      return next
    })
  }

  const handleSelectFile = (path: string) => {
    setActivePath(path)
    setCollapsedFiles((prev) => {
      if (!prev.has(path)) return prev
      const next = new Set(prev)
      next.delete(path)
      return next
    })
    const card = fileCardRefs.current.get(path)
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  const collapseAll = () => {
    setCollapsedFiles(new Set(files.map((file) => file.path)))
  }

  const expandAll = () => {
    setCollapsedFiles(new Set())
  }

  if (files.length === 0) {
    return (
      <div className="text-muted-foreground flex h-full items-center justify-center p-8 text-xs">
        Nenhuma alteração de arquivo disponível.
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* Diff Toolbar (estilo GitLab /diffs) */}
      <div className="border-border/70 bg-card/40 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="text-foreground font-medium tabular-nums">
            {files.length} arquivo(s) alterado(s)
          </span>
          <span className="font-mono text-xs tabular-nums">
            <span className="text-emerald-500">+{totals.additions}</span>{' '}
            <span className="text-destructive">-{totals.deletions}</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={expandAll}
          >
            Expandir todos
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={collapseAll}
          >
            Recolher todos
          </Button>

          <div className="bg-muted/70 flex items-center gap-0.5 rounded-md p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('unified')}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors',
                viewMode === 'unified'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Rows3 className="size-3" />
              Unificado
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors',
                viewMode === 'split'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Columns2 className="size-3" />
              Lado a lado
            </button>
          </div>
        </div>
      </div>

      {/* Body: File Tree + Stacked Diffs */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left: File Tree */}
        <aside className="border-border/70 bg-sidebar/30 flex w-64 shrink-0 flex-col border-r">
          <div className="border-border/70 border-b p-2">
            <div className="relative">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
              <Input
                value={treeSearch}
                onChange={(event) => setTreeSearch(event.target.value)}
                placeholder="Filtrar arquivos..."
                className="h-7 pl-8 text-xs"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-1.5">
            <TreeBranch
              nodes={treeNodes}
              depth={0}
              activePath={activePath}
              collapsedFolders={collapsedFolders}
              onToggleFolder={handleToggleFolder}
              onSelectFile={handleSelectFile}
            />
          </div>
        </aside>

        {/* Right: Stacked File Diff Cards */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {filteredFiles.map((file) => {
            const isCollapsed = collapsedFiles.has(file.path)
            const parsedLines = parseUnifiedDiff(file.diff)

            return (
              <div
                key={file.path}
                ref={(el) => {
                  if (el) {
                    fileCardRefs.current.set(file.path, el)
                    return
                  }
                  fileCardRefs.current.delete(file.path)
                }}
                className={cn(
                  'border-border bg-card overflow-hidden rounded-xl border',
                  activePath === file.path && 'ring-primary/40 ring-1',
                )}
              >
                {/* Sticky File Header */}
                <div className="border-border bg-muted/40 sticky top-0 z-10 flex items-center justify-between gap-2 border-b px-3 py-2">
                  <button
                    type="button"
                    onClick={() => handleToggleFile(file.path)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="text-muted-foreground size-3.5 shrink-0" />
                    ) : (
                      <ChevronDown className="text-muted-foreground size-3.5 shrink-0" />
                    )}
                    <FileCode2 className="text-muted-foreground size-3.5 shrink-0" />
                    <span className="truncate font-mono text-xs font-medium">
                      {file.oldPath
                        ? `${file.oldPath} → ${file.path}`
                        : file.path}
                    </span>
                    {file.isGeneratedOrLockfile && (
                      <span className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 text-[10px]">
                        Gerado / Lockfile
                      </span>
                    )}
                  </button>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-xs tabular-nums">
                      <span className="text-emerald-500">
                        +{file.additions}
                      </span>{' '}
                      <span className="text-destructive">
                        -{file.deletions}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(file.path)
                        toast.success('Caminho copiado!')
                      }}
                      className="text-muted-foreground hover:text-foreground cursor-pointer rounded p-1"
                      title="Copiar caminho do arquivo"
                    >
                      <Copy className="size-3.5" />
                    </button>
                  </div>
                </div>

                {!isCollapsed && parsedLines.length === 0 && (
                  <div className="text-muted-foreground px-4 py-3 text-xs">
                    Diff binário ou sem linhas modificadas para exibição.
                  </div>
                )}

                {!isCollapsed &&
                  parsedLines.length > 0 &&
                  viewMode === 'unified' && (
                    <div className="overflow-x-auto font-mono text-xs leading-5">
                      <table className="w-full border-collapse">
                        <tbody>
                          {parsedLines.map((line, lineIdx) => {
                            if (line.kind === 'hunk') {
                              return (
                                <tr
                                  key={lineIdx}
                                  className="bg-muted/60 text-muted-foreground"
                                >
                                  <td
                                    colSpan={3}
                                    className="px-3 py-1 text-[11px] select-none"
                                  >
                                    {line.content}
                                  </td>
                                </tr>
                              )
                            }

                            return (
                              <tr
                                key={lineIdx}
                                className={cn(
                                  line.kind === 'add' && 'bg-emerald-500/12',
                                  line.kind === 'del' && 'bg-destructive/12',
                                )}
                              >
                                <td className="border-border/50 text-muted-foreground/70 w-10 border-r px-2 text-right text-[11px] tabular-nums select-none">
                                  {line.oldLine !== null ? line.oldLine : ''}
                                </td>
                                <td className="border-border/50 text-muted-foreground/70 w-10 border-r px-2 text-right text-[11px] tabular-nums select-none">
                                  {line.newLine !== null ? line.newLine : ''}
                                </td>
                                <td className="px-3 whitespace-pre">
                                  <span
                                    className={cn(
                                      'mr-2 inline-block w-2.5 select-none',
                                      line.kind === 'add' && 'text-emerald-500',
                                      line.kind === 'del' && 'text-destructive',
                                    )}
                                  >
                                    {line.kind === 'add'
                                      ? '+'
                                      : line.kind === 'del'
                                        ? '-'
                                        : ' '}
                                  </span>
                                  {line.content}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                {!isCollapsed &&
                  parsedLines.length > 0 &&
                  viewMode === 'split' && (
                    <div className="overflow-x-auto font-mono text-xs leading-5">
                      <table className="w-full table-fixed border-collapse">
                        <tbody>
                          {buildSplitRows(parsedLines).map((row, rowIdx) => {
                            if (row.kind === 'hunk') {
                              return (
                                <tr
                                  key={rowIdx}
                                  className="bg-muted/60 text-muted-foreground"
                                >
                                  <td
                                    colSpan={4}
                                    className="px-3 py-1 text-[11px] select-none"
                                  >
                                    {row.hunkText}
                                  </td>
                                </tr>
                              )
                            }

                            return (
                              <tr key={rowIdx}>
                                <td
                                  className={cn(
                                    'border-border/50 text-muted-foreground/70 w-10 border-r px-2 text-right text-[11px] tabular-nums select-none',
                                    row.left?.kind === 'del' &&
                                      'bg-destructive/15',
                                  )}
                                >
                                  {row.left && row.left.oldLine !== null
                                    ? row.left.oldLine
                                    : ''}
                                </td>
                                <td
                                  className={cn(
                                    'border-border/60 w-1/2 overflow-x-auto border-r px-2.5 whitespace-pre',
                                    row.left?.kind === 'del' &&
                                      'bg-destructive/12',
                                  )}
                                >
                                  {row.left ? row.left.content : ''}
                                </td>
                                <td
                                  className={cn(
                                    'border-border/50 text-muted-foreground/70 w-10 border-r px-2 text-right text-[11px] tabular-nums select-none',
                                    row.right?.kind === 'add' &&
                                      'bg-emerald-500/15',
                                  )}
                                >
                                  {row.right && row.right.newLine !== null
                                    ? row.right.newLine
                                    : ''}
                                </td>
                                <td
                                  className={cn(
                                    'w-1/2 overflow-x-auto px-2.5 whitespace-pre',
                                    row.right?.kind === 'add' &&
                                      'bg-emerald-500/12',
                                  )}
                                >
                                  {row.right ? row.right.content : ''}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
