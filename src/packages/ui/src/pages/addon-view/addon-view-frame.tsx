import type { AddonViewDescriptor } from '@rastrokit/application'
import type {
  AddonViewContextSnapshot,
  AddonViewThemeSnapshot,
  HostToViewMessage,
  ViewToHostMessage,
} from '@rastrokit/sdk/view'
import { RASTRO_VIEW_THEME_VARIABLES } from '@rastrokit/sdk/view'
import { CircleAlert } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { useHostBridge } from '@/hooks'
import { cn } from '@/lib/utils'

import { AddonViewLoading } from './addon-view-loading'

const INTERNAL_VIEW_PROTOCOL = 'rastro-addon:'

/** Avisos do script que o próprio app inclui no HTML da tela. */
type AddonViewLifecycleMessage =
  | { readonly channel: 'rastro:view:rendered' }
  | { readonly channel: 'rastro:view:failed' }

type AddonViewMessage = ViewToHostMessage | AddonViewLifecycleMessage

type AddonViewPhase = 'loading' | 'ready' | 'failed'

function captureThemeSnapshot(): AddonViewThemeSnapshot {
  const root = document.documentElement
  const computed = window.getComputedStyle(root)
  const variables: Record<string, string> = {}

  for (const variableName of RASTRO_VIEW_THEME_VARIABLES) {
    const value = computed.getPropertyValue(variableName).trim()
    if (value.length > 0) {
      variables[variableName] = value
    }
  }

  let colorScheme: 'dark' | 'light' = 'light'
  if (root.classList.contains('dark')) {
    colorScheme = 'dark'
  }

  return { colorScheme, variables }
}

function isAddonViewMessage(
  candidate: AddonViewMessage | null | undefined,
): candidate is AddonViewMessage {
  if (!candidate) return false
  if (typeof candidate !== 'object') return false

  return (
    candidate.channel === 'rastro:view:ready' ||
    candidate.channel === 'rastro:view:rendered' ||
    candidate.channel === 'rastro:view:failed' ||
    candidate.channel === 'rastro:view:rpc-request' ||
    candidate.channel === 'rastro:view:core-action'
  )
}

function isSafeExternalUrl(rawUrl: string): boolean {
  if (!URL.canParse(rawUrl)) return false
  const parsed = new URL(rawUrl)
  return parsed.protocol === 'https:' || parsed.protocol === 'http:'
}

/**
 * Telas abertas de um servidor de desenvolvimento não recebem o script do app.
 * Ficam visíveis desde o início, para o erro do servidor também aparecer.
 */
function getInitialPhase(entryUrl: string): AddonViewPhase {
  if (!URL.canParse(entryUrl)) return 'failed'
  if (new URL(entryUrl).protocol === INTERNAL_VIEW_PROTOCOL) return 'loading'
  return 'ready'
}

interface AddonViewFrameProps {
  readonly descriptor: AddonViewDescriptor
  readonly workspaceId: string
  readonly onRetry: () => void
}

/** Uma instância por abertura: workspace, revisão do addon ou nova tentativa. */
export function AddonViewFrame({
  descriptor,
  workspaceId,
  onRetry,
}: AddonViewFrameProps) {
  const bridge = useHostBridge()
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const [phase, setPhase] = useState<AddonViewPhase>(() =>
    getInitialPhase(descriptor.entryUrl),
  )
  const [sessionNonce] = useState(() => crypto.randomUUID())
  const [contextSnapshot] = useState<AddonViewContextSnapshot>(() => ({
    workspaceId,
    addonId: descriptor.addonId,
    viewId: descriptor.viewId,
    locale: navigator.language,
  }))

  const postToIframe = useCallback((message: HostToViewMessage): void => {
    const targetWindow = iframeRef.current?.contentWindow
    if (!targetWindow) return
    targetWindow.postMessage(message, '*')
  }, [])

  useEffect(() => {
    let frameId: number | null = null

    const scheduleThemeSync = (): void => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId)
      }

      frameId = window.requestAnimationFrame(() => {
        frameId = null
        postToIframe({
          channel: 'rastro:view:theme',
          nonce: sessionNonce,
          theme: captureThemeSnapshot(),
        })
      })
    }

    const rootObserver = new MutationObserver(scheduleThemeSync)
    rootObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    })

    const headObserver = new MutationObserver(scheduleThemeSync)
    headObserver.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    })

    return () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId)
      }
      rootObserver.disconnect()
      headObserver.disconnect()
    }
  }, [descriptor, postToIframe, sessionNonce])

  useEffect(() => {
    const handleMessage = (event: MessageEvent<AddonViewMessage>): void => {
      const targetWindow = iframeRef.current?.contentWindow
      if (!targetWindow || event.source !== targetWindow) return

      const message = event.data
      if (!isAddonViewMessage(message)) return

      if (message.channel === 'rastro:view:ready') {
        postToIframe({
          channel: 'rastro:view:init',
          nonce: sessionNonce,
          context: contextSnapshot,
          theme: captureThemeSnapshot(),
        })
        return
      }

      if (message.channel === 'rastro:view:rendered') {
        setPhase('ready')
        return
      }

      if (message.channel === 'rastro:view:failed') {
        setPhase('failed')
        return
      }

      if (message.nonce !== sessionNonce) return

      if (message.channel === 'rastro:view:core-action') {
        const payload = message.payload

        if (payload.action === 'openExternal') {
          if (isSafeExternalUrl(payload.url)) {
            window.open(payload.url, '_blank', 'noopener,noreferrer')
          }
          return
        }

        if (payload.action === 'toast') {
          void bridge.addons.showToast({
            body: {
              type: payload.toastType,
              message: payload.message,
              title: payload.title,
            },
          })
          return
        }

        if (payload.action === 'startTimer' && contextSnapshot.workspaceId) {
          let taskId = ''
          if (payload.taskId !== undefined) {
            taskId = payload.taskId
          }

          void bridge.localRuntime.request({
            action: 'timerStart',
            workspaceId: contextSnapshot.workspaceId,
            commandId: crypto.randomUUID(),
            entryId: crypto.randomUUID(),
            payload: {
              taskId,
              timeSpentSeconds: 0,
              mode: 'countup',
              comments: payload.comments,
            },
          })
          return
        }

        return
      }

      if (message.channel === 'rastro:view:rpc-request') {
        void (async () => {
          const response = await bridge.addons.invokeViewRpc({
            body: {
              addonId: descriptor.addonId,
              viewId: descriptor.viewId,
              method: message.method,
              workspaceId: contextSnapshot.workspaceId,
              params: message.params,
            },
          })

          if (!response.isSuccess) {
            let errorKey = 'ADDON_VIEW_RPC_FAILED'
            if (response.error !== undefined) {
              errorKey = response.error
            }

            postToIframe({
              channel: 'rastro:view:rpc-response',
              nonce: sessionNonce,
              requestId: message.requestId,
              result: {
                ok: false,
                error: {
                  statusCode: response.statusCode,
                  messageKey: errorKey,
                },
              },
            })
            return
          }

          let responseData = response.data
          if (responseData === undefined) {
            responseData = null
          }

          postToIframe({
            channel: 'rastro:view:rpc-response',
            nonce: sessionNonce,
            requestId: message.requestId,
            result: {
              ok: true,
              data: responseData,
            },
          })
        })()
      }
    }

    window.addEventListener('message', handleMessage)

    return () => {
      window.removeEventListener('message', handleMessage)
    }
  }, [bridge, contextSnapshot, descriptor, postToIframe, sessionNonce])

  return (
    <div className="bg-background relative h-full w-full overflow-hidden">
      <iframe
        ref={iframeRef}
        title={descriptor.title}
        src={descriptor.entryUrl}
        allow="clipboard-write"
        sandbox="allow-scripts allow-same-origin"
        inert={phase !== 'ready'}
        className={cn(
          'h-full w-full border-0',
          phase !== 'ready' && 'opacity-0',
        )}
        data-testid={`addon-view-iframe-${descriptor.addonId}-${descriptor.viewId}`}
      />

      {phase === 'loading' && (
        <AddonViewLoading className="absolute inset-0" onRetry={onRetry} />
      )}

      {phase === 'failed' && (
        <div
          role="alert"
          data-testid="addon-view-failed"
          className="text-muted-foreground absolute inset-0 flex flex-col items-center justify-center gap-2 p-8 text-center"
        >
          <CircleAlert aria-hidden="true" className="size-8 opacity-60" />
          <p className="text-foreground text-sm font-medium">
            Não foi possível abrir {descriptor.title}
          </p>
          <p className="text-xs">
            O addon encontrou um erro ao carregar esta tela.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-2 text-xs"
            onClick={onRetry}
          >
            Tentar de novo
          </Button>
        </div>
      )}
    </div>
  )
}
