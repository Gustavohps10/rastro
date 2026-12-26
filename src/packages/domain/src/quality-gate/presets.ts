import { applyRulesPatch, DEFAULT_BLUEPRINT_RULES } from './schema'
import type { BillingBlueprint, QualityGatePresetMetadata } from './types'

export function createDefaultDisabledBlueprint(): BillingBlueprint {
  return {
    schemaVersion: 1,
    id: 'disabled',
    name: 'Desativado',
    description:
      'Nenhuma regra de Quality Gate ativa. Ative um modelo pronto ou importe uma configuração JSON quando desejar validação pré-envio.',
    enabled: false,
    enforcement: {
      blockPushOnError: true,
      allowOverrideWithReason: true,
      minOverrideReasonLength: 10,
      injectIntoAiDayClose: true,
    },
    rules: DEFAULT_BLUEPRINT_RULES,
    overrides: [],
  }
}

const PERSONAL_HYGIENE_BLUEPRINT: BillingBlueprint = {
  schemaVersion: 1,
  id: 'personal-hygiene',
  name: 'Higiene & Privacidade (Leve)',
  description:
    'Proteção diária leve contra vazamento de caminhos, URLs, hashes ou SQL nos comentários e alertas contra timers esquecidos.',
  enabled: true,
  enforcement: {
    blockPushOnError: true,
    allowOverrideWithReason: true,
    minOverrideReasonLength: 10,
    injectIntoAiDayClose: true,
  },
  rules: applyRulesPatch(DEFAULT_BLUEPRINT_RULES, {
    'require-comment': { severity: 'warn', exemptActivities: [] },
    'privacy-forbidden-patterns': {
      severity: 'error',
      blockFilePaths: true,
      blockUrls: true,
      blockCommitHashes: true,
      blockSqlPatterns: true,
      customBlockedTerms: [],
    },
    'min-entry-duration': { severity: 'warn', minMinutes: 5 },
    'max-daily-hours': { severity: 'warn', maxHours: 12, scope: 'workspace' },
    'duplicate-entry-detection': { severity: 'warn' },
  }),
  overrides: [],
}

const CONSULTING_TM_MODERATE_BLUEPRINT: BillingBlueprint = {
  schemaVersion: 1,
  id: 'consulting-tm-moderate',
  name: 'Consultoria T&M — Moderado',
  description:
    'Combate block billing, descrições vagas e vazamento de dados internos antes do envio, com avisos suaves e isenção para rituais curtos.',
  enabled: true,
  enforcement: {
    blockPushOnError: true,
    allowOverrideWithReason: true,
    minOverrideReasonLength: 10,
    injectIntoAiDayClose: true,
  },
  rules: applyRulesPatch(DEFAULT_BLUEPRINT_RULES, {
    'max-entry-duration': {
      severity: 'warn',
      maxMinutes: 180,
      exemptActivities: [],
    },
    'multi-task-narrative': {
      severity: 'warn',
      minDurationMinutes: 90,
      maxSeparators: 2,
      separators: [';', '\n-', '•'],
    },
    'require-comment': { severity: 'error', exemptActivities: [] },
    'min-comment-length': {
      severity: 'warn',
      minChars: 15,
      exemptUnderMinutes: 20,
      exemptActivities: [],
    },
    'forbidden-vague-terms': {
      severity: 'warn',
      exactTerms: [
        'ajustes',
        'ajuste',
        'suporte',
        'desenvolvimento',
        'dev',
        'correcoes',
        'correcao',
        'bugfix',
        'fix',
        'reuniao',
        'analise',
        'pesquisa',
        'trabalho',
        'updates',
        'work',
        'support',
        'meeting',
      ],
      minContextWords: 3,
      exemptActivities: [],
    },
    'privacy-forbidden-patterns': {
      severity: 'error',
      blockFilePaths: true,
      blockUrls: true,
      blockCommitHashes: true,
      blockSqlPatterns: true,
      customBlockedTerms: [],
    },
    'rounding-increment': {
      severity: 'off',
      incrementMinutes: 15,
      policy: 'up',
      toleranceSeconds: 30,
    },
    'min-entry-duration': { severity: 'warn', minMinutes: 5 },
    'max-daily-hours': { severity: 'warn', maxHours: 10, scope: 'connection' },
    'duplicate-entry-detection': { severity: 'warn' },
    'task-budget-threshold': { severity: 'warn', warnPercent: 100 },
  }),
  overrides: [
    {
      id: 'short-meetings-exemption',
      name: 'Rituais curtos (<= 30 min)',
      match: {
        activityNames: ['Reunião', 'Meeting', 'Daily'],
        maxDurationMinutes: 30,
      },
      rules: {
        'min-comment-length': { severity: 'off' },
        'forbidden-vague-terms': { severity: 'off' },
      },
    },
  ],
}

const CONSULTING_TM_STRICT_BLUEPRINT: BillingBlueprint = {
  schemaVersion: 1,
  id: 'consulting-tm-strict',
  name: 'Consultoria T&M — Rigoroso (Contrato Enterprise)',
  description:
    'Bloqueia envio remoto de block billing, descrições vagas, incrementos fora de 15 min e vazamento de dados, permitindo envio apenas após correção ou justificativa.',
  enabled: true,
  enforcement: {
    blockPushOnError: true,
    allowOverrideWithReason: true,
    minOverrideReasonLength: 12,
    injectIntoAiDayClose: true,
  },
  rules: applyRulesPatch(CONSULTING_TM_MODERATE_BLUEPRINT.rules, {
    'max-entry-duration': {
      severity: 'error',
      maxMinutes: 180,
      exemptActivities: [],
    },
    'multi-task-narrative': {
      severity: 'error',
      minDurationMinutes: 90,
      maxSeparators: 2,
      separators: [';', '\n-', '•'],
    },
    'require-comment': { severity: 'error', exemptActivities: [] },
    'min-comment-length': {
      severity: 'error',
      minChars: 20,
      exemptUnderMinutes: 15,
      exemptActivities: [],
    },
    'forbidden-vague-terms': {
      severity: 'error',
    },
    'privacy-forbidden-patterns': {
      severity: 'error',
    },
    'rounding-increment': {
      severity: 'error',
      incrementMinutes: 15,
      policy: 'up',
      toleranceSeconds: 30,
    },
    'max-daily-hours': { severity: 'error', maxHours: 10, scope: 'connection' },
    'retroactive-window': {
      severity: 'warn',
      maxPastDays: 10,
      monthlyCutoffDay: 3,
    },
    'weekend-work-guard': { severity: 'warn' },
  }),
  overrides: CONSULTING_TM_MODERATE_BLUEPRINT.overrides,
}

export const BUILTIN_BLUEPRINT_PRESETS: readonly QualityGatePresetMetadata[] = [
  {
    id: 'disabled',
    label: 'Desativado',
    summary: 'Sem validações de Quality Gate ativas neste escopo.',
    blueprint: createDefaultDisabledBlueprint(),
  },
  {
    id: 'personal-hygiene',
    label: 'Higiene & Privacidade',
    summary:
      'Bloqueia vazamento de dados técnicos sensíveis e avisa sobre micro-entradas ou excesso diário.',
    blueprint: PERSONAL_HYGIENE_BLUEPRINT,
  },
  {
    id: 'consulting-tm-moderate',
    label: 'Consultoria T&M — Moderado',
    summary:
      'Recomendado: alerta block billing e descrições vagas, bloqueia comentários vazios ou sensíveis.',
    blueprint: CONSULTING_TM_MODERATE_BLUEPRINT,
  },
  {
    id: 'consulting-tm-strict',
    label: 'Consultoria T&M — Rigoroso',
    summary:
      'Gate rígido com arredondamento de 15 min e bloqueio de entradas longas agrupadas ou genéricas (com justificativa).',
    blueprint: CONSULTING_TM_STRICT_BLUEPRINT,
  },
]

export function getBlueprintPresetById(
  presetId: QualityGatePresetMetadata['id'],
): BillingBlueprint {
  const found = BUILTIN_BLUEPRINT_PRESETS.find((item) => item.id === presetId)

  if (found !== undefined) {
    return found.blueprint
  }

  return createDefaultDisabledBlueprint()
}
