export type QualityGateSeverity = 'off' | 'warn' | 'error'

export type QualityGateFindingSeverity = 'warn' | 'error'

export type RoundingPolicy = 'up' | 'nearest' | 'down'

export type RoundingIncrementMinutes = 5 | 6 | 10 | 15 | 30

export type DailyHoursScope = 'connection' | 'workspace'

export type TaskReferencePatternKind =
  'hash_number' | 'issue_key' | 'either' | 'custom_regex'

export type QualityGateRuleId =
  | 'max-entry-duration'
  | 'multi-task-narrative'
  | 'require-comment'
  | 'min-comment-length'
  | 'forbidden-vague-terms'
  | 'privacy-forbidden-patterns'
  | 'rounding-increment'
  | 'min-entry-duration'
  | 'max-daily-hours'
  | 'disallow-task-statuses'
  | 'retroactive-window'
  | 'task-budget-threshold'
  | 'duplicate-entry-detection'
  | 'require-task-reference'
  | 'weekend-work-guard'

export interface MaxEntryDurationRuleConfig {
  readonly severity: QualityGateSeverity
  readonly maxMinutes: number
  readonly exemptActivities: readonly string[]
}

export interface MultiTaskNarrativeRuleConfig {
  readonly severity: QualityGateSeverity
  readonly minDurationMinutes: number
  readonly maxSeparators: number
  readonly separators: readonly string[]
}

export interface RequireCommentRuleConfig {
  readonly severity: QualityGateSeverity
  readonly exemptActivities: readonly string[]
}

export interface MinCommentLengthRuleConfig {
  readonly severity: QualityGateSeverity
  readonly minChars: number
  readonly exemptUnderMinutes: number
  readonly exemptActivities: readonly string[]
}

export interface ForbiddenVagueTermsRuleConfig {
  readonly severity: QualityGateSeverity
  readonly exactTerms: readonly string[]
  readonly minContextWords: number
  readonly exemptActivities: readonly string[]
}

export interface PrivacyForbiddenPatternsRuleConfig {
  readonly severity: QualityGateSeverity
  readonly blockFilePaths: boolean
  readonly blockUrls: boolean
  readonly blockCommitHashes: boolean
  readonly blockSqlPatterns: boolean
  readonly customBlockedTerms: readonly string[]
}

export interface RoundingIncrementRuleConfig {
  readonly severity: QualityGateSeverity
  readonly incrementMinutes: RoundingIncrementMinutes
  readonly policy: RoundingPolicy
  readonly toleranceSeconds: number
}

export interface MinEntryDurationRuleConfig {
  readonly severity: QualityGateSeverity
  readonly minMinutes: number
}

export interface MaxDailyHoursRuleConfig {
  readonly severity: QualityGateSeverity
  readonly maxHours: number
  readonly scope: DailyHoursScope
}

export interface DisallowTaskStatusesRuleConfig {
  readonly severity: QualityGateSeverity
  readonly blockedStatuses: readonly string[]
}

export interface RetroactiveWindowRuleConfig {
  readonly severity: QualityGateSeverity
  readonly maxPastDays: number
  readonly monthlyCutoffDay: number | null
}

export interface TaskBudgetThresholdRuleConfig {
  readonly severity: QualityGateSeverity
  readonly warnPercent: number
}

export interface DuplicateEntryDetectionRuleConfig {
  readonly severity: QualityGateSeverity
}

export interface RequireTaskReferenceRuleConfig {
  readonly severity: QualityGateSeverity
  readonly patternKind: TaskReferencePatternKind
  readonly customRegex?: string | null
  readonly exemptActivities: readonly string[]
}

export interface WeekendWorkGuardRuleConfig {
  readonly severity: QualityGateSeverity
}

export interface BillingBlueprintRules {
  readonly 'max-entry-duration': MaxEntryDurationRuleConfig
  readonly 'multi-task-narrative': MultiTaskNarrativeRuleConfig
  readonly 'require-comment': RequireCommentRuleConfig
  readonly 'min-comment-length': MinCommentLengthRuleConfig
  readonly 'forbidden-vague-terms': ForbiddenVagueTermsRuleConfig
  readonly 'privacy-forbidden-patterns': PrivacyForbiddenPatternsRuleConfig
  readonly 'rounding-increment': RoundingIncrementRuleConfig
  readonly 'min-entry-duration': MinEntryDurationRuleConfig
  readonly 'max-daily-hours': MaxDailyHoursRuleConfig
  readonly 'disallow-task-statuses': DisallowTaskStatusesRuleConfig
  readonly 'retroactive-window': RetroactiveWindowRuleConfig
  readonly 'task-budget-threshold': TaskBudgetThresholdRuleConfig
  readonly 'duplicate-entry-detection': DuplicateEntryDetectionRuleConfig
  readonly 'require-task-reference': RequireTaskReferenceRuleConfig
  readonly 'weekend-work-guard': WeekendWorkGuardRuleConfig
}

export interface BillingBlueprintRulesPatch {
  readonly 'max-entry-duration'?: Partial<MaxEntryDurationRuleConfig>
  readonly 'multi-task-narrative'?: Partial<MultiTaskNarrativeRuleConfig>
  readonly 'require-comment'?: Partial<RequireCommentRuleConfig>
  readonly 'min-comment-length'?: Partial<MinCommentLengthRuleConfig>
  readonly 'forbidden-vague-terms'?: Partial<ForbiddenVagueTermsRuleConfig>
  readonly 'privacy-forbidden-patterns'?: Partial<PrivacyForbiddenPatternsRuleConfig>
  readonly 'rounding-increment'?: Partial<RoundingIncrementRuleConfig>
  readonly 'min-entry-duration'?: Partial<MinEntryDurationRuleConfig>
  readonly 'max-daily-hours'?: Partial<MaxDailyHoursRuleConfig>
  readonly 'disallow-task-statuses'?: Partial<DisallowTaskStatusesRuleConfig>
  readonly 'retroactive-window'?: Partial<RetroactiveWindowRuleConfig>
  readonly 'task-budget-threshold'?: Partial<TaskBudgetThresholdRuleConfig>
  readonly 'duplicate-entry-detection'?: Partial<DuplicateEntryDetectionRuleConfig>
  readonly 'require-task-reference'?: Partial<RequireTaskReferenceRuleConfig>
  readonly 'weekend-work-guard'?: Partial<WeekendWorkGuardRuleConfig>
}

export interface BillingBlueprintOverrideMatch {
  readonly projectPatterns?: readonly string[]
  readonly activityNames?: readonly string[]
  readonly minDurationMinutes?: number
  readonly maxDurationMinutes?: number
}

export interface BillingBlueprintOverride {
  readonly id: string
  readonly name: string
  readonly match: BillingBlueprintOverrideMatch
  readonly rules: BillingBlueprintRulesPatch
}

export interface BillingBlueprintEnforcement {
  readonly blockPushOnError: boolean
  readonly allowOverrideWithReason: boolean
  readonly minOverrideReasonLength: number
  readonly injectIntoAiDayClose: boolean
}

export interface BillingBlueprint {
  readonly schemaVersion: 1
  readonly id: string
  readonly name: string
  readonly description: string
  readonly enabled: boolean
  readonly enforcement: BillingBlueprintEnforcement
  readonly rules: BillingBlueprintRules
  readonly overrides: readonly BillingBlueprintOverride[]
}

export interface QualityGateEntryInput {
  readonly id: string
  readonly connectionInstanceId: string
  readonly taskId: string
  readonly taskTitle: string | null
  readonly taskStatusName: string | null
  readonly taskProjectName: string | null
  readonly taskEstimatedHours: number | null
  readonly taskSpentHours: number | null
  readonly activityId: string
  readonly activityName: string | null
  readonly startDate: string
  readonly endDate: string | null
  readonly durationSeconds: number
  readonly comments: string
  readonly timeStatus: 'running' | 'paused' | 'finished' | 'suggestion'
  readonly isDeleted: boolean
  readonly isSuggestion: boolean
  readonly isDraft: boolean
  readonly isSynced?: boolean
}

export interface QualityGateObservedInterval {
  readonly startIso: string
  readonly endIso: string
  readonly title: string
}

export interface QualityGateSplitPart {
  readonly startDate: string
  readonly endDate: string
  readonly durationSeconds: number
  readonly comments: string
}

export type QualityGateQuickFix =
  | {
      readonly kind: 'round_duration'
      readonly label: string
      readonly targetSeconds: number
      readonly newEndDate: string | null
    }
  | {
      readonly kind: 'adjust_min_duration'
      readonly label: string
      readonly targetSeconds: number
      readonly newEndDate: string | null
    }
  | {
      readonly kind: 'sanitize_comment'
      readonly label: string
      readonly sanitizedComment: string
      readonly matchedTokens: readonly string[]
    }
  | {
      readonly kind: 'split_entry'
      readonly label: string
      readonly parts: readonly QualityGateSplitPart[]
    }
  | {
      readonly kind: 'prefix_task_reference'
      readonly label: string
      readonly updatedComment: string
    }
  | {
      readonly kind: 'focus_comment'
      readonly label: string
      readonly suggestedComment: string | null
    }
  | {
      readonly kind: 'change_task'
      readonly label: string
    }

export interface QualityGateFinding {
  readonly ruleId: QualityGateRuleId
  readonly severity: QualityGateFindingSeverity
  readonly title: string
  readonly message: string
  readonly overridden: boolean
  readonly quickFixes: readonly QualityGateQuickFix[]
}

export interface QualityGateOverrideReceipt {
  readonly entryId: string
  readonly ruleIds: readonly QualityGateRuleId[]
  readonly reason: string
  readonly contentFingerprint: string
  readonly approvedAt: string
}

export type QualityGateEntryStatus =
  'pass' | 'warn' | 'blocked' | 'overridden' | 'skipped'

export interface QualityGateEntryEvaluation {
  readonly entryId: string
  readonly contentFingerprint: string
  readonly status: QualityGateEntryStatus
  readonly isPushBlocked: boolean
  readonly findings: readonly QualityGateFinding[]
  readonly activeErrorRuleIds: readonly QualityGateRuleId[]
  readonly activeWarningRuleIds: readonly QualityGateRuleId[]
  readonly overrideReceipt: QualityGateOverrideReceipt | null
  readonly allowOverrideWithReason: boolean
  readonly minOverrideReasonLength: number
}

export interface QualityGateDayEvaluation {
  readonly dateKey: string
  readonly entriesById: Readonly<Record<string, QualityGateEntryEvaluation>>
  readonly totalBlocked: number
  readonly totalWarnings: number
  readonly totalOverridden: number
  readonly totalAutoFixable: number
}

export interface QualityGateAiPolicyOverrideSummary {
  readonly name: string
  readonly match: BillingBlueprintOverrideMatch
  readonly relaxedRuleIds: readonly QualityGateRuleId[]
}

export interface QualityGateAiPolicySummary {
  readonly blueprintId: string
  readonly blueprintName: string
  readonly maxEntryMinutes: number | null
  readonly minEntryMinutes: number | null
  readonly maxDailyHours: number | null
  readonly roundingIncrementMinutes: RoundingIncrementMinutes | null
  readonly roundingPolicy: RoundingPolicy | null
  readonly requireComment: boolean
  readonly minCommentLength: number | null
  readonly forbiddenVagueTerms: readonly string[]
  readonly privacyGuards: {
    readonly blockFilePaths: boolean
    readonly blockUrls: boolean
    readonly blockCommitHashes: boolean
    readonly blockSqlPatterns: boolean
    readonly customBlockedTerms: readonly string[]
  } | null
  readonly blockedTaskStatuses: readonly string[]
  readonly requireTaskReference: TaskReferencePatternKind | null
  readonly requireTaskReferenceCustomRegex: string | null
  readonly multiTaskNarrative: {
    readonly minDurationMinutes: number
    readonly maxSeparators: number
    readonly separators: readonly string[]
  } | null
  readonly exemptActivitiesByRule: Readonly<
    Partial<Record<QualityGateRuleId, readonly string[]>>
  >
  readonly retroactiveWindow: {
    readonly maxPastDays: number
    readonly monthlyCutoffDay: number | null
  } | null
  readonly weekendWorkGuard: boolean
  readonly overrides: readonly QualityGateAiPolicyOverrideSummary[]
}

export interface QualityGatePresetMetadata {
  readonly id:
    | 'disabled'
    | 'personal-hygiene'
    | 'consulting-tm-moderate'
    | 'consulting-tm-strict'
  readonly label: string
  readonly summary: string
  readonly blueprint: BillingBlueprint
}
