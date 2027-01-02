import { describe, expect, it, vi } from 'vitest'

import { WindowReadyLicenseNotifier } from './LicenseNotifier'

describe('WindowReadyLicenseNotifier', () => {
  it('entrega uma vez, com a janela pronta, o aviso criado durante a abertura', () => {
    const showToast = vi.fn()
    const notifier = new WindowReadyLicenseNotifier({ showToast })

    notifier.showToast('warning', 'Chave removida', 'Licença')
    expect(showToast).not.toHaveBeenCalled()

    notifier.markWindowReady()
    notifier.markWindowReady()
    expect(showToast).toHaveBeenCalledTimes(1)
    expect(showToast).toHaveBeenCalledWith(
      'warning',
      'Chave removida',
      'Licença',
    )
  })

  it('repassa na hora os avisos criados depois da abertura', () => {
    const showToast = vi.fn()
    const notifier = new WindowReadyLicenseNotifier({ showToast })
    notifier.markWindowReady()

    notifier.showToast('success', 'Ativado', 'Licença')

    expect(showToast).toHaveBeenCalledTimes(1)
  })
})
