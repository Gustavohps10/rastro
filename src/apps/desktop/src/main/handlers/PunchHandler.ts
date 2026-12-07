import type {
  CorePunchBalance,
  CorePunchDay,
  CorePunchDeleteMarkRequest,
  CorePunchGetBalanceRequest,
  CorePunchGetDayRequest,
  CorePunchListDaysRequest,
  CorePunchProviderSummary,
  CorePunchRecordMarkRequest,
  CorePunchSyncRangeRequest,
  CorePunchTriggerRemoteRequest,
  ICorePunchAPI,
} from '@rastrokit/application'
import { createResponseViewModel } from '@rastrokit/shared/helpers'
import type { IRequest } from '@rastrokit/shared/transport'
import type { ViewModel } from '@rastrokit/shared/view-models'

export class PunchHandler {
  constructor(private readonly punchService: ICorePunchAPI) {}

  public async getDay(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<CorePunchGetDayRequest>,
  ): Promise<ViewModel<CorePunchDay>> {
    if (!event) {
      return createResponseViewModel(await this.punchService.getDay(body))
    }

    return createResponseViewModel(await this.punchService.getDay(body))
  }

  public async listDays(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<CorePunchListDaysRequest>,
  ): Promise<ViewModel<readonly CorePunchDay[]>> {
    if (!event) {
      return createResponseViewModel(await this.punchService.listDays(body))
    }

    return createResponseViewModel(await this.punchService.listDays(body))
  }

  public async recordMark(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<CorePunchRecordMarkRequest>,
  ): Promise<ViewModel<CorePunchDay>> {
    if (!event) {
      return createResponseViewModel(await this.punchService.recordMark(body))
    }

    return createResponseViewModel(await this.punchService.recordMark(body))
  }

  public async deleteMark(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<CorePunchDeleteMarkRequest>,
  ): Promise<ViewModel<CorePunchDay>> {
    if (!event) {
      return createResponseViewModel(await this.punchService.deleteMark(body))
    }

    return createResponseViewModel(await this.punchService.deleteMark(body))
  }

  public async listProviders(): Promise<
    ViewModel<readonly CorePunchProviderSummary[]>
  > {
    return createResponseViewModel(await this.punchService.listProviders())
  }

  public async syncRange(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<CorePunchSyncRangeRequest>,
  ): Promise<ViewModel<readonly CorePunchDay[]>> {
    if (!event) {
      return createResponseViewModel(await this.punchService.syncRange(body))
    }

    return createResponseViewModel(await this.punchService.syncRange(body))
  }

  public async getBalance(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<CorePunchGetBalanceRequest>,
  ): Promise<ViewModel<CorePunchBalance | null>> {
    if (!event) {
      return createResponseViewModel(await this.punchService.getBalance(body))
    }

    return createResponseViewModel(await this.punchService.getBalance(body))
  }

  public async triggerRemote(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<CorePunchTriggerRemoteRequest>,
  ): Promise<ViewModel<CorePunchDay>> {
    if (!event) {
      return createResponseViewModel(
        await this.punchService.triggerRemotePunch(body),
      )
    }

    return createResponseViewModel(
      await this.punchService.triggerRemotePunch(body),
    )
  }
}
