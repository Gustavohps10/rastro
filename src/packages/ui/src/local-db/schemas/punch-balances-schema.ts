import type { PunchSummaryItem } from '@rastrokit/application'
import type { RxJsonSchema } from 'rxdb'

export interface PunchBalanceRxDBDTO {
  id: string
  sourceKey: string
  yearMonth: string
  providerId?: string
  connectionId?: string
  periodStart?: string
  periodEnd?: string
  currentBalanceSeconds?: number
  periodBalanceSeconds?: number
  expectedWorkSeconds?: number
  workedSeconds?: number
  summaryItems?: PunchSummaryItem[]
  syncedAt?: string
  updatedAt: string
}

export const punchBalancesSchema: RxJsonSchema<PunchBalanceRxDBDTO> = {
  title: 'punch balances schema',
  version: 0,
  description:
    'Armazenamento local de banco de horas e resumo de ciclo/período por fonte de ponto.',
  type: 'object',
  primaryKey: 'id',
  properties: {
    id: { type: 'string', maxLength: 200 },
    sourceKey: { type: 'string', maxLength: 160 },
    yearMonth: { type: 'string', maxLength: 7 },
    providerId: { type: 'string', maxLength: 80 },
    connectionId: { type: 'string', maxLength: 120 },
    periodStart: { type: 'string', maxLength: 10 },
    periodEnd: { type: 'string', maxLength: 10 },
    currentBalanceSeconds: { type: 'number' },
    periodBalanceSeconds: { type: 'number' },
    expectedWorkSeconds: { type: 'number', minimum: 0 },
    workedSeconds: { type: 'number', minimum: 0 },
    summaryItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', maxLength: 160 },
          value: { type: 'string', maxLength: 60 },
        },
        required: ['label', 'value'],
      },
    },
    syncedAt: { type: 'string', maxLength: 40 },
    updatedAt: { type: 'string', maxLength: 40 },
  },
  required: ['id', 'sourceKey', 'yearMonth', 'updatedAt'],
  indexes: [['sourceKey', 'yearMonth']],
}
