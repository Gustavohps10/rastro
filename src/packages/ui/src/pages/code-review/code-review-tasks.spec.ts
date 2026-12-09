import type {
  CodeReviewItemDetailDTO,
  CodeReviewItemDTO,
} from '@rastrokit/application'
import { describe, expect, it } from 'vitest'

import {
  DEFAULT_TASKS_CONFIG,
  extractRelatedTaskRefs,
} from './code-review-tasks'

function makeItem(overrides: Partial<CodeReviewItemDTO>): CodeReviewItemDTO {
  return {
    id: 'conn::1::1',
    workspaceId: 'ws-1',
    connectionInstanceId: 'conn',
    connectionLabel: 'GitLab',
    providerId: 'rastro-gitlab',
    repoId: '1',
    repoName: 'erpv1',
    repoPath: 'desenv/erpv1',
    number: 1,
    displayNumber: '!1',
    title: 'MR',
    description: '',
    state: 'open',
    isDraft: false,
    hasConflicts: false,
    sourceBranch: 'main',
    targetBranch: 'develop',
    webUrl: 'https://gitlab.example/mr/1',
    authorName: 'Gustavo',
    authorUsername: 'gustavo',
    isAuthoredByMe: false,
    needsMyReview: true,
    myReviewDecision: null,
    myReviewDecidedAt: null,
    pipelineStatus: 'none',
    pipelineDurationSec: null,
    pipelineQueuedSec: null,
    pipelineWebUrl: null,
    pipelineSummary: null,
    correlationKey: null,
    additions: 0,
    deletions: 0,
    createdAt: '2026-12-08T10:00:00Z',
    updatedAt: '2026-12-08T10:00:00Z',
    lastSyncedAt: '2026-12-08T10:00:00Z',
    ...overrides,
  }
}

describe('code-review-tasks', () => {
  it('extrai múltiplas tarefas do título, descrição e mensagens de commits sem duplicar', () => {
    const item = makeItem({
      title: 'Melhorias pacote fiscal (#81237)',
      sourceBranch: 'feat/pacote-fiscal',
      description: 'Inclui ajuste da https://redmine.atak.com.br/issues/81169',
    })

    const detail: CodeReviewItemDetailDTO = {
      item,
      reviewers: [],
      pipelines: [],
      activity: [],
      files: [],
      commits: [
        {
          id: 'abc1',
          shortId: 'abc1',
          title: 'fix: corrige split (#81169)',
          message: 'fix: corrige split (#81169)\n\nRelacionado também a #79620',
          authorName: 'Gustavo',
          createdAt: '2026-12-08T10:00:00Z',
        },
      ],
    }

    const refs = extractRelatedTaskRefs(item, detail, DEFAULT_TASKS_CONFIG)
    expect(refs.map((r) => r.lookupId)).toEqual(['81237', '81169', '79620'])
  })

  it('aplica regex customizada nos commits quando o MR tem título genérico', () => {
    const item = makeItem({
      title: 'Ajuste geral release',
      sourceBranch: 'release-hotfix',
    })
    const detail: CodeReviewItemDetailDTO = {
      item,
      reviewers: [],
      pipelines: [],
      activity: [],
      files: [],
      commits: [
        {
          id: 'c1',
          shortId: 'c1',
          title: 'chore: task_90123 e task_90124',
          message: 'chore: task_90123 e task_90124',
          authorName: 'Dev',
          createdAt: '2026-12-08T10:00:00Z',
        },
      ],
    }

    const refs = extractRelatedTaskRefs(item, detail, {
      ...DEFAULT_TASKS_CONFIG,
      enableHashNumber: false,
      enableTicketKey: false,
      enableDescriptionIssueRef: false,
      targets: ['commits'],
      customRegex: 'task_(\\d+)',
      customPrefix: '#',
    })

    expect(refs.map((r) => r.displayKey)).toEqual(['#90123', '#90124'])
  })
})
