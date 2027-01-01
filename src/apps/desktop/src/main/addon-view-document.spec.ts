import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import {
  ADDON_VIEW_ASSET_POLICY,
  ADDON_VIEW_DOCUMENT_POLICY,
  createAddonAssetHeaders,
  injectAddonViewBootstrap,
  isAddonViewDocument,
  MISSING_ADDON_VIEW_DOCUMENT,
} from './addon-view-document'

const SCRIPT_PATTERN = /<script>([\s\S]*?)<\/script>/

function readBootstrap(html: string): string {
  const match = SCRIPT_PATTERN.exec(html)
  if (match?.[1] === undefined) throw new Error('BOOTSTRAP_NOT_FOUND')
  return match[1]
}

describe('addon view document', () => {
  it('runs the app script before any addon asset', () => {
    const html = injectAddonViewBootstrap(
      '<!doctype html><html><head><link rel="stylesheet" href="./a.css"><script src="./a.js"></script></head><body></body></html>',
    )

    expect(html.indexOf('<script>')).toBe(html.indexOf('<head>') + 6)
    expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('./a.css'))
  })

  it('does not confuse <header> with <head>', () => {
    const html = injectAddonViewBootstrap(
      '<!doctype html><body><header>Title</header></body>',
    )

    expect(html.startsWith('<!doctype html><script>')).toBe(true)
    expect(html).toContain('<header>Title</header>')
  })

  it('accepts a head with attributes and a document without a doctype', () => {
    expect(injectAddonViewBootstrap('<HEAD lang="en"></HEAD>')).toMatch(
      /^<HEAD lang="en"><script>/,
    )
    expect(injectAddonViewBootstrap('<p>Hi</p>')).toMatch(/^<script>/)
  })

  it('allows only the exact injected script in the document policy', () => {
    const scripts = [
      readBootstrap(injectAddonViewBootstrap('<head></head>')),
      readBootstrap(MISSING_ADDON_VIEW_DOCUMENT),
    ]

    for (const script of scripts) {
      const hash = createHash('sha256').update(script, 'utf8').digest('base64')
      expect(ADDON_VIEW_DOCUMENT_POLICY).toContain(`'sha256-${hash}'`)
    }
    expect(ADDON_VIEW_DOCUMENT_POLICY).not.toMatch(
      /script-src[^;]*'unsafe-inline'/,
    )
    expect(ADDON_VIEW_ASSET_POLICY).not.toContain('sha256-')
  })

  it('treats only HTML files as documents', () => {
    expect(isAddonViewDocument('dist/ui/index.html')).toBe(true)
    expect(isAddonViewDocument('dist/ui/view.js')).toBe(false)
    expect(isAddonViewDocument('dist/ui/html')).toBe(false)
  })

  it('never caches addon assets, so an updated addon shows its new screen', () => {
    const headers = createAddonAssetHeaders(
      new Headers({ 'Content-Type': 'text/javascript' }),
    )

    expect(headers.get('Cache-Control')).toBe('no-store')
    expect(headers.get('Content-Type')).toBe('text/javascript')
    expect(headers.get('Content-Security-Policy')).toBe(ADDON_VIEW_ASSET_POLICY)
  })
})
