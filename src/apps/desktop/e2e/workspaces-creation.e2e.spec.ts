import { expect, test } from './fixtures/electron-fixture'

test('cria um workspace local em uma etapa e retoma a seleção após recarregar', async ({
  page,
}) => {
  await expect(
    page.getByRole('heading', { name: 'Seus workspaces' }),
  ).toBeVisible()
  await page
    .getByRole('button', { name: 'Criar workspace', exact: true })
    .click()

  const dialog = page.getByRole('dialog', { name: 'Novo workspace' })
  const name = `Workspace E2E ${Date.now()}`
  await dialog.getByRole('textbox', { name: 'Nome', exact: true }).fill(name)
  await dialog.getByRole('button', { name: 'Criar workspace' }).click()

  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('workspace-switcher-trigger')).toContainText(
    name,
  )
  await expect(page).toHaveURL(/#\/workspaces\/[^/]+\/time-entries$/)
  const workspaceUrl = page.url()

  await expect(page.getByTestId('workspace-content')).toBeVisible()
  await expect(page.getByTestId('time-entry-actions-trigger')).toHaveCount(0)

  await page.evaluate(() => {
    const entryUrl = new URL(window.location.href)
    entryUrl.hash = '/'
    window.history.replaceState(null, '', entryUrl)
  })
  await page.reload()
  await expect(page).toHaveURL(workspaceUrl)
  await expect(page.getByTestId('workspace-content')).toBeVisible()
})

test('abre o catálogo apenas quando a pessoa escolhe avançar no guia', async ({
  page,
}) => {
  await page
    .getByRole('button', { name: 'Criar workspace', exact: true })
    .click()
  const dialog = page.getByRole('dialog', { name: 'Novo workspace' })
  await dialog
    .getByRole('textbox', { name: 'Nome', exact: true })
    .fill('Workspace do guia')
  await dialog.getByRole('button', { name: 'Criar workspace' }).click()

  const helpBtn = page.getByTestId('titlebar-help-btn')
  const guide = page.getByRole('button', { name: 'Me guie' })
  const catalog = page.getByTestId('addons-manager-modal')
  const guideTitle = page.getByText('Conecte seu primeiro addon')
  await expect(guideTitle).toBeHidden()

  await helpBtn.click()
  await guide.click()
  await expect(guideTitle).toBeVisible()
  await page.getByRole('button', { name: 'Agora não' }).click()
  await expect(guideTitle).toBeHidden()
  await expect(catalog).toBeHidden()

  await helpBtn.click()
  await guide.click()
  await page.getByRole('button', { name: 'Abrir catálogo' }).click()
  await expect(guideTitle).toBeHidden()
  await expect(catalog.getByTestId('addons-manager-tab-browse')).toBeVisible()
})
