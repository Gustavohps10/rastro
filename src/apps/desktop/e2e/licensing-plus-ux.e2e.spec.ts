import sdkPackage from '../../sdk/package.json' with { type: 'json' }
import { expect, test } from './fixtures/electron-fixture'

const MASKED_KEY = 'd280c29-****-****-4186'

test.describe('Licensing and Plus UX', () => {
  test('shows semantic destructive notice when license is expired and preserves key actions', async ({
    electronApp,
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })

    await electronApp.evaluate(({ ipcMain }, keyMasked) => {
      ipcMain.removeHandler('LICENSING_GET_STATUS')
      ipcMain.handle('LICENSING_GET_STATUS', async () => ({
        isSuccess: true,
        statusCode: 200,
        data: {
          state: 'expired',
          tier: 'free',
          isPlusActive: false,
          licenseKeyMasked: keyMasked,
          currentPeriodEnd: '2026-12-01T12:00:00.000Z',
          lastVerifiedAt: '2026-11-30T12:00:00.000Z',
          entitlements: [],
        },
      }))
    }, MASKED_KEY)

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Configurações' }).click()
    await page.getByRole('button', { name: 'Rastro Plus' }).click()

    const badge = page.getByTestId('license-status-badge')
    await expect(badge).toHaveText('Expirada')

    const notice = page.getByTestId('license-notice')
    await expect(notice).toBeVisible()
    await expect(notice).toHaveAttribute('data-tone', 'destructive')
    await expect(notice).toContainText('prazo de uso do Plus terminou')

    await expect(page.getByText(MASKED_KEY)).toBeVisible()
    await expect(page.getByTestId('license-sync-btn')).toBeVisible()
    await expect(page.getByTestId('license-key-input')).toBeVisible()
    await expect(page.getByTestId('license-activate-btn')).toBeVisible()
  })

  test('shows offline warning notice when active license cannot reach the server', async ({
    electronApp,
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })

    await electronApp.evaluate(({ ipcMain }, keyMasked) => {
      ipcMain.removeHandler('LICENSING_GET_STATUS')
      ipcMain.handle('LICENSING_GET_STATUS', async () => ({
        isSuccess: true,
        statusCode: 200,
        data: {
          state: 'active',
          tier: 'plus',
          isPlusActive: true,
          licenseKeyMasked: keyMasked,
          currentPeriodEnd: '2027-02-02T12:00:00.000Z',
          offlineVerifyUntil: '2027-01-15T12:00:00.000Z',
          lastVerifiedAt: '2027-01-01T12:00:00.000Z',
          lastRefreshOutcome: 'offline',
          entitlements: ['plus_addons'],
        },
      }))
    }, MASKED_KEY)

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Configurações' }).click()
    await page.getByRole('button', { name: 'Rastro Plus' }).click()

    await expect(page.getByTestId('license-status-badge')).toHaveText(
      'Plus Ativo',
    )

    const notice = page.getByTestId('license-notice')
    await expect(notice).toHaveAttribute('data-tone', 'warning')
    await expect(notice).toContainText('Não foi possível conectar')
    await expect(page.getByText('Modo offline até:')).toBeVisible()
  })

  test('gates Plus addon updates with Ativar Plus CTA that opens Rastro Plus settings', async ({
    electronApp,
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const sdkVersion = sdkPackage.version

    await electronApp.evaluate(
      ({ ipcMain }, { apiVersion }) => {
        ipcMain.removeHandler('LICENSING_GET_STATUS')
        ipcMain.handle('LICENSING_GET_STATUS', async () => ({
          isSuccess: true,
          statusCode: 200,
          data: {
            state: 'inactive',
            tier: 'free',
            isPlusActive: false,
            entitlements: [],
          },
        }))

        ipcMain.removeHandler('ADDONS_LIST_INSTALLED')
        ipcMain.handle('ADDONS_LIST_INSTALLED', async () => ({
          isSuccess: true,
          statusCode: 200,
          data: [
            {
              id: 'rastrokit-discord',
              name: 'Discord Presence',
              version: '0.8.9',
              requiredApiVersion: `>=${apiVersion}`,
              capabilities: ['observer'],
              creator: 'Rastro',
              description: 'Presença no Discord.',
              path: '',
              logo: '',
              installed: true,
              downloads: 0,
              stars: 0,
              tier: 'plus',
            },
          ],
        }))

        ipcMain.removeHandler('ADDONS_LIST_AVAILABLE')
        ipcMain.handle('ADDONS_LIST_AVAILABLE', async () => ({
          isSuccess: true,
          statusCode: 200,
          data: [
            {
              id: 'rastrokit-discord',
              name: 'Discord Presence',
              version: '0.8.10',
              requiredApiVersion: `>=${apiVersion}`,
              capabilities: ['observer'],
              creator: 'Rastro',
              description: 'Presença no Discord.',
              path: '',
              logo: '',
              installed: false,
              downloads: 0,
              stars: 0,
              tier: 'plus',
              downloadUrl: 'http://127.0.0.1/unused.zip',
            },
          ],
        }))
      },
      { apiVersion: sdkVersion },
    )

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByTestId('trail-explore-addons-btn').click()
    await page.getByTestId('addons-manager-tab-updates').click()

    await expect(
      page.getByTestId('addon-update-plus-badge-rastrokit-discord'),
    ).toBeVisible()
    const activatePlusBtn = page.getByTestId(
      'addon-update-activate-plus-rastrokit-discord',
    )
    await expect(activatePlusBtn).toBeVisible()
    await activatePlusBtn.click()

    await expect(page.getByTestId('license-status-badge')).toHaveText(
      'Plano Gratuito',
    )
    await expect(page.getByTestId('license-key-input')).toBeVisible()
  })
})
