import { createResponseViewModel } from '@rastrokit/shared/helpers'
import { ViewModel } from '@rastrokit/shared/view-models'

import { HandlerBase } from '@/main/handlers/HandlerBase'
import { UpdaterService } from '@/main/services/updates/UpdaterService'

export class UpdaterHandler implements HandlerBase<UpdaterHandler> {
  constructor(private readonly updaterService: UpdaterService) {}

  public async checkForUpdates(): Promise<ViewModel<void>> {
    console.log('[UpdaterHandler] IPC checkForUpdates invoked')
    const result = await this.updaterService.checkForUpdates()
    return createResponseViewModel(result)
  }

  public async downloadUpdate(): Promise<ViewModel<void>> {
    const result = await this.updaterService.downloadUpdate()
    return createResponseViewModel(result)
  }

  public async quitAndInstall(): Promise<ViewModel<void>> {
    const result = await this.updaterService.quitAndInstall()
    return createResponseViewModel(result)
  }
}
