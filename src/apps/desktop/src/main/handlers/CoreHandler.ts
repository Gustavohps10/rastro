import {
  type CoreCacheQuery,
  type CoreConnection,
  type CoreConnectionScope,
  type CoreMetadata,
  type CoreTask,
  type CoreTaskListRequest,
  type CoreTaskPage,
  type CoreTaskReference,
  type ICoreCacheTransport,
  type IListCoreConnectionsUseCase,
  type LocalMetadataSnapshot,
  type SaveLocalMetadataRequest,
  type TaskReferenceLookupRequest,
} from '@rastrokit/application'
import {
  type AddonCapability,
  AppError,
  createResponseViewModel,
  Either,
  isAddonCapability,
  isNonEmptyString,
} from '@rastrokit/shared/helpers'
import { IRequest } from '@rastrokit/shared/transport'
import { ViewModel } from '@rastrokit/shared/view-models'

import { HandlerBase } from '@/main/handlers/HandlerBase'

export class CoreHandler implements HandlerBase<CoreHandler> {
  constructor(
    private readonly listCoreConnectionsService: IListCoreConnectionsUseCase,
    private readonly localRuntime: ICoreCacheTransport,
  ) {}

  public async listTaskReferences(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<TaskReferenceLookupRequest>,
  ): Promise<ViewModel<CoreTaskReference[]>> {
    const result = await this.localRuntime.queryCore({
      ...body,
      action: 'taskReferences',
    })
    if (!result.ok)
      return createResponseViewModel(
        Either.failure(
          AppError.Http(result.error.statusCode, result.error.messageKey),
        ),
      )
    if (result.value.kind !== 'taskReferences')
      return createResponseViewModel(
        Either.failure(AppError.Internal('INVALID_REFERENCE_RESPONSE')),
      )
    return createResponseViewModel(Either.success(result.value.references))
  }

  public getLocalMetadata(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<{ workspaceId: string }>,
  ): Promise<ViewModel<LocalMetadataSnapshot>> {
    return this.localMetadata({
      action: 'localMetadata',
      workspaceId: body.workspaceId,
      connectionInstanceId: '',
    })
  }

  public saveLocalMetadata(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<SaveLocalMetadataRequest>,
  ): Promise<ViewModel<LocalMetadataSnapshot>> {
    return this.localMetadata({
      action: 'saveLocalMetadata',
      workspaceId: body.workspaceId,
      connectionInstanceId: '',
      values: body.values,
      revision: body.revision,
    })
  }

  private async localMetadata(
    input: CoreCacheQuery,
  ): Promise<ViewModel<LocalMetadataSnapshot>> {
    const result = await this.localRuntime.queryCore(input)
    if (!result.ok)
      return createResponseViewModel(
        Either.failure(
          AppError.Http(result.error.statusCode, result.error.messageKey),
        ),
      )
    if (result.value.kind !== 'localMetadata')
      return createResponseViewModel(
        Either.failure(AppError.Internal('INVALID_METADATA_RESPONSE')),
      )
    return createResponseViewModel(
      Either.success({
        values: result.value.values,
        revision: result.value.revision,
      }),
    )
  }

  public async listConnections(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<{ workspaceId: string; capability?: AddonCapability }>,
  ): Promise<ViewModel<CoreConnection[]>> {
    if (!event || !body || !isNonEmptyString(body.workspaceId)) {
      return createResponseViewModel(
        Either.failure(AppError.ValidationError('WORKSPACE_REQUIRED')),
      )
    }

    let capability: AddonCapability | undefined = undefined

    if (body.capability !== undefined) {
      if (!isAddonCapability(body.capability)) {
        return createResponseViewModel(
          Either.failure(AppError.ValidationError('CAPABILITY_INVALID')),
        )
      }

      capability = body.capability
    }

    const result = await this.listCoreConnectionsService.execute({
      workspaceId: body.workspaceId,
      scope: 'workspace',
      capability,
    })

    return createResponseViewModel(result)
  }

  public async listTasks(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<CoreTaskListRequest>,
  ): Promise<ViewModel<CoreTaskPage>> {
    if (
      !event ||
      !body ||
      !isNonEmptyString(body.workspaceId) ||
      !isNonEmptyString(body.connectionInstanceId) ||
      !Number.isInteger(body.limit) ||
      body.limit < 1 ||
      body.limit > 100
    ) {
      return createResponseViewModel(
        Either.failure(AppError.ValidationError('INVALID_TASK_LIST_REQUEST')),
      )
    }

    const response = await this.localRuntime.queryCore({
      action: 'tasks',
      workspaceId: body.workspaceId,
      connectionInstanceId: body.connectionInstanceId,
      limit: body.limit,
      search: body.search,
      cursor: body.cursor,
      offset: body.offset,
      sortByUpdatedAt: body.sortByUpdatedAt,
      statusId: body.statusId,
      priorityId: body.priorityId,
      assignedMemberId: body.assignedMemberId,
    })

    if (!response.ok) {
      return createResponseViewModel(
        Either.failure(
          AppError.Http(response.error.statusCode, response.error.messageKey),
        ),
      )
    }

    if (response.value.kind !== 'tasks') {
      return createResponseViewModel(
        Either.failure(AppError.Internal('CORE_READ_FAILED')),
      )
    }

    return createResponseViewModel(
      Either.success({
        tasks: response.value.tasks,
        hasMore: response.value.hasMore,
        nextCursor: response.value.nextCursor,
      }),
    )
  }

  public async getTask(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<CoreTaskReference>,
  ): Promise<ViewModel<CoreTask>> {
    if (
      !event ||
      !body ||
      !isNonEmptyString(body.workspaceId) ||
      !isNonEmptyString(body.connectionInstanceId) ||
      !isNonEmptyString(body.taskId)
    ) {
      return createResponseViewModel(
        Either.failure(AppError.ValidationError('INVALID_TASK_REFERENCE')),
      )
    }

    const response = await this.localRuntime.queryCore({
      action: 'task',
      workspaceId: body.workspaceId,
      connectionInstanceId: body.connectionInstanceId,
      taskId: body.taskId,
    })

    if (!response.ok) {
      return createResponseViewModel(
        Either.failure(
          AppError.Http(response.error.statusCode, response.error.messageKey),
        ),
      )
    }

    if (response.value.kind !== 'task') {
      return createResponseViewModel(
        Either.failure(AppError.Internal('CORE_READ_FAILED')),
      )
    }

    return createResponseViewModel(Either.success(response.value.task))
  }

  public async getMetadata(
    event: Electron.IpcMainInvokeEvent,
    { body }: IRequest<CoreConnectionScope>,
  ): Promise<ViewModel<CoreMetadata>> {
    if (
      !event ||
      !body ||
      !isNonEmptyString(body.workspaceId) ||
      !isNonEmptyString(body.connectionInstanceId)
    ) {
      return createResponseViewModel(
        Either.failure(AppError.ValidationError('INVALID_METADATA_SCOPE')),
      )
    }

    const response = await this.localRuntime.queryCore({
      action: 'metadata',
      workspaceId: body.workspaceId,
      connectionInstanceId: body.connectionInstanceId,
    })

    if (!response.ok) {
      return createResponseViewModel(
        Either.failure(
          AppError.Http(response.error.statusCode, response.error.messageKey),
        ),
      )
    }

    if (response.value.kind !== 'metadata') {
      return createResponseViewModel(
        Either.failure(AppError.Internal('CORE_READ_FAILED')),
      )
    }

    return createResponseViewModel(Either.success(response.value.metadata))
  }
}
