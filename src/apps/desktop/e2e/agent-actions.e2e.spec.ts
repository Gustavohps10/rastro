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
  await dialog.getByRole('button', { name: 'Ver comando completo' }).click()
  await expect(
    dialog.getByRole('button', { name: 'Copiar comando', exact: true }),
  ).toBeVisible()
  await expect(dialog.locator('pre').first()).toContainText(
    'Rascunho de prévia',
  )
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
  await expect(dialog.locator('pre').first()).toContainText(
    'Rascunho modificado',
  )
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
  await dialog.getByRole('tab', { name: 'Comando', exact: true }).click()
  await expect(
    dialog.getByRole('button', { name: 'Copiar comando', exact: true }),
  ).toBeVisible()
  await dialog
    .getByRole('button', { name: 'Entrada enviada (stdin)', exact: true })
    .click()
  await expect(dialog.locator('pre').nth(1)).toContainText('Contexto de teste')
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
  await expect(dialog.getByText(/fixture-cli --widget/).first()).toBeVisible()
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
})

test('exibe perguntas e opções do Claude mesmo com justificativa longa (> 400 chars) e reexecuta com respostas', async ({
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
        void event
        if (
          input.executable === 'claude' &&
          input.stdin.includes('jornada_batida')
        ) {
          const secondPayload = {
            kind: 'markdown',
            markdown: 'Fechamento aplicado com as respostas do ponto.',
            suggestions: [],
            questions: [],
          }
          return {
            isSuccess: true,
            statusCode: 200,
            data: {
              exitCode: 0,
              stderr: '',
              stdout: JSON.stringify({
                type: 'result',
                is_error: false,
                result: JSON.stringify(secondPayload),
                structured_output: secondPayload,
              }),
            },
          }
        }

        const longReason =
          '#81290 (atribuída a outra pessoa, Aguardando Revisão): só janelas abertas (10:33 a 10:55 e 11:10 a 11:27), sem ação sua. #81822 (de terceiro): abertura de cerca de 5 min (08:22 a 08:27). #76596 (sua, Em Teste): janela de cerca de 10 min sem número da tarefa (11:02 a 11:12). #81610 (Validada, sem atualização hoje): sessões de chat de cerca de 1h (12:17 a 12:22, 14:15 a 14:24, 17:41 a 18:11). As conversas com colegas no Discord também não têm tarefa associada.'

        const firstPayload = {
          kind: 'time_suggestions',
          markdown:
            'O fechamento ainda não foi montado porque faltam duas respostas.',
          suggestions: [],
          questions: [
            {
              id: 'q1',
              prompt: 'Como considerar o ponto de hoje (28/12)?',
              reason: 'As quatro batidas estão completas.',
              options: [
                {
                  id: 'q1o1',
                  label: 'Fechar dentro da jornada batida',
                  value: 'jornada_batida',
                },
              ],
              allowCustomAnswer: true,
            },
            {
              id: 'q2',
              prompt:
                'Tarefas com pouca evidência de atuação hoje: como devo tratar?',
              reason: longReason,
              options: [
                {
                  id: 'q2o1',
                  label: 'Descartar essas tarefas (foram só consultas rápidas)',
                  value: 'descartar_suspeitas',
                },
                {
                  id: 'q2o2',
                  label: 'Agrupar tudo em Apoio',
                  value: 'agrupar_apoio',
                },
              ],
              allowCustomAnswer: true,
            },
          ],
        }

        return {
          isSuccess: true,
          statusCode: 200,
          data: {
            exitCode: 0,
            stderr: '',
            stdout: [
              JSON.stringify({ type: 'system', subtype: 'init' }),
              JSON.stringify({
                type: 'result',
                is_error: false,
                result: JSON.stringify(firstPayload),
                structured_output: firstPayload,
              }),
            ].join('\n'),
          },
        }
      },
    )
  })

  await page.evaluate((workspaceId) => {
    const actions = [
      {
        id: 'claude-clarify',
        name: 'Fechar com Claude',
        command: 'claude --model claude-haiku-5-5',
        prompt: 'Prepare o fechamento para {{date}}',
        description: '',
        isBuiltin: false,
      },
    ]
    localStorage.setItem(
      `rastro:agent-actions:v1:${workspaceId}`,
      JSON.stringify(actions),
    )
    location.hash = `#/workspaces/${workspaceId}/time-entries`
  }, workspace.id)

  const menu = page.getByRole('button', { name: 'Agentes e comandos de IA' })
  const dialog = page.getByRole('dialog')

  await menu.click()
  await page.getByRole('button', { name: /Fechar com Claude/ }).click()

  const questionsSection = dialog.getByRole('region', {
    name: 'Perguntas de esclarecimento da IA',
  })
  await expect(questionsSection).toBeVisible({ timeout: 10000 })
  await expect(
    questionsSection.getByText('Como considerar o ponto de hoje (28/12)?'),
  ).toBeVisible()
  await expect(
    questionsSection.getByText(
      'Tarefas com pouca evidência de atuação hoje: como devo tratar?',
    ),
  ).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: 'Copiar tudo', exact: true }),
  ).toHaveCount(0)

  await questionsSection
    .getByRole('button', { name: 'Fechar dentro da jornada batida' })
    .click()
  await questionsSection
    .getByRole('button', { name: 'Responder e reanalisar', exact: true })
    .click()

  await expect(
    dialog.getByText('Fechamento aplicado com as respostas do ponto.'),
  ).toBeVisible({ timeout: 10000 })
})

test('permite responder pergunta de tarefa recorrente encerrada deixando sugestão sem tarefa no Fechar dia', async ({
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
        void event
        if (input.stdin.includes('deixar_sem_tarefa')) {
          const secondPayload = {
            kind: 'time_suggestions',
            markdown: 'Apoio preservado como sugestão pendente sem tarefa.',
            suggestions: [
              {
                blockId: 'window:09:00-09:45',
                blockIds: null,
                taskKey: null,
                activityId: null,
                description:
                  'Apoio técnico e alinhamentos com o time no Discord',
                reason:
                  'Tarefa habitual de apoio concluída; usuário escolheu deixar pendente.',
                operation: 'create',
                targetEntryId: null,
                localStart: '09:00',
                localEnd: '09:45',
              },
            ],
            questions: [],
          }

          return {
            isSuccess: true,
            statusCode: 200,
            data: {
              exitCode: 0,
              stderr: '',
              stdout: JSON.stringify({
                type: 'result',
                is_error: false,
                result: JSON.stringify(secondPayload),
                structured_output: secondPayload,
              }),
            },
          }
        }

        const firstPayload = {
          kind: 'time_suggestions',
          markdown:
            'A tarefa habitual de apoio está concluída. Escolha onde apontar.',
          suggestions: [],
          questions: [
            {
              id: 'q-support',
              prompt:
                'A tarefa habitual de Apoio está concluída. Como deseja registrar os 45 min de alinhamento no Discord?',
              reason:
                'Há atividade de apoio no dia, mas não há outra tarefa aberta vinculada.',
              options: [
                {
                  id: 'opt-taskless',
                  label: 'Deixar sem tarefa (salvar como sugestão pendente)',
                  value: 'deixar_sem_tarefa',
                },
              ],
              allowCustomAnswer: true,
            },
          ],
        }

        return {
          isSuccess: true,
          statusCode: 200,
          data: {
            exitCode: 0,
            stderr: '',
            stdout: JSON.stringify({
              type: 'result',
              is_error: false,
              result: JSON.stringify(firstPayload),
              structured_output: firstPayload,
            }),
          },
        }
      },
    )
  })

  await page.evaluate((workspaceId) => {
    const actions = [
      {
        id: 'claude-taskless',
        name: 'Fechar apoio',
        command: 'claude --model claude-haiku-5-5',
        prompt: 'Prepare o fechamento para {{date}}',
        description: '',
        isBuiltin: false,
      },
    ]
    localStorage.setItem(
      `rastro:agent-actions:v1:${workspaceId}`,
      JSON.stringify(actions),
    )
    location.hash = `#/workspaces/${workspaceId}/time-entries`
  }, workspace.id)

  const menu = page.getByRole('button', { name: 'Agentes e comandos de IA' })
  const dialog = page.getByRole('dialog')

  await menu.click()
  await page.getByRole('button', { name: /Fechar apoio/ }).click()

  const questionsSection = dialog.getByRole('region', {
    name: 'Perguntas de esclarecimento da IA',
  })
  await expect(questionsSection).toBeVisible({ timeout: 10000 })
  await questionsSection
    .getByRole('button', {
      name: 'Deixar sem tarefa (salvar como sugestão pendente)',
    })
    .click()
  await questionsSection
    .getByRole('button', { name: 'Responder e reanalisar', exact: true })
    .click()

  await expect(dialog.getByText('Selecione uma tarefa (pendente)')).toBeVisible(
    { timeout: 10000 },
  )
  await expect(
    dialog.getByLabel('Aplicar diretamente como apontamentos do dia'),
  ).not.toBeChecked()

  const saveBtn = dialog.getByRole('button', {
    name: 'Salvar 1 sugestão(ões)',
    exact: true,
  })
  await expect(saveBtn).toBeEnabled()
  await saveBtn.click()
  await expect(dialog).toBeHidden({ timeout: 10000 })

  await expect(page.getByText('Selecione uma tarefa').first()).toBeVisible({
    timeout: 10000,
  })
})
