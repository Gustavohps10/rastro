'use client'

import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

export function AgentMarkdown({ markdown }: { readonly markdown: string }) {
  return (
    <div className="bg-muted/30 text-foreground min-w-0 rounded-lg border px-5 py-4 text-[13px] leading-[21px] break-words">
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
