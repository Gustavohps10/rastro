import { createHash } from 'node:crypto'

/**
 * Roda antes de qualquer código do addon. Aplica o tema enviado pelo app e
 * avisa quando a tela tem conteúdo, para o app só mostrá-la pronta. Fica no
 * app, e não no SDK, para valer também para addons já publicados.
 */
const BOOTSTRAP_SCRIPT = `(() => {
  const root = document.documentElement
  const ignoredTags = new Set(['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE', 'NOSCRIPT'])
  const visualTags = new Set(['IMG', 'SVG', 'CANVAS', 'VIDEO', 'IFRAME', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'HR'])
  let nonce = null
  let isSettled = false

  const post = (channel) => window.parent.postMessage({ channel }, '*')

  const applyTheme = (theme) => {
    root.classList.toggle('dark', theme.colorScheme === 'dark')
    root.classList.toggle('light', theme.colorScheme === 'light')
    root.style.colorScheme = theme.colorScheme
    for (const [name, value] of Object.entries(theme.variables)) {
      root.style.setProperty(name, value)
    }
  }

  const isVisible = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return node.data.trim() !== ''
    if (node.nodeType !== Node.ELEMENT_NODE) return false
    const tag = node.tagName.toUpperCase()
    if (ignoredTags.has(tag)) return false
    if (visualTags.has(tag) || node.shadowRoot !== null) return true
    if (node.textContent.trim() !== '') return true
    return node.childElementCount > 0
  }

  const settle = () => {
    if (isSettled || nonce === null || document.body === null) return
    if (!Array.from(document.body.childNodes).some(isVisible)) return
    isSettled = true
    observer.disconnect()
    window.removeEventListener('error', reportFailure, true)
    window.removeEventListener('load', settle)
    post('rastro:view:rendered')
  }

  const reportFailure = (event) => {
    const target = event.target
    if (target instanceof HTMLElement && !['SCRIPT', 'LINK'].includes(target.tagName)) return
    post('rastro:view:failed')
  }

  const observer = new MutationObserver(settle)
  observer.observe(root, { childList: true, subtree: true, characterData: true })
  window.addEventListener('error', reportFailure, true)
  window.addEventListener('load', settle)

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || !event.data) return
    const message = event.data
    if (message.channel === 'rastro:view:init') {
      nonce = message.nonce
      applyTheme(message.theme)
      settle()
      return
    }
    if (message.channel !== 'rastro:view:theme' || message.nonce !== nonce) return
    applyTheme(message.theme)
  })

  if (root.dataset.rastroViewMissing === 'true') {
    post('rastro:view:failed')
    return
  }
  post('rastro:view:ready')
})()`

const bootstrapHash = createHash('sha256')
  .update(BOOTSTRAP_SCRIPT, 'utf8')
  .digest('base64')

const BOOTSTRAP_TAG = `<script>${BOOTSTRAP_SCRIPT}</script>`

export const ADDON_VIEW_ASSET_POLICY =
  "default-src 'self' rastro-addon:; style-src 'self' 'unsafe-inline' rastro-addon:; script-src 'self' rastro-addon:; img-src 'self' data: https: rastro-addon:; font-src 'self' data: rastro-addon:; connect-src 'none'"

/** Libera só o script do app, pelo hash. Outros scripts inline seguem bloqueados. */
export const ADDON_VIEW_DOCUMENT_POLICY = ADDON_VIEW_ASSET_POLICY.replace(
  "script-src 'self'",
  `script-src 'self' 'sha256-${bootstrapHash}'`,
)

export const MISSING_ADDON_VIEW_DOCUMENT = `<!doctype html><html data-rastro-view-missing="true"><head>${BOOTSTRAP_TAG}</head><body></body></html>`

const HEAD_PATTERN = /<head(?:\s[^>]*)?>/i
const DOCTYPE_PATTERN = /^\s*<!doctype[^>]*>/i

function insertAfter(html: string, match: RegExpExecArray): string {
  const position = match.index + match[0].length
  return `${html.slice(0, position)}${BOOTSTRAP_TAG}${html.slice(position)}`
}

export function injectAddonViewBootstrap(html: string): string {
  const head = HEAD_PATTERN.exec(html)
  if (head !== null) return insertAfter(html, head)

  const doctype = DOCTYPE_PATTERN.exec(html)
  if (doctype !== null) return insertAfter(html, doctype)

  return `${BOOTSTRAP_TAG}${html}`
}

export function isAddonViewDocument(relativePath: string): boolean {
  return /\.html?$/i.test(relativePath)
}

/**
 * Os nomes dos arquivos não mudam entre versões do addon. Com cache, a tela
 * antiga continuaria aparecendo depois de uma atualização.
 */
export function createAddonAssetHeaders(source: Headers): Headers {
  const headers = new Headers(source)
  headers.set('Cache-Control', 'no-store')
  headers.set('Content-Security-Policy', ADDON_VIEW_ASSET_POLICY)
  headers.set('X-Content-Type-Options', 'nosniff')
  return headers
}
