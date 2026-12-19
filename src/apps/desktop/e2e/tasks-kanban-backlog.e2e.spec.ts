import { expect, test } from './fixtures/electron-fixture'
import { syncStatusIndicator } from './fixtures/sync-status'

test.describe('E2E - Tarefas (Kanban, Backlog, TaskLookup e Modal em Portal)', () => {
  test('deve exibir sidebar reordenada, canvas pontilhado, adicionar tarefa na coluna, abrir modal de detalhes e listar todas tarefas no Backlog', async ({
    page,
  }, testInfo) => {
    // 1. Navega para o primeiro workspace configurado e aguarda sync inicial
    const workspaceLink = page.locator('nav a[href*="/workspaces/"]').first()
    await expect(workspaceLink).toBeVisible({ timeout: 15000 })
    await workspaceLink.click()

    const syncIndicator = syncStatusIndicator(page, 'synced')
    await expect(syncIndicator).toBeVisible({ timeout: 20000 })

    // 2. Valida labels e ordem na sidebar: Entrada de Tempo -> Linha do Tempo -> Tarefas
    const tarefasLink = page.locator('a[href*="/activities"]').first()
    const entradaTempoLink = page.locator('a[href*="/time-entries"]').first()
    const timelineLink = page.locator('a[href*="/watch"]').first()

    await expect(tarefasLink).toContainText('Tarefas')
    await expect(entradaTempoLink).toContainText('Entrada de Tempo')
    await expect(timelineLink).toContainText('Linha do Tempo')

    const tarefasBox = await tarefasLink.boundingBox()
    const entradaBox = await entradaTempoLink.boundingBox()
    const timelineBox = await timelineLink.boundingBox()
    expect(tarefasBox).not.toBeNull()
    expect(entradaBox).not.toBeNull()
    expect(timelineBox).not.toBeNull()
    expect(entradaBox!.y).toBeLessThan(timelineBox!.y)
    expect(timelineBox!.y).toBeLessThan(tarefasBox!.y)

    // 3. Abre a tela de Tarefas e valida o canvas pontilhado do Kanban
    await tarefasLink.click()
    await expect(page).toHaveURL(/.*\/activities/, { timeout: 10000 })

    const kanbanCanvas = page.getByTestId('kanban-canvas')
    await expect(kanbanCanvas).toBeVisible({ timeout: 15000 })
    const bgImage = await kanbanCanvas.evaluate(
      (el) => getComputedStyle(el).backgroundImage,
    )
    expect(bgImage).toContain('radial-gradient')

    // 4. Cria múltiplas colunas para validar contenção horizontal e panning com mãozinha
    const addColumnBtn = page.getByRole('button', { name: 'Adicionar Coluna' })
    await expect(addColumnBtn).toBeVisible({ timeout: 10000 })

    for (const colName of [
      'Em Andamento',
      'Revisão',
      'QA',
      'Homologação',
      'Deploy',
    ]) {
      await addColumnBtn.scrollIntoViewIfNeeded()
      await addColumnBtn.click()
      const colNameInput = page.getByPlaceholder('Nome da nova coluna...')
      await expect(colNameInput).toBeVisible({ timeout: 5000 })
      await colNameInput.fill(colName)
      await page.getByRole('button', { name: 'Salvar' }).click()
    }

    const boardScroll = page.getByTestId('kanban-board-scroll')
    await expect(boardScroll).toBeVisible({ timeout: 10000 })

    // Valida que o scroll horizontal está confinado dentro do board e a toolbar/abas não vazam
    const layoutMetrics = await boardScroll.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      docOverflow:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    }))
    expect(layoutMetrics.scrollWidth).toBeGreaterThan(layoutMetrics.clientWidth)
    expect(layoutMetrics.docOverflow).toBe(false)

    // Volta o scroll para o início e abre o TaskLookup pelo botão + Adicionar
    await boardScroll.evaluate((el) => {
      el.scrollLeft = 0
    })

    const addTaskBtn = page
      .locator('[data-testid^="kanban-column-add-task-"]')
      .first()
    await expect(addTaskBtn).toBeVisible({ timeout: 10000 })
    await addTaskBtn.click()

    // 5. Valida virtual scroll sem sobreposição, sidebar acoplada à direita com filtros por conexão e seleciona a primeira tarefa
    const lookupDialog = page.getByRole('dialog')
    await expect(
      lookupDialog.getByTestId('task-lookup-modal-search-input'),
    ).toBeVisible({ timeout: 10000 })
    await expect(lookupDialog.getByText('tarefas encontradas')).toBeVisible({
      timeout: 10000,
    })

    const lookupRows = lookupDialog.locator('[data-testid="task-lookup-row"]')
    await expect(lookupRows.first()).toBeVisible({ timeout: 10000 })

    // Valida que nenhuma linha virtualizada sobrepõe a linha seguinte
    const hasOverlap = await lookupRows.evaluateAll((elements) => {
      const rects = elements
        .map((el) => el.getBoundingClientRect())
        .sort((a, b) => a.top - b.top)
      for (let i = 0; i < rects.length - 1; i++) {
        if (rects[i].bottom > rects[i + 1].top + 1) return true
      }
      return false
    })
    expect(hasOverlap).toBe(false)

    // Abre a etiqueta lateral "Filtros" e valida que a sidebar fica à direita da lista (nunca por cima)
    const filtersTab = lookupDialog.getByTestId('task-lookup-filters-tab')
    await expect(filtersTab).toBeVisible({ timeout: 5000 })
    await filtersTab.click()

    const filtersSidebar = lookupDialog.getByTestId(
      'task-lookup-filters-sidebar',
    )
    const scrollContainer = lookupDialog.getByTestId(
      'task-lookup-scroll-container',
    )
    await expect(filtersSidebar).toBeVisible({ timeout: 5000 })
    await expect
      .poll(async () => (await filtersSidebar.boundingBox())?.width ?? 0, {
        timeout: 5000,
      })
      .toBeGreaterThan(250)

    const sidebarBox = await filtersSidebar.boundingBox()
    const listBox = await scrollContainer.boundingBox()
    expect(sidebarBox).not.toBeNull()
    expect(listBox).not.toBeNull()
    expect(sidebarBox!.x).toBeGreaterThanOrEqual(
      listBox!.x + listBox!.width - 2,
    )

    // Desmarca a conexão na sidebar -> tarefas somem; remarca -> tarefas voltam
    const firstConnToggle = filtersSidebar
      .locator('[data-testid^="task-lookup-connection-toggle-"]')
      .first()
    await expect(firstConnToggle).toBeVisible({ timeout: 5000 })
    await firstConnToggle.click()
    await expect(lookupRows).toHaveCount(0, { timeout: 5000 })
    await firstConnToggle.click()
    await expect(lookupRows.first()).toBeVisible({ timeout: 10000 })

    // Seleciona a primeira tarefa da lista
    await lookupRows.first().click()

    // 6. Valida card renderizado com ícone do provedor à esquerda do #ID
    const firstCard = page.locator('[data-testid^="kanban-card-"]').first()
    await expect(firstCard).toBeVisible({ timeout: 10000 })
    const providerIcon = page
      .locator('[data-testid^="kanban-card-provider-icon-"]')
      .first()
    await expect(providerIcon).toBeVisible({ timeout: 5000 })

    // 7. Clica no card e valida abertura do TaskDetailDialog único em Portal com Journals
    await firstCard.click()
    const detailDialog = page.getByTestId('task-detail-dialog')
    await expect(detailDialog).toBeVisible({ timeout: 10000 })
    await expect(detailDialog).toContainText('Descrição')
    await expect(detailDialog).toContainText('Histórico & Journals')
    await detailDialog.getByRole('button', { name: 'Fechar' }).click()
    await expect(detailDialog).not.toBeVisible({ timeout: 5000 })

    // 7b. Transforma a segunda coluna em Automática (Bloqueada), valida preview, cards populados e ausência de + Adicionar
    const secondColMenuBtn = page
      .locator('[data-testid^="kanban-column-menu-"]')
      .nth(1)
    await expect(secondColMenuBtn).toBeVisible({ timeout: 5000 })
    await secondColMenuBtn.click()
    await page.getByRole('button', { name: 'Configurar coluna' }).click()

    const ruleDialog = page.getByTestId('kanban-column-rule-dialog')
    await expect(ruleDialog).toBeVisible({ timeout: 5000 })
    await ruleDialog.getByTestId('kanban-rule-mode-automatic').click()
    await expect(
      ruleDialog.getByTestId('kanban-rule-preview-count'),
    ).toContainText(/[1-9]\d* tarefas? correspond/, { timeout: 5000 })
    await ruleDialog.getByTestId('kanban-rule-save-btn').click()
    await expect(ruleDialog).not.toBeVisible({ timeout: 5000 })

    await expect(
      page.locator('[data-testid^="kanban-column-auto-badge-"]').first(),
    ).toBeVisible({ timeout: 10000 })
    await expect(
      page.locator('[data-testid^="kanban-column-locked-footer-"]').first(),
    ).toContainText('Bloqueada (automática)')

    // 8. Alterna para Backlog e valida que lista as tarefas do workspace
    const backlogTab = page.locator('a:has-text("Backlog")').first()
    await expect(backlogTab).toBeVisible({ timeout: 10000 })
    await backlogTab.click()
    await expect(page).toHaveURL(/.*\/activities\/backlog/, { timeout: 10000 })

    const backlogRows = page.locator('tbody tr')
    await expect(backlogRows.first()).toBeVisible({ timeout: 15000 })
    const rowCount = await backlogRows.count()
    expect(rowCount).toBeGreaterThan(0)

    // 9. Valida ícone do provedor + #sourceId (nunca ID composto), sort inicial preenchido e modal no Backlog
    const firstBacklogIdBtn = page
      .locator('[data-testid^="backlog-task-id-"]')
      .first()
    await expect(firstBacklogIdBtn).toBeVisible({ timeout: 5000 })
    await expect(firstBacklogIdBtn).toContainText('#')
    await expect(
      page.locator('[data-testid^="backlog-task-provider-icon-"]').first(),
    ).toBeVisible({ timeout: 5000 })

    // Valida que o Sort inicial mostra "Criada em" (não vazio)
    const sortButton = page.getByRole('button', { name: /Sort/i }).first()
    await expect(sortButton).toBeVisible({ timeout: 5000 })
    await sortButton.click()
    await expect(page.getByText('Criada em').first()).toBeVisible({
      timeout: 5000,
    })
    await page.keyboard.press('Escape')

    // Valida abertura da sidebar lateral de filtros por conexão no Backlog
    const backlogFiltersBtn = page.getByTestId('backlog-filters-toggle-btn')
    await expect(backlogFiltersBtn).toBeVisible({ timeout: 5000 })
    await backlogFiltersBtn.click()

    const backlogSidebar = page.getByTestId('task-lookup-filters-sidebar')
    await expect(backlogSidebar).toBeVisible({ timeout: 5000 })
    const backlogConnToggle = backlogSidebar
      .locator('[data-testid^="task-lookup-connection-toggle-"]')
      .first()
    await expect(backlogConnToggle).toBeVisible({ timeout: 5000 })
    await backlogConnToggle.click()
    await expect(page.locator('[data-testid^="backlog-task-id-"]')).toHaveCount(
      0,
      { timeout: 5000 },
    )
    await backlogConnToggle.click()
    await expect(firstBacklogIdBtn).toBeVisible({ timeout: 10000 })
    await backlogFiltersBtn.click()

    // Valida abertura do TaskDetailDialog clicando na tarefa no Backlog
    await firstBacklogIdBtn.click()
    await expect(detailDialog).toBeVisible({ timeout: 10000 })
    await detailDialog.getByRole('button', { name: 'Fechar' }).click()
    await expect(detailDialog).not.toBeVisible({ timeout: 5000 })

    // 10. Valida que recolher a sidebar não quebra o layout horizontal do Backlog,
    // persiste em localStorage e mantém os ícones perfeitamente alinhados no eixo central
    await page.screenshot({
      path: testInfo.outputPath('sidebar-expanded.png'),
    })
    const sidebarToggle = page.locator('[data-sidebar="trigger"]').first()
    if (await sidebarToggle.isVisible()) {
      await sidebarToggle.click()
      await expect
        .poll(
          async () =>
            page.evaluate(
              () =>
                document.querySelector('aside')?.getBoundingClientRect()
                  .width ?? 0,
            ),
          { timeout: 5000 },
        )
        .toBeLessThan(70)
      await page.screenshot({
        path: testInfo.outputPath('sidebar-collapsed.png'),
      })
      const overflowAfterCollapse = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      )
      expect(overflowAfterCollapse).toBe(false)

      const persistedOpen = await page.evaluate(() =>
        window.localStorage.getItem('rastro:sidebar:open'),
      )
      expect(persistedOpen).toBe('false')

      const iconCenters = await page.evaluate(() => {
        const aside = document.querySelector('aside')
        if (!aside) return []
        const buttons = Array.from(aside.querySelectorAll('a, button')).filter(
          (el) => el.getBoundingClientRect().width > 0,
        )
        return buttons.map((el) => {
          const rect = el.getBoundingClientRect()
          return Math.round(rect.left + rect.width / 2)
        })
      })
      expect(iconCenters.length).toBeGreaterThan(2)
      const minCenter = Math.min(...iconCenters)
      const maxCenter = Math.max(...iconCenters)
      expect(maxCenter - minCenter).toBeLessThanOrEqual(1)
    }
  })
})
