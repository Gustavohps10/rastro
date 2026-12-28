import type { QualityGateRuleId } from '@rastrokit/application'
import type { RxJsonSchema } from 'rxdb'

export interface QualityGateOverrideRxDBDTO {
  id: string
  entryId: string
  ruleIds: QualityGateRuleId[]
  reason: string
  contentFingerprint: string
  approvedAt: string
}

export const qualityGateOverridesSchema: RxJsonSchema<QualityGateOverrideRxDBDTO> =
  {
    title: 'quality gate overrides schema',
    version: 0,
    description:
      'Recibos locais de justificativa de override para apontamentos liberados no Quality Gate.',
    type: 'object',
    primaryKey: 'id',
    properties: {
      id: { type: 'string', maxLength: 120 },
      entryId: { type: 'string', maxLength: 120 },
      ruleIds: {
        type: 'array',
        items: { type: 'string', maxLength: 60 },
      },
      reason: { type: 'string', maxLength: 600 },
      contentFingerprint: { type: 'string', maxLength: 120 },
      approvedAt: { type: 'string', maxLength: 40 },
    },
    required: [
      'id',
      'entryId',
      'ruleIds',
      'reason',
      'contentFingerprint',
      'approvedAt',
    ],
    indexes: ['entryId'],
  }
