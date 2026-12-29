import { expect, test } from './fixtures/electron-fixture'
import { fakeSyncScope } from './fixtures/fake-sync-observer'
import { syncStatusIndicator } from './fixtures/sync-status'

test.describe('E2E - Modo Lista UX (Agrupar, + na Linha, Seleção Rápida, Atalhos)', () => {
  test('ML-UX-01: valida + Adicionar próximo ao título, + na linha, agrupar, foco/duplo clique e Ctrl+S', async ({
    page,
  }, testInfo) => {
    await page
      .locator(`nav a[href*="/workspaces/${fakeSyncScope.workspaceId}"]`)
      .click()

    await expect(syncStatusIndicator(page, 'synced')).toBeVisible({
      timeout: 30000,
    })

    const rows = page.getByTestId('time-entry-row')
    await expect(rows.first()).toBeVisible({ timeout: 15000 })

    // 1. Screenshot inicial do Modo Lista atualizado
    await page.screenshot({
      path: testInfo.outputPath('modo-lista-v1.png'),
    })

    // 2. Clique simples na célula de comentário foca a linha, duplo clique entra em edição
    const firstRow = rows.first()
    const firstRowCommentCell = firstRow.getByTestId('time-entry-comment-cell')
    await firstRowCommentCell.click()
    await expect(firstRow).toHaveAttribute('data-focused', 'true')

    await firstRowCommentCell.dblclick()
    const editInput = page.getByTestId('time-entry-comment-input').first()
    await expect(editInput).toBeVisible({ timeout: 5000 })
    await editInput.fill('Editado via duplo clique + Ctrl+S')

    // Salva tudo via Ctrl+S
    await page.keyboard.press('Control+s')
    await expect(page.getByTestId('time-entry-save-btn')).toHaveCount(0, {
      timeout: 10000,
    })

    // 3. Adiciona outro bloco na mesma tarefa via "+" à esquerda da linha
    const addSameTaskBtn = page
      .getByTestId('time-entry-row-add-same-task')
      .first()
    await firstRow.hover()
    await addSameTaskBtn.click({ force: true })

    const editingRow = page
      .locator('tr')
      .filter({ has: page.getByTestId('time-entry-save-btn') })
    await expect(editingRow).toHaveCount(1, { timeout: 5000 })

    const newCommentInput = editingRow.getByTestId('time-entry-comment-input')
    await expect(newCommentInput).toBeVisible({ timeout: 5000 })
    await newCommentInput.fill('Segundo bloco na mesma tarefa')
    await newCommentInput.press('Tab')

    const startInput = editingRow.getByTestId('time-entry-start-time-input')
    await startInput.fill('06:00')
    await startInput.press('Tab')

    const endInput = editingRow.getByTestId('time-entry-end-time-input')
    await endInput.fill('07:00')
    await endInput.press('Tab')

    await page.keyboard.press('Control+s')
    await expect(page.getByTestId('time-entry-save-btn')).toHaveCount(0, {
      timeout: 10000,
    })

    // 4. Valida agrupar (expandir/recolher pela seta)
    const groupToggle = page.getByTestId('time-entry-group-toggle').first()
    await expect(groupToggle).toBeVisible({ timeout: 10000 })
    const expandedCount = await page.getByTestId('time-entry-row').count()

    await groupToggle.click()
    const collapsedCount = await page.getByTestId('time-entry-row').count()
    expect(collapsedCount).toBeLessThan(expandedCount)

    await groupToggle.click()
    await expect(page.getByTestId('time-entry-row')).toHaveCount(expandedCount)

    // 5. Input triplo bloqueado fora de edição -> duplo clique desbloqueia, foca duração e Ctrl+Z cancela
    const standaloneRow = page
      .getByTestId('time-entry-row')
      .filter({ has: page.getByText('#BACK-675') })
      .first()
    const lockedDuration = standaloneRow.getByTestId(
      'time-entry-duration-input',
    )
    await expect(lockedDuration).toHaveAttribute('readonly', '')

    await standaloneRow.getByTestId('time-entry-triple-inputs').dblclick()

    await expect(lockedDuration).not.toHaveAttribute('readonly', '')
    await expect(lockedDuration).toBeFocused({ timeout: 5000 })
    await expect(page.getByTestId('time-entry-save-btn')).toHaveCount(1)

    await page.keyboard.press('Control+z')
    await expect(page.getByTestId('time-entry-save-btn')).toHaveCount(0, {
      timeout: 5000,
    })
    await expect(lockedDuration).toHaveAttribute('readonly', '')

    await page.screenshot({
      path: testInfo.outputPath('modo-lista-grouped-and-edited.png'),
    })
  })
})
