import type {
  QualityGateFindingSeverity,
  QualityGateRuleId,
} from '@/quality-gate'

export interface TimeEntryQualityNotice {
  readonly ruleId: QualityGateRuleId
  readonly severity: QualityGateFindingSeverity
  readonly title: string
  readonly message: string
}

/** Resultado das regras do espaço para uma entrada, como em Entrada de Tempo. */
export interface TimeEntryQualityReview {
  readonly entryId: string
  /** Falso quando nenhuma regra ligada vale para a entrada. */
  readonly isReviewed: boolean
  readonly isSent: boolean
  /** Verdadeiro quando as regras impedem o próximo envio desta entrada. */
  readonly isSendBlocked: boolean
  /** Muda quando muda o conteúdo que as regras avaliam. */
  readonly contentFingerprint: string
  /** Sem os avisos que a pessoa já liberou com justificativa. */
  readonly notices: readonly TimeEntryQualityNotice[]
}

export interface TimeEntryQualityFilter {
  readonly startDate: string
  readonly endDate: string
}
