import type { RxJsonSchema } from 'rxdb'

export interface CodeReviewSpaceRepoRef {
  connectionInstanceId: string
  repoId: string
  repoName: string
  repoPath: string
}

export interface CodeReviewSpaceRxDBDTO {
  id: string
  workspaceId: string
  name: string
  repos: CodeReviewSpaceRepoRef[]
  createdAt: string
  updatedAt: string
}

export const codeReviewSpacesSchema: RxJsonSchema<CodeReviewSpaceRxDBDTO> = {
  title: 'code review spaces schema',
  version: 0,
  description:
    'Áreas de análise de Code Review agrupando repositórios de uma ou mais conexões.',
  type: 'object',
  primaryKey: 'id',
  properties: {
    id: { type: 'string', maxLength: 120 },
    workspaceId: { type: 'string', maxLength: 120 },
    name: { type: 'string' },
    repos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          connectionInstanceId: { type: 'string' },
          repoId: { type: 'string' },
          repoName: { type: 'string' },
          repoPath: { type: 'string' },
        },
        required: ['connectionInstanceId', 'repoId', 'repoName', 'repoPath'],
      },
    },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string', maxLength: 64 },
  },
  required: ['id', 'workspaceId', 'name', 'repos', 'createdAt', 'updatedAt'],
  indexes: ['workspaceId', 'updatedAt'],
}
