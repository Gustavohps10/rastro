export type LicenseNoticeType = 'success' | 'warning' | 'error'

export interface ILicenseNotifier {
  showToast(type: LicenseNoticeType, message: string, title: string): void
}

interface LicenseNotice {
  type: LicenseNoticeType
  message: string
  title: string
}

/**
 * Guarda os avisos criados antes de a janela principal abrir. A renovação da
 * abertura costuma terminar antes de existir uma tela para mostrá-los.
 */
export class WindowReadyLicenseNotifier implements ILicenseNotifier {
  private pendingNotices: LicenseNotice[] = []
  private isWindowReady = false

  constructor(private readonly notifier: ILicenseNotifier) {}

  showToast(type: LicenseNoticeType, message: string, title: string): void {
    if (!this.isWindowReady) {
      this.pendingNotices.push({ type, message, title })
      return
    }

    this.notifier.showToast(type, message, title)
  }

  markWindowReady(): void {
    this.isWindowReady = true
    const notices = this.pendingNotices
    this.pendingNotices = []

    for (const notice of notices)
      this.notifier.showToast(notice.type, notice.message, notice.title)
  }
}
