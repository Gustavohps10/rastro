import type { CodeReviewItemDTO } from '@rastrokit/application'
import { describe, expect, it } from 'vitest'

import {
  DEFAULT_CORRELATION_CONFIG,
  findRelatedCodeReviewItems,
  parseUserRegExp,
  resolveCorrelationKey,
} from './code-review-correlation'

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

describe('code-review-correlation', () => {
  it('aplica regex customizada da equipe com prefixo e alvos configurados', () => {
    const config = {
      ...DEFAULT_CORRELATION_CONFIG,
      customRegex: 'task[_-](\\d+)',
      customTargets: ['branch'] as const,
      customPrefix: '#',
    }
    const { regex, error } = parseUserRegExp(config.customRegex)
    expect(error).toBeNull()

    const mrA = makeItem({
      id: 'conn::1::10',
      repoName: 'erpv1',
      title: 'Ajuste sem numero no titulo',
      sourceBranch: 'feat/task_81129-xml',
    })
    const mrB = makeItem({
      id: 'conn::2::20',
      repoName: 'atak.backend',
      title: '#81129 - Validacao XML',
      sourceBranch: 'fix/81129',
    })

    expect(resolveCorrelationKey(mrA, config, regex)).toBe('#81129')
    expect(findRelatedCodeReviewItems(mrA, [mrA, mrB], config)).toHaveLength(1)
  })

  it('usa fallback por URL na descricao ou mesma branch quando habilitado', () => {
    const mrBack = makeItem({
      id: 'conn::1::1',
      repoName: 'atak.backend',
      title: 'Importacao XML',
      sourceBranch: 'feat/importacao-xml',
      description: 'Referencia: https://redmine.atak.com.br/issues/79620',
    })
    const mrFront = makeItem({
      id: 'conn::2::2',
      repoName: 'atak.frontend',
      title: 'Tela importacao',
      sourceBranch: 'feat/importacao-xml',
      description: 'Ligado a #79620',
    })

    expect(
      findRelatedCodeReviewItems(
        mrBack,
        [mrBack, mrFront],
        DEFAULT_CORRELATION_CONFIG,
      ),
    ).toHaveLength(1)
  })

  it('retorna erro amigavel para regex invalida sem quebrar', () => {
    const result = parseUserRegExp('[unclosed(')
    expect(result.regex).toBeNull()
    expect(result.error).not.toBeNull()
  })
})
