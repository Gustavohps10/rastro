import type { LocalCommandRequest } from '@rastrokit/application'

import { expect, test } from './fixtures/electron-fixture'
import seedWorkspaces from './fixtures/seed-workspaces.json' with { type: 'json' }

test.use({ openWidgetInTest: true })

test('reopens each agent attempt and displays output, failures, and the prepared command', async ({
  electronApp,
  page,
}) => {
  const workspace = seedWorkspaces.workspaces.find(
    (item) => item.name === 'TESTE',
  )
  if (!workspace) throw new Error('CONNECTED_FIXTURE_WORKSPACE_NOT_FOUND')

  await electronApp.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('LOCAL_COMMAND_RUN')
    ipcMain.handle(
      'LOCAL_COMMAND_RUN',
      async (event, input: LocalCommandRequest) => {
        if (input.executable === 'missing-fixture-cli') {
          return {
            isSuccess: false,
            statusCode: 404,
            error: 'Executable not found',
          }
        }
        if (input.executable === 'claude') {
          return {
            isSuccess: true,
            statusCode: 200,
            data: {
              exitCode: 1,
              stderr: '',
              stdout: JSON.stringify({
                type: 'result',
                is_error: true,
                result:
                  'Your workspace disabled the selected model. Choose another model.',
              }),
            },
          }
        }
        if (input.executable === 'fixture-empty-close') {
          return {
            isSuccess: true,
            statusCode: 200,
            data: {
              exitCode: 0,
              stderr: '',
              stdout: JSON.stringify({
                kind: 'time_suggestions',
                markdown: 'Analisei os eventos do dia como contexto.',
                suggestions: [],
              }),
            },
          }
        }

        await new Promise<void>((resolve) => {
          ipcMain.once('e2e:finish-agent-command', () => resolve())
          event.sender.send('local-commands:progress', {
            runId: input.runId,
            stage: 'started',
          })
        })
        return {
          isSuccess: true,
          statusCode: 200,
          data: {
            exitCode: 0,
            stderr: '',
            stdout: JSON.stringify({
              kind: 'markdown',
              markdown: 'Daily de validação concluída.',
              suggestions: [],
            }),
          },
        }
      },
    )
  })

  await page.evaluate((workspaceId) => {
    const actions = [
      {
        id: 'fixture-daily',
        name: 'Daily de teste',
        command: 'fixture-cli --local',
      },
      {
        id: 'fixture-missing',
        name: 'CLI de teste ausente',
        command: 'missing-fixture-cli',
      },
      { id: 'fixture-cli-error', name: 'Erro de teste', command: 'claude' },
      {
        id: 'fixture-empty',
        name: 'Fechamento de teste',
        command: 'fixture-empty-close',
      },
      {
        id: 'fixture-widget',
        name: 'Daily do widget',
        command: 'fixture-cli --widget',
      },
    ].map((action) => ({
      ...action,
      prompt: 'Contexto de teste',
      description: '',
      isBuiltin: false,
    }))
    localStorage.setItem(
      `rastro:agent-actions:v1:${workspaceId}`,
      JSON.stringify(actions),
    )
    location.hash = `#/workspaces/${workspaceId}/time-entries`
  }, workspace.id)

  const menu = page.getByRole('button', { name: 'Agentes e comandos de IA' })
  const dialog = page.getByRole('dialog')
  await menu.click()
  await page
    .getByRole('button', { name: 'Configurar agentes e comandos', exact: true })
    .click()
  await dialog
    .getByRole('button', { name: 'Daily de teste', exact: true })
    .click()
  await dialog.getByLabel('Instruções para o agente').fill('Rascunho de prévia')
  await dialog.getByRole('button', { name: 'Gerar prévia' }).click()
  await expect(
    dialog.getByText('Prévia do stdin', { exact: true }),
  ).toBeVisible()
  await expect(dialog.locator('pre')).toContainText('Rascunho de prévia')
  await dialog.getByRole('button', { name: 'Ver comando completo' }).click()
  await expect(
    dialog.getByRole('button', { name: 'Copiar comando', exact: true }),
  ).toBeVisible()
  await expect(dialog.locator('pre').nth(1)).toBeVisible()
  await expect(dialog).toHaveCSS('border-top-left-radius', '6px')
  expect(
    await dialog
      .locator('pre')
      .evaluateAll((blocks) =>
        blocks.every((block) => block.scrollWidth <= block.clientWidth + 1),
      ),
  ).toBe(true)
  await dialog
    .getByLabel('Instruções para o agente')
    .fill('Rascunho modificado')
  await expect(
    dialog.getByRole('button', { name: 'Ver comando completo' }),
  ).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()

  await menu.click()
  await page.getByRole('button', { name: /Daily de teste/ }).click()
  await expect(dialog.getByRole('status')).toContainText(
    'Agente analisando o contexto',
  )
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click()
  await menu.click()
  await page
    .getByRole('button', { name: 'Daily de teste', exact: true })
    .click()
  await expect(dialog.getByRole('status')).toContainText(
    'Agente analisando o contexto',
  )
  await electronApp.evaluate(({ ipcMain }) =>
    ipcMain.emit('e2e:finish-agent-command'),
  )
  await expect(dialog.getByText('Daily de validação concluída.')).toBeVisible()
  await dialog.getByRole('tab', { name: 'Prévia', exact: true }).click()
  await expect(dialog.locator('pre')).toContainText('Contexto de teste')
  await dialog.getByRole('tab', { name: 'Comando', exact: true }).click()
  await expect(
    dialog.getByRole('button', { name: 'Copiar comando', exact: true }),
  ).toBeVisible()
  await expect(dialog.getByText(/Contexto de teste/)).toBeVisible()
  await page.keyboard.press('Escape')

  await menu.click()
  await page.getByRole('button', { name: /CLI de teste ausente/ }).click()
  await expect(dialog.getByRole('alert')).toContainText('CLI não encontrada')
  await expect(dialog.getByRole('alert')).toContainText('Executable not found')
  await expect(
    dialog.getByRole('button', { name: 'Ver como instalar' }),
  ).toBeVisible()
  await dialog.getByRole('tab', { name: 'Comando', exact: true }).click()
  await expect(
    dialog.getByRole('button', { name: 'Copiar comando', exact: true }),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click()

  await menu.click()
  await page.getByRole('button', { name: /Erro de teste/ }).click()
  await expect(dialog.getByRole('alert')).toContainText(
    'Your workspace disabled the selected model. Choose another model.',
  )
  await expect(dialog.getByRole('alert')).toContainText('Código de saída 1')
  await dialog.getByRole('tab', { name: 'Comando', exact: true }).click()
  await expect(dialog.getByText('Saída técnica', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click()

  await menu.click()
  await page.getByRole('button', { name: /Fechamento de teste/ }).click()
  await expect(
    dialog.getByText(/Nenhum intervalo medido ficou disponível/),
  ).toBeVisible()
  await expect(
    dialog.getByText('Analisei os eventos do dia como contexto.'),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  await menu.click()
  await page
    .getByRole('button', {
      name: 'Ver resposta de Daily de teste',
      exact: true,
    })
    .click()
  await expect(dialog.getByText('Daily de validação concluída.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  const widget = electronApp
    .windows()
    .find((candidate) => candidate.url().includes('/widgets/timer'))
  if (!widget) throw new Error('WIDGET_WINDOW_NOT_FOUND')
  await widget.evaluate((workspaceId) => {
    location.hash = `#/workspaces/${workspaceId}/widgets/timer`
  }, workspace.id)
  const mainWindow = await electronApp.browserWindow(page)
  await mainWindow.evaluate((window) => window.hide())
  const widgetMenu = widget.getByRole('button', {
    name: 'Agentes e comandos de IA',
  })
  const widgetDialog = widget.getByRole('dialog')
  await widgetMenu.click()
  await widget
    .getByRole('button', {
      name: 'Ver resposta de CLI de teste ausente',
      exact: true,
    })
    .click()
  await expect(widgetDialog.getByRole('alert')).toContainText(
    'CLI não encontrada',
  )
  expect(await mainWindow.evaluate((window) => window.isVisible())).toBe(false)
  await widget.keyboard.press('Escape')
  await expect(widgetDialog).toBeHidden()

  await page.evaluate(() => {
    location.hash = '#/workspaces'
  })
  await expect(menu).toBeHidden()
  await widgetMenu.click()
  await widget.getByRole('button', { name: /Daily do widget/ }).click()
  await expect(widgetDialog.getByRole('status')).toContainText(
    'Agente analisando o contexto',
  )
  expect(await mainWindow.evaluate((window) => window.isVisible())).toBe(false)
  await widgetDialog
    .getByRole('button', { name: 'Fechar', exact: true })
    .click()
  await expect(widgetDialog).toBeHidden()

  await mainWindow.evaluate((window) => window.show())
  await page.evaluate((workspaceId) => {
    location.hash = `#/workspaces/${workspaceId}/time-entries`
  }, workspace.id)
  await menu.click()
  await page
    .getByRole('button', { name: 'Daily do widget', exact: true })
    .click()
  await expect(dialog.getByRole('status')).toContainText(
    'Agente analisando o contexto',
  )
  await electronApp.evaluate(({ ipcMain }) =>
    ipcMain.emit('e2e:finish-agent-command'),
  )
  await expect(dialog.getByText('Daily de validação concluída.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  await widgetMenu.click()
  await widget
    .getByRole('button', {
      name: 'Ver resposta de Daily do widget',
      exact: true,
    })
    .click()
  await expect(
    widgetDialog.getByText('Daily de validação concluída.'),
  ).toBeVisible()
  await widgetDialog.getByRole('tab', { name: 'Comando', exact: true }).click()
  await expect(
    widgetDialog.getByRole('button', { name: 'Copiar comando', exact: true }),
  ).toBeVisible()
  await expect(
    widgetDialog.getByText(/fixture-cli --widget/).first(),
  ).toBeVisible()
})
