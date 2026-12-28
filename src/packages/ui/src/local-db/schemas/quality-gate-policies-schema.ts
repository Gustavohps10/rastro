import type { RxJsonSchema } from 'rxdb'

export type QualityGatePolicyScope = 'workspace' | 'connection'

export interface QualityGatePolicyRxDBDTO {
  id: string
  scope: QualityGatePolicyScope
  connectionInstanceId: string | null
  blueprintJson: string
  updatedAt: string
}

export const qualityGatePoliciesSchema: RxJsonSchema<QualityGatePolicyRxDBDTO> =
  {
    title: 'quality gate policies schema',
    version: 0,
    description:
      'Armazenamento local de Blueprints JSON de Quality Gate por workspace e override por conexão.',
    type: 'object',
    primaryKey: 'id',
    properties: {
      id: { type: 'string', maxLength: 160 },
      scope: {
        type: 'string',
        enum: ['workspace', 'connection'],
        maxLength: 20,
      },
      connectionInstanceId: { type: ['string', 'null'], maxLength: 120 },
      blueprintJson: { type: 'string' },
      updatedAt: { type: 'string', maxLength: 40 },
    },
    required: [
      'id',
      'scope',
      'connectionInstanceId',
      'blueprintJson',
      'updatedAt',
    ],
    indexes: ['scope'],
  }
