import type { AppError, Either } from '@rastrokit/shared/helpers'

export type CodeReviewItemState = 'open' | 'merged' | 'closed'

export type CodeReviewDecision = 'approved' | 'changes_requested' | 'commented'

export type CodeReviewPipelineStatus =
  | 'success'
  | 'failed'
  | 'running'
  | 'pending'
  | 'canceled'
  | 'skipped'
  | 'manual'
  | 'unknown'
  | 'none'

export type CodeReviewActivityKind =
  | 'commit'
  | 'comment'
  | 'approved'
  | 'changes_requested'
  | 'opened'
  | 'merged'
  | 'closed'
  | 'pipeline'

export interface CodeReviewConnectionContext {
  readonly workspaceId: string
  readonly connectionInstanceId: string
  readonly connectionLabel: string
  readonly providerId: string
}

export interface CodeReviewPipelineDTO {
  readonly id: string
  readonly status: CodeReviewPipelineStatus
  readonly durationSec: number | null
  readonly queuedSec: number | null
  readonly webUrl: string | null
  readonly summary: string | null
  readonly createdAt: string
}

export interface CodeReviewReviewerDTO {
  readonly name: string
  readonly username: string
  readonly decision: CodeReviewDecision | 'pending'
  readonly decidedAt: string | null
}

export interface CodeReviewActivityEventDTO {
  readonly id: string
  readonly kind: CodeReviewActivityKind
  readonly actorName: string
  readonly actorUsername: string
  readonly body: string
  readonly timestamp: string
  readonly commitSha: string | null
  readonly pipelineStatus: CodeReviewPipelineStatus | null
}

export interface CodeReviewCommitDTO {
  readonly id: string
  readonly shortId: string
  readonly title: string
  readonly message: string
  readonly authorName: string
  readonly createdAt: string
}

export interface CodeReviewFileChangeDTO {
  readonly path: string
  readonly oldPath: string | null
  readonly additions: number
  readonly deletions: number
  readonly diff: string
  readonly isGeneratedOrLockfile: boolean
}

export interface CodeReviewItemDTO {
  readonly id: string
  readonly workspaceId: string
  readonly connectionInstanceId: string
  readonly connectionLabel: string
  readonly providerId: string
  readonly repoId: string
  readonly repoName: string
  readonly repoPath: string
  readonly number: number
  readonly displayNumber: string
  readonly title: string
  readonly description: string
  readonly state: CodeReviewItemState
  readonly isDraft: boolean
  readonly hasConflicts: boolean
  readonly sourceBranch: string
  readonly targetBranch: string
  readonly webUrl: string
  readonly authorName: string
  readonly authorUsername: string
  readonly isAuthoredByMe: boolean
  readonly needsMyReview: boolean
  readonly myReviewDecision: CodeReviewDecision | null
  readonly myReviewDecidedAt: string | null
  readonly pipelineStatus: CodeReviewPipelineStatus
  readonly pipelineDurationSec: number | null
  readonly pipelineQueuedSec: number | null
  readonly pipelineWebUrl: string | null
  readonly pipelineSummary: string | null
  readonly correlationKey: string | null
  readonly additions: number
  readonly deletions: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly lastSyncedAt: string
}

export interface CodeReviewItemDetailDTO {
  readonly item: CodeReviewItemDTO
  readonly reviewers: readonly CodeReviewReviewerDTO[]
  readonly pipelines: readonly CodeReviewPipelineDTO[]
  readonly activity: readonly CodeReviewActivityEventDTO[]
  readonly files: readonly CodeReviewFileChangeDTO[]
  readonly commits: readonly CodeReviewCommitDTO[]
}

export interface CodeReviewProviderSummary {
  readonly providerId: string
  readonly name: string
  readonly connectionProfileId: string
}

export interface CodeReviewRepositoryDTO {
  readonly id: string
  readonly name: string
  readonly pathWithNamespace: string
  readonly webUrl: string
  readonly connectionInstanceId: string
  readonly connectionLabel: string
  readonly providerId: string
}

export interface CodeReviewListRepositoriesInput {
  readonly workspaceId: string
  readonly connectionInstanceId: string
  readonly search?: string
}

export interface CodeReviewListItemsInput {
  readonly workspaceId: string
  readonly connectionInstanceId: string
  readonly repoIds?: readonly string[]
  readonly includeRecentlyMerged?: boolean
}

export interface CodeReviewGetDetailInput {
  readonly workspaceId: string
  readonly connectionInstanceId: string
  readonly repoId: string
  readonly number: number
}

export interface ICodeReviewProvider {
  readonly id: string
  readonly name: string
  readonly connectionProfileId: string
  listRepositories(
    context: CodeReviewConnectionContext,
    options?: { readonly search?: string },
  ): Promise<Either<AppError, readonly CodeReviewRepositoryDTO[]>>
  listItems(
    context: CodeReviewConnectionContext,
    options?: {
      readonly repoIds?: readonly string[]
      readonly includeRecentlyMerged?: boolean
    },
  ): Promise<Either<AppError, readonly CodeReviewItemDTO[]>>
  getItemDetail(
    context: CodeReviewConnectionContext,
    repoId: string,
    number: number,
  ): Promise<Either<AppError, CodeReviewItemDetailDTO>>
}

export interface CodeReviewProviderDisposable {
  dispose(): void
}

export interface IAddonCodeReviewAPI {
  registerProvider(provider: ICodeReviewProvider): CodeReviewProviderDisposable
}
