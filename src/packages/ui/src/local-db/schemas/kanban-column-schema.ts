import { RxJsonSchema } from 'rxdb'

export type KanbanColumnMode = 'manual' | 'automatic'

export interface KanbanColumnConnectionFilter {
  enabled: boolean
  statusIds: string[]
  priorityIds: string[]
  trackerIds: string[]
  roleIds: string[]
}

export interface KanbanColumnAutoRule {
  onlyMyTasks: boolean
  sortOrder: 'desc' | 'asc'
  connections: Record<string, KanbanColumnConnectionFilter>
}

export interface KanbanColumnRxDBDTO {
  _id: string
  _deleted: boolean
  id: string
  name: string
  order: number
  workspaceId: string
  isActive: boolean
  mode?: KanbanColumnMode
  autoRule?: KanbanColumnAutoRule
  createdAt: string
  updatedAt: string
}

export const kanbanColumnsSchema: RxJsonSchema<KanbanColumnRxDBDTO> = {
  title: 'kanban columns schema',
  version: 1,
  description: 'Colunas do Kanban (manuais ou automáticas por regra)',
  type: 'object',
  primaryKey: '_id',
  properties: {
    _id: { type: 'string', maxLength: 100 },
    _deleted: { type: 'boolean' },
    id: { type: 'string', maxLength: 100 },
    name: { type: 'string', maxLength: 250 },
    order: { type: 'number', multipleOf: 1, minimum: 0, maximum: 9999 },
    workspaceId: { type: 'string', maxLength: 100 },
    isActive: { type: 'boolean' },
    mode: {
      type: 'string',
      enum: ['manual', 'automatic'],
      default: 'manual',
    },
    autoRule: {
      type: 'object',
      properties: {
        onlyMyTasks: { type: 'boolean' },
        sortOrder: { type: 'string', enum: ['desc', 'asc'] },
        connections: {
          type: 'object',
          additionalProperties: {
            type: 'object',
            properties: {
              enabled: { type: 'boolean' },
              statusIds: { type: 'array', items: { type: 'string' } },
              priorityIds: { type: 'array', items: { type: 'string' } },
              trackerIds: { type: 'array', items: { type: 'string' } },
              roleIds: { type: 'array', items: { type: 'string' } },
            },
            required: [
              'enabled',
              'statusIds',
              'priorityIds',
              'trackerIds',
              'roleIds',
            ],
          },
        },
      },
      required: ['onlyMyTasks', 'sortOrder', 'connections'],
    },
    createdAt: { type: 'string', format: 'date-time', maxLength: 30 },
    updatedAt: { type: 'string', format: 'date-time', maxLength: 30 },
  },
  required: [
    '_id',
    'id',
    'name',
    'order',
    'workspaceId',
    'createdAt',
    'updatedAt',
  ],
  indexes: [['workspaceId'], ['order'], ['name']],
}
