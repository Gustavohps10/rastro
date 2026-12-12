import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Page } from '@playwright/test'

import { expect, test } from './fixtures/electron-fixture'

const currentDir = dirname(fileURLToPath(import.meta.url))
const seedWorkspaces: {
  workspaces: Array<{
    id: string
    name: string
    status: string
    connections: Array<{ id: string; addonId: string }>
  }>
} = JSON.parse(
  readFileSync(resolve(currentDir, 'fixtures/seed-workspaces.json'), 'utf-8'),
)

const workspace = seedWorkspaces.workspaces.find(
  (candidate) => candidate.name === 'TESTE',
)
if (!workspace) throw new Error('SDK_FIXTURE_WORKSPACE_NOT_FOUND')
const connection = workspace.connections.find(
  (candidate) => candidate.addonId === 'rastro-datasource-fake',
)
if (!connection) throw new Error('SDK_FIXTURE_CONNECTION_NOT_FOUND')

test.use({
  runtimeProbeWorkspaceId: workspace.id,
  runtimeProbeConnectionId: connection.id,
})

async function openWorkspace(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  const actionTrigger = page.getByTestId('time-entry-actions-trigger').first()
  if (await actionTrigger.isVisible().catch(() => false)) {
    return
  }

  const workspaceTrigger = page
    .locator('nav a[href*="/workspaces/' + workspace.id + '"]')
    .or(page.getByRole('button', { name: workspace.name, exact: false }))
    .or(page.locator('nav a[href*="/workspaces/"]'))
    .first()

  if (await workspaceTrigger.isVisible().catch(() => false)) {
    await workspaceTrigger.click()
  } else {
    await expect(workspaceTrigger.or(actionTrigger)).toBeVisible({
      timeout: 20000,
    })
    if (await workspaceTrigger.isVisible().catch(() => false)) {
      await workspaceTrigger.click()
    }
  }

  await expect(actionTrigger).toBeVisible({ timeout: 30000 })
}

test('ciclo de vida de sugestões emitidas pelo addon com aceite e descarte na Entrada de Tempo', async ({
  page,
}) => {
  await openWorkspace(page)

  async function suggestToday() {
    const result = await page.evaluate(() =>
      window.api.addons.executeCommand({
        body: { commandId: 'fake-db:suggest-today' },
      }),
    )
    expect(result).toMatchObject({ isSuccess: true, data: { ok: true } })
  }

  const banner = page.getByTestId('time-entry-suggestion-banner')
  const suggestionRows = page.locator(
    '[data-testid="time-entry-row"][data-is-suggestion="true"]',
  )

  await suggestToday()
  await expect(banner).toBeVisible()
  await expect(suggestionRows).toHaveCount(1)
  await suggestionRows.getByTestId('suggestion-accept-button').click()
  await expect(banner).toBeHidden()
  await expect(suggestionRows).toHaveCount(0)

  await suggestToday()
  await expect(banner).toBeVisible()
  await expect(suggestionRows).toHaveCount(1)
  await banner.getByTestId('suggestion-dismiss-all-button').click()
  await expect(banner).toBeHidden()
  await expect(suggestionRows).toHaveCount(0)
})
