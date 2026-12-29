import type { Page } from '@playwright/test'
import { z } from 'zod'

import type { IHostBridge } from '../../../packages/application/src/contracts/host/IHostBridge'
import { expect, test } from './fixtures/electron-fixture'
import { syncStatusIndicator } from './fixtures/sync-status'

declare global {
  interface Window {
    api: IHostBridge
  }
}

const syncDiagnosticsSchema = z.object({
  updateAttempts: z.number(),
  createAttempts: z.number(),
  deleteAttempts: z.number(),
  entries: z.array(
    z.object({
      id: z.string().optional(),
      comments: z.string().optional(),
    }),
  ),
})

async function readFakeDiagnostics(page: Page) {
  const result = await page.evaluate(() =>
    window.api.addons.executeCommand({
      body: { commandId: 'fake-db:get-time-entry-sync-diagnostics' },
    }),
  )
  expect(result.isSuccess).toBe(true)
  return syncDiagnosticsSchema.parse(result.data)
}

async function openFirstConnectedWorkspace(page: Page): Promise<void> {
  const workspaceLink = page.locator('nav a[href*="/workspaces/"]').first()
  await expect(workspaceLink).toBeVisible({ timeout: 15000 })
  await workspaceLink.click()

  await expect(syncStatusIndicator(page, 'synced')).toBeVisible({
    timeout: 20000,
  })
  await expect(
    page.locator('[data-testid="time-entry-actions-trigger"]').first(),
  ).toBeVisible({ timeout: 15000 })
}

async function editFirstEntryComment(
  page: Page,
  nextComment: string,
): Promise<void> {
  const actionTriggers = page.locator(
    '[data-testid="time-entry-actions-trigger"]',
  )
  const editBtn = page.locator('[data-testid="time-entry-edit-btn"]')

  await expect(async () => {
    await actionTriggers.first().scrollIntoViewIfNeeded()
    await actionTriggers.first().click()
    await expect(editBtn).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 15000 })

  await editBtn.click()

  const commentInput = page
    .locator('[data-testid="time-entry-comment-input"]')
    .first()
  await expect(commentInput).toBeVisible({ timeout: 5000 })
  await commentInput.fill(nextComment)
  await commentInput.press('Enter')

  const saveBtn = page.locator('[data-testid="time-entry-save-btn"]').first()
  await expect(saveBtn).toBeVisible({ timeout: 5000 })
  await saveBtn.click()
  await expect(saveBtn).not.toBeVisible({ timeout: 10000 })
}

async function navigateBackToTimeEntries(page: Page): Promise<void> {
  const timeEntriesLink = page.locator('a[href*="/time-entries"]').first()
  await expect(timeEntriesLink).toBeVisible({ timeout: 10000 })
  await timeEntriesLink.click()
  await expect(
    page.locator('[data-testid="time-entry-actions-trigger"]').first(),
  ).toBeVisible({ timeout: 15000 })
}

async function selectQualityGateModel(
  page: Page,
  modelLabel: RegExp,
): Promise<void> {
  const trigger = page.getByTestId('quality-gate-model-select')
  await expect(trigger).toBeVisible({ timeout: 10000 })
  await trigger.click()

  const option = page.getByRole('option', { name: modelLabel }).first()
  await expect(option).toBeVisible({ timeout: 5000 })
  await option.click()
}

test.describe('E2E - Quality Gate Pré-Envio & Blueprint JSON', () => {
  test('retém apontamento com dado sensível no Push Gate sem HTTP e libera após Quick-Fix de sanitização', async ({
    page,
  }) => {
    await openFirstConnectedWorkspace(page)

    const qualityGateShortcut = page.getByTestId(
      'time-entries-quality-gate-btn',
    )
    await expect(qualityGateShortcut).toBeVisible({ timeout: 10000 })
    await qualityGateShortcut.click()

    await selectQualityGateModel(page, /Higiene & Privacidade/i)
    await page.getByTestId('quality-gate-save-btn').click()

    await navigateBackToTimeEntries(page)

    const before = await readFakeDiagnostics(page)
    const sensitiveUrl = 'https://interno.cliente.local/segredo-99'
    const dirtyComment = `Correção de cálculo fiscal ${sensitiveUrl}`

    await editFirstEntryComment(page, dirtyComment)

    const blockedSyncCell = page
      .getByTestId('sync-status-quality-gate-blocked')
      .first()
    await expect(blockedSyncCell).toBeVisible({ timeout: 15000 })

    const blockedCell = page.getByTestId('quality-gate-cell-blocked').first()
    await expect(blockedCell).toBeVisible({ timeout: 15000 })

    const whileBlocked = await readFakeDiagnostics(page)
    expect(whileBlocked.updateAttempts).toBe(before.updateAttempts)
    expect(
      whileBlocked.entries.some(
        (entry) =>
          entry.comments !== undefined && entry.comments.includes(sensitiveUrl),
      ),
    ).toBe(false)

    await blockedCell.getByTestId('quality-gate-blocked-badge').click()
    const sanitizeBtn = page.getByTestId(
      'quality-gate-quickfix-sanitize_comment',
    )
    await expect(sanitizeBtn).toBeVisible({ timeout: 5000 })
    await sanitizeBtn.click()

    await expect(blockedCell).not.toBeVisible({ timeout: 15000 })

    await expect
      .poll(
        async () => {
          const current = await readFakeDiagnostics(page)
          return (
            current.updateAttempts >= before.updateAttempts + 1 &&
            current.entries.some(
              (entry) => entry.comments === 'Correção de cálculo fiscal',
            )
          )
        },
        { timeout: 30000 },
      )
      .toBe(true)

    await expect(syncStatusIndicator(page, 'synced')).toBeVisible({
      timeout: 20000,
    })
  })

  test('libera push via Override com justificativa e invalida automaticamente ao editar novamente', async ({
    page,
  }) => {
    await openFirstConnectedWorkspace(page)

    await page.getByTestId('time-entries-quality-gate-btn').click()
    await selectQualityGateModel(page, /Higiene & Privacidade/i)
    await page.getByTestId('quality-gate-save-btn').click()

    await navigateBackToTimeEntries(page)

    const before = await readFakeDiagnostics(page)
    const commentWithLink =
      'Investigação de incidente https://ops.local/incidente-42'

    await editFirstEntryComment(page, commentWithLink)

    const blockedSyncCell = page
      .getByTestId('sync-status-quality-gate-blocked')
      .first()
    await expect(blockedSyncCell).toBeVisible({ timeout: 15000 })

    const blockedCell = page.getByTestId('quality-gate-cell-blocked').first()
    await expect(blockedCell).toBeVisible({ timeout: 15000 })

    const duringBlock = await readFakeDiagnostics(page)
    expect(duringBlock.updateAttempts).toBe(before.updateAttempts)

    await blockedCell.getByTestId('quality-gate-blocked-badge').click()

    const reasonInput = page.getByTestId('quality-gate-override-reason-input')
    await expect(reasonInput).toBeVisible({ timeout: 5000 })
    await reasonInput.fill('Incidente crítico aprovado pelo Tech Lead')

    const overrideSubmit = page.getByTestId('quality-gate-override-submit-btn')
    await expect(overrideSubmit).toBeEnabled()
    await overrideSubmit.click()

    await expect
      .poll(
        async () => {
          const current = await readFakeDiagnostics(page)
          return (
            current.updateAttempts >= before.updateAttempts + 1 &&
            current.entries.some((entry) => entry.comments === commentWithLink)
          )
        },
        { timeout: 30000 },
      )
      .toBe(true)

    await expect(
      page.getByTestId('quality-gate-overridden-badge').first(),
    ).toBeVisible({ timeout: 10000 })

    const afterOverride = await readFakeDiagnostics(page)
    const editedAgain = 'Novo detalhe https://ops.local/incidente-99'
    await editFirstEntryComment(page, editedAgain)

    await expect(
      page.getByTestId('quality-gate-cell-blocked').first(),
    ).toBeVisible({ timeout: 15000 })

    const afterSecondBlock = await readFakeDiagnostics(page)
    expect(afterSecondBlock.updateAttempts).toBe(afterOverride.updateAttempts)
  })

  test('aplica Blueprint JSON customizado e preserva configuração após reload', async ({
    page,
  }) => {
    await openFirstConnectedWorkspace(page)

    await page.getByTestId('time-entries-quality-gate-btn').click()
    await expect(page.getByTestId('quality-gate-category-json')).toBeVisible({
      timeout: 10000,
    })

    await page.getByTestId('quality-gate-category-json').click()

    const customBlueprint = JSON.stringify(
      {
        schemaVersion: 1,
        id: 'contrato-banco-e2e',
        name: 'Contrato Banco E2E',
        description: 'Blueprint customizado para teste E2E',
        enabled: true,
        enforcement: {
          blockPushOnError: true,
          allowOverrideWithReason: true,
          minOverrideReasonLength: 10,
          injectIntoAiDayClose: true,
        },
        rules: {
          'privacy-forbidden-patterns': {
            severity: 'error',
            blockFilePaths: true,
            blockUrls: true,
            blockCommitHashes: true,
            blockSqlPatterns: true,
            customBlockedTerms: ['SEGREDODB'],
          },
        },
        overrides: [],
      },
      null,
      2,
    )

    const textarea = page.getByTestId('quality-gate-json-textarea')
    await expect(textarea).toBeVisible({ timeout: 5000 })
    await textarea.fill(customBlueprint)
    await page.getByTestId('quality-gate-apply-json-btn').click()
    await page.getByTestId('quality-gate-save-btn').click()

    await page.reload()
    await expect(page.getByTestId('quality-gate-category-json')).toBeVisible({
      timeout: 15000,
    })
    await page.getByTestId('quality-gate-category-json').click()
    await expect(page.getByTestId('quality-gate-json-textarea')).toContainText(
      'SEGREDODB',
    )
  })
})
