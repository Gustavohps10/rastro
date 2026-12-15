import { expect, test } from './fixtures/electron-fixture'
import {
  closeSyncDiagnostics,
  syncStatusIndicator,
} from './fixtures/sync-status'

test.describe('E2E - Sweep Reconcile Local-First (SYNC-06)', () => {
  test('deve purgar localmente registros que sofreram hard-delete no servidor', async ({
    page,
  }) => {
    // 1. Navegar para o workspace
    const workspaceLink = page.locator('nav a[href*="/workspaces/"]').first()
    await expect(workspaceLink).toBeVisible({ timeout: 15000 })
    await workspaceLink.click()

    // 2. Aguarda a sincronização inicial
    const syncIndicator = syncStatusIndicator(page, 'synced')
    await expect(syncIndicator).toBeVisible({ timeout: 30000 })

    // 2.1 Reseta o banco fake para garantir estado limpo
    const resetResult = await page.evaluate(() =>
      window.api.addons.executeCommand({
        body: { commandId: 'fake-db:reset-seed' },
      }),
    )
    expect(resetResult).toMatchObject({ isSuccess: true })

    const syncIndicatorPopover = page
      .locator('[data-testid="sync-status-indicator"]')
      .first()
    await expect(syncIndicatorPopover).toBeVisible()
    await syncIndicatorPopover.click()

    const forceSyncBtn = page.getByTestId('sync-all-button')
    await expect(forceSyncBtn).toBeVisible()
    await forceSyncBtn.click()
    await closeSyncDiagnostics(page)

    await expect(syncIndicator).toBeVisible({ timeout: 30000 })

    // Conta quantos registros temos atualmente
    const rows = page.locator('[data-testid="time-entry-actions-trigger"]')
    await expect(rows.first()).toBeVisible({ timeout: 10000 })
    const initialCount = await rows.count()

    // 3. Executa a exclusão remota (hard delete) do registro mais recente
    const deleteResult = await page.evaluate(() =>
      window.api.addons.executeCommand({
        body: { commandId: 'fake-db:delete-random' },
      }),
    )
    expect(deleteResult).toMatchObject({ isSuccess: true })

    // 4. Força a sincronização
    await expect(syncIndicatorPopover).toBeVisible()
    await syncIndicatorPopover.click()

    await expect(forceSyncBtn).toBeVisible()
    await forceSyncBtn.click()
    await closeSyncDiagnostics(page)

    // 5. Aguarda conclusão do sync
    await expect(syncIndicator).toBeVisible({ timeout: 30000 })

    // 6. Confirma que o entrada de tempo foi varrido localmente
    await expect(async () => {
      const newCount = await page
        .locator('[data-testid="time-entry-actions-trigger"]')
        .count()
      expect(newCount).toBe(initialCount - 1)
    }).toPass({ timeout: 15000 })
  })
})
