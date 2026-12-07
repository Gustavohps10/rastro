import type {
  CorePunchDayStatus,
  CorePunchKind,
  CorePunchMarkOrigin,
  PunchMarkSyncStatus,
} from '@rastrokit/application'
import type { RxJsonSchema } from 'rxdb'

export interface PunchMarkRxDBDTO {
  id: string
  clientMarkId?: string
  kind: CorePunchKind
  timestamp: string
  source: 'manual' | 'provider'
  providerId?: string
  externalId?: string
  origin?: CorePunchMarkOrigin
  syncStatus: PunchMarkSyncStatus
  syncError?: string
}

export interface PunchDayRxDBDTO {
  id: string
  sourceKey: string
  providerId?: string
  connectionId?: string
  date: string
  marks: PunchMarkRxDBDTO[]
  predictedMarks?: string[]
  workedSeconds: number
  breakSeconds: number
  expectedWorkSeconds?: number
  reportedWorkedSeconds?: number
  dailyBalanceSeconds?: number
  dayStatus?: CorePunchDayStatus
  dayLabel?: string
  syncedAt?: string
  updatedAt: string
}

export const punchDaysSchema: RxJsonSchema<PunchDayRxDBDTO> = {
  title: 'punch days schema',
  version: 2,
  description:
    'Armazenamento local de batidas de ponto por fonte (manual ou provedor externo), append-only para sincronização offline.',
  type: 'object',
  primaryKey: 'id',
  properties: {
    id: { type: 'string', maxLength: 200 },
    sourceKey: { type: 'string', maxLength: 160 },
    providerId: { type: 'string', maxLength: 80 },
    connectionId: { type: 'string', maxLength: 120 },
    date: { type: 'string', maxLength: 10 },
    marks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', maxLength: 160 },
          clientMarkId: { type: 'string', maxLength: 100 },
          kind: {
            type: 'string',
            enum: [
              'clock_in',
              'break_start',
              'break_end',
              'clock_out',
              'unclassified',
            ],
          },
          timestamp: { type: 'string', maxLength: 40 },
          source: { type: 'string', enum: ['manual', 'provider'] },
          providerId: { type: 'string', maxLength: 80 },
          externalId: { type: 'string', maxLength: 120 },
          origin: {
            type: 'string',
            enum: ['web', 'mobile', 'repp', 'manual', 'adjustment'],
          },
          syncStatus: {
            type: 'string',
            enum: ['local', 'pending', 'synced', 'error'],
          },
          syncError: { type: 'string', maxLength: 500 },
        },
        required: ['id', 'kind', 'timestamp', 'source', 'syncStatus'],
      },
    },
    workedSeconds: { type: 'number', minimum: 0 },
    breakSeconds: { type: 'number', minimum: 0 },
    expectedWorkSeconds: { type: 'number', minimum: 0 },
    reportedWorkedSeconds: { type: 'number', minimum: 0 },
    dailyBalanceSeconds: { type: 'number' },
    predictedMarks: {
      type: 'array',
      items: { type: 'string', maxLength: 40 },
    },
    dayStatus: {
      type: 'string',
      enum: ['normal', 'open', 'incomplete', 'off_day', 'holiday', 'leave'],
    },
    dayLabel: { type: 'string', maxLength: 160 },
    syncedAt: { type: 'string', maxLength: 40 },
    updatedAt: { type: 'string', maxLength: 40 },
  },
  required: [
    'id',
    'sourceKey',
    'date',
    'marks',
    'workedSeconds',
    'breakSeconds',
    'updatedAt',
  ],
  indexes: [['sourceKey', 'date'], 'date'],
}
