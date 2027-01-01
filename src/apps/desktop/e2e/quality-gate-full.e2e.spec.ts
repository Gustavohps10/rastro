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

async function selectQualityGateModel(
  page: Page,
  modelLabel: RegExp,
): Promise<void> {
  const trigger = page.getByTestId('quality-gate-model-select')
  await expect(trigger).toBeVisible({ timeout: 10000 })
  await trigger.click()

  const option = page
    .getByRole('option', { name: optionPattern(modelLabel) })
    .first()
  await expect(option).toBeVisible({ timeout: 5000 })
  await option.click()
}

function optionPattern(pattern: RegExp): RegExp {
  return pattern
}

async function openFirstEntryEditMode(page: Page): Promise<void> {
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
  await expect(
    page.locator('[data-testid="time-entry-comment-input"]').first(),
  ).toBeVisible({ timeout: 5000 })
}

async function editFirstEntryComment(
  page: Page,
  nextComment: string,
): Promise<void> {
  await openFirstEntryEditMode(page)

  const commentInput = page
    .locator('[data-testid="time-entry-comment-input"]')
    .first()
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

test.describe('E2E Completo - Quality Gate com Fake DataSource', () => {
  test('percorre todas as categorias, valida campos desabilitados visíveis, modelo próprio e guarda de rascunho', async ({
    page,
  }) => {
    await openFirstConnectedWorkspace(page)
    await page.getByTestId('time-entries-quality-gate-btn').click()
    await expect(page.getByTestId('quality-gate-settings')).toBeVisible({
      timeout: 10000,
    })

    // Regra desligada mantém parâmetros visíveis porém desabilitados
    const privacyRule = page.getByTestId(
      'quality-gate-rule-privacy-forbidden-patterns',
    )
    await expect(privacyRule.locator('input').first()).toBeDisabled()

    // Navega por todas as categorias
    for (const categoryId of [
      'privacy',
      'time',
      'tasks',
      'behavior',
      'simulator',
      'json',
    ]) {
      await page.getByTestId(`quality-gate-category-${categoryId}`).click()
    }

    // Em Comportamento e IA, campo de justificativa mínima fica visível quando habilitado ou desabilitado
    await page.getByTestId('quality-gate-category-behavior').click()
    await expect(page.locator('#enforcement-min-override-reason')).toBeVisible()

    // Cria e exclui modelo próprio via + Novo modelo
    await page.getByTestId('quality-gate-new-model-btn').click()
    await page
      .getByTestId('quality-gate-new-model-name-input')
      .fill('Contrato E2E')
    await page.getByTestId('quality-gate-confirm-new-model-btn').click()

    const deleteCustomBtn = page.getByRole('button', {
      name: 'Excluir modelo Contrato E2E',
    })
    await expect(deleteCustomBtn).toBeVisible({ timeout: 5000 })
    await deleteCustomBtn.click()

    // Valida switch Validação ativa e botão Descartar alterações
    const enabledSwitch = page.getByTestId('quality-gate-enabled-switch')
    await expect(enabledSwitch).toBeVisible()
    await enabledSwitch.click()
    await expect(page.getByTestId('quality-gate-save-btn')).toBeEnabled({
      timeout: 5000,
    })
    await page.getByTestId('quality-gate-discard-btn').click()
    await expect(page.getByTestId('quality-gate-save-btn')).toBeDisabled({
      timeout: 5000,
    })

    // Guarda de rascunho ao tentar trocar para DataSource sem salvar
    await selectQualityGateModel(page, /Moderado/i)
    const connBtn = page
      .locator('[data-testid^="quality-gate-scope-connection-"]')
      .first()
    await expect(connBtn).toBeVisible({ timeout: 5000 })
    await connBtn.click()

    await expect(
      page.getByText('Descartar alterações não salvas?'),
    ).toBeVisible({ timeout: 5000 })
    await page.getByTestId('quality-gate-confirm-discard-scope-btn').click()

    await expect(page.getByTestId('quality-gate-inheriting-badge')).toBeVisible(
      { timeout: 5000 },
    )
  })

  test('usa metadados reais nos multiselects e no simulador com Retestar e Limpar', async ({
    page,
  }) => {
    await openFirstConnectedWorkspace(page)
    await page.getByTestId('time-entries-quality-gate-btn').click()
    await selectQualityGateModel(page, /Rigoroso/i)
    const saveBtn = page.getByTestId('quality-gate-save-btn')
    await saveBtn.click()
    await expect(saveBtn).toBeDisabled({ timeout: 10000 })

    // Tarefas e prazos: liga Status bloqueados e abre MetadataMultiSelect com opções reais
    await page.getByTestId('quality-gate-category-tasks').click()
    await page
      .getByTestId('quality-gate-rule-switch-disallow-task-statuses')
      .click()
    const statusTrigger = page.locator('#rule-blocked-statuses')
    await expect(statusTrigger).toBeEnabled({ timeout: 5000 })
    await statusTrigger.click()
    await expect(page.getByLabel('Buscar em Status bloqueados')).toBeVisible()
    await page.keyboard.press('Escape')

    // Simulador: MetadataSingleSelect para Atividade, Status, Projeto + Retestar + Limpar
    await page.getByTestId('quality-gate-category-simulator').click()
    await expect(page.getByTestId('quality-gate-sim-activity')).toBeVisible()
    await expect(page.getByTestId('quality-gate-sim-task-status')).toBeVisible()
    await expect(page.getByTestId('quality-gate-sim-project')).toBeVisible()
    await expect(page.getByTestId('quality-gate-sim-date')).toBeVisible()

    await page.getByRole('button', { name: 'Exemplo com erro' }).click()
    await expect(page.getByTestId('quality-gate-sim-findings')).toBeVisible()
    await expect(
      page.getByTestId('quality-gate-sim-retest-timestamp'),
    ).toContainText('Teste #1')

    await page.getByRole('button', { name: 'Exemplo válido' }).click()
    await expect(
      page.getByTestId('quality-gate-sim-retest-timestamp'),
    ).toContainText('Teste #2')

    await page.getByTestId('quality-gate-sim-retest-btn').click()
    await expect(
      page.getByTestId('quality-gate-sim-retest-timestamp'),
    ).toContainText('Teste #3')

    await page.getByTestId('quality-gate-sim-reset-btn').click()
    await expect(page.getByTestId('quality-gate-sim-comments')).toHaveValue('')
  })

  test('bloqueia múltiplos critérios com regex agnóstica sem enviar ao fake-db, preserva Sync em edição e sincroniza após correção', async ({
    page,
  }) => {
    await openFirstConnectedWorkspace(page)
    await page.getByTestId('time-entries-quality-gate-btn').click()
    await page.getByTestId('quality-gate-category-json').click()

    const customAgnosticPolicy = JSON.stringify(
      {
        schemaVersion: 1,
        id: 'agn-regex-policy',
        name: 'Política Regex Agnóstica',
        description: 'Valida custom_regex e padrões /regex/i sem termos fixos',
        enabled: true,
        enforcement: {
          blockPushOnError: true,
          allowOverrideWithReason: true,
          minOverrideReasonLength: 10,
          injectIntoAiDayClose: true,
        },
        rules: {
          'require-comment': { severity: 'error', exemptActivities: [] },
          'min-comment-length': {
            severity: 'error',
            minChars: 15,
            exemptUnderMinutes: 0,
            exemptActivities: [],
          },
          'forbidden-vague-terms': {
            severity: 'error',
            exactTerms: ['/^\\s*ajustes?\\s*$/i'],
            minContextWords: 3,
            exemptActivities: [],
          },
          'privacy-forbidden-patterns': {
            severity: 'error',
            blockFilePaths: true,
            blockUrls: true,
            blockCommitHashes: true,
            blockSqlPatterns: true,
            customBlockedTerms: ['/token_[a-z0-9]+/i'],
          },
          'require-task-reference': {
            severity: 'error',
            patternKind: 'custom_regex',
            customRegex: 'FAKE-\\d+',
            exemptActivities: [],
          },
        },
        overrides: [],
      },
      null,
      2,
    )

    await page
      .getByTestId('quality-gate-json-textarea')
      .fill(customAgnosticPolicy)
    await expect(page.getByTestId('quality-gate-json-errors')).toHaveCount(0)
    await page.getByTestId('quality-gate-apply-json-btn').click()
    const saveBtn = page.getByTestId('quality-gate-save-btn')
    await saveBtn.click()
    await expect(saveBtn).toBeDisabled({ timeout: 10000 })

    // Exercita TagListInput na aba Descrição e privacidade com /regex/i
    await page.getByTestId('quality-gate-category-privacy').click()
    const customTermsInput = page.locator('#rule-privacy-custom-terms')
    await customTermsInput.fill('/secret_[0-9]+/i')
    await customTermsInput.press('Enter')
    const removeRegexChipBtn = page.getByRole('button', {
      name: 'Remover /secret_[0-9]+/i',
    })
    await expect(removeRegexChipBtn).toBeVisible({ timeout: 5000 })
    await removeRegexChipBtn.click()
    await expect(removeRegexChipBtn).toHaveCount(0)
    await page.getByTestId('quality-gate-discard-btn').click()
    await expect(saveBtn).toBeDisabled({ timeout: 5000 })

    await navigateBackToTimeEntries(page)

    const before = await readFakeDiagnostics(page)
    const blockedComment = 'Ajuste token_segredo99'

    await editFirstEntryComment(page, blockedComment)

    // Coluna QG mostra bloqueio; coluna Sync mostra retenção (sem enviar ao fake-db)
    const firstRowActions = page
      .locator('[data-testid="time-entry-actions-trigger"]')
      .first()
    const firstRowTr = page
      .locator('tbody tr', { has: firstRowActions })
      .first()

    await expect(
      firstRowTr.getByTestId('quality-gate-cell-blocked'),
    ).toBeVisible({ timeout: 15000 })
    await expect(
      firstRowTr.getByTestId('sync-status-quality-gate-blocked'),
    ).toBeVisible({ timeout: 15000 })

    const duringBlock = await readFakeDiagnostics(page)
    expect(duringBlock.updateAttempts).toBe(before.updateAttempts)

    // Em modo de edição antes de salvar, não aparece botão verde prematuro Reenviar
    await openFirstEntryEditMode(page)
    const commentInput = page
      .locator('[data-testid="time-entry-comment-input"]')
      .first()
    const validComment =
      'FAKE-404 Implementação completa da regra de validação agnóstica'
    await commentInput.fill(validComment)

    await expect(page.getByTestId('sync-status-retry-button')).toHaveCount(0)

    await commentInput.press('Enter')
    const rowSaveBtn = page
      .locator('[data-testid="time-entry-save-btn"]')
      .first()
    await rowSaveBtn.click()
    await expect(rowSaveBtn).not.toBeVisible({ timeout: 10000 })

    // Após salvar, a linha editada sai do bloqueio e sincroniza no fake-db
    await expect(
      firstRowTr.getByTestId('quality-gate-cell-blocked'),
    ).toHaveCount(0, { timeout: 15000 })
    await expect(firstRowTr.getByTestId('quality-gate-cell-pass')).toBeVisible({
      timeout: 15000,
    })

    await expect
      .poll(
        async () => {
          const current = await readFakeDiagnostics(page)
          return (
            current.updateAttempts >= before.updateAttempts + 1 &&
            current.entries.some((entry) => entry.comments === validComment)
          )
        },
        { timeout: 30000 },
      )
      .toBe(true)

    await expect(syncStatusIndicator(page, 'synced')).toBeVisible({
      timeout: 20000,
    })
  })

  test('gerencia herança DataSource -> Própria -> Herda e libera bloqueio via Quick-Fix de referência', async ({
    page,
  }) => {
    await openFirstConnectedWorkspace(page)
    await page.getByTestId('time-entries-quality-gate-btn').click()

    await selectQualityGateModel(page, /Moderado/i)
    const saveBtn = page.getByTestId('quality-gate-save-btn')
    await saveBtn.click()
    await expect(saveBtn).toBeDisabled({ timeout: 10000 })

    // Personaliza especificamente no DataSource conectado
    const connBtn = page
      .locator('[data-testid^="quality-gate-scope-connection-"]')
      .first()
    await connBtn.click()
    await expect(page.getByTestId('quality-gate-inheriting-badge')).toBeVisible(
      { timeout: 5000 },
    )

    await page.getByTestId('quality-gate-inherit-switch').click()
    await expect(page.getByTestId('quality-gate-inheriting-badge')).toHaveCount(
      0,
    )

    // Ativa referência obrigatória (#1234) só neste DataSource
    await page
      .getByTestId('quality-gate-rule-switch-require-task-reference')
      .click()
    const severityTrigger = page.getByTestId(
      'quality-gate-rule-severity-require-task-reference',
    )
    await severityTrigger.click()
    await page.getByRole('option', { name: 'Bloquear envio' }).click()

    await saveBtn.click()
    await expect(saveBtn).toBeDisabled({ timeout: 10000 })
    await expect(connBtn).toContainText('Própria', { timeout: 5000 })

    // Volta a herdar -> deve remover override
    await page.getByTestId('quality-gate-inherit-switch').click()
    await expect(connBtn).toContainText('Herda', { timeout: 5000 })

    // Ativa require-task-reference como Bloquear envio no Workspace (Moderado) e testa Quick-Fix prefix_task_reference
    await page.getByTestId('quality-gate-scope-workspace').click()
    await page
      .getByTestId('quality-gate-rule-switch-require-task-reference')
      .click()
    const wsRefSeverityTrigger = page.getByTestId(
      'quality-gate-rule-severity-require-task-reference',
    )
    await wsRefSeverityTrigger.click()
    await page.getByRole('option', { name: 'Bloquear envio' }).click()
    await saveBtn.click()
    await expect(saveBtn).toBeDisabled({ timeout: 10000 })

    await navigateBackToTimeEntries(page)

    const before = await readFakeDiagnostics(page)
    await editFirstEntryComment(
      page,
      'Implementação completa de validação pré-envio sem identificador',
    )

    const firstRowActions = page
      .locator('[data-testid="time-entry-actions-trigger"]')
      .first()
    const firstRowTr = page
      .locator('tbody tr', { has: firstRowActions })
      .first()
    const blockedCell = firstRowTr.getByTestId('quality-gate-cell-blocked')
    await expect(blockedCell).toBeVisible({ timeout: 15000 })

    const whileBlocked = await readFakeDiagnostics(page)
    expect(whileBlocked.updateAttempts).toBe(before.updateAttempts)

    await blockedCell.getByTestId('quality-gate-blocked-badge').click()
    const prefixBtn = page.getByTestId(
      'quality-gate-quickfix-prefix_task_reference',
    )
    await expect(prefixBtn).toBeVisible({ timeout: 5000 })
    await prefixBtn.click()

    await expect
      .poll(
        async () => {
          const current = await readFakeDiagnostics(page)
          return current.updateAttempts >= before.updateAttempts + 1
        },
        { timeout: 30000 },
      )
      .toBe(true)

    await expect(syncStatusIndicator(page, 'synced')).toBeVisible({
      timeout: 20000,
    })
  })

  test('exercita todas as abas/regras restantes, multiselect real do fake-db, simulador com data retroativa/fim de semana e retém push sem HTTP', async ({
    page,
  }) => {
    await openFirstConnectedWorkspace(page)
    await page.getByTestId('time-entries-quality-gate-btn').click()

    await selectQualityGateModel(page, /Rigoroso/i)
    const saveBtn = page.getByTestId('quality-gate-save-btn')
    await saveBtn.click()
    await expect(saveBtn).toBeDisabled({ timeout: 10000 })

    // 1. Tempo e blocos: verifica todas as 6 regras + ajusta max-entry-duration para 45 min
    await page.getByTestId('quality-gate-category-time').click()
    for (const ruleId of [
      'min-entry-duration',
      'max-entry-duration',
      'rounding-increment',
      'max-daily-hours',
      'duplicate-entry-detection',
      'weekend-work-guard',
    ]) {
      await expect(
        page.getByTestId(`quality-gate-rule-${ruleId}`),
      ).toBeVisible()
    }
    await page.locator('#rule-max-entry-minutes').fill('45')

    // 2. Tarefas e prazos: seleciona status real sincronizado do datasource-fake
    await page.getByTestId('quality-gate-category-tasks').click()
    await page
      .getByTestId('quality-gate-rule-switch-disallow-task-statuses')
      .click()
    const statusTrigger = page.locator('#rule-blocked-statuses')
    await statusTrigger.click()
    const statusSearch = page.getByLabel('Buscar em Status bloqueados')
    await expect(statusSearch).toBeVisible()
    const statusPopover = page.locator('[data-slot="popover-content"]').last()
    const statusOptions = statusPopover.locator('button')
    const statusCount = await statusOptions.count()
    expect(statusCount).toBeGreaterThan(0)
    const chosenStatus =
      (await statusOptions.first().textContent())?.trim() ?? ''
    expect(chosenStatus.length).toBeGreaterThan(0)
    await statusOptions.first().click()
    await page.keyboard.press('Escape')

    // 3. Comportamento e IA: confirma que justificativa fica visível e desabilitada ao desligar switch
    await page.getByTestId('quality-gate-category-behavior').click()
    const overrideSwitch = page.getByLabel(
      'Permitir enviar mesmo assim com justificativa',
    )
    const minOverrideInput = page.locator('#enforcement-min-override-reason')
    await expect(minOverrideInput).toBeEnabled()
    await overrideSwitch.click()
    await expect(minOverrideInput).toBeVisible()
    await expect(minOverrideInput).toBeDisabled()
    await overrideSwitch.click()
    await expect(minOverrideInput).toBeEnabled()

    // 4. Testar regras: data retroativa + bloqueio por status + duração longa
    await page.getByTestId('quality-gate-category-simulator').click()
    await page
      .getByTestId('quality-gate-sim-comments')
      .fill('#999 Implementação completa para validar regras temporais')
    await page.getByTestId('quality-gate-sim-duration').fill('67')
    await page.getByTestId('quality-gate-sim-date').fill('2025-01-05')

    await page.getByTestId('quality-gate-sim-task-status').click()
    await page
      .locator('[data-slot="popover-content"]')
      .last()
      .getByRole('button', { name: chosenStatus })
      .first()
      .click()

    await page.getByTestId('quality-gate-sim-retest-btn').click()
    const findingsBox = page.getByTestId('quality-gate-sim-findings')
    await expect(findingsBox).toContainText('Bloco de tempo muito longo')
    await expect(findingsBox).toContainText('Duração fora do incremento')
    await expect(findingsBox).toContainText('Janela retroativa')
    await expect(findingsBox).toContainText('fim de semana')
    await expect(findingsBox).toContainText('Tarefa em status bloqueado')

    // Salva todas as regras e confirma bloqueio real sem push no fake-db
    await saveBtn.click()
    await expect(saveBtn).toBeDisabled({ timeout: 10000 })

    await navigateBackToTimeEntries(page)

    const before = await readFakeDiagnostics(page)
    await editFirstEntryComment(page, 'Sem id e em status/bloco inválido;')

    const firstRowActions = page
      .locator('[data-testid="time-entry-actions-trigger"]')
      .first()
    const firstRowTr = page
      .locator('tbody tr', { has: firstRowActions })
      .first()
    const blockedCell = firstRowTr.getByTestId('quality-gate-cell-blocked')
    await expect(blockedCell).toBeVisible({ timeout: 15000 })
    await expect(
      firstRowTr.getByTestId('sync-status-quality-gate-blocked'),
    ).toBeVisible({ timeout: 15000 })

    const whileBlocked = await readFakeDiagnostics(page)
    expect(whileBlocked.updateAttempts).toBe(before.updateAttempts)

    await blockedCell.getByTestId('quality-gate-blocked-badge').click()
    await expect(
      page.getByText('Retido pelas regras de qualidade'),
    ).toBeVisible()
  })
})
