import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { ElectronApplication, Frame, Page } from '@playwright/test'

import {
  assertBeforeFixtureCleanup,
  checkedTestProfile,
  type DockPosition,
  openDockWorkspace,
  setDockPosition,
} from './addons-trail-dock.qa-helpers'
import { writeTestAddonReceipt } from './fixtures/addon-receipts'
import { expect, test } from './fixtures/electron-fixture'

declare global {
  interface Window {
    renderAddon: () => void
    receivedWorkspaceId?: string
  }
}

const VIEW_ID = 'tela'
const VIEW_TITLE = 'Tela de teste'

/** Mesmo CSS que os addons publicados com o SDK 0.23 levam no pacote. */
const LEGACY_THEME_CSS = `
:root { color-scheme: dark; background-color: var(--background, #09090b); color: var(--foreground, #fafafa); }
html, body, #root { margin: 0; width: 100%; height: 100%; background-color: var(--background, #09090b); }
`

/** Só desenha quando o teste manda, para o estado anterior ser observável. */
const HELD_VIEW_SCRIPT = `
window.addEventListener('message', (event) => {
  if (event.data?.channel !== 'rastro:view:init') return
  window.receivedWorkspaceId = event.data.context.workspaceId
})
window.parent.postMessage({ channel: 'rastro:view:ready' }, '*')
window.renderAddon = () => {
  const text = document.createElement('p')
  text.textContent = 'Conteúdo do addon: ação'
  document.getElementById('root').append(text)
}
`

const BROKEN_VIEW_SCRIPT = `throw new Error('QA_VIEW_BROKEN')`

async function installViewAddon(
  app: ElectronApplication,
  page: Page,
  workerIndex: number,
  viewScript: string,
): Promise<string> {
  const userData = await checkedTestProfile(app, workerIndex)
  const id = `qa-view-${randomUUID()}`
  const folder = join(userData, 'addons', id, '1.0.0')
  await mkdir(join(folder, 'dist', 'ui'), { recursive: true })
  await writeFile(
    join(folder, 'package.json'),
    JSON.stringify({ name: id, version: '1.0.0', type: 'module' }),
  )
  await writeFile(
    join(folder, 'manifest.yaml'),
    `id: ${id}\nname: ${id}\nversion: 1.0.0\nrequiredApiVersion: '-1'\ntier: free\ncapabilities: []\nauthor: QA\nshortDescription: View fixture\ndescription: View fixture\n`,
  )
  await writeFile(
    join(folder, 'dist', 'index.js'),
    `export default class QaViewAddon {
  async activate(context) {
    context.contributions.views.register({
      id: '${VIEW_ID}', title: '${VIEW_TITLE}', entry: 'dist/ui/index.html', scope: 'workspace',
      sidebar: { label: '${VIEW_TITLE}', icon: 'CalendarCheck' },
    })
  }
  async deactivate() {}
}`,
  )
  await writeFile(
    join(folder, 'dist', 'ui', 'index.html'),
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8" /><title>QA</title><link rel="stylesheet" href="./view.css" /></head><body><div id="root"></div><script type="module" src="./view.js"></script></body></html>`,
  )
  await writeFile(join(folder, 'dist', 'ui', 'view.css'), LEGACY_THEME_CSS)
  await writeFile(join(folder, 'dist', 'ui', 'view.js'), viewScript)
  writeTestAddonReceipt(folder)

  const reloaded = await page.evaluate(
    (addonId) => window.api.addons.reload({ body: { addonId } }),
    id,
  )
  expect(reloaded.data?.reloaded).toBe(true)
  return id
}

function getViewPath(workspaceId: string, addonId: string): string {
  return `#/workspaces/${workspaceId}/addons/${addonId}/${VIEW_ID}`
}

async function openView(page: Page, workspaceId: string, addonId: string) {
  await page.evaluate(
    (hash) => {
      window.location.hash = hash
    },
    getViewPath(workspaceId, addonId),
  )
  return page.getByTestId(`addon-view-iframe-${addonId}-${VIEW_ID}`)
}

async function getViewFrame(page: Page, addonId: string): Promise<Frame> {
  const findFrame = () =>
    page
      .frames()
      .find((frame) => frame.url().startsWith(`rastro-addon://${addonId}/`))
  await expect
    .poll(
      async () =>
        findFrame()?.evaluate(() => typeof window.renderAddon === 'function'),
      { timeout: 15000 },
    )
    .toBe(true)
  const frame = findFrame()
  if (frame === undefined) throw new Error('ADDON_VIEW_FRAME_NOT_FOUND')
  return frame
}

test.describe('Tela de addon', () => {
  test.beforeAll(async ({}, workerInfo) => {
    await assertBeforeFixtureCleanup(workerInfo.workerIndex)
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`${colorScheme}: só aparece depois de receber o tema e ter conteúdo`, async ({
      electronApp,
      page,
    }, testInfo) => {
      const workspaceId = await openDockWorkspace(page)
      await page.evaluate((scheme) => {
        document.documentElement.classList.remove('light', 'dark')
        document.documentElement.classList.add(scheme)
      }, colorScheme)
      const addonId = await installViewAddon(
        electronApp,
        page,
        testInfo.workerIndex,
        HELD_VIEW_SCRIPT,
      )
      const iframe = await openView(page, workspaceId, addonId)
      const frame = await getViewFrame(page, addonId)

      await expect(iframe).toHaveCSS('opacity', '0')
      await expect(page.getByTestId('addon-view-loading')).toBeVisible()

      await frame.evaluate(() => window.renderAddon())

      await expect(iframe).toHaveCSS('opacity', '1')
      await expect(page.getByTestId('addon-view-loading')).toHaveCount(0)
      await expect(
        frame.getByText('Conteúdo do addon: ação', { exact: true }),
      ).toBeVisible()

      const readBackground = () =>
        window.getComputedStyle(document.body).backgroundColor
      expect(await frame.evaluate(readBackground)).toBe(
        await page.evaluate(readBackground),
      )
      expect(
        await frame.evaluate(() => document.documentElement.classList.value),
      ).toContain(colorScheme)
    })
  }

  test('avisa quando o addon não consegue carregar e deixa tentar de novo', async ({
    electronApp,
    page,
  }, testInfo) => {
    const workspaceId = await openDockWorkspace(page)
    const addonId = await installViewAddon(
      electronApp,
      page,
      testInfo.workerIndex,
      BROKEN_VIEW_SCRIPT,
    )
    const iframe = await openView(page, workspaceId, addonId)

    const failure = page.getByTestId('addon-view-failed')
    await expect(failure).toBeVisible()
    await iframe.evaluate((element) => {
      element.dataset.qaInstance = 'first'
    })
    await failure.getByRole('button', { name: 'Tentar de novo' }).click()
    await expect(iframe).not.toHaveAttribute('data-qa-instance', 'first')
    await expect(failure).toBeVisible()
  })

  test('trocar de workspace recria a tela com o contexto novo', async ({
    electronApp,
    page,
  }, testInfo) => {
    const workspaceId = await openDockWorkspace(page)
    const addonId = await installViewAddon(
      electronApp,
      page,
      testInfo.workerIndex,
      HELD_VIEW_SCRIPT,
    )
    const iframe = await openView(page, workspaceId, addonId)
    await getViewFrame(page, addonId)
    await iframe.evaluate((element) => {
      element.dataset.qaInstance = 'first'
    })

    const otherWorkspaceId = await page.evaluate(async (currentId) => {
      const listed = await window.api.workspaces.listAll()
      return listed.data?.find((workspace) => workspace.id !== currentId)?.id
    }, workspaceId)
    if (otherWorkspaceId === undefined)
      throw new Error('SECOND_WORKSPACE_MISSING')

    await openView(page, otherWorkspaceId, addonId)
    await expect(iframe).toBeAttached()
    await expect(iframe).not.toHaveAttribute('data-qa-instance', 'first')
    const frame = await getViewFrame(page, addonId)
    await expect
      .poll(() => frame.evaluate(() => window.receivedWorkspaceId))
      .toBe(otherWorkspaceId)
  })

  test('mudança em outro addon não recarrega a tela aberta', async ({
    electronApp,
    page,
  }, testInfo) => {
    const workspaceId = await openDockWorkspace(page)
    const addonId = await installViewAddon(
      electronApp,
      page,
      testInfo.workerIndex,
      HELD_VIEW_SCRIPT,
    )
    const iframe = await openView(page, workspaceId, addonId)
    const frame = await getViewFrame(page, addonId)
    await iframe.evaluate((element) => {
      element.dataset.qaInstance = 'first'
    })

    await installViewAddon(
      electronApp,
      page,
      testInfo.workerIndex,
      HELD_VIEW_SCRIPT,
    )
    await electronApp.evaluate(({ BrowserWindow }) => {
      for (const window of BrowserWindow.getAllWindows())
        window.webContents.send('addons:installed-changed')
    })
    await expect(page.getByRole('link', { name: VIEW_TITLE })).toHaveCount(2)

    await expect(iframe).toHaveAttribute('data-qa-instance', 'first')
    expect(frame.isDetached()).toBe(false)

    await page.evaluate(
      (id) => window.api.addons.reload({ body: { addonId: id } }),
      addonId,
    )
    await expect(iframe).not.toHaveAttribute('data-qa-instance', 'first')
  })

  test('ocupa a área da tela com uma barra de rolagem e o próprio nome no topo', async ({
    electronApp,
    page,
  }, testInfo) => {
    test.setTimeout(120000)
    const workspaceId = await openDockWorkspace(page)
    const addonId = await installViewAddon(
      electronApp,
      page,
      testInfo.workerIndex,
      HELD_VIEW_SCRIPT,
    )
    const iframe = await openView(page, workspaceId, addonId)

    const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
    await expect(breadcrumb).toContainText('Extensões')
    await expect(breadcrumb).toContainText(VIEW_TITLE)
    await expect(breadcrumb.locator('.lucide-calendar-check')).toBeVisible()
    await expect(
      page
        .getByRole('link', { name: VIEW_TITLE })
        .locator('.lucide-calendar-check'),
    ).toBeVisible()

    const positions: readonly DockPosition[] = [
      'top',
      'left',
      'right',
      'bottom',
    ]
    for (const position of positions) {
      await setDockPosition(page, position)
      for (const height of [900, 640]) {
        await page.setViewportSize({ width: 1600, height })
        await expect
          .poll(() =>
            iframe.evaluate((element) => {
              const scroll = element.closest('[data-slot="workspace-scroll"]')
              if (!(scroll instanceof HTMLElement)) return undefined
              const area = scroll.getBoundingClientRect()
              const view = element.getBoundingClientRect()
              return {
                overflow: scroll.scrollHeight - scroll.clientHeight,
                heightGap: Math.round(area.height - view.height),
                widthGap: Math.round(area.width - view.width),
              }
            }),
          )
          .toEqual({ overflow: 0, heightGap: 0, widthGap: 0 })
      }
    }
  })

  test('as outras telas continuam rolando e sem o rodapé de modelo', async ({
    page,
  }) => {
    const workspaceId = await openDockWorkspace(page)
    await page.setViewportSize({ width: 1600, height: 480 })
    await page.evaluate((hash) => {
      window.location.hash = hash
    }, `#/workspaces/${workspaceId}/time-entries`)

    const scroll = page.locator('[data-slot="workspace-scroll"]')
    await expect
      .poll(() =>
        scroll.evaluate(
          (element) => element.scrollHeight > element.clientHeight,
        ),
      )
      .toBe(true)
    await expect(page.getByText('Nome do Projeto')).toHaveCount(0)
  })
})
