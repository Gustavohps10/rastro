'use client'

import {
  ALL_QUALITY_GATE_RULE_IDS,
  applyRulesPatch,
  type BillingBlueprint,
  type BillingBlueprintOverride,
  type BillingBlueprintRules,
  type BillingBlueprintRulesPatch,
  BUILTIN_BLUEPRINT_PRESETS,
  computeEndDateIso,
  createDefaultDisabledBlueprint,
  type DailyHoursScope,
  evaluateEntryQualityGate,
  extractLocalDayKey,
  getBlueprintPresetById,
  parseBillingBlueprintJson,
  type QualityGateEntryInput,
  type QualityGateQuickFix,
  type QualityGateRuleId,
  type QualityGateSeverity,
  type RoundingIncrementMinutes,
  type RoundingPolicy,
  serializeBillingBlueprint,
  type TaskReferencePatternKind,
  validateBillingBlueprint,
} from '@rastrokit/application'
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileJson,
  FlaskConical,
  ListChecks,
  Loader2,
  Plug,
  Plus,
  RotateCcw,
  Save,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react'
import React, { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import {
  MetadataMultiSelect,
  MetadataSingleSelect,
  TagListInput,
} from '@/components/settings/quality-gate-input-controls'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useDataSourceConnections } from '@/hooks'
import {
  useQualityGate,
  useQualityGateMetadataOptions,
} from '@/hooks/use-quality-gate'
import type { QualityGateMetadataOptions } from '@/lib/quality-gate-storage'
import { cn } from '@/lib/utils'

const WORKSPACE_SCOPE_VALUE = 'workspace'

type QualityGateCategoryId =
  'privacy' | 'time' | 'tasks' | 'behavior' | 'simulator' | 'json'

interface CategoryMetadata {
  readonly id: QualityGateCategoryId
  readonly label: string
  readonly description: string
}

const CATEGORY_ITEMS: readonly CategoryMetadata[] = [
  {
    id: 'privacy',
    label: 'Descrição e privacidade',
    description:
      'Evita descrições genéricas e protege dados técnicos ou sensíveis nas Entradas de tempo.',
  },
  {
    id: 'time',
    label: 'Tempo e blocos',
    description:
      'Controla duração mínima e máxima, arredondamento, limite diário e duplicidades.',
  },
  {
    id: 'tasks',
    label: 'Tarefas e prazos',
    description:
      'Valida status permitidos da tarefa, prazo retroativo e orçamento estimado.',
  },
  {
    id: 'behavior',
    label: 'Comportamento e IA',
    description:
      'Define bloqueio, justificativa, uso pela IA e isenções para atividades específicas.',
  },
  {
    id: 'simulator',
    label: 'Testar regras',
    description:
      'Simule uma Entrada de tempo agora para conferir avisos, bloqueios e sugestões.',
  },
  {
    id: 'json',
    label: 'Configuração em JSON',
    description:
      'Importe, exporte ou edite diretamente as regras em formato JSON.',
  },
]

function getCategoryMetadata(
  categoryId: QualityGateCategoryId,
): CategoryMetadata {
  switch (categoryId) {
    case 'privacy':
      return CATEGORY_ITEMS[0]
    case 'time':
      return CATEGORY_ITEMS[1]
    case 'tasks':
      return CATEGORY_ITEMS[2]
    case 'behavior':
      return CATEGORY_ITEMS[3]
    case 'simulator':
      return CATEGORY_ITEMS[4]
    case 'json':
      return CATEGORY_ITEMS[5]
  }
}

const PRIVACY_RULE_IDS: readonly QualityGateRuleId[] = [
  'privacy-forbidden-patterns',
  'require-comment',
  'min-comment-length',
  'forbidden-vague-terms',
  'require-task-reference',
  'multi-task-narrative',
]

const TIME_RULE_IDS: readonly QualityGateRuleId[] = [
  'min-entry-duration',
  'max-entry-duration',
  'rounding-increment',
  'max-daily-hours',
  'duplicate-entry-detection',
  'weekend-work-guard',
]

const TASK_RULE_IDS: readonly QualityGateRuleId[] = [
  'disallow-task-statuses',
  'retroactive-window',
  'task-budget-threshold',
]

interface RuleMetadata {
  readonly id: QualityGateRuleId
  readonly title: string
  readonly description: string
}

const MAIN_RULES_METADATA: readonly RuleMetadata[] = [
  {
    id: 'max-entry-duration',
    title: 'Duração máxima por bloco',
    description:
      'Detecta blocos de tempo muito longos quando uma única entrada ultrapassa o limite configurado.',
  },
  {
    id: 'multi-task-narrative',
    title: 'Múltiplas atividades agrupadas',
    description:
      'Sinaliza comentários com vários separadores em blocos longos, incentivando desmembramento.',
  },
  {
    id: 'require-comment',
    title: 'Comentário obrigatório',
    description:
      'Exige descrição preenchida antes de enviar a entrada de tempo ao tracker remoto.',
  },
  {
    id: 'min-comment-length',
    title: 'Tamanho mínimo do comentário',
    description:
      'Evita descrições curtas demais para blocos acima da duração de isenção.',
  },
  {
    id: 'forbidden-vague-terms',
    title: 'Termos vagos proibidos',
    description:
      'Sinaliza descrições genéricas sem palavras suficientes de contexto funcional.',
  },
  {
    id: 'privacy-forbidden-patterns',
    title: 'Privacidade e padrões sensíveis',
    description:
      'Impede vazamento de caminhos locais, URLs, hashes de commit, SQL ou termos internos.',
  },
  {
    id: 'rounding-increment',
    title: 'Incremento de arredondamento',
    description:
      'Valida aderência da duração a múltiplos contratuais (ex.: 15 min) com tolerância.',
  },
  {
    id: 'min-entry-duration',
    title: 'Duração mínima por bloco',
    description:
      'Previne envio de micro-entradas de tempo acidentais abaixo do tempo mínimo.',
  },
  {
    id: 'max-daily-hours',
    title: 'Limite diário de horas',
    description:
      'Alerta ou bloqueia quando a soma de horas do dia excede o teto configurado.',
  },
  {
    id: 'disallow-task-statuses',
    title: 'Status de tarefa bloqueados',
    description:
      'Restringe entradas de tempo em tarefas com status encerrados ou não permitidos.',
  },
]

const ADVANCED_RULES_METADATA: readonly RuleMetadata[] = [
  {
    id: 'retroactive-window',
    title: 'Janela retroativa e corte mensal',
    description:
      'Limita lançamentos em datas passadas além do prazo ou após o dia de corte mensal.',
  },
  {
    id: 'task-budget-threshold',
    title: 'Limiar de orçamento da tarefa',
    description:
      'Avisa quando as horas gastas na tarefa atingem o percentual configurado da estimativa.',
  },
  {
    id: 'duplicate-entry-detection',
    title: 'Detecção de duplicidade',
    description:
      'Identifica entradas de tempo repetidas no mesmo dia para mesma tarefa, atividade e comentário.',
  },
  {
    id: 'require-task-reference',
    title: 'Referência da tarefa no comentário',
    description:
      'Exige incluir identificador da tarefa (#1234 ou PROJ-123) no texto do comentário.',
  },
  {
    id: 'weekend-work-guard',
    title: 'Proteção de fim de semana',
    description:
      'Sinaliza lançamentos registrados aos sábados ou domingos para confirmação.',
  },
]

interface ScopeOption {
  readonly value: string
  readonly label: string
  readonly sublabel: string | null
  readonly logoUrl: string | null
  readonly hasOverride: boolean
}

function parseSeverity(value: string): QualityGateSeverity | null {
  switch (value) {
    case 'off':
      return 'off'
    case 'warn':
      return 'warn'
    case 'error':
      return 'error'
    default:
      return null
  }
}

function parseRoundingIncrement(
  value: string,
): RoundingIncrementMinutes | null {
  switch (value) {
    case '5':
      return 5
    case '6':
      return 6
    case '10':
      return 10
    case '15':
      return 15
    case '30':
      return 30
    default:
      return null
  }
}

function parseRoundingPolicy(value: string): RoundingPolicy | null {
  switch (value) {
    case 'up':
      return 'up'
    case 'nearest':
      return 'nearest'
    case 'down':
      return 'down'
    default:
      return null
  }
}

function parseDailyHoursScope(value: string): DailyHoursScope | null {
  switch (value) {
    case 'connection':
      return 'connection'
    case 'workspace':
      return 'workspace'
    default:
      return null
  }
}

function parseTaskReferencePatternKind(
  value: string,
): TaskReferencePatternKind | null {
  switch (value) {
    case 'hash_number':
      return 'hash_number'
    case 'issue_key':
      return 'issue_key'
    case 'either':
      return 'either'
    case 'custom_regex':
      return 'custom_regex'
    default:
      return null
  }
}

function cloneBlueprint(blueprint: BillingBlueprint): BillingBlueprint {
  const rules = blueprint.rules

  return {
    schemaVersion: 1,
    id: blueprint.id,
    name: blueprint.name,
    description: blueprint.description,
    enabled: blueprint.enabled,
    enforcement: {
      blockPushOnError: blueprint.enforcement.blockPushOnError,
      allowOverrideWithReason: blueprint.enforcement.allowOverrideWithReason,
      minOverrideReasonLength: blueprint.enforcement.minOverrideReasonLength,
      injectIntoAiDayClose: blueprint.enforcement.injectIntoAiDayClose,
    },
    rules: {
      'max-entry-duration': {
        ...rules['max-entry-duration'],
        exemptActivities: [...rules['max-entry-duration'].exemptActivities],
      },
      'multi-task-narrative': {
        ...rules['multi-task-narrative'],
        separators: [...rules['multi-task-narrative'].separators],
      },
      'require-comment': {
        ...rules['require-comment'],
        exemptActivities: [...rules['require-comment'].exemptActivities],
      },
      'min-comment-length': {
        ...rules['min-comment-length'],
        exemptActivities: [...rules['min-comment-length'].exemptActivities],
      },
      'forbidden-vague-terms': {
        ...rules['forbidden-vague-terms'],
        exactTerms: [...rules['forbidden-vague-terms'].exactTerms],
        exemptActivities: [...rules['forbidden-vague-terms'].exemptActivities],
      },
      'privacy-forbidden-patterns': {
        ...rules['privacy-forbidden-patterns'],
        customBlockedTerms: [
          ...rules['privacy-forbidden-patterns'].customBlockedTerms,
        ],
      },
      'rounding-increment': {
        ...rules['rounding-increment'],
      },
      'min-entry-duration': {
        ...rules['min-entry-duration'],
      },
      'max-daily-hours': {
        ...rules['max-daily-hours'],
      },
      'disallow-task-statuses': {
        ...rules['disallow-task-statuses'],
        blockedStatuses: [...rules['disallow-task-statuses'].blockedStatuses],
      },
      'retroactive-window': {
        ...rules['retroactive-window'],
      },
      'task-budget-threshold': {
        ...rules['task-budget-threshold'],
      },
      'duplicate-entry-detection': {
        ...rules['duplicate-entry-detection'],
      },
      'require-task-reference': {
        ...rules['require-task-reference'],
        exemptActivities: [...rules['require-task-reference'].exemptActivities],
      },
      'weekend-work-guard': {
        ...rules['weekend-work-guard'],
      },
    },
    overrides: blueprint.overrides.map((item) => ({
      id: item.id,
      name: item.name,
      match: {
        projectPatterns: item.match.projectPatterns
          ? [...item.match.projectPatterns]
          : undefined,
        activityNames: item.match.activityNames
          ? [...item.match.activityNames]
          : undefined,
        minDurationMinutes: item.match.minDurationMinutes,
        maxDurationMinutes: item.match.maxDurationMinutes,
      },
      rules: { ...item.rules },
    })),
  }
}

function buildTodayNineAmIso(): string {
  const now = new Date()
  const localMorning = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    9,
    0,
    0,
    0,
  )

  return localMorning.toISOString()
}

function buildNineAmIsoForDateKey(dateKey: string): string {
  const parts = dateKey.split('-').map(Number)

  if (parts.length !== 3 || parts.some((num) => !Number.isFinite(num))) {
    return buildTodayNineAmIso()
  }

  const [year, month, day] = parts
  const localMorning = new Date(year, month - 1, day, 9, 0, 0, 0)

  if (Number.isNaN(localMorning.getTime())) {
    return buildTodayNineAmIso()
  }

  return localMorning.toISOString()
}

function slugifyOverrideId(name: string): string {
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  if (normalized.length > 0) {
    return `${normalized.slice(0, 48)}-${Date.now().toString(36)}`
  }

  return `override-${Date.now().toString(36)}`
}

function extractValidationErrorLines(
  messageKey: string,
  details?: Record<string, string[]>,
): string[] {
  if (!details) {
    return [messageKey]
  }

  const lines: string[] = []

  for (const [fieldPath, messages] of Object.entries(details)) {
    for (const message of messages) {
      lines.push(`${fieldPath}: ${message}`)
    }
  }

  if (lines.length === 0) {
    return [messageKey]
  }

  return lines
}

function pickSelectedFile(files: FileList | null): File | null {
  if (files === null) {
    return null
  }

  for (const file of Array.from(files)) {
    return file
  }

  return null
}

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text()
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
        return
      }

      resolve('')
    }

    reader.onerror = () => {
      reject(new Error('Falha ao ler arquivo selecionado.'))
    }

    reader.readAsText(file)
  })
}

function downloadBlueprintJsonFile(blueprint: BillingBlueprint): string {
  const serialized = serializeBillingBlueprint(blueprint)
  const filename = `rastro-quality-gate-${blueprint.id}.json`
  const blob = new Blob([serialized], {
    type: 'application/json;charset=utf-8',
  })
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(objectUrl)
  return filename
}

function getRuleLabelByKey(ruleKey: string): string {
  const mainMatch = MAIN_RULES_METADATA.find((item) => item.id === ruleKey)

  if (mainMatch !== undefined) {
    return mainMatch.title
  }

  const advancedMatch = ADVANCED_RULES_METADATA.find(
    (item) => item.id === ruleKey,
  )

  if (advancedMatch !== undefined) {
    return advancedMatch.title
  }

  return ruleKey
}

// ---------------------------------------------------------------------------
// Controlled Input Primitives (no useEffect sync; remounted via reset key)
// ---------------------------------------------------------------------------

function NumericInput({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  integer = true,
  disabled,
  onChange,
}: {
  readonly id: string
  readonly label: string
  readonly value: number
  readonly min: number
  readonly max: number
  readonly step?: number
  readonly integer?: boolean
  readonly disabled: boolean
  readonly onChange: (nextValue: number) => void
}) {
  const [rawText, setRawText] = useState(() => String(value))

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const nextRaw = event.target.value
    setRawText(nextRaw)

    if (nextRaw.trim().length === 0) return

    const parsed = Number(nextRaw)

    if (!Number.isFinite(parsed)) return
    if (integer && !Number.isInteger(parsed)) return

    if (parsed >= min && parsed <= max) {
      onChange(parsed)
    }
  }

  function handleBlur() {
    const parsed = Number(rawText)

    if (!Number.isFinite(parsed)) {
      setRawText(String(value))
      return
    }

    const rounded = integer ? Math.round(parsed) : parsed
    const clamped = Math.min(max, Math.max(min, rounded))
    setRawText(String(clamped))

    if (clamped !== value) {
      onChange(clamped)
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-muted-foreground text-xs font-medium">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={rawText}
        disabled={disabled}
        onChange={handleChange}
        onBlur={handleBlur}
      />
    </div>
  )
}

function NullableIntegerInput({
  id,
  label,
  placeholder,
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  readonly id: string
  readonly label: string
  readonly placeholder: string
  readonly value: number | null
  readonly min: number
  readonly max: number
  readonly disabled: boolean
  readonly onChange: (nextValue: number | null) => void
}) {
  const [rawText, setRawText] = useState(() =>
    value !== null ? String(value) : '',
  )

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const nextRaw = event.target.value
    setRawText(nextRaw)

    if (nextRaw.trim().length === 0) {
      onChange(null)
      return
    }

    const parsed = Number(nextRaw)

    if (Number.isInteger(parsed) && parsed >= min && parsed <= max) {
      onChange(parsed)
    }
  }

  function handleBlur() {
    if (rawText.trim().length === 0) {
      setRawText('')
      onChange(null)
      return
    }

    const parsed = Number(rawText)

    if (!Number.isFinite(parsed)) {
      setRawText(value !== null ? String(value) : '')
      return
    }

    const clamped = Math.min(max, Math.max(min, Math.round(parsed)))
    setRawText(String(clamped))
    onChange(clamped)
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-muted-foreground text-xs font-medium">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        placeholder={placeholder}
        value={rawText}
        disabled={disabled}
        onChange={handleChange}
        onBlur={handleBlur}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------

function QualityGateLoadingSkeleton() {
  return (
    <div
      className="flex flex-col gap-4"
      data-testid="quality-gate-loading-skeleton"
    >
      <Skeleton className="h-24 w-full rounded-lg" />
      <Skeleton className="h-44 w-full rounded-lg" />
      <Skeleton className="h-64 w-full rounded-lg" />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Rule Card Shell & Rule Editors
// ---------------------------------------------------------------------------

function RuleCardShell({
  ruleId,
  title,
  description,
  severity,
  disabled,
  onSeverityChange,
  children,
}: {
  readonly ruleId: QualityGateRuleId
  readonly title: string
  readonly description: string
  readonly severity: QualityGateSeverity
  readonly disabled: boolean
  readonly onSeverityChange: (severity: QualityGateSeverity) => void
  readonly children?: React.ReactNode
}) {
  const isActive = severity !== 'off'

  return (
    <div
      data-testid={`quality-gate-rule-${ruleId}`}
      className={cn(
        'bg-card flex flex-col gap-3 rounded-lg border p-4 transition-colors',
        severity === 'error' && 'border-destructive/40',
        severity === 'warn' && 'border-amber-500/40',
        severity === 'off' && 'border-border',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Switch
            checked={isActive}
            disabled={disabled}
            aria-label={`Ativar regra ${title}`}
            data-testid={`quality-gate-rule-switch-${ruleId}`}
            className="mt-0.5 shrink-0"
            onCheckedChange={(checked) => {
              onSeverityChange(checked ? 'warn' : 'off')
            }}
          />

          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-foreground text-sm font-medium">{title}</span>
            <p className="text-muted-foreground text-xs">{description}</p>
          </div>
        </div>

        <div className="shrink-0">
          <Select
            value={severity}
            disabled={disabled || !isActive}
            onValueChange={(nextValue) => {
              const parsed = parseSeverity(nextValue)

              if (parsed === null) {
                return
              }

              onSeverityChange(parsed)
            }}
          >
            <SelectTrigger
              size="sm"
              className={cn('w-40', !isActive && 'opacity-50')}
              aria-label={`Ação ao reprovar em ${title}`}
              data-testid={`quality-gate-rule-severity-${ruleId}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="off">Desligada</SelectItem>
                <SelectItem value="warn">Apenas avisar</SelectItem>
                <SelectItem value="error">Bloquear envio</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>

      {children && (
        <>
          <Separator />
          <div className={cn('flex flex-col gap-3', !isActive && 'opacity-50')}>
            {children}
          </div>
        </>
      )}
    </div>
  )
}

function RuleParametersBody({
  ruleId,
  rules,
  metadataOptions,
  disabled,
  resetKey,
  onPatchRule,
}: {
  readonly ruleId: QualityGateRuleId
  readonly rules: BillingBlueprintRules
  readonly metadataOptions: QualityGateMetadataOptions
  readonly disabled: boolean
  readonly resetKey: string
  readonly onPatchRule: (patch: BillingBlueprintRulesPatch) => void
}) {
  switch (ruleId) {
    case 'max-entry-duration': {
      const rule = rules['max-entry-duration']

      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <NumericInput
            key={`${resetKey}-max-entry-minutes`}
            id="rule-max-entry-minutes"
            label="Duração máxima (minutos)"
            value={rule.maxMinutes}
            min={15}
            max={1440}
            disabled={disabled}
            onChange={(maxMinutes) =>
              onPatchRule({ 'max-entry-duration': { maxMinutes } })
            }
          />
          <MetadataMultiSelect
            key={`${resetKey}-max-entry-exempt`}
            id="rule-max-entry-exempt"
            label="Atividades isentas"
            placeholder="Selecionar atividades..."
            emptyMessage="Nenhuma atividade sincronizada encontrada."
            options={metadataOptions.activities}
            values={rule.exemptActivities}
            disabled={disabled}
            onChange={(exemptActivities) =>
              onPatchRule({ 'max-entry-duration': { exemptActivities } })
            }
          />
        </div>
      )
    }

    case 'multi-task-narrative': {
      const rule = rules['multi-task-narrative']

      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <NumericInput
            key={`${resetKey}-multi-task-min-duration`}
            id="rule-multi-task-min-duration"
            label="Duração mínima (minutos)"
            value={rule.minDurationMinutes}
            min={15}
            max={720}
            disabled={disabled}
            onChange={(minDurationMinutes) =>
              onPatchRule({ 'multi-task-narrative': { minDurationMinutes } })
            }
          />
          <NumericInput
            key={`${resetKey}-multi-task-max-sep`}
            id="rule-multi-task-max-sep"
            label="Máximo de separadores"
            value={rule.maxSeparators}
            min={1}
            max={10}
            disabled={disabled}
            onChange={(maxSeparators) =>
              onPatchRule({ 'multi-task-narrative': { maxSeparators } })
            }
          />
          <TagListInput
            key={`${resetKey}-multi-task-separators`}
            id="rule-multi-task-separators"
            label="Separadores (aceita texto ou /regex/)"
            placeholder="Digite separador ou /regex/ e Enter (ex.: ;)"
            values={rule.separators}
            disabled={disabled}
            formatTag={(value) => (value === '\n' ? '\\n' : value)}
            parseTag={(raw) => {
              const trimmed = raw.trim()

              if (trimmed === '\\n') {
                return '\n'
              }

              return trimmed
            }}
            onChange={(separators) =>
              onPatchRule({ 'multi-task-narrative': { separators } })
            }
          />
        </div>
      )
    }

    case 'require-comment': {
      const rule = rules['require-comment']

      return (
        <MetadataMultiSelect
          key={`${resetKey}-require-comment-exempt`}
          id="rule-require-comment-exempt"
          label="Atividades isentas"
          placeholder="Selecionar atividades..."
          emptyMessage="Nenhuma atividade sincronizada encontrada."
          options={metadataOptions.activities}
          values={rule.exemptActivities}
          disabled={disabled}
          onChange={(exemptActivities) =>
            onPatchRule({ 'require-comment': { exemptActivities } })
          }
        />
      )
    }

    case 'min-comment-length': {
      const rule = rules['min-comment-length']

      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <NumericInput
            key={`${resetKey}-min-comment-chars`}
            id="rule-min-comment-chars"
            label="Mínimo de caracteres"
            value={rule.minChars}
            min={3}
            max={500}
            disabled={disabled}
            onChange={(minChars) =>
              onPatchRule({ 'min-comment-length': { minChars } })
            }
          />
          <NumericInput
            key={`${resetKey}-min-comment-exempt-under`}
            id="rule-min-comment-exempt-under"
            label="Isentar abaixo de (minutos)"
            value={rule.exemptUnderMinutes}
            min={0}
            max={240}
            disabled={disabled}
            onChange={(exemptUnderMinutes) =>
              onPatchRule({ 'min-comment-length': { exemptUnderMinutes } })
            }
          />
          <MetadataMultiSelect
            key={`${resetKey}-min-comment-exempt`}
            id="rule-min-comment-exempt"
            label="Atividades isentas"
            placeholder="Selecionar atividades..."
            emptyMessage="Nenhuma atividade sincronizada encontrada."
            options={metadataOptions.activities}
            values={rule.exemptActivities}
            disabled={disabled}
            onChange={(exemptActivities) =>
              onPatchRule({ 'min-comment-length': { exemptActivities } })
            }
          />
        </div>
      )
    }

    case 'forbidden-vague-terms': {
      const rule = rules['forbidden-vague-terms']

      return (
        <div className="flex flex-col gap-3">
          <TagListInput
            key={`${resetKey}-vague-exact-terms`}
            id="rule-vague-exact-terms"
            label="Termos vagos ou padrões (/regex/i)"
            placeholder="Digite termo ou /regex/i e pressione Enter"
            values={rule.exactTerms}
            disabled={disabled}
            onChange={(exactTerms) =>
              onPatchRule({ 'forbidden-vague-terms': { exactTerms } })
            }
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <NumericInput
              key={`${resetKey}-vague-min-words`}
              id="rule-vague-min-words"
              label="Mínimo de palavras de contexto"
              value={rule.minContextWords}
              min={1}
              max={20}
              disabled={disabled}
              onChange={(minContextWords) =>
                onPatchRule({ 'forbidden-vague-terms': { minContextWords } })
              }
            />
            <MetadataMultiSelect
              key={`${resetKey}-vague-exempt`}
              id="rule-vague-exempt"
              label="Atividades isentas"
              placeholder="Selecionar atividades..."
              emptyMessage="Nenhuma atividade sincronizada encontrada."
              options={metadataOptions.activities}
              values={rule.exemptActivities}
              disabled={disabled}
              onChange={(exemptActivities) =>
                onPatchRule({ 'forbidden-vague-terms': { exemptActivities } })
              }
            />
          </div>
        </div>
      )
    }

    case 'privacy-forbidden-patterns': {
      const rule = rules['privacy-forbidden-patterns']

      return (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="border-border flex cursor-pointer items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
              <span>Bloquear caminhos de arquivos locais</span>
              <Switch
                checked={rule.blockFilePaths}
                disabled={disabled}
                onCheckedChange={(blockFilePaths) =>
                  onPatchRule({
                    'privacy-forbidden-patterns': { blockFilePaths },
                  })
                }
              />
            </label>
            <label className="border-border flex cursor-pointer items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
              <span>Bloquear URLs (http/https)</span>
              <Switch
                checked={rule.blockUrls}
                disabled={disabled}
                onCheckedChange={(blockUrls) =>
                  onPatchRule({ 'privacy-forbidden-patterns': { blockUrls } })
                }
              />
            </label>
            <label className="border-border flex cursor-pointer items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
              <span>Bloquear hashes de commit</span>
              <Switch
                checked={rule.blockCommitHashes}
                disabled={disabled}
                onCheckedChange={(blockCommitHashes) =>
                  onPatchRule({
                    'privacy-forbidden-patterns': { blockCommitHashes },
                  })
                }
              />
            </label>
            <label className="border-border flex cursor-pointer items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
              <span>Bloquear comandos SQL</span>
              <Switch
                checked={rule.blockSqlPatterns}
                disabled={disabled}
                onCheckedChange={(blockSqlPatterns) =>
                  onPatchRule({
                    'privacy-forbidden-patterns': { blockSqlPatterns },
                  })
                }
              />
            </label>
          </div>
          <TagListInput
            key={`${resetKey}-privacy-custom-terms`}
            id="rule-privacy-custom-terms"
            label="Termos sensíveis ou padrões (/regex/i)"
            placeholder="Digite termo ou /regex/i e pressione Enter"
            values={rule.customBlockedTerms}
            disabled={disabled}
            onChange={(customBlockedTerms) =>
              onPatchRule({
                'privacy-forbidden-patterns': { customBlockedTerms },
              })
            }
          />
        </div>
      )
    }

    case 'rounding-increment': {
      const rule = rules['rounding-increment']

      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label className="text-muted-foreground text-xs font-medium">
              Incremento (minutos)
            </Label>
            <Select
              value={String(rule.incrementMinutes)}
              disabled={disabled}
              onValueChange={(nextValue) => {
                const parsed = parseRoundingIncrement(nextValue)
                if (parsed === null) return
                onPatchRule({
                  'rounding-increment': { incrementMinutes: parsed },
                })
              }}
            >
              <SelectTrigger
                aria-label="Incremento de arredondamento"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="5">5 minutos</SelectItem>
                  <SelectItem value="6">6 minutos (0.1h)</SelectItem>
                  <SelectItem value="10">10 minutos</SelectItem>
                  <SelectItem value="15">15 minutos (0.25h)</SelectItem>
                  <SelectItem value="30">30 minutos (0.5h)</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label className="text-muted-foreground text-xs font-medium">
              Política de arredondamento
            </Label>
            <Select
              value={rule.policy}
              disabled={disabled}
              onValueChange={(nextValue) => {
                const parsed = parseRoundingPolicy(nextValue)
                if (parsed === null) return
                onPatchRule({ 'rounding-increment': { policy: parsed } })
              }}
            >
              <SelectTrigger
                aria-label="Política de arredondamento"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="up">Para cima (teto)</SelectItem>
                  <SelectItem value="nearest">Mais próximo</SelectItem>
                  <SelectItem value="down">Para baixo (piso)</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          <NumericInput
            key={`${resetKey}-rounding-tolerance`}
            id="rule-rounding-tolerance"
            label="Tolerância (segundos)"
            value={rule.toleranceSeconds}
            min={0}
            max={180}
            disabled={disabled}
            onChange={(toleranceSeconds) =>
              onPatchRule({ 'rounding-increment': { toleranceSeconds } })
            }
          />
        </div>
      )
    }

    case 'min-entry-duration': {
      const rule = rules['min-entry-duration']

      return (
        <div className="max-w-xs">
          <NumericInput
            key={`${resetKey}-min-entry-minutes`}
            id="rule-min-entry-minutes"
            label="Duração mínima (minutos)"
            value={rule.minMinutes}
            min={1}
            max={120}
            disabled={disabled}
            onChange={(minMinutes) =>
              onPatchRule({ 'min-entry-duration': { minMinutes } })
            }
          />
        </div>
      )
    }

    case 'max-daily-hours': {
      const rule = rules['max-daily-hours']

      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <NumericInput
            key={`${resetKey}-max-daily-hours`}
            id="rule-max-daily-hours"
            label="Máximo de horas por dia"
            value={rule.maxHours}
            min={1}
            max={24}
            step={0.5}
            integer={false}
            disabled={disabled}
            onChange={(maxHours) =>
              onPatchRule({ 'max-daily-hours': { maxHours } })
            }
          />

          <div className="flex flex-col gap-1.5">
            <Label className="text-muted-foreground text-xs font-medium">
              Escopo da soma diária
            </Label>
            <Select
              value={rule.scope}
              disabled={disabled}
              onValueChange={(nextValue) => {
                const parsed = parseDailyHoursScope(nextValue)
                if (parsed === null) return
                onPatchRule({ 'max-daily-hours': { scope: parsed } })
              }}
            >
              <SelectTrigger
                aria-label="Escopo da soma diária"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="connection">Por conexão</SelectItem>
                  <SelectItem value="workspace">Todo o workspace</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>
      )
    }

    case 'disallow-task-statuses': {
      const rule = rules['disallow-task-statuses']

      return (
        <MetadataMultiSelect
          key={`${resetKey}-blocked-statuses`}
          id="rule-blocked-statuses"
          label="Status bloqueados"
          placeholder="Selecionar status..."
          emptyMessage="Nenhum status de tarefa sincronizado encontrado."
          options={metadataOptions.statuses}
          values={rule.blockedStatuses}
          disabled={disabled}
          onChange={(blockedStatuses) =>
            onPatchRule({ 'disallow-task-statuses': { blockedStatuses } })
          }
        />
      )
    }

    case 'retroactive-window': {
      const rule = rules['retroactive-window']

      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <NumericInput
            key={`${resetKey}-retroactive-past-days`}
            id="rule-retroactive-past-days"
            label="Máximo de dias retroativos"
            value={rule.maxPastDays}
            min={1}
            max={365}
            disabled={disabled}
            onChange={(maxPastDays) =>
              onPatchRule({ 'retroactive-window': { maxPastDays } })
            }
          />
          <NullableIntegerInput
            key={`${resetKey}-retroactive-cutoff-day`}
            id="rule-retroactive-cutoff-day"
            label="Dia de corte mensal (1–28, opcional)"
            placeholder="Sem corte mensal"
            value={rule.monthlyCutoffDay}
            min={1}
            max={28}
            disabled={disabled}
            onChange={(monthlyCutoffDay) =>
              onPatchRule({ 'retroactive-window': { monthlyCutoffDay } })
            }
          />
        </div>
      )
    }

    case 'task-budget-threshold': {
      const rule = rules['task-budget-threshold']

      return (
        <div className="max-w-xs">
          <NumericInput
            key={`${resetKey}-budget-warn-percent`}
            id="rule-budget-warn-percent"
            label="Percentual da estimativa (%)"
            value={rule.warnPercent}
            min={50}
            max={300}
            disabled={disabled}
            onChange={(warnPercent) =>
              onPatchRule({ 'task-budget-threshold': { warnPercent } })
            }
          />
        </div>
      )
    }

    case 'require-task-reference': {
      const rule = rules['require-task-reference']

      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label className="text-muted-foreground text-xs font-medium">
              Formato esperado
            </Label>
            <Select
              value={rule.patternKind}
              disabled={disabled}
              onValueChange={(nextValue) => {
                const parsed = parseTaskReferencePatternKind(nextValue)
                if (parsed === null) return
                onPatchRule({
                  'require-task-reference': { patternKind: parsed },
                })
              }}
            >
              <SelectTrigger
                aria-label="Formato da referência de tarefa"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="either">
                    Qualquer (#1234 ou PROJ-123)
                  </SelectItem>
                  <SelectItem value="hash_number">
                    Número com # (#1234)
                  </SelectItem>
                  <SelectItem value="issue_key">
                    Chave de issue (PROJ-123)
                  </SelectItem>
                  <SelectItem value="custom_regex">
                    Regex personalizada
                  </SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          {rule.patternKind === 'custom_regex' && (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label
                htmlFor="rule-task-ref-custom-regex"
                className="text-muted-foreground text-xs font-medium"
              >
                Expressão regular (Regex)
              </Label>
              <Input
                id="rule-task-ref-custom-regex"
                value={rule.customRegex ? rule.customRegex : ''}
                disabled={disabled}
                placeholder="Ex.: \\[?#\\d+\\]?|TASK-\\d+"
                onChange={(event) =>
                  onPatchRule({
                    'require-task-reference': {
                      customRegex: event.target.value,
                    },
                  })
                }
              />
            </div>
          )}

          <MetadataMultiSelect
            key={`${resetKey}-task-ref-exempt`}
            id="rule-task-ref-exempt"
            label="Atividades isentas"
            placeholder="Selecionar atividades..."
            emptyMessage="Nenhuma atividade sincronizada encontrada."
            options={metadataOptions.activities}
            values={rule.exemptActivities}
            disabled={disabled}
            onChange={(exemptActivities) =>
              onPatchRule({ 'require-task-reference': { exemptActivities } })
            }
          />
        </div>
      )
    }

    case 'duplicate-entry-detection':
    case 'weekend-work-guard':
      return null
  }
}

// ---------------------------------------------------------------------------
// Overrides / Exemptions Card
// ---------------------------------------------------------------------------

function buildOffRulesPatch(
  ruleIds: readonly QualityGateRuleId[],
): BillingBlueprintRulesPatch {
  let patch: BillingBlueprintRulesPatch = {}

  for (const ruleId of ruleIds) {
    switch (ruleId) {
      case 'max-entry-duration':
        patch = { ...patch, 'max-entry-duration': { severity: 'off' } }
        break
      case 'multi-task-narrative':
        patch = { ...patch, 'multi-task-narrative': { severity: 'off' } }
        break
      case 'require-comment':
        patch = { ...patch, 'require-comment': { severity: 'off' } }
        break
      case 'min-comment-length':
        patch = { ...patch, 'min-comment-length': { severity: 'off' } }
        break
      case 'forbidden-vague-terms':
        patch = { ...patch, 'forbidden-vague-terms': { severity: 'off' } }
        break
      case 'privacy-forbidden-patterns':
        patch = { ...patch, 'privacy-forbidden-patterns': { severity: 'off' } }
        break
      case 'rounding-increment':
        patch = { ...patch, 'rounding-increment': { severity: 'off' } }
        break
      case 'min-entry-duration':
        patch = { ...patch, 'min-entry-duration': { severity: 'off' } }
        break
      case 'max-daily-hours':
        patch = { ...patch, 'max-daily-hours': { severity: 'off' } }
        break
      case 'disallow-task-statuses':
        patch = { ...patch, 'disallow-task-statuses': { severity: 'off' } }
        break
      case 'retroactive-window':
        patch = { ...patch, 'retroactive-window': { severity: 'off' } }
        break
      case 'task-budget-threshold':
        patch = { ...patch, 'task-budget-threshold': { severity: 'off' } }
        break
      case 'duplicate-entry-detection':
        patch = { ...patch, 'duplicate-entry-detection': { severity: 'off' } }
        break
      case 'require-task-reference':
        patch = { ...patch, 'require-task-reference': { severity: 'off' } }
        break
      case 'weekend-work-guard':
        patch = { ...patch, 'weekend-work-guard': { severity: 'off' } }
        break
    }
  }

  return patch
}

const DEFAULT_OVERRIDE_RULE_IDS: readonly QualityGateRuleId[] = [
  'min-comment-length',
  'forbidden-vague-terms',
]

function OverridesSection({
  overrides,
  metadataOptions,
  disabled,
  onAddOverride,
  onRemoveOverride,
}: {
  readonly overrides: readonly BillingBlueprintOverride[]
  readonly metadataOptions: QualityGateMetadataOptions
  readonly disabled: boolean
  readonly onAddOverride: (override: BillingBlueprintOverride) => void
  readonly onRemoveOverride: (overrideId: string) => void
}) {
  const [name, setName] = useState('')
  const [activityNames, setActivityNames] = useState<string[]>([])
  const [projectPatterns, setProjectPatterns] = useState<string[]>([])
  const [maxDurationText, setMaxDurationText] = useState('')
  const [selectedRuleIds, setSelectedRuleIds] = useState<
    readonly QualityGateRuleId[]
  >(DEFAULT_OVERRIDE_RULE_IDS)

  function toggleOverrideRule(ruleId: QualityGateRuleId, checked: boolean) {
    if (checked) {
      if (selectedRuleIds.includes(ruleId)) {
        return
      }

      setSelectedRuleIds([...selectedRuleIds, ruleId])
      return
    }

    setSelectedRuleIds(selectedRuleIds.filter((item) => item !== ruleId))
  }

  function handleAdd() {
    const trimmedName = name.trim()

    if (trimmedName.length === 0) {
      toast.error('Informe um nome para a isenção.')
      return
    }

    if (selectedRuleIds.length === 0) {
      toast.error('Selecione ao menos uma regra para flexibilizar na isenção.')
      return
    }

    const parsedMaxDuration = Number(maxDurationText)
    const maxDurationMinutes =
      maxDurationText.trim().length > 0 &&
      Number.isInteger(parsedMaxDuration) &&
      parsedMaxDuration >= 1 &&
      parsedMaxDuration <= 1440
        ? parsedMaxDuration
        : undefined

    const rulesPatch = buildOffRulesPatch(selectedRuleIds)

    onAddOverride({
      id: slugifyOverrideId(trimmedName),
      name: trimmedName,
      match: {
        ...(activityNames.length > 0 ? { activityNames } : {}),
        ...(projectPatterns.length > 0 ? { projectPatterns } : {}),
        ...(maxDurationMinutes !== undefined ? { maxDurationMinutes } : {}),
      },
      rules: rulesPatch,
    })

    setName('')
    setActivityNames([])
    setProjectPatterns([])
    setMaxDurationText('')
    setSelectedRuleIds(DEFAULT_OVERRIDE_RULE_IDS)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Isenções e exceções</CardTitle>
        <CardDescription>
          Flexibilize regras específicas para rituais curtos, projetos internos
          ou atividades particulares sem enfraquecer o contrato geral.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {overrides.length === 0 && (
          <p className="text-muted-foreground text-xs">
            Nenhuma isenção cadastrada nestas regras.
          </p>
        )}

        {overrides.length > 0 && (
          <div className="flex flex-col gap-2">
            {overrides.map((item) => {
              const patchedRuleNames = Object.keys(item.rules)

              return (
                <div
                  key={item.id}
                  data-testid={`quality-gate-override-${item.id}`}
                  className="border-border bg-muted/30 flex items-start justify-between gap-3 rounded-lg border p-3"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="text-foreground text-sm font-medium">
                      {item.name}
                    </span>

                    <div className="flex flex-wrap gap-1.5">
                      {item.match.activityNames &&
                        item.match.activityNames.length > 0 && (
                          <Badge variant="outline">
                            Atividades: {item.match.activityNames.join(', ')}
                          </Badge>
                        )}
                      {item.match.projectPatterns &&
                        item.match.projectPatterns.length > 0 && (
                          <Badge variant="outline">
                            Projetos: {item.match.projectPatterns.join(', ')}
                          </Badge>
                        )}
                      {item.match.maxDurationMinutes !== undefined && (
                        <Badge variant="outline">
                          Duração ≤ {item.match.maxDurationMinutes} min
                        </Badge>
                      )}
                      {item.match.minDurationMinutes !== undefined && (
                        <Badge variant="outline">
                          Duração ≥ {item.match.minDurationMinutes} min
                        </Badge>
                      )}
                    </div>

                    {patchedRuleNames.length > 0 && (
                      <p className="text-muted-foreground text-xs">
                        Regras ajustadas:{' '}
                        {patchedRuleNames.map(getRuleLabelByKey).join(', ')}
                      </p>
                    )}
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={disabled}
                    aria-label={`Remover isenção ${item.name}`}
                    onClick={() => onRemoveOverride(item.id)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              )
            })}
          </div>
        )}

        <Separator />

        <div className="flex flex-col gap-3">
          <span className="text-foreground text-xs font-semibold">
            Adicionar nova isenção
          </span>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="override-name"
                className="text-muted-foreground text-xs font-medium"
              >
                Nome da isenção
              </Label>
              <Input
                id="override-name"
                placeholder="Ex.: Rituais curtos (<= 30 min)"
                value={name}
                disabled={disabled}
                onChange={(event) => setName(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="override-max-duration"
                className="text-muted-foreground text-xs font-medium"
              >
                Duração máxima (minutos, opcional)
              </Label>
              <Input
                id="override-max-duration"
                type="number"
                min={1}
                max={1440}
                placeholder="Ex.: 30"
                value={maxDurationText}
                disabled={disabled}
                onChange={(event) => setMaxDurationText(event.target.value)}
              />
            </div>

            <MetadataMultiSelect
              id="override-activities"
              label="Atividades"
              placeholder="Selecionar atividades..."
              emptyMessage="Nenhuma atividade sincronizada encontrada."
              options={metadataOptions.activities}
              values={activityNames}
              disabled={disabled}
              onChange={setActivityNames}
            />

            <MetadataMultiSelect
              id="override-projects"
              label="Projetos (opcional)"
              placeholder="Selecionar projetos ou digitar padrão..."
              emptyMessage="Nenhum projeto sincronizado encontrado."
              options={metadataOptions.projects}
              values={projectPatterns}
              disabled={disabled}
              onChange={setProjectPatterns}
            />
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-muted-foreground text-xs font-medium">
              Regras flexibilizadas (desligadas quando a isenção corresponder)
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {ALL_QUALITY_GATE_RULE_IDS.map((ruleId) => {
                const isChecked = selectedRuleIds.includes(ruleId)

                return (
                  <label
                    key={ruleId}
                    className="border-border/70 bg-muted/20 flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs"
                  >
                    <Checkbox
                      checked={isChecked}
                      disabled={disabled}
                      data-testid={`quality-gate-override-rule-${ruleId}`}
                      onCheckedChange={(checked) =>
                        toggleOverrideRule(ruleId, checked === true)
                      }
                    />
                    <span className="truncate">
                      {getRuleLabelByKey(ruleId)}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || name.trim().length === 0}
              data-testid="quality-gate-add-override-btn"
              onClick={handleAdd}
            >
              <Plus />
              Adicionar isenção
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Live Simulator Card
// ---------------------------------------------------------------------------

function LiveSimulatorCard({
  blueprint,
  activeConnectionId,
  metadataOptions,
  disabled,
  onEnableValidation,
  onApplyModeratePreset,
}: {
  readonly blueprint: BillingBlueprint
  readonly activeConnectionId: string | null
  readonly metadataOptions: QualityGateMetadataOptions
  readonly disabled: boolean
  readonly onEnableValidation: () => void
  readonly onApplyModeratePreset: () => void
}) {
  const [comments, setComments] = useState('Ajustes')
  const [durationMinutesText, setDurationMinutesText] = useState('67')
  const [activityName, setActivityName] = useState('')
  const [taskStatusName, setTaskStatusName] = useState('')
  const [projectName, setProjectName] = useState('')
  const [taskIdText, setTaskIdText] = useState('81249')
  const [entryDateKey, setEntryDateKey] = useState(() =>
    extractLocalDayKey(buildTodayNineAmIso()),
  )
  const [existingDayHoursText, setExistingDayHoursText] = useState('0')
  const [taskSpentHoursText, setTaskSpentHoursText] = useState('6')
  const [taskEstimatedHoursText, setTaskEstimatedHoursText] = useState('10')
  const [simulateDuplicate, setSimulateDuplicate] = useState(false)
  const [retestCount, setRetestCount] = useState(0)
  const [lastRetestTime, setLastRetestTime] = useState<string | null>(null)
  const commentsInputRef = useRef<HTMLInputElement>(null)

  const effectiveStartIso = useMemo(
    () => buildNineAmIsoForDateKey(entryDateKey),
    [entryDateKey],
  )

  const evaluation = useMemo(() => {
    const parsedMinutes = Number(durationMinutesText)
    const durationMinutes =
      Number.isFinite(parsedMinutes) && parsedMinutes >= 0 ? parsedMinutes : 0
    const durationSeconds = Math.round(durationMinutes * 60)
    const parsedExistingHours = Number(existingDayHoursText)
    const existingDayHours =
      Number.isFinite(parsedExistingHours) && parsedExistingHours > 0
        ? parsedExistingHours
        : 0
    const parsedTaskSpent = Number(taskSpentHoursText)
    const taskSpentHours =
      Number.isFinite(parsedTaskSpent) && parsedTaskSpent >= 0
        ? parsedTaskSpent
        : null
    const parsedTaskEstimated = Number(taskEstimatedHoursText)
    const taskEstimatedHours =
      Number.isFinite(parsedTaskEstimated) && parsedTaskEstimated > 0
        ? parsedTaskEstimated
        : null
    const todayDateKey = extractLocalDayKey(buildTodayNineAmIso())
    const connectionId =
      activeConnectionId !== null ? activeConnectionId : 'simulator-connection'

    const sampleEntry: QualityGateEntryInput = {
      id: 'quality-gate-simulator-entry',
      connectionInstanceId: connectionId,
      taskId: taskIdText.trim().replace(/^#/, ''),
      taskTitle: 'Simulação de Entrada de tempo',
      taskStatusName:
        taskStatusName.trim().length > 0 ? taskStatusName.trim() : null,
      taskProjectName:
        projectName.trim().length > 0 ? projectName.trim() : null,
      taskEstimatedHours,
      taskSpentHours,
      activityId: 'sim-activity',
      activityName: activityName.trim().length > 0 ? activityName.trim() : null,
      startDate: effectiveStartIso,
      endDate: computeEndDateIso(effectiveStartIso, durationSeconds),
      durationSeconds,
      comments,
      timeStatus: 'finished',
      isDeleted: false,
      isSuggestion: false,
      isDraft: false,
      isSynced: false,
    }

    const dayEntries: QualityGateEntryInput[] = [sampleEntry]

    if (existingDayHours > 0) {
      const existingSeconds = Math.round(existingDayHours * 3600)

      dayEntries.push({
        id: 'quality-gate-simulator-existing-day',
        connectionInstanceId: connectionId,
        taskId: 'sim-existing-task',
        taskTitle: 'Outras entradas já registradas no dia',
        taskStatusName: null,
        taskProjectName: null,
        taskEstimatedHours: null,
        taskSpentHours: null,
        activityId: 'sim-other-activity',
        activityName: null,
        startDate: effectiveStartIso,
        endDate: computeEndDateIso(effectiveStartIso, existingSeconds),
        durationSeconds: existingSeconds,
        comments: 'Registro prévio simulado no mesmo dia',
        timeStatus: 'finished',
        isDeleted: false,
        isSuggestion: false,
        isDraft: false,
        isSynced: true,
      })
    }

    if (simulateDuplicate) {
      dayEntries.push({
        ...sampleEntry,
        id: 'quality-gate-simulator-duplicate-peer',
        isSynced: true,
      })
    }

    return evaluateEntryQualityGate(sampleEntry, dayEntries, blueprint, {
      referenceDateKey: todayDateKey,
    })
  }, [
    activeConnectionId,
    activityName,
    blueprint,
    comments,
    durationMinutesText,
    effectiveStartIso,
    existingDayHoursText,
    projectName,
    retestCount,
    simulateDuplicate,
    taskEstimatedHoursText,
    taskIdText,
    taskSpentHoursText,
    taskStatusName,
  ])

  function markRetested() {
    setRetestCount((current) => current + 1)
    setLastRetestTime(
      new Date().toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    )
  }

  function handleApplySimulatedQuickFix(fix: QualityGateQuickFix) {
    switch (fix.kind) {
      case 'round_duration':
      case 'adjust_min_duration':
        setDurationMinutesText(
          String(Math.max(1, Math.round(fix.targetSeconds / 60))),
        )
        markRetested()
        return

      case 'sanitize_comment':
        setComments(fix.sanitizedComment)
        markRetested()
        return

      case 'prefix_task_reference':
        setComments(fix.updatedComment)
        markRetested()
        return

      case 'focus_comment':
        if (fix.suggestedComment !== null) {
          setComments(fix.suggestedComment)
          markRetested()
          return
        }

        commentsInputRef.current?.focus()
        return

      case 'split_entry': {
        const [firstPart] = fix.parts

        if (firstPart !== undefined) {
          setDurationMinutesText(
            String(Math.max(1, Math.round(firstPart.durationSeconds / 60))),
          )
          setComments(firstPart.comments)
          markRetested()
        }

        return
      }

      case 'change_task':
        setTaskStatusName('')
        markRetested()
        return
    }
  }

  function handleLoadProblematicSample() {
    const [firstActivity] = metadataOptions.activities
    const [firstStatus] = metadataOptions.statuses
    const [firstProject] = metadataOptions.projects
    const rules = blueprint.rules

    const shouldUseEmptyComment =
      rules['require-comment'].severity !== 'off' &&
      rules['privacy-forbidden-patterns'].severity === 'off' &&
      rules['forbidden-vague-terms'].severity === 'off'

    const shouldUseVagueTerm =
      rules['privacy-forbidden-patterns'].severity === 'off' &&
      rules['forbidden-vague-terms'].severity !== 'off'

    let sampleComment = 'Ajustes em https://interno.cliente.local/segredo'

    if (shouldUseVagueTerm) {
      const literalVagueTerm = rules['forbidden-vague-terms'].exactTerms.find(
        (term) => !term.startsWith('/'),
      )

      sampleComment =
        literalVagueTerm !== undefined ? literalVagueTerm : 'Ajustes'
    }

    if (shouldUseEmptyComment) {
      sampleComment = ''
    }

    let sampleDuration = '67'

    if (rules['max-entry-duration'].severity !== 'off') {
      sampleDuration = String(rules['max-entry-duration'].maxMinutes + 30)
    }

    if (
      rules['max-entry-duration'].severity === 'off' &&
      rules['rounding-increment'].severity === 'off' &&
      rules['min-entry-duration'].severity !== 'off'
    ) {
      sampleDuration = String(
        Math.max(1, rules['min-entry-duration'].minMinutes - 1),
      )
    }

    const [firstBlockedStatus] = rules['disallow-task-statuses'].blockedStatuses
    const targetStatus =
      rules['disallow-task-statuses'].severity !== 'off' &&
      firstBlockedStatus !== undefined
        ? firstBlockedStatus
        : firstStatus !== undefined
          ? firstStatus
          : ''

    setComments(sampleComment)
    setDurationMinutesText(sampleDuration)
    setActivityName(firstActivity !== undefined ? firstActivity : '')
    setTaskStatusName(targetStatus)
    setProjectName(firstProject !== undefined ? firstProject : '')
    setTaskIdText('81249')
    setExistingDayHoursText('0')
    setSimulateDuplicate(false)
    markRetested()
  }

  function handleLoadValidSample() {
    const [firstActivity] = metadataOptions.activities
    const [firstStatus] = metadataOptions.statuses
    const [firstProject] = metadataOptions.projects

    setComments(
      'Implementação do fluxo de revisão e validação das Entradas de tempo #81249',
    )
    setDurationMinutesText('60')
    setActivityName(firstActivity !== undefined ? firstActivity : '')
    setTaskStatusName(firstStatus !== undefined ? firstStatus : '')
    setProjectName(firstProject !== undefined ? firstProject : '')
    setTaskIdText('81249')
    setExistingDayHoursText('0')
    setTaskSpentHoursText('4')
    setTaskEstimatedHoursText('10')
    setSimulateDuplicate(false)
    markRetested()
  }

  function handleResetSample() {
    setComments('')
    setDurationMinutesText('60')
    setActivityName('')
    setTaskStatusName('')
    setProjectName('')
    setTaskIdText('')
    setEntryDateKey(extractLocalDayKey(buildTodayNineAmIso()))
    setExistingDayHoursText('0')
    setTaskSpentHoursText('6')
    setTaskEstimatedHoursText('10')
    setSimulateDuplicate(false)
    markRetested()
  }

  return (
    <div className="flex flex-col gap-4" data-testid="quality-gate-simulator">
      <div className="border-border bg-muted/20 flex flex-col gap-4 rounded-lg border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-foreground text-xs font-semibold">
            Entrada de tempo de teste
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleLoadProblematicSample}
            >
              Exemplo com erro
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleLoadValidSample}
            >
              Exemplo válido
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="quality-gate-sim-reset-btn"
              onClick={handleResetSample}
            >
              Limpar
            </Button>
            <Button
              type="button"
              size="sm"
              data-testid="quality-gate-sim-retest-btn"
              onClick={markRetested}
            >
              <RotateCcw />
              Retestar
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label
              htmlFor="sim-comments"
              className="text-muted-foreground text-xs font-medium"
            >
              Descrição / Comentário
            </Label>
            <Input
              ref={commentsInputRef}
              id="sim-comments"
              data-testid="quality-gate-sim-comments"
              value={comments}
              placeholder="Descreva a Entrada de tempo para testar..."
              onChange={(event) => setComments(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="sim-duration"
              className="text-muted-foreground text-xs font-medium"
            >
              Duração (minutos)
            </Label>
            <Input
              id="sim-duration"
              data-testid="quality-gate-sim-duration"
              type="number"
              min={0}
              max={1440}
              value={durationMinutesText}
              onChange={(event) => setDurationMinutesText(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="sim-date"
              className="text-muted-foreground text-xs font-medium"
            >
              Data
            </Label>
            <Input
              id="sim-date"
              data-testid="quality-gate-sim-date"
              type="date"
              value={entryDateKey}
              onChange={(event) => setEntryDateKey(event.target.value)}
            />
          </div>

          <MetadataSingleSelect
            id="sim-activity"
            testId="quality-gate-sim-activity"
            label="Atividade"
            placeholder="Selecionar atividade..."
            emptyMessage="Nenhuma atividade sincronizada encontrada."
            options={metadataOptions.activities}
            value={activityName}
            onChange={setActivityName}
          />

          <MetadataSingleSelect
            id="sim-task-status"
            testId="quality-gate-sim-task-status"
            label="Status da tarefa"
            placeholder="Selecionar status..."
            emptyMessage="Nenhum status sincronizado encontrado."
            options={metadataOptions.statuses}
            value={taskStatusName}
            onChange={setTaskStatusName}
          />

          <MetadataSingleSelect
            id="sim-project"
            testId="quality-gate-sim-project"
            label="Projeto"
            placeholder="Selecionar projeto..."
            emptyMessage="Nenhum projeto sincronizado encontrado."
            options={metadataOptions.projects}
            value={projectName}
            onChange={setProjectName}
          />

          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="sim-task-id"
              className="text-muted-foreground text-xs font-medium"
            >
              Tarefa (#ID)
            </Label>
            <Input
              id="sim-task-id"
              data-testid="quality-gate-sim-task-id"
              value={taskIdText}
              placeholder="Ex.: 81249 ou PROJ-123"
              onChange={(event) => setTaskIdText(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="sim-existing-hours"
              className="text-muted-foreground text-xs font-medium"
            >
              Horas já registradas hoje
            </Label>
            <Input
              id="sim-existing-hours"
              data-testid="quality-gate-sim-existing-hours"
              type="number"
              min={0}
              max={24}
              step={0.5}
              value={existingDayHoursText}
              onChange={(event) => setExistingDayHoursText(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="sim-task-spent"
              className="text-muted-foreground text-xs font-medium"
            >
              Horas já gastas na tarefa
            </Label>
            <Input
              id="sim-task-spent"
              data-testid="quality-gate-sim-task-spent"
              type="number"
              min={0}
              max={999}
              step={0.5}
              value={taskSpentHoursText}
              onChange={(event) => setTaskSpentHoursText(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="sim-task-estimated"
              className="text-muted-foreground text-xs font-medium"
            >
              Estimativa da tarefa (h)
            </Label>
            <Input
              id="sim-task-estimated"
              data-testid="quality-gate-sim-task-estimated"
              type="number"
              min={0}
              max={999}
              step={0.5}
              value={taskEstimatedHoursText}
              onChange={(event) =>
                setTaskEstimatedHoursText(event.target.value)
              }
            />
          </div>

          <label className="border-border/80 bg-background flex cursor-pointer items-center justify-between gap-2 self-end rounded-md border px-3 py-2 text-xs">
            <span className="text-foreground">Simular duplicada</span>
            <Switch
              checked={simulateDuplicate}
              aria-label="Simular entrada duplicada no mesmo dia"
              data-testid="quality-gate-sim-duplicate-switch"
              onCheckedChange={setSimulateDuplicate}
            />
          </label>
        </div>
      </div>

      {/* Resultado em tempo real */}
      <div className="border-border bg-card flex flex-col gap-3 rounded-lg border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-foreground text-xs font-semibold">
              Resultado da verificação
            </span>
            {lastRetestTime !== null && (
              <span
                data-testid="quality-gate-sim-retest-timestamp"
                className="text-muted-foreground text-[11px]"
              >
                Teste #{retestCount} às {lastRetestTime}
              </span>
            )}
          </div>

          {!blueprint.enabled && (
            <Badge variant="secondary">Validação desativada</Badge>
          )}
          {blueprint.enabled && evaluation.status === 'pass' && (
            <Badge
              variant="outline"
              className="border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
            >
              <CheckCircle2 />
              Aprovado
            </Badge>
          )}
          {blueprint.enabled && evaluation.status === 'warn' && (
            <Badge
              variant="outline"
              className="border-amber-500/40 text-amber-600 dark:text-amber-400"
            >
              <AlertTriangle />
              Avisos ({evaluation.activeWarningRuleIds.length})
            </Badge>
          )}
          {blueprint.enabled && evaluation.status === 'blocked' && (
            <Badge variant="destructive">
              <ShieldAlert />
              {evaluation.isPushBlocked
                ? `Bloqueado (${evaluation.activeErrorRuleIds.length})`
                : `Erros (${evaluation.activeErrorRuleIds.length})`}
            </Badge>
          )}
        </div>

        {!blueprint.enabled && (
          <div className="border-border bg-muted/30 flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
            <p className="text-muted-foreground text-xs">
              A validação está desativada. Ative ou escolha um modelo para
              visualizar o que seria avisado ou bloqueado.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={onEnableValidation}
              >
                Ativar validação
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={disabled}
                onClick={onApplyModeratePreset}
              >
                Testar com modelo Moderado
              </Button>
            </div>
          </div>
        )}

        {blueprint.enabled && evaluation.findings.length === 0 && (
          <div className="border-border bg-muted/30 flex items-center gap-2 rounded-md border p-3 text-xs">
            <ShieldCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              Nenhuma violação encontrada — esta Entrada de tempo seria enviada
              normalmente.
            </span>
          </div>
        )}

        {blueprint.enabled && evaluation.findings.length > 0 && (
          <div
            className="flex flex-col gap-2"
            data-testid="quality-gate-sim-findings"
          >
            {evaluation.findings.map((finding) => (
              <div
                key={`${finding.ruleId}-${finding.title}`}
                className={cn(
                  'flex flex-col gap-2 rounded-md border p-3',
                  finding.severity === 'error'
                    ? 'border-destructive/40 bg-destructive/5'
                    : 'border-amber-500/40 bg-amber-500/5',
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  {finding.severity === 'error' && (
                    <Badge variant="destructive">Bloqueio</Badge>
                  )}
                  {finding.severity === 'warn' && (
                    <Badge
                      variant="outline"
                      className="border-amber-500/40 text-amber-600 dark:text-amber-400"
                    >
                      Aviso
                    </Badge>
                  )}
                  <span className="text-foreground text-xs font-semibold">
                    {finding.title}
                  </span>
                  <span className="text-muted-foreground text-[11px]">
                    ({getRuleLabelByKey(finding.ruleId)})
                  </span>
                </div>

                <p className="text-muted-foreground text-xs">
                  {finding.message}
                </p>

                {finding.quickFixes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {finding.quickFixes.map((fix) => (
                      <Button
                        key={`${fix.kind}-${fix.label}`}
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid={`quality-gate-sim-quickfix-${fix.kind}`}
                        className="h-7 gap-1.5 px-2.5 text-xs"
                        onClick={() => handleApplySimulatedQuickFix(fix)}
                      >
                        <Wand2 className="size-3 shrink-0" />
                        <span>{fix.label}</span>
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

function getRuleMetadataById(ruleId: QualityGateRuleId): RuleMetadata | null {
  for (const item of MAIN_RULES_METADATA) {
    if (item.id === ruleId) {
      return item
    }
  }

  for (const item of ADVANCED_RULES_METADATA) {
    if (item.id === ruleId) {
      return item
    }
  }

  return null
}

function RuleList({
  ruleIds,
  rules,
  metadataOptions,
  isReadOnlyInherited,
  resetKey,
  onSeverityChange,
  onPatchRule,
}: {
  readonly ruleIds: readonly QualityGateRuleId[]
  readonly rules: BillingBlueprintRules
  readonly metadataOptions: QualityGateMetadataOptions
  readonly isReadOnlyInherited: boolean
  readonly resetKey: string
  readonly onSeverityChange: (
    ruleId: QualityGateRuleId,
    severity: QualityGateSeverity,
  ) => void
  readonly onPatchRule: (patch: BillingBlueprintRulesPatch) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      {ruleIds.map((ruleId) => {
        const meta = getRuleMetadataById(ruleId)

        if (meta === null) {
          return null
        }

        const severity = rules[ruleId].severity

        return (
          <RuleCardShell
            key={ruleId}
            ruleId={ruleId}
            title={meta.title}
            description={meta.description}
            severity={severity}
            disabled={isReadOnlyInherited}
            onSeverityChange={(nextSeverity) =>
              onSeverityChange(ruleId, nextSeverity)
            }
          >
            <RuleParametersBody
              ruleId={ruleId}
              rules={rules}
              metadataOptions={metadataOptions}
              disabled={isReadOnlyInherited || severity === 'off'}
              resetKey={resetKey}
              onPatchRule={onPatchRule}
            />
          </RuleCardShell>
        )
      })}
    </div>
  )
}

function CreateCustomPresetDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly onConfirm: (name: string, description: string) => void
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    if (name.trim().length === 0) {
      return
    }

    onConfirm(name, description)
    setName('')
    setDescription('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Salvar como novo modelo</DialogTitle>
          <DialogDescription>
            Salve as regras atuais para reutilizar rapidamente neste espaço de
            trabalho ou em qualquer DataSource.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="custom-preset-name" className="text-xs font-medium">
              Nome do modelo
            </Label>
            <Input
              id="custom-preset-name"
              data-testid="quality-gate-new-model-name-input"
              placeholder="Ex.: Time Produto"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="custom-preset-description"
              className="text-xs font-medium"
            >
              Descrição (opcional)
            </Label>
            <Input
              id="custom-preset-description"
              placeholder="Ex.: Exige #ID e bloqueia dados técnicos"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={name.trim().length === 0}
              data-testid="quality-gate-confirm-new-model-btn"
            >
              Salvar modelo
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function QualityGateSettings() {
  const {
    workspaceBlueprint,
    connectionBlueprints,
    customPresets,
    resolveBlueprintForConnection,
    savePolicy,
    removeConnectionPolicy,
    saveCustomPreset,
    deleteCustomPreset,
    isLoading,
  } = useQualityGate()
  const { dataSourceConnections } = useDataSourceConnections()

  const [selectedScope, setSelectedScope] = useState<string>(
    WORKSPACE_SCOPE_VALUE,
  )
  const [activeCategory, setActiveCategory] =
    useState<QualityGateCategoryId>('privacy')
  const [draftBlueprint, setDraftBlueprint] = useState<BillingBlueprint | null>(
    null,
  )
  const [draftGeneration, setDraftGeneration] = useState(0)
  const [rawJsonDraft, setRawJsonDraft] = useState<string | null>(null)
  const [newModelDialogOpen, setNewModelDialogOpen] = useState(false)
  const [pendingScopeSwitch, setPendingScopeSwitch] = useState<string | null>(
    null,
  )
  const [isSaving, setIsSaving] = useState(false)
  const [isRemovingOverride, setIsRemovingOverride] = useState(false)

  const importFileInputRef = useRef<HTMLInputElement>(null)
  const activeMetadataConnectionId =
    selectedScope === WORKSPACE_SCOPE_VALUE ? null : selectedScope
  const metadataOptions = useQualityGateMetadataOptions(
    activeMetadataConnectionId,
  )

  const connectionScopeOptions = useMemo<readonly ScopeOption[]>(() => {
    const options: ScopeOption[] = []
    const seenIds = new Set<string>()

    for (const connection of dataSourceConnections) {
      const hasOverride =
        connectionBlueprints[connection.connectionId] !== undefined

      if (connection.status !== 'connected' && !hasOverride) {
        continue
      }

      seenIds.add(connection.connectionId)
      const providerName = connection.addon?.name
        ? connection.addon.name
        : connection.dataSourceId
      const displayName =
        connection.identity?.displayName &&
        connection.identity.displayName.trim().length > 0
          ? connection.identity.displayName.trim()
          : null

      options.push({
        value: connection.connectionId,
        label: providerName,
        sublabel: displayName,
        logoUrl: connection.addon?.logo ? connection.addon.logo : null,
        hasOverride,
      })
    }

    for (const connectionId of Object.keys(connectionBlueprints)) {
      if (seenIds.has(connectionId)) {
        continue
      }

      options.push({
        value: connectionId,
        label: `Conexão (${connectionId})`,
        sublabel: null,
        logoUrl: null,
        hasOverride: true,
      })
    }

    return options
  }, [connectionBlueprints, dataSourceConnections])

  const isWorkspaceScope = selectedScope === WORKSPACE_SCOPE_VALUE
  const activeConnectionId = isWorkspaceScope ? null : selectedScope
  const persistedConnectionBlueprint =
    activeConnectionId !== null
      ? connectionBlueprints[activeConnectionId]
      : undefined
  const hasPersistedConnectionOverride =
    persistedConnectionBlueprint !== undefined

  const effectiveBaselineBlueprint = useMemo<BillingBlueprint>(() => {
    if (isWorkspaceScope) {
      if (workspaceBlueprint !== null) {
        return workspaceBlueprint
      }

      return createDefaultDisabledBlueprint()
    }

    if (persistedConnectionBlueprint !== undefined) {
      return persistedConnectionBlueprint
    }

    const resolved = resolveBlueprintForConnection(selectedScope)

    if (resolved !== null) {
      return resolved
    }

    return createDefaultDisabledBlueprint()
  }, [
    isWorkspaceScope,
    persistedConnectionBlueprint,
    resolveBlueprintForConnection,
    selectedScope,
    workspaceBlueprint,
  ])

  const currentBlueprint =
    draftBlueprint !== null ? draftBlueprint : effectiveBaselineBlueprint
  const isDirty = draftBlueprint !== null
  const isReadOnlyInherited =
    !isWorkspaceScope &&
    !hasPersistedConnectionOverride &&
    draftBlueprint === null

  const selectableBuiltinPresets = useMemo(
    () =>
      BUILTIN_BLUEPRINT_PRESETS.filter((preset) => preset.id !== 'disabled'),
    [],
  )

  const selectedModelValue = useMemo(() => {
    const builtinMatch = selectableBuiltinPresets.find(
      (preset) => preset.id === currentBlueprint.id,
    )

    if (builtinMatch !== undefined) {
      return builtinMatch.id
    }

    const customMatch = customPresets.find(
      (preset) => preset.id === currentBlueprint.id,
    )

    if (customMatch !== undefined) {
      return customMatch.id
    }

    return 'custom-unsaved'
  }, [currentBlueprint.id, customPresets, selectableBuiltinPresets])

  const activeCustomPreset = customPresets.find(
    (preset) => preset.id === selectedModelValue,
  )

  const isModelModified = useMemo(() => {
    if (selectedModelValue === 'custom-unsaved') {
      return false
    }

    const builtinMatch = selectableBuiltinPresets.find(
      (preset) => preset.id === selectedModelValue,
    )

    if (builtinMatch !== undefined) {
      return (
        serializeBillingBlueprint(currentBlueprint) !==
        serializeBillingBlueprint(builtinMatch.blueprint)
      )
    }

    if (activeCustomPreset !== undefined) {
      return (
        serializeBillingBlueprint(currentBlueprint) !==
        serializeBillingBlueprint(activeCustomPreset.blueprint)
      )
    }

    return false
  }, [
    activeCustomPreset,
    currentBlueprint,
    selectableBuiltinPresets,
    selectedModelValue,
  ])

  const displayedJson = useMemo(() => {
    if (rawJsonDraft !== null) {
      return rawJsonDraft
    }

    return serializeBillingBlueprint(currentBlueprint)
  }, [currentBlueprint, rawJsonDraft])

  const jsonValidationResult = useMemo(
    () => parseBillingBlueprintJson(displayedJson),
    [displayedJson],
  )

  const draftValidationResult = useMemo(
    () => validateBillingBlueprint(currentBlueprint),
    [currentBlueprint],
  )

  const activeScopeOption = connectionScopeOptions.find(
    (option) => option.value === selectedScope,
  )
  const activeScopeLabel = isWorkspaceScope
    ? 'Espaço de Trabalho'
    : activeScopeOption
      ? activeScopeOption.sublabel
        ? `${activeScopeOption.label} — ${activeScopeOption.sublabel}`
        : activeScopeOption.label
      : `Conexão (${selectedScope})`
  const inputResetKey = `${selectedScope}-${draftGeneration}`

  const activeCategoryMeta = getCategoryMetadata(activeCategory)

  function updateDraft(
    updater: (previous: BillingBlueprint) => BillingBlueprint,
    bumpResetKey = false,
  ) {
    setDraftBlueprint((previous) => {
      const base =
        previous !== null
          ? previous
          : cloneBlueprint(effectiveBaselineBlueprint)
      return updater(base)
    })
    setRawJsonDraft(null)

    if (bumpResetKey) {
      setDraftGeneration((current) => current + 1)
    }
  }

  function applyScopeSwitch(nextScope: string) {
    setSelectedScope(nextScope)
    setDraftBlueprint(null)
    setRawJsonDraft(null)
    setDraftGeneration((current) => current + 1)
  }

  function handleScopeChange(nextScope: string) {
    if (nextScope === selectedScope) {
      return
    }

    if (isDirty) {
      setPendingScopeSwitch(nextScope)
      return
    }

    applyScopeSwitch(nextScope)
  }

  function handleCreateConnectionOverride() {
    setDraftBlueprint(cloneBlueprint(effectiveBaselineBlueprint))
    setRawJsonDraft(null)
    setDraftGeneration((current) => current + 1)
  }

  async function handleRemoveConnectionOverride() {
    if (activeConnectionId === null || isRemovingOverride) {
      return
    }

    if (!hasPersistedConnectionOverride) {
      setDraftBlueprint(null)
      setRawJsonDraft(null)
      setDraftGeneration((current) => current + 1)
      return
    }

    setIsRemovingOverride(true)

    try {
      await removeConnectionPolicy(activeConnectionId)
      setDraftBlueprint(null)
      setRawJsonDraft(null)
      setDraftGeneration((current) => current + 1)
      toast.success(
        'Personalização removida. Este DataSource voltou a herdar as regras do espaço de trabalho.',
      )
    } finally {
      setIsRemovingOverride(false)
    }
  }

  function handleSelectModel(modelId: string) {
    const builtinMatch = selectableBuiltinPresets.find(
      (preset) => preset.id === modelId,
    )

    if (builtinMatch !== undefined) {
      setDraftBlueprint(cloneBlueprint(getBlueprintPresetById(builtinMatch.id)))
      setRawJsonDraft(null)
      setDraftGeneration((current) => current + 1)
      return
    }

    const customMatch = customPresets.find((preset) => preset.id === modelId)

    if (customMatch !== undefined) {
      setDraftBlueprint(cloneBlueprint(customMatch.blueprint))
      setRawJsonDraft(null)
      setDraftGeneration((current) => current + 1)
    }
  }

  function handleCreateCustomPreset(name: string, description: string) {
    const created = saveCustomPreset({
      name,
      description,
      blueprint: currentBlueprint,
    })

    setDraftBlueprint(cloneBlueprint(created.blueprint))
    setRawJsonDraft(null)
    setDraftGeneration((current) => current + 1)
    toast.success(`Modelo "${created.name}" salvo com sucesso.`)
  }

  function handleDeleteActiveCustomPreset() {
    if (activeCustomPreset === undefined) {
      return
    }

    deleteCustomPreset(activeCustomPreset.id)
    toast.success(`Modelo "${activeCustomPreset.name}" removido.`)
  }

  function handlePatchRule(patch: BillingBlueprintRulesPatch) {
    updateDraft((previous) => ({
      ...previous,
      rules: applyRulesPatch(previous.rules, patch),
    }))
  }

  function handleRuleSeverityChange(
    ruleId: QualityGateRuleId,
    severity: QualityGateSeverity,
  ) {
    switch (ruleId) {
      case 'max-entry-duration':
        handlePatchRule({ 'max-entry-duration': { severity } })
        return
      case 'multi-task-narrative':
        handlePatchRule({ 'multi-task-narrative': { severity } })
        return
      case 'require-comment':
        handlePatchRule({ 'require-comment': { severity } })
        return
      case 'min-comment-length':
        handlePatchRule({ 'min-comment-length': { severity } })
        return
      case 'forbidden-vague-terms':
        handlePatchRule({ 'forbidden-vague-terms': { severity } })
        return
      case 'privacy-forbidden-patterns':
        handlePatchRule({ 'privacy-forbidden-patterns': { severity } })
        return
      case 'rounding-increment':
        handlePatchRule({ 'rounding-increment': { severity } })
        return
      case 'min-entry-duration':
        handlePatchRule({ 'min-entry-duration': { severity } })
        return
      case 'max-daily-hours':
        handlePatchRule({ 'max-daily-hours': { severity } })
        return
      case 'disallow-task-statuses':
        handlePatchRule({ 'disallow-task-statuses': { severity } })
        return
      case 'retroactive-window':
        handlePatchRule({ 'retroactive-window': { severity } })
        return
      case 'task-budget-threshold':
        handlePatchRule({ 'task-budget-threshold': { severity } })
        return
      case 'duplicate-entry-detection':
        handlePatchRule({ 'duplicate-entry-detection': { severity } })
        return
      case 'require-task-reference':
        handlePatchRule({ 'require-task-reference': { severity } })
        return
      case 'weekend-work-guard':
        handlePatchRule({ 'weekend-work-guard': { severity } })
        return
    }
  }

  function handleApplyJsonToDraft() {
    if (jsonValidationResult.isFailure()) {
      return
    }

    setDraftBlueprint(cloneBlueprint(jsonValidationResult.success))
    setRawJsonDraft(null)
    setDraftGeneration((current) => current + 1)
    toast.success(
      'JSON aplicado no rascunho. Salve as alterações para aplicar.',
    )
  }

  async function handleImportJsonFile(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const selectedFile = pickSelectedFile(event.target.files)
    event.target.value = ''

    if (selectedFile === null) {
      return
    }

    let content = ''

    try {
      content = await readFileAsText(selectedFile)
    } catch {
      toast.error('Não foi possível ler o arquivo JSON selecionado.')
      return
    }

    const parsed = parseBillingBlueprintJson(content)

    if (parsed.isFailure()) {
      setRawJsonDraft(content)
      toast.error('O arquivo JSON contém erros de validação.')
      return
    }

    setDraftBlueprint(cloneBlueprint(parsed.success))
    setRawJsonDraft(null)
    setDraftGeneration((current) => current + 1)
    toast.success(
      'Configuração JSON importada para o rascunho. Clique em Salvar alterações para persistir.',
    )
  }

  function handleExportJson() {
    const filename = downloadBlueprintJsonFile(currentBlueprint)
    toast.success(`Exportado ${filename}`)
  }

  async function handleCopyJson() {
    if (
      !navigator.clipboard ||
      typeof navigator.clipboard.writeText !== 'function'
    ) {
      toast.error('Área de transferência indisponível neste ambiente.')
      return
    }

    try {
      await navigator.clipboard.writeText(displayedJson)
      toast.success('JSON copiado para a área de transferência.')
    } catch {
      toast.error('Não foi possível copiar o JSON das regras.')
    }
  }

  function handleDiscard() {
    setDraftBlueprint(null)
    setRawJsonDraft(null)
    setDraftGeneration((current) => current + 1)
  }

  async function handleSave() {
    if (isSaving || isReadOnlyInherited) {
      return
    }

    setIsSaving(true)

    try {
      const result = await savePolicy({
        scope: isWorkspaceScope ? 'workspace' : 'connection',
        connectionInstanceId: activeConnectionId,
        blueprint: currentBlueprint,
      })

      if (!result.ok) {
        toast.error(result.error)
        return
      }

      setDraftBlueprint(null)
      setRawJsonDraft(null)
      setDraftGeneration((current) => current + 1)

      if (result.releasedCount > 0) {
        toast.success(
          `Regras salvas. ${result.releasedCount} conexão(ões) com entradas de tempo retidas foram re-enfileiradas para envio.`,
        )
        return
      }

      toast.success('Regras de validação salvas com sucesso.')
    } finally {
      setIsSaving(false)
    }
  }

  if (isLoading) {
    return <QualityGateLoadingSkeleton />
  }

  const jsonErrorLines = jsonValidationResult.isFailure()
    ? extractValidationErrorLines(
        jsonValidationResult.failure.messageKey,
        jsonValidationResult.failure.details,
      )
    : []

  const draftErrorLines = draftValidationResult.isFailure()
    ? extractValidationErrorLines(
        draftValidationResult.failure.messageKey,
        draftValidationResult.failure.details,
      )
    : []

  return (
    <div className="flex flex-col gap-4" data-testid="quality-gate-settings">
      {/* Top Bar: Model Select + New Model + Active Switch + Discard/Save */}
      <div className="border-border bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Label
            htmlFor="quality-gate-model-trigger"
            className="text-muted-foreground text-xs font-medium"
          >
            Modelo
          </Label>

          <Select
            value={selectedModelValue}
            disabled={isReadOnlyInherited}
            onValueChange={handleSelectModel}
          >
            <SelectTrigger
              id="quality-gate-model-trigger"
              size="sm"
              className="w-60"
              data-testid="quality-gate-model-select"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>Modelos do sistema</SelectLabel>
                {selectableBuiltinPresets.map((preset) => (
                  <SelectItem key={preset.id} value={preset.id}>
                    {preset.label}
                  </SelectItem>
                ))}
              </SelectGroup>

              {customPresets.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Meus modelos</SelectLabel>
                  {customPresets.map((preset) => (
                    <SelectItem key={preset.id} value={preset.id}>
                      {preset.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}

              {selectedModelValue === 'custom-unsaved' && (
                <SelectGroup>
                  <SelectLabel>Atual</SelectLabel>
                  <SelectItem value="custom-unsaved">
                    {currentBlueprint.id === 'disabled'
                      ? 'Nenhum modelo selecionado'
                      : 'Configuração personalizada'}
                  </SelectItem>
                </SelectGroup>
              )}
            </SelectContent>
          </Select>

          {isModelModified && (
            <Badge
              variant="outline"
              data-testid="quality-gate-model-modified-badge"
              className="border-amber-500/40 bg-amber-500/10 text-[11px] font-medium text-amber-600 dark:text-amber-400"
            >
              Modificado
            </Badge>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isReadOnlyInherited}
            data-testid="quality-gate-new-model-btn"
            onClick={() => setNewModelDialogOpen(true)}
          >
            <Plus />
            Novo modelo
          </Button>

          {activeCustomPreset !== undefined && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Excluir modelo ${activeCustomPreset.name}`}
              onClick={handleDeleteActiveCustomPreset}
            >
              <Trash2 className="text-muted-foreground size-4" />
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2">
            <span className="text-foreground text-xs font-medium">
              Validação ativa
            </span>
            <Switch
              checked={currentBlueprint.enabled}
              disabled={isReadOnlyInherited}
              aria-label="Ativar regras de qualidade"
              data-testid="quality-gate-enabled-switch"
              onCheckedChange={(enabled) =>
                updateDraft((previous) => ({ ...previous, enabled }))
              }
            />
          </label>

          <Separator orientation="vertical" className="hidden h-5 sm:block" />

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!isDirty || isSaving}
              data-testid="quality-gate-discard-btn"
              onClick={handleDiscard}
            >
              Descartar
            </Button>

            <Button
              type="button"
              size="sm"
              disabled={
                !isDirty ||
                isSaving ||
                isReadOnlyInherited ||
                draftValidationResult.isFailure()
              }
              data-testid="quality-gate-save-btn"
              onClick={() => {
                void handleSave()
              }}
            >
              {isSaving && <Loader2 className="animate-spin" />}
              {!isSaving && <Save />}
              Salvar alterações
            </Button>
          </div>
        </div>
      </div>

      {/* 2-Column Layout: Left Hierarchy Sidebar + Right Active Category */}
      <div className="border-border bg-card grid grid-cols-1 overflow-hidden rounded-lg border md:grid-cols-[260px_1fr]">
        {/* Left Sidebar */}
        <aside className="border-border bg-muted/20 flex flex-col gap-4 border-b p-3 md:border-r md:border-b-0">
          {/* Scope Selector: Workspace vs DataSources */}
          <div className="flex flex-col gap-1.5">
            <span className="text-muted-foreground px-2.5 text-xs font-semibold tracking-wide uppercase">
              Aplicar em
            </span>

            <div className="flex flex-col gap-1">
              <button
                type="button"
                data-testid="quality-gate-scope-workspace"
                onClick={() => handleScopeChange(WORKSPACE_SCOPE_VALUE)}
                className={cn(
                  'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors',
                  isWorkspaceScope
                    ? 'bg-accent text-accent-foreground font-medium'
                    : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                )}
              >
                <Building2 className="size-4 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">Espaço de Trabalho</span>
                  <span
                    className={cn(
                      'text-[11px] font-normal',
                      isWorkspaceScope
                        ? 'text-accent-foreground/80'
                        : 'text-muted-foreground',
                    )}
                  >
                    Padrão geral
                  </span>
                </div>
              </button>

              {connectionScopeOptions.map((connection) => {
                const isSelectedConnection = selectedScope === connection.value

                return (
                  <button
                    key={connection.value}
                    type="button"
                    data-testid={`quality-gate-scope-connection-${connection.value}`}
                    onClick={() => handleScopeChange(connection.value)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors',
                      isSelectedConnection
                        ? 'bg-accent text-accent-foreground font-medium'
                        : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                    )}
                  >
                    {connection.logoUrl ? (
                      <img
                        src={connection.logoUrl}
                        alt={connection.label}
                        className="size-4 shrink-0 rounded-sm object-contain"
                      />
                    ) : (
                      <Plug className="size-4 shrink-0" />
                    )}

                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate">{connection.label}</span>
                        <span
                          className={cn(
                            'shrink-0 text-[11px] font-normal',
                            isSelectedConnection
                              ? 'text-accent-foreground/85'
                              : 'text-muted-foreground',
                          )}
                        >
                          {connection.hasOverride ? 'Própria' : 'Herda'}
                        </span>
                      </div>
                      {connection.sublabel && (
                        <span
                          className={cn(
                            'truncate text-[11px] font-normal',
                            isSelectedConnection
                              ? 'text-accent-foreground/80'
                              : 'text-muted-foreground',
                          )}
                        >
                          {connection.sublabel}
                        </span>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          <Separator />

          {/* Categories for Selected Scope */}
          <div className="flex flex-col gap-1.5">
            <span className="text-muted-foreground px-2.5 text-xs font-semibold tracking-wide uppercase">
              Categorias
            </span>

            <div className="flex flex-col gap-0.5">
              {CATEGORY_ITEMS.map((category) => {
                const isSelected = activeCategory === category.id

                return (
                  <button
                    key={category.id}
                    type="button"
                    data-testid={`quality-gate-category-${category.id}`}
                    onClick={() => setActiveCategory(category.id)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors',
                      isSelected
                        ? 'bg-accent text-accent-foreground font-medium'
                        : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                    )}
                  >
                    {category.id === 'privacy' && (
                      <Shield className="size-4 shrink-0" />
                    )}
                    {category.id === 'time' && (
                      <Clock className="size-4 shrink-0" />
                    )}
                    {category.id === 'tasks' && (
                      <ListChecks className="size-4 shrink-0" />
                    )}
                    {category.id === 'behavior' && (
                      <Sparkles className="size-4 shrink-0" />
                    )}
                    {category.id === 'simulator' && (
                      <FlaskConical className="size-4 shrink-0" />
                    )}
                    {category.id === 'json' && (
                      <FileJson className="size-4 shrink-0" />
                    )}
                    <span className="truncate">{category.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </aside>

        {/* Right Pane */}
        <div className="flex min-w-0 flex-col gap-4 p-5">
          {/* DataSource Inheritance Banner */}
          {!isWorkspaceScope && (
            <div className="border-border bg-muted/30 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  {activeScopeOption?.logoUrl ? (
                    <img
                      src={activeScopeOption.logoUrl}
                      alt={activeScopeOption.label}
                      className="size-4 shrink-0 rounded-sm object-contain"
                    />
                  ) : (
                    <Plug className="text-muted-foreground size-4 shrink-0" />
                  )}
                  <span className="text-foreground truncate text-sm font-medium">
                    {activeScopeLabel}
                  </span>
                </div>
                <p
                  className="text-muted-foreground text-xs"
                  data-testid={
                    isReadOnlyInherited
                      ? 'quality-gate-inheriting-badge'
                      : undefined
                  }
                >
                  {isReadOnlyInherited
                    ? 'Herdando regras do espaço de trabalho. Desative a herança para personalizar só este DataSource.'
                    : 'Regras próprias ativas para este DataSource (sobrescrevem o espaço de trabalho).'}
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium whitespace-nowrap">
                  {isRemovingOverride && (
                    <Loader2 className="text-muted-foreground size-3.5 animate-spin" />
                  )}
                  <span>Herdar do espaço de trabalho</span>
                  <Switch
                    checked={isReadOnlyInherited}
                    disabled={isRemovingOverride}
                    aria-label="Herdar regras do espaço de trabalho"
                    data-testid="quality-gate-inherit-switch"
                    onCheckedChange={(shouldInherit) => {
                      if (shouldInherit) {
                        void handleRemoveConnectionOverride()
                        return
                      }

                      handleCreateConnectionOverride()
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          {/* Validation Error Alert */}
          {draftValidationResult.isFailure() && (
            <div
              role="alert"
              className="border-destructive/40 bg-destructive/5 text-destructive flex flex-col gap-1 rounded-md border p-3 text-xs"
            >
              <span className="font-semibold">
                Corrija os campos inválidos antes de salvar:
              </span>
              <ul className="list-disc pl-5">
                {draftErrorLines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Active Category Header */}
          <div className="flex flex-col gap-0.5">
            <h3 className="text-foreground text-base font-semibold">
              {activeCategoryMeta.label}
            </h3>
            <p className="text-muted-foreground text-xs">
              {activeCategoryMeta.description}
            </p>
          </div>

          {/* Active Category Body */}
          {activeCategory === 'privacy' && (
            <RuleList
              ruleIds={PRIVACY_RULE_IDS}
              rules={currentBlueprint.rules}
              metadataOptions={metadataOptions}
              isReadOnlyInherited={isReadOnlyInherited}
              resetKey={inputResetKey}
              onSeverityChange={handleRuleSeverityChange}
              onPatchRule={handlePatchRule}
            />
          )}

          {activeCategory === 'time' && (
            <RuleList
              ruleIds={TIME_RULE_IDS}
              rules={currentBlueprint.rules}
              metadataOptions={metadataOptions}
              isReadOnlyInherited={isReadOnlyInherited}
              resetKey={inputResetKey}
              onSeverityChange={handleRuleSeverityChange}
              onPatchRule={handlePatchRule}
            />
          )}

          {activeCategory === 'tasks' && (
            <RuleList
              ruleIds={TASK_RULE_IDS}
              rules={currentBlueprint.rules}
              metadataOptions={metadataOptions}
              isReadOnlyInherited={isReadOnlyInherited}
              resetKey={inputResetKey}
              onSeverityChange={handleRuleSeverityChange}
              onPatchRule={handlePatchRule}
            />
          )}

          {activeCategory === 'behavior' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-3">
                <label className="border-border flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-4">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-foreground text-sm font-medium">
                      Bloquear envio quando houver erro
                    </span>
                    <span className="text-muted-foreground text-xs">
                      Segura a Entrada de tempo localmente antes de enviar ao
                      tracker até você corrigir; nenhum dado é perdido.
                    </span>
                  </div>
                  <Switch
                    checked={currentBlueprint.enforcement.blockPushOnError}
                    disabled={isReadOnlyInherited}
                    aria-label="Bloquear envio quando houver erro"
                    onCheckedChange={(blockPushOnError) =>
                      updateDraft((previous) => ({
                        ...previous,
                        enforcement: {
                          ...previous.enforcement,
                          blockPushOnError,
                        },
                      }))
                    }
                  />
                </label>

                <label className="border-border flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-4">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      <Sparkles className="text-muted-foreground size-3.5" />
                      Usar estas regras para guiar a IA
                    </span>
                    <span className="text-muted-foreground text-xs">
                      Ao gerar ou revisar Entradas de tempo (ex.: Fechar dia), a
                      IA já segue estas regras antes de sugerir.
                    </span>
                  </div>
                  <Switch
                    checked={currentBlueprint.enforcement.injectIntoAiDayClose}
                    disabled={isReadOnlyInherited}
                    aria-label="Usar estas regras para guiar a IA"
                    onCheckedChange={(injectIntoAiDayClose) =>
                      updateDraft((previous) => ({
                        ...previous,
                        enforcement: {
                          ...previous.enforcement,
                          injectIntoAiDayClose,
                        },
                      }))
                    }
                  />
                </label>

                <div className="border-border flex flex-col gap-3 rounded-lg border p-4">
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-foreground text-sm font-medium">
                        Permitir enviar mesmo assim com justificativa
                      </span>
                      <span className="text-muted-foreground text-xs">
                        Deixa você liberar manualmente uma Entrada de tempo
                        bloqueada informando o motivo.
                      </span>
                    </div>
                    <Switch
                      checked={
                        currentBlueprint.enforcement.allowOverrideWithReason
                      }
                      disabled={isReadOnlyInherited}
                      aria-label="Permitir enviar mesmo assim com justificativa"
                      onCheckedChange={(allowOverrideWithReason) =>
                        updateDraft((previous) => ({
                          ...previous,
                          enforcement: {
                            ...previous.enforcement,
                            allowOverrideWithReason,
                          },
                        }))
                      }
                    />
                  </label>

                  <Separator />
                  <div
                    className={cn(
                      !currentBlueprint.enforcement.allowOverrideWithReason &&
                        'opacity-50',
                    )}
                  >
                    <NumericInput
                      key={`${inputResetKey}-min-override-reason`}
                      id="enforcement-min-override-reason"
                      label="Mínimo de caracteres da justificativa (3–200)"
                      value={
                        currentBlueprint.enforcement.minOverrideReasonLength
                      }
                      min={3}
                      max={200}
                      disabled={
                        isReadOnlyInherited ||
                        !currentBlueprint.enforcement.allowOverrideWithReason
                      }
                      onChange={(minOverrideReasonLength) =>
                        updateDraft((previous) => ({
                          ...previous,
                          enforcement: {
                            ...previous.enforcement,
                            minOverrideReasonLength,
                          },
                        }))
                      }
                    />
                  </div>
                </div>
              </div>

              <OverridesSection
                overrides={currentBlueprint.overrides}
                metadataOptions={metadataOptions}
                disabled={isReadOnlyInherited}
                onAddOverride={(override) =>
                  updateDraft((previous) => ({
                    ...previous,
                    overrides: [...previous.overrides, override],
                  }))
                }
                onRemoveOverride={(overrideId) =>
                  updateDraft((previous) => ({
                    ...previous,
                    overrides: previous.overrides.filter(
                      (item) => item.id !== overrideId,
                    ),
                  }))
                }
              />
            </div>
          )}

          {activeCategory === 'simulator' && (
            <LiveSimulatorCard
              blueprint={currentBlueprint}
              activeConnectionId={activeConnectionId}
              metadataOptions={metadataOptions}
              disabled={isReadOnlyInherited}
              onEnableValidation={() =>
                updateDraft((previous) => ({ ...previous, enabled: true }))
              }
              onApplyModeratePreset={() =>
                handleSelectModel('consulting-tm-moderate')
              }
            />
          )}

          {activeCategory === 'json' && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <FileJson className="text-muted-foreground size-4" />
                      Arquivo de regras (JSON)
                    </CardTitle>
                    <CardDescription>
                      Importe, exporte, compartilhe com a equipe ou edite o JSON
                      com validação instantânea.
                    </CardDescription>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={importFileInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      disabled={isReadOnlyInherited}
                      data-testid="quality-gate-import-json-input"
                      onChange={(event) => {
                        void handleImportJsonFile(event)
                      }}
                    />

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isReadOnlyInherited}
                      onClick={() => importFileInputRef.current?.click()}
                    >
                      <Upload />
                      Importar .json
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="quality-gate-export-json-btn"
                      onClick={handleExportJson}
                    >
                      <Download />
                      Exportar .json
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="quality-gate-copy-json-btn"
                      onClick={() => {
                        void handleCopyJson()
                      }}
                    >
                      <Copy />
                      Copiar JSON
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="flex flex-col gap-3">
                <Textarea
                  rows={18}
                  className="font-mono text-xs"
                  value={displayedJson}
                  disabled={isReadOnlyInherited}
                  aria-invalid={jsonValidationResult.isFailure()}
                  aria-label="JSON das regras de validação"
                  data-testid="quality-gate-json-textarea"
                  onChange={(event) => setRawJsonDraft(event.target.value)}
                />

                {jsonValidationResult.isSuccess() && (
                  <div className="border-border bg-muted/30 flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2">
                    <span className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="size-4 shrink-0" />
                      JSON válido (schemaVersion: 1)
                    </span>

                    <Button
                      type="button"
                      size="sm"
                      disabled={isReadOnlyInherited}
                      data-testid="quality-gate-apply-json-btn"
                      onClick={handleApplyJsonToDraft}
                    >
                      Aplicar JSON nas regras
                    </Button>
                  </div>
                )}

                {jsonValidationResult.isFailure() && (
                  <div
                    role="alert"
                    data-testid="quality-gate-json-errors"
                    className="border-destructive/40 bg-destructive/5 flex flex-col gap-2 rounded-md border p-3"
                  >
                    <div className="text-destructive flex items-center gap-2 text-xs font-semibold">
                      <AlertCircle className="size-4 shrink-0" />
                      <span>
                        Erros de validação (
                        {jsonValidationResult.failure.messageKey})
                      </span>
                    </div>
                    <ul className="text-destructive flex list-disc flex-col gap-1 pl-5 text-xs">
                      {jsonErrorLines.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        size="sm"
                        disabled
                        data-testid="quality-gate-apply-json-btn"
                      >
                        Aplicar JSON nas regras
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <CreateCustomPresetDialog
        open={newModelDialogOpen}
        onOpenChange={setNewModelDialogOpen}
        onConfirm={handleCreateCustomPreset}
      />

      <AlertDialog
        open={pendingScopeSwitch !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingScopeSwitch(null)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Descartar alterações não salvas?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Você fez alterações em <strong>{activeScopeLabel}</strong> que
              ainda não foram salvas. Se trocar de escopo agora, elas serão
              perdidas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction
              data-testid="quality-gate-confirm-discard-scope-btn"
              onClick={() => {
                if (pendingScopeSwitch === null) {
                  return
                }

                const target = pendingScopeSwitch
                setPendingScopeSwitch(null)
                applyScopeSwitch(target)
              }}
            >
              Descartar e trocar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
