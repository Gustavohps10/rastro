import { AppError, Either } from '@rastrokit/shared/helpers'

import { IDataSourceResolver } from '@/contracts/resolvers'
import {
  ITimeEntriesPullUseCase,
  PullTimeEntriesInput,
} from '@/contracts/use-cases'
import { TimeEntryPullPageDTO } from '@/dtos'

export class TimeEntriesPullService implements ITimeEntriesPullUseCase {
  public constructor(
    private readonly dataSourceResolver: IDataSourceResolver,
  ) {}

  public async execute(
    input: PullTimeEntriesInput,
  ): Promise<Either<AppError, TimeEntryPullPageDTO>> {
    try {
      const adapterResult = await this.dataSourceResolver.getDataSource(
        input.workspaceId,
        input.connectionInstanceId,
      )
      if (adapterResult.isFailure()) return adapterResult.forwardFailure()
      const adapter = adapterResult.success

      const result = await adapter.getAuthenticatedMemberData()
      if (result.isFailure()) return result.forwardFailure()

      const member = result.success

      const pullResult = await adapter.timeEntriesProvider.pull(
        member.id,
        input.checkpoint,
        input.batch,
      )
      if (pullResult.isFailure()) {
        console.warn('[TimeEntriesPullService] pull failed:', {
          workspaceId: input.workspaceId,
          connectionInstanceId: input.connectionInstanceId,
          memberId: member.id,
          statusCode: pullResult.failure.statusCode,
          messageKey: pullResult.failure.messageKey,
          details: pullResult.failure.details,
        })
      }

      return pullResult
    } catch {
      return Either.failure(AppError.NotFound('ERRO_INESPERADO'))
    }
  }
}
