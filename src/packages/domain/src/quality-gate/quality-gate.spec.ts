import { describe, expect, it } from 'vitest'

import {
  applyRulesPatch,
  type BillingBlueprint,
  buildQualityGateAiPolicySummary,
  BUILTIN_BLUEPRINT_PRESETS,
  computeEntryQualityFingerprint,
  computeRoundedDurationSeconds,
  createDefaultDisabledBlueprint,
  DEFAULT_BLUEPRINT_RULES,
  detectAndSanitizeSensitiveText,
  evaluateDayQualityGate,
  evaluateEntryQualityGate,
  getBlueprintPresetById,
  matchesWildcardPattern,
  parseBillingBlueprintJson,
  type QualityGateEntryInput,
  resolveEffectiveBlueprint,
  serializeBillingBlueprint,
  validateBillingBlueprint,
} from './index'

function makeEntry(
  overrides: Partial<QualityGateEntryInput> = {},
): QualityGateEntryInput {
  return {
    id: 'entry-1',
    connectionInstanceId: 'conn-redmine',
    taskId: '81249',
    taskTitle: 'Cálculo de alíquota interestadual no módulo fiscal',
    taskStatusName: 'Em andamento',
    taskProjectName: 'ERP Core V2',
    taskEstimatedHours: 10,
    taskSpentHours: 4,
    activityId: 'act-dev',
    activityName: 'Desenvolvimento',
    startDate: '2026-12-23T09:00:00.000Z',
    endDate: '2026-12-23T10:00:00.000Z',
    durationSeconds: 3600,
    comments: 'Implementação da validação de alíquota interestadual',
    timeStatus: 'finished',
    isDeleted: false,
    isSuggestion: false,
    isDraft: false,
    ...overrides,
  }
}

describe('Quality Gate — Schema & Presets', () => {
  it('valida todos os presets embutidos sem erros', () => {
    for (const preset of BUILTIN_BLUEPRINT_PRESETS) {
      const result = validateBillingBlueprint(preset.blueprint)
      expect(result.isSuccess()).toBe(true)
    }
  })

  it('faz parse e round-trip de JSON válido preenchendo regras omitidas com default off', () => {
    const minimalJson = JSON.stringify({
      schemaVersion: 1,
      id: 'cliente-x',
      name: 'Cliente X',
      enabled: true,
      rules: {
        'max-entry-duration': {
          severity: 'error',
          maxMinutes: 180,
          exemptActivities: [],
        },
      },
    })

    const parsed = parseBillingBlueprintJson(minimalJson)
    expect(parsed.isSuccess()).toBe(true)

    if (parsed.isSuccess()) {
      expect(parsed.success.rules['max-entry-duration'].severity).toBe('error')
      expect(parsed.success.rules['rounding-increment'].severity).toBe('off')

      const reParsed = parseBillingBlueprintJson(
        serializeBillingBlueprint(parsed.success),
      )
      expect(reParsed.isSuccess()).toBe(true)
    }
  })

  it('rejeita JSON inválido, schemaVersion errada e override duplicado via Either', () => {
    const badSyntax = parseBillingBlueprintJson('{ invalid')
    expect(badSyntax.isFailure()).toBe(true)

    const badVersion = parseBillingBlueprintJson(
      JSON.stringify({
        schemaVersion: 2,
        id: 'x',
        name: 'X',
        enabled: true,
      }),
    )
    expect(badVersion.isFailure()).toBe(true)

    const dupOverride = parseBillingBlueprintJson(
      JSON.stringify({
        schemaVersion: 1,
        id: 'dup',
        name: 'Dup',
        enabled: true,
        overrides: [
          { id: 'o1', name: 'A', match: {}, rules: {} },
          { id: 'o1', name: 'B', match: {}, rules: {} },
        ],
      }),
    )
    expect(dupOverride.isFailure()).toBe(true)
  })

  it('resolve cascata workspace vs conexão corretamente', () => {
    const ws = getBlueprintPresetById('personal-hygiene')
    const conn = getBlueprintPresetById('consulting-tm-strict')

    expect(resolveEffectiveBlueprint(ws, null)).toBe(ws)
    expect(resolveEffectiveBlueprint(ws, conn)).toBe(conn)
    expect(resolveEffectiveBlueprint(null, null)).toBeNull()
  })
})

describe('Quality Gate — Regras Determinísticas & Anti-Falso-Positivo', () => {
  it('retorna status skipped (nunca pass) quando Blueprint desativado, deletado, sugestão ou timer ativo', () => {
    const strict = getBlueprintPresetById('consulting-tm-strict')
    const disabled = createDefaultDisabledBlueprint()
    const badEntry = makeEntry({ comments: '', durationSeconds: 18000 })

    expect(
      evaluateEntryQualityGate(badEntry, [badEntry], disabled).status,
    ).toBe('skipped')
    expect(
      evaluateEntryQualityGate(
        makeEntry({ comments: '', isDeleted: true }),
        [],
        strict,
      ).status,
    ).toBe('skipped')
    expect(
      evaluateEntryQualityGate(
        makeEntry({ comments: '', timeStatus: 'running' }),
        [],
        strict,
      ).status,
    ).toBe('skipped')
    expect(
      evaluateEntryQualityGate(
        makeEntry({ comments: '', timeStatus: 'paused' }),
        [],
        strict,
      ).status,
    ).toBe('skipped')
    expect(
      evaluateEntryQualityGate(
        makeEntry({
          comments: '',
          timeStatus: 'suggestion',
          isSuggestion: true,
        }),
        [],
        strict,
      ).status,
    ).toBe('skipped')
  })

  it('evita falso positivo em números longos (NFe/protocolo), remove nome da tabela SQL e mantém match exato sem wildcard', () => {
    expect(matchesWildcardPattern('ERP Core ERP', 'ERP')).toBe(false)
    expect(matchesWildcardPattern('ERP', 'ERP')).toBe(true)

    const rule = {
      severity: 'error' as const,
      blockFilePaths: true,
      blockUrls: true,
      blockCommitHashes: true,
      blockSqlPatterns: true,
      customBlockedTerms: [],
    }
    const nfeText = 'Validação da NFe 35261226019876543210 protocolo 2026122601'
    const nfeResult = detectAndSanitizeSensitiveText(nfeText, rule)
    expect(nfeResult.matchedTokens).toEqual([])
    expect(nfeResult.sanitizedComment).toBe(nfeText)

    const sqlText =
      'Correção no relatório após SELECT * FROM tabela_clientes e DELETE FROM logs_temp'
    const sqlResult = detectAndSanitizeSensitiveText(sqlText, rule)
    expect(sqlResult.matchedTokens.length).toBe(2)
    expect(sqlResult.sanitizedComment).not.toContain('tabela_clientes')
    expect(sqlResult.sanitizedComment).not.toContain('logs_temp')

    const strict = getBlueprintPresetById('consulting-tm-strict')
    const invalidDateEntry = makeEntry({
      startDate: 'invalid-date',
      durationSeconds: 5 * 3600,
    })
    const invalidDateEval = evaluateEntryQualityGate(
      invalidDateEntry,
      [invalidDateEntry],
      strict,
    )
    const blockFinding = invalidDateEval.findings.find(
      (item) => item.ruleId === 'max-entry-duration',
    )
    expect(blockFinding?.quickFixes).toEqual([])
  })

  it('detecta block billing (> maxMinutes) e gera Quick-Fix de divisão usando gap real do Observar', () => {
    const strict = getBlueprintPresetById('consulting-tm-strict')
    const longEntry = makeEntry({
      startDate: '2026-12-23T08:00:00.000Z',
      endDate: '2026-12-23T12:30:00.000Z',
      durationSeconds: 4.5 * 3600,
      comments: 'Implementação fiscal; revisão de regras tributárias',
    })

    const evaluation = evaluateEntryQualityGate(
      longEntry,
      [longEntry],
      strict,
      {
        observedIntervals: [
          {
            startIso: '2026-12-23T08:00:00.000Z',
            endIso: '2026-12-23T10:00:00.000Z',
            title: 'Bloco 1',
          },
          {
            startIso: '2026-12-23T10:20:00.000Z',
            endIso: '2026-12-23T12:30:00.000Z',
            title: 'Bloco 2',
          },
        ],
      },
    )

    const finding = evaluation.findings.find(
      (item) => item.ruleId === 'max-entry-duration',
    )
    expect(finding).toBeDefined()
    expect(finding?.severity).toBe('error')

    const splitFix = finding?.quickFixes.find(
      (fix) => fix.kind === 'split_entry',
    )
    expect(splitFix).toBeDefined()

    if (splitFix && splitFix.kind === 'split_entry') {
      expect(splitFix.parts.length).toBe(2)
      expect(splitFix.parts[0]?.durationSeconds).toBe(7800)
      expect(splitFix.parts[1]?.durationSeconds).toBe(8400)
      expect(splitFix.parts[0]?.comments).toBe('Implementação fiscal')
      expect(splitFix.parts[1]?.comments).toBe('revisão de regras tributárias')
    }
  })

  it('evita falso positivo em forbidden-vague-terms para frases ricas, mas bloqueia termo genérico isolado', () => {
    const moderate = getBlueprintPresetById('consulting-tm-moderate')

    const vague = makeEntry({ comments: 'Ajustes.' })
    const rich = makeEntry({
      comments: 'Ajustes na validação de alíquota interestadual do ICMS',
    })

    const vagueEval = evaluateEntryQualityGate(vague, [vague], moderate)
    const richEval = evaluateEntryQualityGate(rich, [rich], moderate)

    expect(
      vagueEval.findings.some(
        (item) => item.ruleId === 'forbidden-vague-terms',
      ),
    ).toBe(true)
    expect(
      richEval.findings.some((item) => item.ruleId === 'forbidden-vague-terms'),
    ).toBe(false)
  })

  it('isenta rituais curtos via override explícito configurado no modelo (sem hardcode de idioma nos presets)', () => {
    const moderate = getBlueprintPresetById('consulting-tm-moderate')
    const strict = getBlueprintPresetById('consulting-tm-strict')

    expect(moderate.overrides).toEqual([])
    expect(strict.overrides).toEqual([])

    const strictWithOverride: BillingBlueprint = {
      ...strict,
      overrides: [
        {
          id: 'short-meetings-exemption',
          name: 'Rituais curtos (<= 30 min)',
          match: {
            activityNames: ['Reunião'],
            maxDurationMinutes: 30,
          },
          rules: {
            'min-comment-length': { severity: 'off' },
            'forbidden-vague-terms': { severity: 'off' },
          },
        },
      ],
    }

    const daily = makeEntry({
      activityName: 'Reunião',
      durationSeconds: 15 * 60,
      comments: 'Reunião',
    })

    const evaluation = evaluateEntryQualityGate(
      daily,
      [daily],
      strictWithOverride,
    )
    expect(
      evaluation.findings.some((item) => item.ruleId === 'min-comment-length'),
    ).toBe(false)
    expect(
      evaluation.findings.some(
        (item) => item.ruleId === 'forbidden-vague-terms',
      ),
    ).toBe(false)
    expect(evaluation.isPushBlocked).toBe(false)
  })

  it('detecta e sanitiza URLs, paths locais, hashes de commit, SQL e termos customizados', () => {
    const rule = {
      severity: 'error' as const,
      blockFilePaths: true,
      blockUrls: true,
      blockCommitHashes: true,
      blockSqlPatterns: true,
      customBlockedTerms: ['BancoSecreto'],
    }
    const raw =
      'Correção no módulo fiscal C:\\projetos\\erp\\fiscal.ts https://internal.corp/mr/12 commit a1b2c3d4e5f6 SELECT * FROM clientes BancoSecreto'

    const sanitized = detectAndSanitizeSensitiveText(raw, rule)
    expect(sanitized.matchedTokens.length).toBeGreaterThanOrEqual(5)
    expect(sanitized.sanitizedComment).not.toContain('https://')
    expect(sanitized.sanitizedComment).not.toContain('C:\\projetos')
    expect(sanitized.sanitizedComment).not.toContain('a1b2c3d4e5f6')
    expect(sanitized.sanitizedComment).not.toContain('SELECT')
    expect(sanitized.sanitizedComment).not.toContain('BancoSecreto')
    expect(sanitized.sanitizedComment).toContain('Correção no módulo fiscal')
  })

  it('valida arredondamento contratual com tolerância decimal e calcula Quick-Fix', () => {
    expect(computeRoundedDurationSeconds(67 * 60, 15, 'up')).toBe(75 * 60)
    expect(computeRoundedDurationSeconds(67 * 60, 15, 'nearest')).toBe(60 * 60)
    expect(computeRoundedDurationSeconds(14 * 60, 6, 'up')).toBe(18 * 60)

    const strict = getBlueprintPresetById('consulting-tm-strict')
    const unaligned = makeEntry({ durationSeconds: 67 * 60 })
    const alignedWithDecimalJitter = makeEntry({
      durationSeconds: 60 * 60 + 12,
    })

    const unalignedEval = evaluateEntryQualityGate(
      unaligned,
      [unaligned],
      strict,
    )
    const alignedEval = evaluateEntryQualityGate(
      alignedWithDecimalJitter,
      [alignedWithDecimalJitter],
      strict,
    )

    const roundingFinding = unalignedEval.findings.find(
      (item) => item.ruleId === 'rounding-increment',
    )
    expect(roundingFinding).toBeDefined()
    expect(roundingFinding?.quickFixes[0]?.kind).toBe('round_duration')

    expect(
      alignedEval.findings.some((item) => item.ruleId === 'rounding-increment'),
    ).toBe(false)
  })

  it('avalia teto diário, status bloqueado, janela retroativa, duplicata, referência de tarefa e fim de semana', () => {
    const blueprint: BillingBlueprint = {
      schemaVersion: 1,
      id: 'custom-all',
      name: 'Custom All',
      description: '',
      enabled: true,
      enforcement: {
        blockPushOnError: true,
        allowOverrideWithReason: true,
        minOverrideReasonLength: 10,
        injectIntoAiDayClose: true,
      },
      rules: applyRulesPatch(DEFAULT_BLUEPRINT_RULES, {
        'max-daily-hours': {
          severity: 'error',
          maxHours: 8,
          scope: 'connection',
        },
        'disallow-task-statuses': {
          severity: 'error',
          blockedStatuses: ['Fechada', 'Validada'],
        },
        'retroactive-window': {
          severity: 'warn',
          maxPastDays: 5,
          monthlyCutoffDay: 2,
        },
        'task-budget-threshold': { severity: 'warn', warnPercent: 100 },
        'duplicate-entry-detection': { severity: 'warn' },
        'require-task-reference': {
          severity: 'error',
          patternKind: 'either',
          exemptActivities: [],
        },
        'weekend-work-guard': { severity: 'warn' },
      }),
      overrides: [],
    }

    const entryA = makeEntry({
      id: 'a',
      startDate: '2026-11-28T10:00:00.000Z',
      durationSeconds: 5 * 3600,
      taskStatusName: 'Validada',
      taskEstimatedHours: 8,
      taskSpentHours: 9,
      comments: 'Ajuste na exportação do relatório fiscal mensal',
    })
    const entryB = makeEntry({
      id: 'b',
      startDate: '2026-11-28T15:00:00.000Z',
      durationSeconds: 5 * 3600,
      taskStatusName: 'Validada',
      taskEstimatedHours: 8,
      taskSpentHours: 9,
      comments: 'Ajuste na exportação do relatório fiscal mensal',
    })

    const evaluation = evaluateEntryQualityGate(
      entryA,
      [entryA, entryB],
      blueprint,
      { referenceDateKey: '2026-12-10' },
    )

    const ruleIds = evaluation.findings.map((item) => item.ruleId)
    expect(ruleIds).toContain('max-daily-hours')
    expect(ruleIds).toContain('disallow-task-statuses')
    expect(ruleIds).toContain('retroactive-window')
    expect(ruleIds).toContain('task-budget-threshold')
    expect(ruleIds).toContain('duplicate-entry-detection')
    expect(ruleIds).toContain('require-task-reference')
    expect(ruleIds).toContain('weekend-work-guard')

    const refFix = evaluation.findings
      .find((item) => item.ruleId === 'require-task-reference')
      ?.quickFixes.find((fix) => fix.kind === 'prefix_task_reference')
    expect(refFix).toBeDefined()

    if (refFix && refFix.kind === 'prefix_task_reference') {
      expect(refFix.updatedComment).toContain('#81249')
    }
  })

  it('libera push com Override justificado e invalida automaticamente após editar a entrada', () => {
    const strict = getBlueprintPresetById('consulting-tm-strict')
    const blockedEntry = makeEntry({
      durationSeconds: 4 * 3600,
      comments: 'Investigação profunda de incidente crítico em produção',
    })

    const beforeOverride = evaluateEntryQualityGate(
      blockedEntry,
      [blockedEntry],
      strict,
    )
    expect(beforeOverride.isPushBlocked).toBe(true)
    expect(beforeOverride.activeErrorRuleIds).toContain('max-entry-duration')

    const fingerprint = computeEntryQualityFingerprint(blockedEntry)
    const receipt = {
      entryId: blockedEntry.id,
      ruleIds: beforeOverride.activeErrorRuleIds,
      reason: 'Incidente contínuo de produção acompanhado sem interrupção',
      contentFingerprint: fingerprint,
      approvedAt: '2026-12-23T18:00:00.000Z',
    }

    const withOverride = evaluateEntryQualityGate(
      blockedEntry,
      [blockedEntry],
      strict,
      { overrideReceipt: receipt },
    )
    expect(withOverride.isPushBlocked).toBe(false)
    expect(withOverride.status).toBe('overridden')

    const editedEntry = makeEntry({
      ...blockedEntry,
      durationSeconds: 5 * 3600,
    })
    const afterEdit = evaluateEntryQualityGate(
      editedEntry,
      [editedEntry],
      strict,
      { overrideReceipt: receipt },
    )
    expect(afterEdit.isPushBlocked).toBe(true)
    expect(afterEdit.overrideReceipt).toBeNull()
  })

  it('avalia um dia inteiro com múltiplos projetos/wildcards e gera resumo para IA', () => {
    expect(matchesWildcardPattern('Banco Alfa — Pix', '*banco*')).toBe(true)
    expect(matchesWildcardPattern('ERP Interno', '*banco*')).toBe(false)

    const strict = getBlueprintPresetById('consulting-tm-strict')
    const e1 = makeEntry({ id: 'e1', durationSeconds: 67 * 60 })
    const e2 = makeEntry({
      id: 'e2',
      durationSeconds: 60 * 60,
      comments: 'Implementação completa da tela de faturamento mensal',
    })

    const dayEval = evaluateDayQualityGate(
      '2026-12-23',
      [e1, e2],
      () => strict,
      {},
    )
    expect(dayEval.totalBlocked).toBe(1)
    expect(dayEval.totalAutoFixable).toBe(1)

    const aiSummary = buildQualityGateAiPolicySummary(strict)
    expect(aiSummary).not.toBeNull()
    expect(aiSummary?.maxEntryMinutes).toBe(180)
    expect(aiSummary?.roundingIncrementMinutes).toBe(15)
    expect(
      buildQualityGateAiPolicySummary(createDefaultDisabledBlueprint()),
    ).toBeNull()
  })

  it('suporta regex configurável em referência de tarefa, termos vagos, privacidade, separadores e rejeita regex inválida', () => {
    const base = getBlueprintPresetById('personal-hygiene')
    const customRegexBlueprint = {
      ...base,
      rules: applyRulesPatch(base.rules, {
        'require-task-reference': {
          severity: 'error',
          patternKind: 'custom_regex',
          customRegex: 'GLPI-\\d+',
        },
        'forbidden-vague-terms': {
          severity: 'warn',
          exactTerms: ['/\\bajustes?\\b/i'],
          minContextWords: 3,
        },
        'privacy-forbidden-patterns': {
          severity: 'error',
          customBlockedTerms: ['/token_[a-z0-9]+/i'],
        },
        'multi-task-narrative': {
          severity: 'warn',
          minDurationMinutes: 60,
          maxSeparators: 2,
          separators: ['/\\s*\\|\\s*/'],
        },
      }),
    }

    expect(validateBillingBlueprint(customRegexBlueprint).isSuccess()).toBe(
      true,
    )

    const failingEntry = makeEntry({
      durationSeconds: 90 * 60,
      comments: 'Ajuste | item 2 | item 3 token_abc123',
    })
    const failingEval = evaluateEntryQualityGate(
      failingEntry,
      [failingEntry],
      customRegexBlueprint,
    )

    expect(failingEval.activeErrorRuleIds).toContain('require-task-reference')
    expect(failingEval.activeErrorRuleIds).toContain(
      'privacy-forbidden-patterns',
    )
    expect(failingEval.activeWarningRuleIds).toContain('multi-task-narrative')

    const passingEntry = makeEntry({
      durationSeconds: 90 * 60,
      comments: 'GLPI-402 Implementação do fluxo de validação configurável',
    })
    const passingEval = evaluateEntryQualityGate(
      passingEntry,
      [passingEntry],
      customRegexBlueprint,
    )
    expect(passingEval.status).toBe('pass')

    const invalidBlueprint = {
      ...base,
      rules: applyRulesPatch(base.rules, {
        'require-task-reference': {
          severity: 'error',
          patternKind: 'custom_regex',
          customRegex: '[unclosed',
        },
      }),
    }
    expect(validateBillingBlueprint(invalidBlueprint).isFailure()).toBe(true)
  })

  it('rejeita padrões regex com backtracking catastrófico (anti-ReDoS)', () => {
    const base = getBlueprintPresetById('consulting-tm-strict')

    const evilCustomRegex = {
      ...base,
      rules: applyRulesPatch(base.rules, {
        'require-task-reference': {
          severity: 'error',
          patternKind: 'custom_regex',
          customRegex: '(a+)+$',
        },
      }),
    }
    const customRegexResult = validateBillingBlueprint(evilCustomRegex)
    expect(customRegexResult.isFailure()).toBe(true)

    const evilPrivacyTerm = {
      ...base,
      rules: applyRulesPatch(base.rules, {
        'privacy-forbidden-patterns': {
          severity: 'error',
          customBlockedTerms: ['/([a-z]+)*/i'],
        },
      }),
    }
    expect(validateBillingBlueprint(evilPrivacyTerm).isFailure()).toBe(true)

    const evilVagueJson = JSON.stringify({
      schemaVersion: 1,
      id: 'redos-json',
      name: 'Teste ReDoS',
      enabled: true,
      rules: {
        'forbidden-vague-terms': {
          severity: 'error',
          exactTerms: ['/^((a+)+)$/i'],
        },
      },
    })
    expect(parseBillingBlueprintJson(evilVagueJson).isFailure()).toBe(true)
  })

  it('valida min-entry-duration bloqueando abaixo do mínimo e liberando quando atinge o limite', () => {
    const base = getBlueprintPresetById('consulting-tm-moderate')
    const blueprint = {
      ...base,
      rules: applyRulesPatch(base.rules, {
        'min-entry-duration': {
          severity: 'error',
          minMinutes: 15,
        },
        'rounding-increment': {
          severity: 'off',
        },
      }),
    }

    const shortEntry = makeEntry({
      durationSeconds: 300,
      comments: '#81249 Ajuste pontual no cálculo de tributos',
    })
    const shortEval = evaluateEntryQualityGate(
      shortEntry,
      [shortEntry],
      blueprint,
    )
    expect(shortEval.status).toBe('blocked')
    expect(
      shortEval.findings.some((f) => f.ruleId === 'min-entry-duration'),
    ).toBe(true)

    const okEntry = makeEntry({
      durationSeconds: 900,
      comments: '#81249 Ajuste pontual no cálculo de tributos',
    })
    const okEval = evaluateEntryQualityGate(okEntry, [okEntry], blueprint)
    expect(okEval.status).toBe('pass')
  })

  it('projeta task-budget-threshold somando entradas ainda não sincronizadas sem duplicar já sincronizadas', () => {
    const blueprint: BillingBlueprint = {
      ...createDefaultDisabledBlueprint(),
      id: 'budget-test',
      name: 'Budget Test',
      enabled: true,
      rules: applyRulesPatch(DEFAULT_BLUEPRINT_RULES, {
        'task-budget-threshold': { severity: 'warn', warnPercent: 100 },
      }),
    }

    const pendingEntry = makeEntry({
      id: 'pending-budget',
      taskEstimatedHours: 10,
      taskSpentHours: 9,
      durationSeconds: 4 * 3600,
      isSynced: false,
    })
    const pendingEval = evaluateEntryQualityGate(
      pendingEntry,
      [pendingEntry],
      blueprint,
    )
    const pendingFinding = pendingEval.findings.find(
      (f) => f.ruleId === 'task-budget-threshold',
    )
    expect(pendingFinding).toBeDefined()
    expect(pendingFinding?.message).toContain('13.0h')
    expect(pendingFinding?.message).toContain('130%')

    const syncedEntry = makeEntry({
      id: 'synced-budget',
      taskEstimatedHours: 10,
      taskSpentHours: 6,
      durationSeconds: 4 * 3600,
      isSynced: true,
    })
    const syncedEval = evaluateEntryQualityGate(
      syncedEntry,
      [syncedEntry],
      blueprint,
    )
    expect(
      syncedEval.findings.some((f) => f.ruleId === 'task-budget-threshold'),
    ).toBe(false)
  })

  it('conta totalBlocked e totalWarnings de forma consistente por entrada em evaluateDayQualityGate', () => {
    const blueprint: BillingBlueprint = {
      ...createDefaultDisabledBlueprint(),
      id: 'count-test',
      name: 'Count Test',
      enabled: true,
      rules: applyRulesPatch(DEFAULT_BLUEPRINT_RULES, {
        'require-comment': { severity: 'error', exemptActivities: [] },
        'min-entry-duration': { severity: 'warn', minMinutes: 15 },
        'weekend-work-guard': { severity: 'warn' },
      }),
    }

    const blockedWithWarnings = makeEntry({
      id: 'blocked-1',
      startDate: '2026-12-27T10:00:00.000Z',
      durationSeconds: 300,
      comments: '',
    })
    const warnOnlyMultipleRules = makeEntry({
      id: 'warn-1',
      startDate: '2026-12-27T11:00:00.000Z',
      durationSeconds: 300,
      comments: 'Implementação validada de teste',
    })

    const dayEval = evaluateDayQualityGate(
      '2026-12-27',
      [blockedWithWarnings, warnOnlyMultipleRules],
      () => blueprint,
      {},
    )
    expect(dayEval.totalBlocked).toBe(1)
    expect(dayEval.totalWarnings).toBe(1)
  })

  it('inclui todas as regras ativas e regex customizada em buildQualityGateAiPolicySummary', () => {
    const base = getBlueprintPresetById('consulting-tm-strict')
    const customBlueprint: BillingBlueprint = {
      ...base,
      rules: applyRulesPatch(base.rules, {
        'require-comment': { severity: 'error', exemptActivities: ['Daily'] },
        'require-task-reference': {
          severity: 'error',
          patternKind: 'custom_regex',
          customRegex: 'GLPI-\\d+',
          exemptActivities: ['Daily'],
        },
        'multi-task-narrative': {
          severity: 'warn',
          minDurationMinutes: 90,
          maxSeparators: 2,
          separators: [';', '|'],
        },
        'retroactive-window': {
          severity: 'warn',
          maxPastDays: 7,
          monthlyCutoffDay: 3,
        },
        'weekend-work-guard': { severity: 'warn' },
      }),
      overrides: [
        {
          id: 'ov-1',
          name: 'Curta',
          match: { activityNames: ['Daily'], maxDurationMinutes: 15 },
          rules: { 'min-comment-length': { severity: 'off' } },
        },
      ],
    }

    const summary = buildQualityGateAiPolicySummary(customBlueprint)
    expect(summary).not.toBeNull()
    expect(summary?.requireTaskReferenceCustomRegex).toBe('GLPI-\\d+')
    expect(summary?.multiTaskNarrative).toEqual({
      minDurationMinutes: 90,
      maxSeparators: 2,
      separators: [';', '|'],
    })
    expect(summary?.exemptActivitiesByRule['require-comment']).toEqual([
      'Daily',
    ])
    expect(summary?.retroactiveWindow).toEqual({
      maxPastDays: 7,
      monthlyCutoffDay: 3,
    })
    expect(summary?.weekendWorkGuard).toBe(true)
    expect(summary?.overrides).toHaveLength(1)
  })

  it('usa linguagem clara em português sem jargões block billing ou faturamento nos achados', () => {
    const strict = getBlueprintPresetById('consulting-tm-strict')
    const longWeekend = makeEntry({
      startDate: '2026-12-27T08:00:00.000Z',
      endDate: '2026-12-27T12:30:00.000Z',
      durationSeconds: 4.5 * 3600,
    })

    const evaluation = evaluateEntryQualityGate(
      longWeekend,
      [longWeekend],
      strict,
    )
    const serialized = JSON.stringify(evaluation.findings).toLowerCase()
    expect(serialized).not.toContain('block billing')
    expect(serialized).not.toContain('faturamento')
  })
})
