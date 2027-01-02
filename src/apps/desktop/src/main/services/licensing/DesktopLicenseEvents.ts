import type { LicensingStatusDTO } from '@rastrokit/application'
import { BrowserWindow, ipcMain, type IpcMainEvent } from 'electron'

import { IpcChannels } from '@/main/IpcChannels'
import type { AddonEventEmitter } from '@/main/services/addons/loader/AddonLoader'

import type { ILicenseRefreshSignals } from './LicenseRefreshScheduler'
import type { ILicenseStatusBroadcast } from './LicenseStatusPublisher'

/** Liga a renovação da licença às janelas e ao barramento de eventos do app. */
export class DesktopLicenseEvents
  implements ILicenseStatusBroadcast, ILicenseRefreshSignals
{
  constructor(private readonly systemEventEmitter: AddonEventEmitter) {}

  sendStatus(status: LicensingStatusDTO): void {
    for (const window of BrowserWindow.getAllWindows()) {
      if (window.isDestroyed()) continue
      window.webContents.send('licensing:updated', status)
    }
  }

  notifyAccessChanged(): void {
    this.systemEventEmitter.emit('licensing:changed')
  }

  subscribeSystemActive(handler: () => void): () => void {
    return this.systemEventEmitter.on('system:active', () => handler())
  }

  /** Todas as janelas enviam o sinal. A do runtime existe desde a abertura. */
  subscribeNetworkAvailable(handler: () => void): () => void {
    const handleNetworkAvailable = (event: IpcMainEvent) => {
      const sender = BrowserWindow.fromWebContents(event.sender)
      if (sender === null || sender.windowType !== 'runtime') return
      handler()
    }

    ipcMain.on(IpcChannels.SYSTEM_NETWORK_AVAILABLE, handleNetworkAvailable)
    return () => {
      ipcMain.off(IpcChannels.SYSTEM_NETWORK_AVAILABLE, handleNetworkAvailable)
    }
  }
}
