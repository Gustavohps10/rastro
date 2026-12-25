'use client'

import { Check, Copy } from 'lucide-react'
import { useMemo, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface MarkdownSection {
  readonly id: string
  readonly title: string
  readonly body: string
  readonly rawMarkdown: string
}

export interface SplitMarkdownResult {
  readonly intro: string
  readonly sections: readonly MarkdownSection[]
}

function trimEdgeBlankLines(lines: readonly string[]): string {
  let start = 0
  while (start < lines.length && lines[start].trim() === '') {
    start += 1
  }

  let end = lines.length
  while (end > start && lines[end - 1].trim() === '') {
    end -= 1
  }

  return lines.slice(start, end).join('\n')
}

function resolveNextFence(
  activeFence: string | null,
  trimmedLine: string,
): string | null {
  const fenceMatch = /^(```+|~~~+)/.exec(trimmedLine)
  if (fenceMatch === null) return activeFence

  const fenceMarker = fenceMatch[1].charAt(0)
  if (activeFence === null) return fenceMarker
  if (activeFence === fenceMarker) return null

  return activeFence
}

export function splitMarkdownSections(markdown: string): SplitMarkdownResult {
  const normalized = markdown.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')
  const introLines: string[] = []
  const rawSections: Array<{
    readonly title: string
    readonly lines: string[]
  }> = []
  let activeFence: string | null = null
  let currentSection: {
    readonly title: string
    readonly lines: string[]
  } | null = null

  for (const line of lines) {
    activeFence = resolveNextFence(activeFence, line.trimStart())

    if (activeFence === null) {
      const headingMatch = /^##\s+(.+?)\s*#*$/.exec(line)

      if (headingMatch !== null) {
        currentSection = {
          title: headingMatch[1].trim(),
          lines: [],
        }
        rawSections.push(currentSection)
        continue
      }
    }

    if (currentSection !== null) {
      currentSection.lines.push(line)
      continue
    }

    introLines.push(line)
  }

  const sections: MarkdownSection[] = rawSections.map((section, index) => {
    const body = trimEdgeBlankLines(section.lines)
    const rawMarkdown = body
      ? `## ${section.title}\n\n${body}`
      : `## ${section.title}`

    return {
      id: `section-${index}`,
      title: section.title,
      body,
      rawMarkdown,
    }
  })

  return {
    intro: trimEdgeBlankLines(introLines),
    sections,
  }
}

export function AgentMarkdown({
  markdown,
  embedded = false,
}: {
  readonly markdown: string
  readonly embedded?: boolean
}) {
  return (
    <div
      className={cn(
        'text-foreground min-w-0 text-[13px] leading-[21px] break-words',
        !embedded && 'bg-muted/30 rounded-lg border px-5 py-4',
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h3 className="mt-5 mb-2 text-[15px] font-semibold first:mt-0">
              {children}
            </h3>
          ),
          h2: ({ children }) => (
            <h4 className="border-border mt-5 mb-2 border-b pb-1 text-[13px] font-semibold first:mt-0">
              {children}
            </h4>
          ),
          h3: ({ children }) => (
            <h5 className="text-muted-foreground mt-4 mb-1 text-xs font-semibold tracking-wide uppercase first:mt-0">
              {children}
            </h5>
          ),
          p: ({ children }) => <p className="my-2 first:mt-0">{children}</p>,
          strong: ({ children }) => (
            <strong className="font-semibold">{children}</strong>
          ),
          ul: ({ children }) => (
            <ul className="marker:text-muted-foreground my-2 list-disc space-y-1 pl-5">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="marker:text-muted-foreground my-2 list-decimal space-y-1 pl-5">
              {children}
            </ol>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-border text-muted-foreground my-2 border-l-2 pl-3">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="border-border my-4" />,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer noopener"
              className="text-primary underline underline-offset-2"
            >
              {children}
            </a>
          ),
          pre: ({ children }) => (
            <pre className="bg-muted/60 my-2 overflow-x-auto rounded-md p-3 font-mono text-xs leading-5">
              {children}
            </pre>
          ),
          code: ({ className, children }) => (
            <code
              className={
                className === undefined
                  ? 'bg-muted rounded px-1 py-0.5 font-mono text-xs'
                  : 'font-mono'
              }
            >
              {children}
            </code>
          ),
          table: ({ children }) => (
            <div className="my-2 overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                {children}
              </table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-border text-muted-foreground border-b px-2 py-1.5 text-left font-semibold">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-border border-b px-2 py-1.5">{children}</td>
          ),
        }}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  )
}

function MarkdownSectionCard({
  section,
  copied,
  onCopy,
}: {
  readonly section: MarkdownSection
  readonly copied: boolean
  readonly onCopy: (section: MarkdownSection) => void
}) {
  return (
    <section className="bg-muted/20 min-w-0 overflow-hidden rounded-lg border">
      <div className="bg-muted/40 flex items-center justify-between gap-2 border-b px-4 py-2">
        <h4 className="text-foreground min-w-0 truncate text-xs font-semibold">
          {section.title}
        </h4>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Copiar seção ${section.title}`}
          className="text-muted-foreground hover:text-foreground h-6 shrink-0 gap-1 px-2 text-[11px]"
          onClick={() => onCopy(section)}
        >
          {copied ? (
            <Check className="size-3 text-emerald-500" />
          ) : (
            <Copy className="size-3" />
          )}
          <span>{copied ? 'Copiado' : 'Copiar'}</span>
        </Button>
      </div>

      {section.body.length > 0 && (
        <div className="px-4 py-3">
          <AgentMarkdown markdown={section.body} embedded />
        </div>
      )}
    </section>
  )
}

export function AgentResponseMarkdownContent({
  markdown,
}: {
  readonly markdown: string
}) {
  const [copiedSectionId, setCopiedSectionId] = useState<string | null>(null)
  const parsed = useMemo(() => splitMarkdownSections(markdown), [markdown])

  const handleCopySection = async (section: MarkdownSection) => {
    try {
      await navigator.clipboard.writeText(section.rawMarkdown)
      setCopiedSectionId(section.id)
      toast.success(`Seção "${section.title}" copiada.`)
    } catch {
      toast.error('Não foi possível copiar a seção.')
    }
  }

  if (parsed.sections.length === 0) {
    return <AgentMarkdown markdown={markdown} />
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {parsed.intro.length > 0 && <AgentMarkdown markdown={parsed.intro} />}
      {parsed.sections.map((section) => (
        <MarkdownSectionCard
          key={section.id}
          section={section}
          copied={copiedSectionId === section.id}
          onCopy={(target) => {
            void handleCopySection(target)
          }}
        />
      ))}
    </div>
  )
}
