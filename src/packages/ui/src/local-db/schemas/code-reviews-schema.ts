import type {
  CodeReviewDecision,
  CodeReviewItemState,
  CodeReviewPipelineStatus,
} from '@rastrokit/application'
import type { RxJsonSchema } from 'rxdb'

export interface CodeReviewRxDBDTO {
  id: string
  workspaceId: string
  connectionInstanceId: string
  connectionLabel: string
  providerId: string
  repoId: string
  repoName: string
  repoPath: string
  number: number
  displayNumber: string
  title: string
  description: string
  state: CodeReviewItemState
  isDraft: boolean
  hasConflicts: boolean
  sourceBranch: string
  targetBranch: string
  webUrl: string
  authorName: string
  authorUsername: string
  isAuthoredByMe: boolean
  needsMyReview: boolean
  myReviewDecision: CodeReviewDecision | null
  myReviewDecidedAt: string | null
  pipelineStatus: CodeReviewPipelineStatus
  pipelineDurationSec: number | null
  pipelineQueuedSec: number | null
  pipelineWebUrl: string | null
  pipelineSummary: string | null
  correlationKey: string | null
  additions: number
  deletions: number
  createdAt: string
  updatedAt: string
  lastSyncedAt: string
}

export const codeReviewsSchema: RxJsonSchema<CodeReviewRxDBDTO> = {
  title: 'code reviews schema',
  version: 0,
  description:
    'Cache local normalizado de Merge Requests e Pull Requests de múltiplos provedores e conexões.',
  type: 'object',
  primaryKey: 'id',
  properties: {
    id: { type: 'string', maxLength: 240 },
    workspaceId: { type: 'string', maxLength: 120 },
    connectionInstanceId: { type: 'string', maxLength: 160 },
    connectionLabel: { type: 'string' },
    providerId: { type: 'string', maxLength: 120 },
    repoId: { type: 'string', maxLength: 120 },
    repoName: { type: 'string' },
    repoPath: { type: 'string' },
    number: { type: 'number' },
    displayNumber: { type: 'string' },
    title: { type: 'string' },
    description: { type: 'string' },
    state: { type: 'string', maxLength: 32 },
    isDraft: { type: 'boolean' },
    hasConflicts: { type: 'boolean' },
    sourceBranch: { type: 'string' },
    targetBranch: { type: 'string' },
    webUrl: { type: 'string' },
    authorName: { type: 'string' },
    authorUsername: { type: 'string' },
    isAuthoredByMe: { type: 'boolean' },
    needsMyReview: { type: 'boolean' },
    myReviewDecision: { type: ['string', 'null'] },
    myReviewDecidedAt: { type: ['string', 'null'] },
    pipelineStatus: { type: 'string', maxLength: 32 },
    pipelineDurationSec: { type: ['number', 'null'] },
    pipelineQueuedSec: { type: ['number', 'null'] },
    pipelineWebUrl: { type: ['string', 'null'] },
    pipelineSummary: { type: ['string', 'null'] },
    correlationKey: { type: ['string', 'null'], maxLength: 160 },
    additions: { type: 'number' },
    deletions: { type: 'number' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string', maxLength: 64 },
    lastSyncedAt: { type: 'string' },
  },
  required: [
    'id',
    'workspaceId',
    'connectionInstanceId',
    'connectionLabel',
    'providerId',
    'repoId',
    'repoName',
    'repoPath',
    'number',
    'displayNumber',
    'title',
    'description',
    'state',
    'isDraft',
    'hasConflicts',
    'sourceBranch',
    'targetBranch',
    'webUrl',
    'authorName',
    'authorUsername',
    'isAuthoredByMe',
    'needsMyReview',
    'pipelineStatus',
    'additions',
    'deletions',
    'createdAt',
    'updatedAt',
    'lastSyncedAt',
  ],
  indexes: ['connectionInstanceId', 'state', 'updatedAt'],
}
