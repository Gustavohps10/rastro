import { expect, test } from './fixtures/electron-fixture'

test.describe('E2E - Multi-Tenancy e Isolamento de Workspaces (WS-01)', () => {
  test('deve isolar completamente entradas de tempo e bancos IndexedDB entre workspaces diferentes', async ({
    page,
  }) => {
    // 1. Identifica os links dos workspaces no rail lateral
    const workspaceLinks = page.locator('nav a[href*="/workspaces/"]')
    await expect(workspaceLinks.nth(0)).toBeVisible({ timeout: 15000 })
    await expect(workspaceLinks.nth(1)).toBeVisible({ timeout: 15000 })

    // 2. Acessa o primeiro workspace (Workspace 1: TESTE)
    await workspaceLinks.nth(0).click()

    // 3. Aguarda a sincronização inicial do Workspace 1
    const syncIndicator = page.locator(
      '[data-testid="sync-status-indicator"][data-status="synced"]',
    )
    await expect(syncIndicator).toBeVisible({ timeout: 30000 })

    // 4. Valida que as entradas de tempo do Workspace 1 são carregados
    const actionTriggers = page.locator(
      '[data-testid="time-entry-actions-trigger"]',
    )
    await expect(actionTriggers.first()).toBeVisible({ timeout: 15000 })
    const initialCountWs1 = await actionTriggers.count()
    expect(initialCountWs1).toBeGreaterThan(0)

    // 5. Alterna para o segundo workspace (Workspace 2: WORKSPACE ISOLADO) via WorkspaceSwitcher
    await page.getByTestId('workspace-switcher-trigger').click()
    await page
      .getByTestId('workspace-switcher-item-ws-isolated-9999-8888-777766665555')
      .click()
    await page.getByTestId('workspace-switch-confirm-btn').click()

    // 6. Valida que a URL mudou para o segundo workspace
    await expect(page).toHaveURL(/.*\/workspaces\/ws-isolated-/, {
      timeout: 15000,
    })

    // 7. Garante que nenhuma entrada de tempo do Workspace 1 vazou para o Workspace 2
    await expect(actionTriggers).toHaveCount(0, {
      timeout: 10000,
    })
    await expect(
      page.locator('text=Nenhum registro para exibir.').first(),
    ).toBeVisible({ timeout: 10000 })

    // 8. Retorna para o Workspace 1 via WorkspaceSwitcher
    await page.getByTestId('workspace-switcher-trigger').click()
    await page
      .getByTestId(
        'workspace-switcher-item-ws-15c9d402-b6da-48ac-9a75-1b948cd0ec92',
      )
      .click()
    await page.getByTestId('workspace-switch-confirm-btn').click()
    await expect(page).toHaveURL(/.*\/workspaces\/ws-15c9d402-/, {
      timeout: 15000,
    })

    // 9. Garante que as entradas de tempo do Workspace 1 continuam intactos
    await expect(actionTriggers).toHaveCount(initialCountWs1, {
      timeout: 15000,
    })
    await expect(actionTriggers.first()).toBeVisible({ timeout: 15000 })
  })
})
