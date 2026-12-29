import {
  type BillingBlueprint,
  buildQualityGateAiPolicySummary,
  computeEntryQualityFingerprint,
  createDefaultDisabledBlueprint,
  evaluateDayQualityGate,
  getBlueprintPresetById,
  type QualityGateEntryInput,
  type QualityGateOverrideReceipt,
  type QualityGateQuickFix,
} from '@rastrokit/application'
import { describe, expect, it } from 'vitest'

import type { SyncMetadataItem } from '@/local-db/schemas/metadata-sync-schema'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import { DEFAULT_DAY_CLOSE_PROMPT } from '@/pages/time-entries/lib/day-close'

import {
  buildAutoAgentPrompt,
  selectActiveAiQualityGateBlueprint,
} from './agent-actions-runner'
import {
  applyAllAutoFixableQualityGateFixes,
  applyQualityGateQuickFixToRows,
  buildRebuildQualityGateEntryInputs,
  type EditableRebuildRow,
  resolveRebuildRowOverridesById,
} from './day-rebuild-editable-table'

const sampleTask: SyncTaskRxDBDTO = {
  id: 'conn-1::81249',
  sourceId: '81249',
  connectionInstanceId: 'conn-1',
  dataSourceId: 'redmine',
  _deleted: false,
  syncStatus: 'synced',
  lastPulledAt: null,
  lastPushedAt: null,
  lastReconciledAt: null,
  title: 'Validação fiscal de notas interestaduais',
  projectName: 'Cliente ACME',
  status: { id: '2', name: 'Em andamento' },
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-22T09:00:00.000Z',
  timeEntryIds: [],
}

const sampleActivity: SyncMetadataItem = {
  id: '9',
  name: 'Desenvolvimento',
  icon: 'code',
  colors: {
    badge: '#000',
    background: '#fff',
    text: '#000',
  },
}

describe('Quality Gate Shift-Left in AI Day-Close Prompt', () => {
  it('references qualityGatePolicy and key constraints inside DEFAULT_DAY_CLOSE_PROMPT', () => {
    expect(DEFAULT_DAY_CLOSE_PROMPT).toContain('qualityGatePolicy')
    expect(DEFAULT_DAY_CLOSE_PROMPT).toContain('maxEntryMinutes')
    expect(DEFAULT_DAY_CLOSE_PROMPT).toContain('roundingIncrementMinutes')
    expect(DEFAULT_DAY_CLOSE_PROMPT).toContain('roundingPolicy')
    expect(DEFAULT_DAY_CLOSE_PROMPT).toContain('Quality Gate')
  })

  it('injects qualityGatePolicy JSON and guidance rules into buildAutoAgentPrompt when active', () => {
    const strictBlueprint = getBlueprintPresetById('consulting-tm-strict')
    const policySummary = buildQualityGateAiPolicySummary(strictBlueprint)

    expect(policySummary).not.toBeNull()

    const prompt = buildAutoAgentPrompt({
      date: '2026-12-22',
      instructions: 'Feche o dia {{date}}.',
      dayContext: null,
      loggedEntries: [],
      activitiesByConnection: {},
      qualityGatePolicy: policySummary,
    })

    expect(prompt).toContain('POLÍTICA ATIVA DE QUALITY GATE')
    expect(prompt).toContain(strictBlueprint.name)
    expect(prompt).toContain('maxEntryMinutes')
    expect(prompt).toContain('roundingIncrementMinutes')
    expect(prompt).toContain('forbiddenVagueTerms')
    expect(prompt).toContain('privacyGuards')
    expect(prompt).toContain('blockedTaskStatuses')
    expect(prompt).toContain('requireTaskReference')

    const payloadStart = prompt.lastIndexOf('\n\n')
    const payload = JSON.parse(prompt.slice(payloadStart + 2))

    expect(payload.qualityGatePolicy).toEqual(policySummary)
    expect(payload.qualityGatePolicy.maxEntryMinutes).toBe(180)
    expect(payload.qualityGatePolicy.roundingIncrementMinutes).toBe(15)
    expect(payload.qualityGatePolicy.roundingPolicy).toBe('up')
  })

  it('omits Quality Gate guidance and payload noise when qualityGatePolicy is null', () => {
    const prompt = buildAutoAgentPrompt({
      date: '2026-12-22',
      instructions: 'Feche o dia {{date}}.',
      dayContext: null,
      loggedEntries: [],
      activitiesByConnection: {},
      qualityGatePolicy: null,
    })

    expect(prompt).not.toContain('POLÍTICA ATIVA DE QUALITY GATE')
    expect(prompt).not.toContain('qualityGatePolicy')

    const payloadStart = prompt.lastIndexOf('\n\n')
    const payload = JSON.parse(prompt.slice(payloadStart + 2))

    expect(payload.qualityGatePolicy).toBeUndefined()
  })

  it('prefers active per-connection overrides for preferredConnectionIds over workspace blueprint, falling back cleanly', () => {
    const disabledBlueprint = createDefaultDisabledBlueprint()
    const moderateBlueprint = getBlueprintPresetById('consulting-tm-moderate')
    const strictBlueprint = getBlueprintPresetById('consulting-tm-strict')
    const strictWithoutAi: BillingBlueprint = {
      ...strictBlueprint,
      enforcement: {
        ...strictBlueprint.enforcement,
        injectIntoAiDayClose: false,
      },
    }

    expect(
      selectActiveAiQualityGateBlueprint(
        {
          workspaceBlueprint: moderateBlueprint,
          connectionBlueprints: { 'conn-1': strictBlueprint },
        },
        ['conn-1'],
      ),
    ).toBe(strictBlueprint)

    expect(
      selectActiveAiQualityGateBlueprint(
        {
          workspaceBlueprint: moderateBlueprint,
          connectionBlueprints: { 'conn-2': strictBlueprint },
        },
        ['conn-1', 'conn-2'],
      ),
    ).toBe(strictBlueprint)

    expect(
      selectActiveAiQualityGateBlueprint(
        {
          workspaceBlueprint: moderateBlueprint,
          connectionBlueprints: { 'conn-other': strictBlueprint },
        },
        ['conn-1'],
      ),
    ).toBe(moderateBlueprint)

    expect(
      selectActiveAiQualityGateBlueprint(
        {
          workspaceBlueprint: moderateBlueprint,
          connectionBlueprints: { 'conn-1': disabledBlueprint },
        },
        ['conn-1'],
      ),
    ).toBeNull()

    expect(
      selectActiveAiQualityGateBlueprint({
        workspaceBlueprint: moderateBlueprint,
        connectionBlueprints: { 'conn-1': strictBlueprint },
      }),
    ).toBe(moderateBlueprint)

    expect(
      selectActiveAiQualityGateBlueprint({
        workspaceBlueprint: null,
        connectionBlueprints: {
          'conn-off': disabledBlueprint,
          'conn-no-ai': strictWithoutAi,
          'conn-active': strictBlueprint,
        },
      }),
    ).toBe(strictBlueprint)

    expect(
      selectActiveAiQualityGateBlueprint({
        workspaceBlueprint: disabledBlueprint,
        connectionBlueprints: {
          'conn-no-ai': strictWithoutAi,
        },
      }),
    ).toBeNull()
  })
})

describe('DayRebuildEditableTable Quality Gate Quick-Fixes', () => {
  it('applies round_duration, sanitize_comment, prefix_task_reference, focus_comment, and split_entry cleanly', () => {
    const baseRow: EditableRebuildRow = {
      id: 'draft-1',
      selected: true,
      task: sampleTask,
      activityId: '9',
      comment: 'Ajuste em https://internal.local/api',
      startTime: '08:00',
      endTime: '12:07',
      reason: 'Bloco longo observado',
      operation: 'create',
    }

    const rounded = applyQualityGateQuickFixToRows(
      '2026-12-22',
      [baseRow],
      'draft-1',
      {
        kind: 'round_duration',
        label: 'Arredondar para 4h 15m',
        targetSeconds: 255 * 60,
        newEndDate: new Date('2026-12-22T12:15:00').toISOString(),
      },
    )
    expect(rounded[0]?.endTime).toBe('12:15')

    const sanitized = applyQualityGateQuickFixToRows(
      '2026-12-22',
      rounded,
      'draft-1',
      {
        kind: 'sanitize_comment',
        label: 'Sanitizar comentário',
        sanitizedComment: 'Ajuste na integração',
        matchedTokens: ['https://internal.local/api'],
      },
    )
    expect(sanitized[0]?.comment).toBe('Ajuste na integração')

    const prefixed = applyQualityGateQuickFixToRows(
      '2026-12-22',
      sanitized,
      'draft-1',
      {
        kind: 'prefix_task_reference',
        label: 'Inserir referência da tarefa',
        updatedComment: '#81249 — Ajuste na integração',
      },
    )
    expect(prefixed[0]?.comment).toBe('#81249 — Ajuste na integração')

    const focused = applyQualityGateQuickFixToRows(
      '2026-12-22',
      prefixed,
      'draft-1',
      {
        kind: 'focus_comment',
        label: 'Sugerir descrição pela tarefa',
        suggestedComment:
          'Desenvolvimento em Validação fiscal de notas interestaduais',
      },
    )
    expect(focused[0]?.comment).toBe(
      'Desenvolvimento em Validação fiscal de notas interestaduais',
    )

    const splitFix: QualityGateQuickFix = {
      kind: 'split_entry',
      label: 'Dividir em 2 blocos',
      parts: [
        {
          startDate: new Date('2026-12-22T08:00:00').toISOString(),
          endDate: new Date('2026-12-22T10:00:00').toISOString(),
          durationSeconds: 7200,
          comments: 'Parte 1 validação fiscal',
        },
        {
          startDate: new Date('2026-12-22T10:00:00').toISOString(),
          endDate: new Date('2026-12-22T12:00:00').toISOString(),
          durationSeconds: 7200,
          comments: 'Parte 2 testes de integração',
        },
      ],
    }

    const splitRows = applyQualityGateQuickFixToRows(
      '2026-12-22',
      [baseRow],
      'draft-1',
      splitFix,
      (baseId, idx) => `${baseId}-part-${idx + 1}`,
    )

    expect(splitRows).toHaveLength(2)
    expect(splitRows[0]).toMatchObject({
      id: 'draft-1-part-1',
      startTime: '08:00',
      endTime: '10:00',
      comment: 'Parte 1 validação fiscal',
      activityId: '9',
      operation: 'create',
    })
    expect(splitRows[1]).toMatchObject({
      id: 'draft-1-part-2',
      startTime: '10:00',
      endTime: '12:00',
      comment: 'Parte 2 testes de integração',
      activityId: '9',
      operation: 'create',
    })

    const existingRow: EditableRebuildRow = {
      ...baseRow,
      id: 'entry:saved-1',
      targetEntryId: 'saved-1',
      operation: 'keep',
      originalStartTime: '08:00',
      originalEndTime: '12:00',
      originalSeconds: 14400,
    }

    const splitExisting = applyQualityGateQuickFixToRows(
      '2026-12-22',
      [existingRow],
      'entry:saved-1',
      splitFix,
      (baseId, idx) => `${baseId}-extra-${idx + 1}`,
    )

    expect(splitExisting).toHaveLength(2)
    expect(splitExisting[0]).toMatchObject({
      id: 'entry:saved-1',
      targetEntryId: 'saved-1',
      operation: 'extend',
      startTime: '08:00',
      endTime: '10:00',
    })
    expect(splitExisting[1]).toMatchObject({
      id: 'entry:saved-1-extra-2',
      operation: 'create',
      startTime: '10:00',
      endTime: '12:00',
    })
    expect(splitExisting[1]?.targetEntryId).toBeUndefined()
  })

  it('batch-fixes all auto-fixable findings (rounding + sanitize + task reference) without reintroducing sensitive text', () => {
    const strictBlueprint = getBlueprintPresetById('consulting-tm-strict')
    const blueprintWithRef: BillingBlueprint = {
      ...strictBlueprint,
      rules: {
        ...strictBlueprint.rules,
        'require-task-reference': {
          severity: 'error',
          patternKind: 'hash_number',
          exemptActivities: [],
        },
      },
    }

    const rows: readonly EditableRebuildRow[] = [
      {
        id: 'draft-fixable',
        selected: true,
        task: sampleTask,
        activityId: '9',
        comment:
          'Correção na validação de alíquota em https://interno.empresa/api',
        startTime: '08:00',
        endTime: '08:37',
        reason: 'Bloco observado',
        operation: 'create',
      },
    ]

    const activitiesByConnection = { 'conn-1': [sampleActivity] }
    const entryInputs = buildRebuildQualityGateEntryInputs(
      '2026-12-22',
      rows,
      activitiesByConnection,
    )
    const entryInputsById = new Map<string, QualityGateEntryInput>(
      entryInputs.map((item) => [item.id, item]),
    )

    const beforeEval = evaluateDayQualityGate(
      '2026-12-22',
      entryInputs,
      () => blueprintWithRef,
      {},
      { referenceDateKey: '2026-12-22' },
    )

    expect(beforeEval.totalBlocked).toBe(1)
    expect(beforeEval.totalAutoFixable).toBe(1)

    const fixedRows = applyAllAutoFixableQualityGateFixes(
      '2026-12-22',
      rows,
      beforeEval,
      entryInputsById,
    )

    expect(fixedRows[0]?.endTime).toBe('08:45')
    expect(fixedRows[0]?.comment).toContain('#81249')
    expect(fixedRows[0]?.comment).not.toContain('https://interno.empresa/api')

    const afterInputs = buildRebuildQualityGateEntryInputs(
      '2026-12-22',
      fixedRows,
      activitiesByConnection,
    )
    const afterEval = evaluateDayQualityGate(
      '2026-12-22',
      afterInputs,
      () => blueprintWithRef,
      {},
      { referenceDateKey: '2026-12-22' },
    )

    expect(afterEval.totalBlocked).toBe(0)
    expect(afterEval.totalAutoFixable).toBe(0)
  })

  it('picks the larger targetSeconds in batch auto-fix when both round_duration (15m) and adjust_min_duration (5m) fire on a 2m entry', () => {
    const strictBlueprint = getBlueprintPresetById('consulting-tm-strict')
    const rows: readonly EditableRebuildRow[] = [
      {
        id: 'draft-short',
        selected: true,
        task: sampleTask,
        activityId: '9',
        comment:
          'Validação rápida de emissão fiscal no ambiente de homologação',
        startTime: '08:00',
        endTime: '08:02',
        reason: 'Micro bloco',
        operation: 'create',
      },
    ]

    const activitiesByConnection = { 'conn-1': [sampleActivity] }
    const entryInputs = buildRebuildQualityGateEntryInputs(
      '2026-12-22',
      rows,
      activitiesByConnection,
    )
    const entryInputsById = new Map<string, QualityGateEntryInput>(
      entryInputs.map((item) => [item.id, item]),
    )

    const beforeEval = evaluateDayQualityGate(
      '2026-12-22',
      entryInputs,
      () => strictBlueprint,
      {},
      { referenceDateKey: '2026-12-22' },
    )

    const rowEval = beforeEval.entriesById['draft-short']
    expect(rowEval?.findings.map((item) => item.ruleId)).toEqual(
      expect.arrayContaining(['rounding-increment', 'min-entry-duration']),
    )

    const fixedRows = applyAllAutoFixableQualityGateFixes(
      '2026-12-22',
      rows,
      beforeEval,
      entryInputsById,
    )

    expect(fixedRows[0]?.endTime).toBe('08:15')

    const afterInputs = buildRebuildQualityGateEntryInputs(
      '2026-12-22',
      fixedRows,
      activitiesByConnection,
    )
    const afterEval = evaluateDayQualityGate(
      '2026-12-22',
      afterInputs,
      () => strictBlueprint,
      {},
      { referenceDateKey: '2026-12-22' },
    )

    expect(afterEval.totalBlocked).toBe(0)
    expect(afterEval.totalWarnings).toBe(0)
  })

  it('maps existing override receipts by targetEntryId so justified entries are evaluated as overridden rather than blocked', () => {
    const strictBlueprint = getBlueprintPresetById('consulting-tm-strict')
    const existingRow: EditableRebuildRow = {
      id: 'entry:saved-99',
      targetEntryId: 'saved-99',
      selected: true,
      task: sampleTask,
      activityId: '9',
      comment: 'Ajustes',
      startTime: '09:00',
      endTime: '10:00',
      reason: 'Entrada de tempo já salva no dia.',
      operation: 'keep',
      originalStartTime: '09:00',
      originalEndTime: '10:00',
      originalSeconds: 3600,
    }

    const activitiesByConnection = { 'conn-1': [sampleActivity] }
    const entryInputs = buildRebuildQualityGateEntryInputs(
      '2026-12-22',
      [existingRow],
      activitiesByConnection,
    )
    const [firstInput] = entryInputs
    expect(firstInput).toBeDefined()

    const fingerprint = firstInput
      ? computeEntryQualityFingerprint(firstInput)
      : ''
    const overridesByEntryId: Record<string, QualityGateOverrideReceipt> = {
      'saved-99': {
        entryId: 'saved-99',
        ruleIds: ['min-comment-length', 'forbidden-vague-terms'],
        reason: 'Aprovado pela liderança para fechamento emergencial.',
        contentFingerprint: fingerprint,
        approvedAt: '2026-12-22T12:00:00.000Z',
      },
    }

    const mappedOverrides = resolveRebuildRowOverridesById(
      [existingRow],
      overridesByEntryId,
    )

    expect(mappedOverrides['entry:saved-99']).toEqual(
      overridesByEntryId['saved-99'],
    )

    const evaluation = evaluateDayQualityGate(
      '2026-12-22',
      entryInputs,
      () => strictBlueprint,
      mappedOverrides,
      { referenceDateKey: '2026-12-22' },
    )

    expect(evaluation.totalBlocked).toBe(0)
    expect(evaluation.totalOverridden).toBe(1)
    expect(evaluation.entriesById['entry:saved-99']?.status).toBe('overridden')
  })
})
