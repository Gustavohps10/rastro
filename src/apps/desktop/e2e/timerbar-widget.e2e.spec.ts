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
    connections: Array<{ addonId: string }>
  }>
} = JSON.parse(
  readFileSync(resolve(currentDir, 'fixtures/seed-workspaces.json'), 'utf-8'),
)

async function openWorkspace(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  const actionTrigger = page.getByTestId('time-entry-actions-trigger').first()
  if (await actionTrigger.isVisible().catch(() => false)) {
    return
  }

  const fakeWorkspace = seedWorkspaces.workspaces.find((workspace) =>
    workspace.connections.some(
      (connection) => connection.addonId === 'rastro-datasource-fake',
    ),
  )
  expect(fakeWorkspace).toBeDefined()
  if (!fakeWorkspace) return

  const workspaceTrigger = page
    .locator('nav a[href*="/workspaces/' + fakeWorkspace.id + '"]')
    .or(page.getByRole('button', { name: fakeWorkspace.name, exact: false }))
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

async function verifySpacing(page: Page, direction: 'horizontal' | 'vertical') {
  const distances = await page
    .locator('[data-timerbar-block]')
    .evaluateAll((blocks, axis) => {
      const compactControls = blocks.flatMap((block) => {
        const id = block.getAttribute('data-timerbar-block')
        if (
          !id ||
          !['task', 'overview', 'punch', 'observers', 'tools'].includes(id)
        )
          return []
        const button = block.querySelector('button')
        return button ? [button.getBoundingClientRect()] : []
      })
      return compactControls.slice(1).map((rect, index) => {
        const previous = compactControls.at(index)
        if (!previous) return 0
        return axis === 'vertical'
          ? rect.top - previous.bottom
          : rect.left - previous.right
      })
    }, direction)

  expect(distances).toHaveLength(4)
  expect(Math.min(...distances)).toBeGreaterThan(0)
  expect(Math.max(...distances) - Math.min(...distances)).toBeLessThanOrEqual(1)
}

test('widget opens workspace pages and keeps equal shortcut spacing', async ({
  electronApp,
  page,
}, testInfo) => {
  await openWorkspace(page)
  await expect
    .poll(() =>
      electronApp
        .windows()
        .some((candidate) => candidate.url().includes('/widgets/timer')),
    )
    .toBe(true)
  const widget = electronApp
    .windows()
    .find((candidate) => candidate.url().includes('/widgets/timer'))
  if (!widget) throw new Error('WIDGET_WINDOW_NOT_FOUND')

  const settings = widget.getByRole('button', {
    name: 'Configurações',
    exact: true,
  })
  const workspaceBlock = widget.locator('[data-timerbar-block="workspace"]')
  const workspaceAvatar = workspaceBlock.getByRole('img')
  const card = widget.locator('[data-widget-card="true"]')
  await expect(settings).toBeVisible()
  await expect(workspaceAvatar).toBeVisible()
  await expect(workspaceBlock.locator('button')).toHaveCount(0)
  await expect(card).toHaveAttribute('data-orientation', 'horizontal')
  await verifySpacing(widget, 'horizontal')
  await card.screenshot({
    path: testInfo.outputPath('timerbar-horizontal.png'),
  })

  await settings.click()
  const preferences = widget.getByRole('dialog')
  const visibility = preferences.getByRole('region', { name: 'Visualização' })
  await expect(visibility).toBeVisible()
  await visibility.screenshot({
    path: testInfo.outputPath('timerbar-visualizacao.png'),
  })
  const workspaceVisibility = visibility.getByRole('button', {
    name: 'Exibir Avatar do workspace na barra',
  })
  await workspaceVisibility.click()
  await expect(workspaceAvatar).toBeHidden()
  await workspaceVisibility.click()
  await expect(workspaceAvatar).toBeVisible()
  await expect(widget.getByTestId('timerbar-expander')).toHaveCount(0)

  await widget.getByTestId('orientation-vertical-btn').click()
  await expect(card).toHaveAttribute('data-orientation', 'vertical')
  await widget.keyboard.press('Escape')
  await expect(preferences).toBeHidden()
  await settings.blur()
  await verifySpacing(widget, 'vertical')
  await card.screenshot({ path: testInfo.outputPath('timerbar-vertical.png') })

  await settings.click()
  await widget
    .getByRole('button', { name: 'Exibir Configurações na barra' })
    .click()
  await expect(settings).toBeHidden()
  await widget.getByTestId('timerbar-expander').click()
  await expect(settings).toBeVisible()
  await settings.click()
  await widget
    .getByRole('button', { name: 'Exibir Configurações na barra' })
    .click()
  await expect(widget.getByTestId('timerbar-expander')).toHaveCount(0)
  await widget.keyboard.press('Escape')
  await expect(preferences).toBeHidden()

  for (const { label, route } of [
    { label: 'Ponto', route: 'punch' },
    { label: 'Timeline', route: 'watch' },
    { label: 'Entrada de Tempo', route: 'time-entries' },
  ]) {
    await widget.getByRole('button', { name: label, exact: true }).click()
    await expect(page).toHaveURL(new RegExp('/' + route + '(?:[?#]|$)'))
    expect(widget.url()).toContain('/widgets/timer')
    await expect(preferences).toBeHidden()
  }

  const task = widget.getByTestId('timerbar-task-popover-trigger')
  const closeTask = widget.getByRole('button', {
    name: 'Fechar detalhes da tarefa',
  })
  await task.click()
  await expect(closeTask).toBeVisible()
  await closeTask.click()
  await expect(closeTask).toBeHidden()

  for (const shortcut of ['punch', 'overview']) {
    await expect(page.getByTestId(`timerbar-${shortcut}-button`)).toHaveCount(0)
  }

  await page.getByTestId('timerbar-observers-button').click()
  await expect(page).toHaveURL(/\/watch(?:[?#]|$)/)

  await settings.click()
  await widget.getByTestId('minimode-switch').click()
  await widget.keyboard.press('Escape')
  await expect(preferences).toBeHidden()
  await settings.blur()
  await verifySpacing(widget, 'vertical')
  await expect(
    widget.getByTestId('timerbar-punch-button').locator('svg'),
  ).toHaveClass(/size-4/)
  await card.screenshot({
    path: testInfo.outputPath('timerbar-mini-vertical.png'),
  })
  const miniVerticalWidth = await card.evaluate(
    (element) => element.getBoundingClientRect().width,
  )

  await settings.click()
  await widget.getByTestId('orientation-horizontal-btn').click()
  await expect(card).toHaveAttribute('data-orientation', 'horizontal')
  await widget.keyboard.press('Escape')
  await expect(preferences).toBeHidden()
  await settings.blur()
  const miniHorizontalHeight = await card.evaluate(
    (element) => element.getBoundingClientRect().height,
  )
  expect(
    Math.abs(miniHorizontalHeight - miniVerticalWidth),
  ).toBeLessThanOrEqual(3)
  await verifySpacing(widget, 'horizontal')
  await card.screenshot({
    path: testInfo.outputPath('timerbar-mini-horizontal.png'),
  })
})
