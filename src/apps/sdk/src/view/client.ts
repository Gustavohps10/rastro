import type { AddonViewJsonObject } from '../contracts/contributions/views'
import type {
  AddonViewContextSnapshot,
  AddonViewCoreAction,
  AddonViewRpcResult,
  AddonViewThemeSnapshot,
  HostToViewMessage,
  ViewToHostMessage,
} from './protocol'

export interface AddonViewClient {
  ready(): Promise<AddonViewContextSnapshot>
  getContext(): AddonViewContextSnapshot | undefined
  getTheme(): AddonViewThemeSnapshot | undefined
  onContextChange(
    listener: (context: AddonViewContextSnapshot) => void,
  ): () => void
  onThemeChange(listener: (theme: AddonViewThemeSnapshot) => void): () => void
  rpc(method: string, params?: AddonViewJsonObject): Promise<AddonViewRpcResult>
  openExternal(url: string): void
  toast(
    toastType: 'info' | 'success' | 'warning' | 'error',
    message: string,
    title?: string,
  ): void
  startTimer(comments: string, taskId?: string): void
  dispose(): void
}

function applyThemeToDocument(theme: AddonViewThemeSnapshot): void {
  const root = document.documentElement

  if (theme.colorScheme === 'dark') {
    root.classList.add('dark')
    root.classList.remove('light')
  }

  if (theme.colorScheme === 'light') {
    root.classList.add('light')
    root.classList.remove('dark')
  }

  root.style.colorScheme = theme.colorScheme

  for (const [key, value] of Object.entries(theme.variables)) {
    root.style.setProperty(key, value)
  }
}

function isHostToViewMessage(
  candidate: HostToViewMessage | null | undefined,
): candidate is HostToViewMessage {
  if (!candidate) return false
  if (typeof candidate !== 'object') return false

  return (
    candidate.channel === 'rastro:view:init' ||
    candidate.channel === 'rastro:view:theme' ||
    candidate.channel === 'rastro:view:context' ||
    candidate.channel === 'rastro:view:rpc-response'
  )
}

export function createAddonViewClient(): AddonViewClient {
  let sessionNonce = ''
  let currentContext: AddonViewContextSnapshot | undefined
  let currentTheme: AddonViewThemeSnapshot | undefined
  let requestCounter = 0

  const contextListeners = new Set<
    (context: AddonViewContextSnapshot) => void
  >()
  const themeListeners = new Set<(theme: AddonViewThemeSnapshot) => void>()
  const pendingRpc = new Map<string, (result: AddonViewRpcResult) => void>()
  const readyResolvers: Array<(context: AddonViewContextSnapshot) => void> = []

  const postToHost = (message: ViewToHostMessage): void => {
    window.parent.postMessage(message, '*')
  }

  const handleMessage = (event: MessageEvent<HostToViewMessage>): void => {
    if (event.source !== window.parent) return
    const message = event.data
    if (!isHostToViewMessage(message)) return

    if (message.channel === 'rastro:view:init') {
      sessionNonce = message.nonce
      currentContext = message.context
      currentTheme = message.theme
      applyThemeToDocument(message.theme)

      for (const resolve of readyResolvers.splice(0, readyResolvers.length)) {
        resolve(message.context)
      }

      for (const listener of contextListeners) {
        listener(message.context)
      }

      for (const listener of themeListeners) {
        listener(message.theme)
      }

      return
    }

    if (!sessionNonce || message.nonce !== sessionNonce) return

    if (message.channel === 'rastro:view:theme') {
      currentTheme = message.theme
      applyThemeToDocument(message.theme)

      for (const listener of themeListeners) {
        listener(message.theme)
      }

      return
    }

    if (message.channel === 'rastro:view:context') {
      currentContext = message.context

      for (const listener of contextListeners) {
        listener(message.context)
      }

      return
    }

    if (message.channel === 'rastro:view:rpc-response') {
      const resolver = pendingRpc.get(message.requestId)
      if (!resolver) return
      pendingRpc.delete(message.requestId)
      resolver(message.result)
    }
  }

  window.addEventListener('message', handleMessage)
  postToHost({ channel: 'rastro:view:ready' })

  const sendCoreAction = (payload: AddonViewCoreAction): void => {
    if (!sessionNonce) return
    postToHost({
      channel: 'rastro:view:core-action',
      nonce: sessionNonce,
      payload,
    })
  }

  return {
    ready(): Promise<AddonViewContextSnapshot> {
      if (currentContext) return Promise.resolve(currentContext)

      return new Promise((resolve) => {
        readyResolvers.push(resolve)
        postToHost({ channel: 'rastro:view:ready' })
      })
    },

    getContext(): AddonViewContextSnapshot | undefined {
      return currentContext
    },

    getTheme(): AddonViewThemeSnapshot | undefined {
      return currentTheme
    },

    onContextChange(listener) {
      contextListeners.add(listener)

      if (currentContext) {
        listener(currentContext)
      }

      return () => {
        contextListeners.delete(listener)
      }
    },

    onThemeChange(listener) {
      themeListeners.add(listener)

      if (currentTheme) {
        listener(currentTheme)
      }

      return () => {
        themeListeners.delete(listener)
      }
    },

    rpc(
      method: string,
      params: AddonViewJsonObject = {},
    ): Promise<AddonViewRpcResult> {
      if (!sessionNonce) {
        return Promise.resolve({
          ok: false,
          error: {
            statusCode: 503,
            messageKey: 'ADDON_VIEW_NOT_INITIALIZED',
            message: 'Addon view bridge is not initialized yet.',
          },
        })
      }

      requestCounter += 1
      const requestId = `rpc-${requestCounter}-${Date.now()}`

      return new Promise((resolve) => {
        pendingRpc.set(requestId, resolve)
        postToHost({
          channel: 'rastro:view:rpc-request',
          nonce: sessionNonce,
          requestId,
          method,
          params,
        })
      })
    },

    openExternal(url: string): void {
      sendCoreAction({ action: 'openExternal', url })
    },

    toast(toastType, message, title): void {
      sendCoreAction({ action: 'toast', toastType, message, title })
    },

    startTimer(comments: string, taskId?: string): void {
      sendCoreAction({ action: 'startTimer', comments, taskId })
    },

    dispose(): void {
      window.removeEventListener('message', handleMessage)
      contextListeners.clear()
      themeListeners.clear()
      pendingRpc.clear()
    },
  }
}
