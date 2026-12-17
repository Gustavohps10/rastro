import type { AddonViewDescriptor } from '@rastrokit/application'
import type {
  AddonViewContextSnapshot,
  AddonViewThemeSnapshot,
  HostToViewMessage,
  ViewToHostMessage,
} from '@rastrokit/sdk/view'
import { RASTRO_VIEW_THEME_VARIABLES } from '@rastrokit/sdk/view'
import { Loader2, Puzzle } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'

import { useHostBridge } from '@/hooks'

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

function isViewToHostMessage(
  candidate: ViewToHostMessage | null | undefined,
): candidate is ViewToHostMessage {
  if (!candidate) return false
  if (typeof candidate !== 'object') return false

  return (
    candidate.channel === 'rastro:view:ready' ||
    candidate.channel === 'rastro:view:rpc-request' ||
    candidate.channel === 'rastro:view:core-action'
  )
}

function isSafeExternalUrl(rawUrl: string): boolean {
  if (!URL.canParse(rawUrl)) return false
  const parsed = new URL(rawUrl)
  return parsed.protocol === 'https:' || parsed.protocol === 'http:'
}

export function AddonView() {
  const { workspaceId, addonId, viewId } = useParams<{
    workspaceId: string
    addonId: string
    viewId: string
  }>()
  const bridge = useHostBridge()
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const [descriptor, setDescriptor] = useState<AddonViewDescriptor | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [reloadVersion, setReloadVersion] = useState(0)

  const sessionNonce = useMemo(
    () => crypto.randomUUID(),
    [addonId, viewId, workspaceId],
  )

  const contextSnapshot = useMemo<AddonViewContextSnapshot>(() => {
    let resolvedWorkspaceId = ''
    if (workspaceId !== undefined) {
      resolvedWorkspaceId = workspaceId
    }

    let resolvedAddonId = ''
    if (addonId !== undefined) {
      resolvedAddonId = addonId
    }

    let resolvedViewId = ''
    if (viewId !== undefined) {
      resolvedViewId = viewId
    }

    return {
      workspaceId: resolvedWorkspaceId,
      addonId: resolvedAddonId,
      viewId: resolvedViewId,
      locale: navigator.language,
    }
  }, [addonId, viewId, workspaceId])

  const postToIframe = useCallback((message: HostToViewMessage): void => {
    const targetWindow = iframeRef.current?.contentWindow
    if (!targetWindow) return
    targetWindow.postMessage(message, '*')
  }, [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setNotFound(false)

    async function loadDescriptor() {
      const response = await bridge.addons.listViews()
      if (!active) return

      if (!response.isSuccess || !Array.isArray(response.data)) {
        setDescriptor(null)
        setNotFound(true)
        setLoading(false)
        return
      }

      const found = response.data.find(
        (item) => item.addonId === addonId && item.viewId === viewId,
      )

      if (!found) {
        setDescriptor(null)
        setNotFound(true)
        setLoading(false)
        return
      }

      setDescriptor(found)
      setNotFound(false)
      setLoading(false)
    }

    void loadDescriptor()

    const unsubscribeInstalled = bridge.events?.on(
      'addons:installed-changed',
      () => {
        setReloadVersion((current) => current + 1)
        void loadDescriptor()
      },
    )

    const unsubscribeFailures = bridge.events?.on(
      'addons:load-failures-changed',
      () => {
        void loadDescriptor()
      },
    )

    return () => {
      active = false
      unsubscribeInstalled?.()
      unsubscribeFailures?.()
    }
  }, [addonId, bridge, viewId])

  useEffect(() => {
    if (!descriptor) return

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
    if (!descriptor) return

    const handleMessage = (event: MessageEvent<ViewToHostMessage>): void => {
      const targetWindow = iframeRef.current?.contentWindow
      if (!targetWindow || event.source !== targetWindow) return

      const message = event.data
      if (!isViewToHostMessage(message)) return

      if (message.channel === 'rastro:view:ready') {
        postToIframe({
          channel: 'rastro:view:init',
          nonce: sessionNonce,
          context: contextSnapshot,
          theme: captureThemeSnapshot(),
        })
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

  if (loading) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <Loader2 className="text-muted-foreground size-5 animate-spin" />
      </div>
    )
  }

  if (notFound || !descriptor) {
    return (
      <div className="text-muted-foreground flex h-full w-full flex-col items-center justify-center gap-2 p-8 text-center">
        <Puzzle className="size-8 opacity-60" />
        <p className="text-foreground text-sm font-medium">
          Página de addon não encontrada
        </p>
        <p className="text-xs">
          Verifique se o addon está instalado e ativo neste workspace.
        </p>
      </div>
    )
  }

  return (
    <div className="flex h-[calc(100vh-6rem)] w-full flex-col overflow-hidden">
      <iframe
        key={`${descriptor.addonId}:${descriptor.viewId}:${reloadVersion}`}
        ref={iframeRef}
        title={descriptor.title}
        src={descriptor.entryUrl}
        allow="clipboard-write"
        sandbox="allow-scripts allow-same-origin"
        className="h-full w-full flex-1 border-0 bg-transparent"
        data-testid={`addon-view-iframe-${descriptor.addonId}-${descriptor.viewId}`}
      />
    </div>
  )
}
