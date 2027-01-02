import type { LicenseActivationPreviewDTO } from '@rastrokit/application'
import { BrowserWindow, dialog, type MessageBoxOptions } from 'electron'

import type { ILicenseActivationPrompt } from './LicenseActivationLinkService'

const CANCEL_BUTTON_INDEX = 0
const CONFIRM_BUTTON_INDEX = 1
const ORIGIN_WARNING =
  'Continue apenas se foi você quem abriu o link, pelo e-mail ou pelo site do Rastro.'

function buildMessageBox(
  preview: LicenseActivationPreviewDTO,
): MessageBoxOptions {
  const sharedOptions: MessageBoxOptions = {
    type: 'question',
    title: 'Rastro Plus',
    message: 'Ativar o Rastro Plus neste computador?',
    detail: `Um link pediu para ativar a licença ${preview.licenseKeyMasked}.\n\n${ORIGIN_WARNING}`,
    buttons: ['Cancelar', 'Ativar licença'],
    defaultId: CANCEL_BUTTON_INDEX,
    cancelId: CANCEL_BUTTON_INDEX,
    noLink: true,
  }
  if (preview.kind !== 'replaces_license') return sharedOptions

  return {
    ...sharedOptions,
    type: 'warning',
    message: 'Substituir a licença do Rastro Plus?',
    detail: `Este computador usa a licença ${preview.currentLicenseKeyMasked}. Um link pediu para trocá-la pela licença ${preview.licenseKeyMasked}.\n\n${ORIGIN_WARNING}`,
    buttons: ['Cancelar', 'Substituir licença'],
  }
}

export class ElectronLicenseActivationPrompt implements ILicenseActivationPrompt {
  constructor(private readonly getParentWindow: () => BrowserWindow | null) {}

  async confirm(preview: LicenseActivationPreviewDTO): Promise<boolean> {
    const options = buildMessageBox(preview)
    const parentWindow = this.getParentWindow()
    if (parentWindow === null || parentWindow.isDestroyed()) {
      const answer = await dialog.showMessageBox(options)
      return answer.response === CONFIRM_BUTTON_INDEX
    }

    const answer = await dialog.showMessageBox(parentWindow, options)
    return answer.response === CONFIRM_BUTTON_INDEX
  }
}
