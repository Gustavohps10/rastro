import { expect, test } from './fixtures/electron-fixture'
import { closeSyncDiagnostics } from './fixtures/sync-status'

test.describe('E2E - Resiliência a Erro 401 / Token Expirado (SYNC-07)', () => {
  test('deve sinalizar autenticação necessária sem crash e manter integridade da fila local (SYNC-07)', async ({
    page,
  }) => {
    // 1. Navega para o workspace inicial
    const workspaceLink = page.locator('nav a[href*="/workspaces/"]').first()
    await expect(workspaceLink).toBeVisible({ timeout: 15000 })
    await workspaceLink.click()

    // 2. Aguarda sincronização inicial ("synced")
    const syncIndicator = page.locator(
      '[data-testid="sync-status-indicator"][data-status="synced"]',
    )
    await expect(syncIndicator).toBeVisible({ timeout: 30000 })

    // 3. Obtém contagem inicial de entradas de tempo
    const actionTriggers = page.locator(
      '[data-testid="time-entry-actions-trigger"]',
    )
    await expect(actionTriggers.first()).toBeVisible({ timeout: 15000 })
    const initialCount = await actionTriggers.count()
    expect(initialCount).toBeGreaterThan(0)

    // 4. Simula expiração de token / erro 401 via Addon Fake DB
    const sim401Result = await page.evaluate(() =>
      window.api.addons.executeCommand({
        body: { commandId: 'fake-db:simulate-auth-error' },
      }),
    )
    expect(sim401Result).toMatchObject({ isSuccess: true })

    // 5. Dispara sincronização para provocar a falha de autenticação
    const statusBtn = page.locator('[data-testid="sync-status-indicator"]')
    await statusBtn.click()
    const syncAllBtn = page.locator('[data-testid="sync-all-button"]')
    await expect(syncAllBtn).toBeVisible({ timeout: 5000 })
    await syncAllBtn.click()
    await closeSyncDiagnostics(page)

    // 6. Valida que o indicador global sinaliza status auth_error
    const authErrorIndicator = page.locator(
      '[data-testid="sync-status-indicator"][data-status="auth_error"]',
    )
    await expect(authErrorIndicator).toBeVisible({ timeout: 15000 })

    // 7. Cria um nova entrada de tempo localmente enquanto a autenticação está rompida
    const beforeDuplicateCount = await actionTriggers.count()
    const duplicateBtn = page.locator(
      '[data-testid="time-entry-duplicate-btn"]',
    )
    await expect(async () => {
      await actionTriggers.first().scrollIntoViewIfNeeded()
      await actionTriggers.first().click()
      await expect(duplicateBtn).toBeVisible({ timeout: 2000 })
    }).toPass({ timeout: 15000 })
    await duplicateBtn.click()

    const saveBtn = page.locator('[data-testid="time-entry-save-btn"]').first()
    await expect(saveBtn).toBeVisible()
    await saveBtn.click()

    // Confirma que a nova linha foi adicionada localmente
    await expect(actionTriggers).toHaveCount(beforeDuplicateCount + 1, {
      timeout: 10000,
    })

    // Valida que o entrada de tempo permanece seguro com pending_push na fila local
    const pendingPushStatus = page.locator(
      '[data-testid="sync-status-pending-push"]',
    )
    await expect(pendingPushStatus.first()).toBeVisible({ timeout: 10000 })

    // 8. Restaura a autenticação no servidor fake
    const restoreResult = await page.evaluate(() =>
      window.api.addons.executeCommand({
        body: { commandId: 'fake-db:restore-auth' },
      }),
    )
    expect(restoreResult).toMatchObject({ isSuccess: true })

    // 9. Força sincronização após restauração
    await statusBtn.click()
    await expect(syncAllBtn).toBeVisible({ timeout: 5000 })
    await syncAllBtn.click()
    await closeSyncDiagnostics(page)

    // 10. Valida que o sistema retorna ao estado normal "synced"
    await expect(syncIndicator).toBeVisible({ timeout: 45000 })

    // 11. Valida persistência íntegra de todos as entradas de tempo
    await expect(actionTriggers).toHaveCount(initialCount + 1, {
      timeout: 10000,
    })
  })
})
