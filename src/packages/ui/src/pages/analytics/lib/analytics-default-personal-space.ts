import {
  LOCAL_RXDB_ANALYTICS_CONNECTION_ID,
  LOCAL_RXDB_HOURLY_SLOTS_DATASET_ID,
  LOCAL_RXDB_TIME_ENTRIES_DATASET_ID,
} from '@rastrokit/application'

import type {
  AnalyticsSpaceConfig,
  ReferenceLineMode,
  SpaceSectionConfig,
  SpaceWidgetConfig,
  SpaceWorkflowEdgeConfig,
  SpaceWorkflowNodeConfig,
  WidgetColSpan,
  WidgetId,
  WidgetRowSpan,
} from './analytics-types'

const SOURCE_NODE_ID = 'src_local_time_entries'
const HOURLY_SLOTS_SOURCE_NODE_ID = 'src_local_hourly_slots'
const INPUT_ALIAS = 'apontamentos'
const HOURLY_SLOTS_ALIAS = 'slots_horarios'

interface SqlTransformSpec {
  id: string
  sourceNodeId?: string
  inputAlias?: string
  label: string
  subtitle: string
  sqlQuery: string
  ruleSummary: string
  positionY: number
}

interface OutputWidgetSpec {
  outputNodeId: string
  widgetId: string
  label: string
  title: string
  subtitle: string
  icon?: string
  sectionId: string
  sourceNodeId: string
  widgetType: WidgetId
  colSpan: WidgetColSpan
  rowSpan: WidgetRowSpan
  categoryColumn?: string
  metricColumn: string
  secondaryMetricColumn?: string
  stackColumn?: string
  categoryLabel?: string
  metricLabel: string
  secondaryMetricLabel?: string
  referenceLineMode?: ReferenceLineMode
  referenceLineTarget?: number
  positionY: number
}

const SQL_TRANSFORMS: SqlTransformSpec[] = [
  {
    id: 'sql_total_hours',
    label: 'Total de Horas',
    subtitle: 'Total no período',
    sqlQuery: `SELECT ROUND(COALESCE(SUM(hours), 0), 3) AS total_hours FROM ${INPUT_ALIAS}`,
    ruleSummary: 'Soma de horas no período selecionado',
    positionY: 20,
  },
  {
    id: 'sql_hours_month',
    label: 'Horas (Mês)',
    subtitle: 'Meta mensal de 168h',
    sqlQuery: `SELECT ROUND(COALESCE(SUM(CASE WHEN date_trunc('month', CAST(startDate AS TIMESTAMP)) = date_trunc('month', CAST(CURRENT_DATE AS TIMESTAMP)) THEN hours ELSE 0 END), 0), 3) AS hours_month FROM ${INPUT_ALIAS}`,
    ruleSummary: 'Horas registradas no mês atual',
    positionY: 120,
  },
  {
    id: 'sql_hours_week',
    label: 'Horas (Semana)',
    subtitle: 'Meta semanal de 40h',
    sqlQuery: `SELECT ROUND(COALESCE(SUM(CASE WHEN date_trunc('week', CAST(startDate AS TIMESTAMP)) = date_trunc('week', CAST(CURRENT_DATE AS TIMESTAMP)) THEN hours ELSE 0 END), 0), 3) AS hours_week FROM ${INPUT_ALIAS}`,
    ruleSummary: 'Horas registradas na semana atual',
    positionY: 220,
  },
  {
    id: 'sql_hours_today',
    label: 'Horas (Hoje)',
    subtitle: 'Meta diária de 8h',
    sqlQuery: `SELECT ROUND(COALESCE(SUM(CASE WHEN startDate = CURRENT_DATE THEN hours ELSE 0 END), 0), 3) AS hours_today FROM ${INPUT_ALIAS}`,
    ruleSummary: 'Horas registradas na data atual',
    positionY: 320,
  },
  {
    id: 'sql_deep_work_hours',
    label: 'Deep Work',
    subtitle: 'Sessões >= 45 min',
    sqlQuery: `SELECT ROUND(COALESCE(SUM(CASE WHEN timeSpentSeconds >= 2700 THEN hours ELSE 0 END), 0), 3) AS deep_work_hours FROM ${INPUT_ALIAS}`,
    ruleSummary: 'Horas em sessões longas de foco',
    positionY: 720,
  },
  {
    id: 'sql_context_switches',
    label: 'Troca de Contexto',
    subtitle: 'Sessões curtas (< 30m)',
    sqlQuery: `SELECT COALESCE(SUM(CASE WHEN timeSpentSeconds < 1800 THEN 1 ELSE 0 END), 0) AS context_switches FROM ${INPUT_ALIAS}`,
    ruleSummary: 'Trocas de contexto no período',
    positionY: 820,
  },
  {
    id: 'sql_focus_score',
    label: 'Focus Score',
    subtitle: 'Percentual de foco profundo',
    sqlQuery: `SELECT ROUND(COALESCE(AVG(CASE WHEN timeSpentSeconds >= 2700 THEN 100 ELSE 0 END), 0), 1) AS focus_score FROM ${INPUT_ALIAS}`,
    ruleSummary: 'Score de foco de 0 a 100',
    positionY: 920,
  },
  {
    id: 'sql_daily_hours',
    label: 'Timeline de Horas',
    subtitle: 'Série diária agregada',
    sqlQuery: `SELECT startDate, ROUND(SUM(hours), 3) AS total_hours FROM ${INPUT_ALIAS} GROUP BY startDate ORDER BY startDate ASC`,
    ruleSummary: 'Agrupamento diário de horas',
    positionY: 1020,
  },
  {
    id: 'sql_by_activity',
    label: 'Distribuição por Atividade',
    subtitle: 'Proporção por atividade',
    sqlQuery: `SELECT COALESCE(NULLIF(TRIM(activityName), ''), 'Sem atividade') AS activity_name, ROUND(SUM(hours), 3) AS total_hours FROM ${INPUT_ALIAS} GROUP BY 1 ORDER BY total_hours DESC`,
    ruleSummary: 'Soma de horas agrupada por atividade',
    positionY: 1120,
  },
  {
    id: 'sql_weekday_avg',
    label: 'Média de Horas por Dia da Semana',
    subtitle: 'Produtividade semanal',
    sqlQuery: `SELECT weekday, ROUND(SUM(hours) / COUNT(DISTINCT startDate), 3) AS avg_hours FROM ${INPUT_ALIAS} GROUP BY weekday`,
    ruleSummary: 'Média de horas por dia da semana',
    positionY: 1220,
  },
  {
    id: 'sql_overtime_daily',
    label: 'Análise de Horas Extras',
    subtitle: 'Excedente diário (> 8h)',
    sqlQuery: `SELECT startDate, CASE WHEN SUM(hours) > 8 THEN ROUND(SUM(hours) - 8, 3) ELSE 0 END AS overtime_hours FROM ${INPUT_ALIAS} GROUP BY startDate ORDER BY startDate ASC`,
    ruleSummary: 'Horas acima da jornada de 8h por dia',
    positionY: 1320,
  },
  {
    id: 'sql_focus_analysis',
    label: 'Análise de Foco',
    subtitle: 'Deep Work vs Fragmentado',
    sqlQuery: `SELECT startDate, CASE WHEN timeSpentSeconds >= 2700 THEN 'Deep Work' ELSE 'Fragmentado' END AS focus_type, ROUND(SUM(hours), 3) AS hours FROM ${INPUT_ALIAS} GROUP BY 1, 2 ORDER BY 1 ASC`,
    ruleSummary: 'Comparativo diário de Deep Work e trabalho fragmentado',
    positionY: 1420,
  },
  {
    id: 'sql_session_distribution',
    label: 'Distribuição de Sessões',
    subtitle: 'Faixas de duração',
    sqlQuery: `SELECT CASE WHEN timeSpentSeconds < 900 THEN '0-15min' WHEN timeSpentSeconds < 1800 THEN '15-30min' WHEN timeSpentSeconds < 3600 THEN '30-60min' WHEN timeSpentSeconds < 7200 THEN '1-2h' ELSE '2h+' END AS duration_range, COUNT(*) AS sessions_count FROM ${INPUT_ALIAS} GROUP BY 1`,
    ruleSummary: 'Contagem de sessões por faixa de duração',
    positionY: 1520,
  },
  {
    id: 'sql_top_tasks',
    label: 'Performance por Tarefa',
    subtitle: 'Ranking de tarefas por horas',
    sqlQuery: `SELECT COALESCE(NULLIF(TRIM(issueTitle), ''), CONCAT('Tarefa #', issueId)) AS issue_title, ROUND(SUM(hours), 3) AS total_hours, COUNT(*) AS sessions_count FROM ${INPUT_ALIAS} GROUP BY 1 ORDER BY total_hours DESC`,
    ruleSummary: 'Horas e sessões por tarefa',
    positionY: 1620,
  },
  {
    id: 'sql_productivity_heatmap',
    sourceNodeId: HOURLY_SLOTS_SOURCE_NODE_ID,
    inputAlias: HOURLY_SLOTS_ALIAS,
    label: 'Mapa de Calor de Produtividade',
    subtitle: 'Horários de pico (Dia × Hora)',
    sqlQuery: `SELECT weekday, hourSlot, ROUND(SUM(hours), 3) AS total_hours FROM ${HOURLY_SLOTS_ALIAS} GROUP BY weekday, hourSlot`,
    ruleSummary: 'Matriz dia da semana × hora do dia',
    positionY: 1720,
  },
  {
    id: 'sql_quality_habits',
    label: 'Qualidade e Hábitos de Apontamento',
    subtitle: 'Comentários nos apontamentos',
    sqlQuery: `SELECT CASE WHEN comments IS NULL OR TRIM(comments) = '' THEN 'Sem Comentários' ELSE 'Com Comentários' END AS comment_status, COUNT(*) AS entries_count FROM ${INPUT_ALIAS} GROUP BY 1`,
    ruleSummary: 'Proporção de apontamentos com e sem comentários',
    positionY: 1820,
  },
  {
    id: 'sql_punctuality',
    label: 'Pontualidade dos Apontamentos',
    subtitle: 'Pontuais vs Atrasados',
    sqlQuery: `SELECT punctualityStatus, COUNT(*) AS entries_count FROM ${INPUT_ALIAS} GROUP BY punctualityStatus`,
    ruleSummary: 'Apontamentos feitos no mesmo dia vs dias posteriores',
    positionY: 1920,
  },
]

const DEFAULT_PERSONAL_SECTIONS: SpaceSectionConfig[] = [
  {
    id: 'sec_overview',
    title: 'Resumo & Metas',
    subtitle: 'Total do período e metas mensal, semanal e diária',
  },
  {
    id: 'sec_focus',
    title: 'Foco & Consistência',
    subtitle: 'Deep Work, trocas de contexto, estabilidade e sessões',
  },
  {
    id: 'sec_trends',
    title: 'Tendências & Distribuição',
    subtitle: 'Evolução diária, atividades e horários de pico',
  },
  {
    id: 'sec_audit',
    title: 'Tarefas & Hábitos',
    subtitle: 'Performance por tarefa, pontualidade e qualidade',
  },
]

const OUTPUT_WIDGETS: OutputWidgetSpec[] = [
  {
    outputNodeId: 'out_total_hours',
    widgetId: 'w_total_hours',
    label: 'Total de Horas',
    title: 'Total de Horas',
    subtitle: 'No período selecionado',
    icon: 'Timer',
    sectionId: 'sec_overview',
    sourceNodeId: 'sql_total_hours',
    widgetType: 'kpi_card',
    colSpan: 3,
    rowSpan: 0.5,
    metricColumn: 'total_hours',
    metricLabel: 'Horas',
    positionY: 20,
  },
  {
    outputNodeId: 'out_hours_month',
    widgetId: 'w_hours_month',
    label: 'Horas (Mês)',
    title: 'Horas (Mês)',
    subtitle: 'Meta: 168.0h',
    icon: 'TrendingUp',
    sectionId: 'sec_overview',
    sourceNodeId: 'sql_hours_month',
    widgetType: 'kpi_card',
    colSpan: 3,
    rowSpan: 0.5,
    metricColumn: 'hours_month',
    metricLabel: 'Horas',
    referenceLineMode: 'fixed_target',
    referenceLineTarget: 168,
    positionY: 120,
  },
  {
    outputNodeId: 'out_hours_week',
    widgetId: 'w_hours_week',
    label: 'Horas (Semana)',
    title: 'Horas (Semana)',
    subtitle: 'Meta: 40.0h',
    icon: 'Calendar',
    sectionId: 'sec_overview',
    sourceNodeId: 'sql_hours_week',
    widgetType: 'kpi_card',
    colSpan: 3,
    rowSpan: 0.5,
    metricColumn: 'hours_week',
    metricLabel: 'Horas',
    referenceLineMode: 'fixed_target',
    referenceLineTarget: 40,
    positionY: 220,
  },
  {
    outputNodeId: 'out_hours_today',
    widgetId: 'w_hours_today',
    label: 'Horas (Hoje)',
    title: 'Horas (Hoje)',
    subtitle: 'Meta: 8.0h',
    icon: 'Clock',
    sectionId: 'sec_overview',
    sourceNodeId: 'sql_hours_today',
    widgetType: 'kpi_card',
    colSpan: 3,
    rowSpan: 0.5,
    metricColumn: 'hours_today',
    metricLabel: 'Horas',
    referenceLineMode: 'fixed_target',
    referenceLineTarget: 8,
    positionY: 320,
  },
  {
    outputNodeId: 'out_deep_work_hours',
    widgetId: 'w_deep_work_hours',
    label: 'Deep Work',
    title: 'Deep Work',
    subtitle: 'Sessões contínuas (≥ 45min)',
    icon: 'Brain',
    sectionId: 'sec_focus',
    sourceNodeId: 'sql_deep_work_hours',
    widgetType: 'kpi_card',
    colSpan: 3,
    rowSpan: 1,
    metricColumn: 'deep_work_hours',
    metricLabel: 'Horas',
    positionY: 720,
  },
  {
    outputNodeId: 'out_context_switches',
    widgetId: 'w_context_switches',
    label: 'Troca de Contexto',
    title: 'Troca de Contexto',
    subtitle: 'Trocas no período',
    icon: 'Zap',
    sectionId: 'sec_focus',
    sourceNodeId: 'sql_context_switches',
    widgetType: 'kpi_card',
    colSpan: 3,
    rowSpan: 1,
    metricColumn: 'context_switches',
    metricLabel: 'Trocas',
    positionY: 820,
  },
  {
    outputNodeId: 'out_focus_score',
    widgetId: 'w_focus_score',
    label: 'Focus Score',
    title: 'Focus Score',
    subtitle: 'De 100',
    icon: 'Target',
    sectionId: 'sec_focus',
    sourceNodeId: 'sql_focus_score',
    widgetType: 'kpi_card',
    colSpan: 3,
    rowSpan: 1,
    metricColumn: 'focus_score',
    metricLabel: 'Score',
    referenceLineMode: 'fixed_target',
    referenceLineTarget: 100,
    positionY: 920,
  },
  {
    outputNodeId: 'out_consistency',
    widgetId: 'w_consistency',
    label: 'Consistência',
    title: 'Consistência',
    subtitle: 'Estabilidade diária',
    icon: 'Activity',
    sectionId: 'sec_focus',
    sourceNodeId: 'sql_daily_hours',
    widgetType: 'line',
    colSpan: 3,
    rowSpan: 1,
    categoryColumn: 'startDate',
    metricColumn: 'total_hours',
    categoryLabel: 'Data',
    metricLabel: 'Horas',
    positionY: 1020,
  },
  {
    outputNodeId: 'out_timeline',
    widgetId: 'w_timeline',
    label: 'Timeline de Horas',
    title: 'Timeline de Horas',
    subtitle: 'Horas apontadas no período vs meta diária (8h)',
    icon: 'LineChart',
    sectionId: 'sec_trends',
    sourceNodeId: 'sql_daily_hours',
    widgetType: 'line_reference',
    colSpan: 8,
    rowSpan: 2,
    categoryColumn: 'startDate',
    metricColumn: 'total_hours',
    categoryLabel: 'Data',
    metricLabel: 'Horas',
    referenceLineMode: 'fixed_target',
    referenceLineTarget: 8,
    positionY: 1120,
  },
  {
    outputNodeId: 'out_by_activity',
    widgetId: 'w_by_activity',
    label: 'Distribuição por Atividade',
    title: 'Distribuição por Atividade',
    subtitle: 'Proporção de horas por atividade',
    icon: 'PieChart',
    sectionId: 'sec_trends',
    sourceNodeId: 'sql_by_activity',
    widgetType: 'pie_donut',
    colSpan: 4,
    rowSpan: 2,
    categoryColumn: 'activity_name',
    metricColumn: 'total_hours',
    categoryLabel: 'Atividade',
    metricLabel: 'Horas',
    positionY: 1220,
  },
  {
    outputNodeId: 'out_weekday_avg',
    widgetId: 'w_weekday_avg',
    label: 'Média de Horas por Dia da Semana',
    title: 'Média de Horas por Dia da Semana',
    subtitle: 'Qual dia da semana você é mais produtivo?',
    icon: 'BarChart3',
    sectionId: 'sec_trends',
    sourceNodeId: 'sql_weekday_avg',
    widgetType: 'bar_vertical',
    colSpan: 6,
    rowSpan: 2,
    categoryColumn: 'weekday',
    metricColumn: 'avg_hours',
    categoryLabel: 'Dia',
    metricLabel: 'Média (h)',
    positionY: 1320,
  },
  {
    outputNodeId: 'out_overtime',
    widgetId: 'w_overtime',
    label: 'Análise de Horas Extras',
    title: 'Análise de Horas Extras',
    subtitle: 'Horas excedentes acima de 8h/dia',
    icon: 'Flame',
    sectionId: 'sec_trends',
    sourceNodeId: 'sql_overtime_daily',
    widgetType: 'line',
    colSpan: 6,
    rowSpan: 2,
    categoryColumn: 'startDate',
    metricColumn: 'overtime_hours',
    categoryLabel: 'Data',
    metricLabel: 'Horas Extras',
    positionY: 1420,
  },
  {
    outputNodeId: 'out_focus_analysis',
    widgetId: 'w_focus_analysis',
    label: 'Análise de Foco',
    title: 'Análise de Foco',
    subtitle: 'Deep Work vs. Trabalho Fragmentado por dia',
    icon: 'Layers',
    sectionId: 'sec_focus',
    sourceNodeId: 'sql_focus_analysis',
    widgetType: 'bar_stacked',
    colSpan: 6,
    rowSpan: 2,
    categoryColumn: 'startDate',
    stackColumn: 'focus_type',
    metricColumn: 'hours',
    categoryLabel: 'Data',
    metricLabel: 'Horas',
    positionY: 1520,
  },
  {
    outputNodeId: 'out_session_distribution',
    widgetId: 'w_session_distribution',
    label: 'Distribuição de Sessões',
    title: 'Distribuição de Sessões',
    subtitle: 'Duração das sessões de trabalho',
    icon: 'BarChart3',
    sectionId: 'sec_focus',
    sourceNodeId: 'sql_session_distribution',
    widgetType: 'bar_vertical',
    colSpan: 6,
    rowSpan: 2,
    categoryColumn: 'duration_range',
    metricColumn: 'sessions_count',
    categoryLabel: 'Duração',
    metricLabel: 'Sessões',
    positionY: 1620,
  },
  {
    outputNodeId: 'out_top_tasks',
    widgetId: 'w_top_tasks',
    label: 'Performance por Tarefa',
    title: 'Performance por Tarefa',
    subtitle: 'Análise detalhada das principais tarefas do período',
    icon: 'Table2',
    sectionId: 'sec_audit',
    sourceNodeId: 'sql_top_tasks',
    widgetType: 'conditional_table',
    colSpan: 12,
    rowSpan: 2,
    categoryColumn: 'issue_title',
    metricColumn: 'total_hours',
    secondaryMetricColumn: 'sessions_count',
    categoryLabel: 'Nome da Tarefa',
    metricLabel: 'Horas',
    secondaryMetricLabel: 'Sessões',
    positionY: 1720,
  },
  {
    outputNodeId: 'out_productivity_heatmap',
    widgetId: 'w_productivity_heatmap',
    label: 'Mapa de Calor de Produtividade',
    title: 'Mapa de Calor de Produtividade',
    subtitle: 'Seus horários de pico de trabalho no período selecionado',
    icon: 'Grid3x3',
    sectionId: 'sec_trends',
    sourceNodeId: 'sql_productivity_heatmap',
    widgetType: 'matrix_heatmap',
    colSpan: 12,
    rowSpan: 2,
    categoryColumn: 'weekday',
    stackColumn: 'hourSlot',
    metricColumn: 'total_hours',
    categoryLabel: 'Dia',
    metricLabel: 'Horas',
    positionY: 1820,
  },
  {
    outputNodeId: 'out_punctuality',
    widgetId: 'w_punctuality',
    label: 'Pontualidade dos Apontamentos',
    title: 'Pontualidade dos Apontamentos',
    subtitle: 'Registrados no mesmo dia vs em atraso',
    icon: 'Clock',
    sectionId: 'sec_audit',
    sourceNodeId: 'sql_punctuality',
    widgetType: 'pie_donut',
    colSpan: 6,
    rowSpan: 2,
    categoryColumn: 'punctualityStatus',
    metricColumn: 'entries_count',
    categoryLabel: 'Pontualidade',
    metricLabel: 'Registros',
    positionY: 1920,
  },
  {
    outputNodeId: 'out_quality_habits',
    widgetId: 'w_quality_habits',
    label: 'Qualidade e Hábitos de Apontamento',
    title: 'Qualidade e Hábitos de Apontamento',
    subtitle: 'Proporção de apontamentos com comentários',
    icon: 'CircleCheck',
    sectionId: 'sec_audit',
    sourceNodeId: 'sql_quality_habits',
    widgetType: 'pie_donut',
    colSpan: 6,
    rowSpan: 2,
    categoryColumn: 'comment_status',
    metricColumn: 'entries_count',
    categoryLabel: 'Status',
    metricLabel: 'Registros',
    positionY: 2020,
  },
]

export function createDefaultPersonalMetricsSpace(): AnalyticsSpaceConfig {
  const sourceNode: SpaceWorkflowNodeConfig = {
    id: SOURCE_NODE_ID,
    positionX: 80,
    positionY: 860,
    label: 'Apontamentos Locais',
    subtitle: 'Rastro Local • RxDB',
    badge: 'EXTRACT • LOCAL',
    kind: 'source',
    connectionId: LOCAL_RXDB_ANALYTICS_CONNECTION_ID,
    dataSourceName: 'Rastro Local',
    datasetId: LOCAL_RXDB_TIME_ENTRIES_DATASET_ID,
    ruleSummary: 'Apontamentos locais (time_entries)',
    sqlPreview: `SELECT * FROM ${LOCAL_RXDB_TIME_ENTRIES_DATASET_ID}`,
    upstreamNodeIds: [],
  }

  const hourlySlotsSourceNode: SpaceWorkflowNodeConfig = {
    id: HOURLY_SLOTS_SOURCE_NODE_ID,
    positionX: 80,
    positionY: 1720,
    label: 'Slots Horários Locais',
    subtitle: 'Rastro Local • RxDB',
    badge: 'EXTRACT • LOCAL',
    kind: 'source',
    connectionId: LOCAL_RXDB_ANALYTICS_CONNECTION_ID,
    dataSourceName: 'Rastro Local',
    datasetId: LOCAL_RXDB_HOURLY_SLOTS_DATASET_ID,
    ruleSummary: 'Slots horários dos apontamentos locais',
    sqlPreview: `SELECT * FROM ${LOCAL_RXDB_HOURLY_SLOTS_DATASET_ID}`,
    upstreamNodeIds: [],
  }

  const transformNodes: SpaceWorkflowNodeConfig[] = SQL_TRANSFORMS.map(
    (spec) => {
      let upstreamId = SOURCE_NODE_ID
      if (spec.sourceNodeId !== undefined) upstreamId = spec.sourceNodeId

      let alias = INPUT_ALIAS
      if (spec.inputAlias !== undefined) alias = spec.inputAlias

      let datasetId = LOCAL_RXDB_TIME_ENTRIES_DATASET_ID
      if (upstreamId === HOURLY_SLOTS_SOURCE_NODE_ID)
        datasetId = LOCAL_RXDB_HOURLY_SLOTS_DATASET_ID

      return {
        id: spec.id,
        positionX: 430,
        positionY: spec.positionY,
        label: spec.label,
        subtitle: spec.subtitle,
        badge: 'TRANSFORM • SQL',
        kind: 'sql',
        dataSourceName: 'DuckDB Local',
        datasetId,
        transformInputs: [{ nodeId: upstreamId, alias }],
        sqlConfig: {
          sqlQuery: spec.sqlQuery,
          inputAliases: [alias],
        },
        ruleSummary: spec.ruleSummary,
        sqlPreview: spec.sqlQuery,
        upstreamNodeIds: [upstreamId],
      }
    },
  )

  const outputNodes: SpaceWorkflowNodeConfig[] = OUTPUT_WIDGETS.map((spec) => ({
    id: spec.outputNodeId,
    positionX: 790,
    positionY: spec.positionY,
    label: spec.label,
    subtitle: spec.subtitle,
    badge: 'LOAD • VISUAL',
    kind: 'output',
    dataSourceName: 'Grade Inteligente',
    datasetId: LOCAL_RXDB_TIME_ENTRIES_DATASET_ID,
    ruleSummary: spec.subtitle,
    sqlPreview: '',
    upstreamNodeIds: [spec.sourceNodeId],
  }))

  const workflowEdges: SpaceWorkflowEdgeConfig[] = []

  for (const spec of SQL_TRANSFORMS) {
    let upstreamId = SOURCE_NODE_ID
    if (spec.sourceNodeId !== undefined) upstreamId = spec.sourceNodeId

    workflowEdges.push({
      id: `edge_${upstreamId}_${spec.id}`,
      source: upstreamId,
      target: spec.id,
    })
  }

  for (const spec of OUTPUT_WIDGETS) {
    workflowEdges.push({
      id: `edge_${spec.sourceNodeId}_${spec.outputNodeId}`,
      source: spec.sourceNodeId,
      target: spec.outputNodeId,
    })
  }

  const widgets: SpaceWidgetConfig[] = OUTPUT_WIDGETS.map((spec) => ({
    id: spec.widgetId,
    widgetType: spec.widgetType,
    title: spec.title,
    subtitle: spec.subtitle,
    icon: spec.icon,
    sectionId: spec.sectionId,
    datasetBadge: 'Rastro Local • SQL',
    sourceNodeId: spec.sourceNodeId,
    outputNodeId: spec.outputNodeId,
    chartVisualType: spec.widgetType,
    colSpan: spec.colSpan,
    rowSpan: spec.rowSpan,
    visible: true,
    categoryColumn: spec.categoryColumn,
    metricColumn: spec.metricColumn,
    secondaryMetricColumn: spec.secondaryMetricColumn,
    stackColumn: spec.stackColumn,
    categoryLabel: spec.categoryLabel,
    metricLabel: spec.metricLabel,
    secondaryMetricLabel: spec.secondaryMetricLabel,
    referenceLineMode: spec.referenceLineMode,
    referenceLineTarget: spec.referenceLineTarget,
    tooltipEnabled: true,
  }))

  return {
    id: 'minhas-metricas',
    title: 'Minhas Métricas',
    subtitle:
      'Painel pessoal com seus apontamentos locais do Rastro processados no motor analítico local (DuckDB).',
    badge: `${widgets.length} Gráficos • Padrão`,
    sections: DEFAULT_PERSONAL_SECTIONS.map((s) => ({ ...s })),
    widgets,
    workflowNodes: [
      sourceNode,
      hourlySlotsSourceNode,
      ...transformNodes,
      ...outputNodes,
    ],
    workflowEdges,
  }
}

export function applyDefaultPersonalWidgetIcons(
  spaces: AnalyticsSpaceConfig[],
): AnalyticsSpaceConfig[] {
  const defaultIconByWidgetId = new Map<string, string>()
  const defaultSectionByWidgetId = new Map<string, string>()

  for (const spec of OUTPUT_WIDGETS) {
    if (spec.icon !== undefined)
      defaultIconByWidgetId.set(spec.widgetId, spec.icon)
    defaultSectionByWidgetId.set(spec.widgetId, spec.sectionId)
  }

  return spaces.map((space) => {
    if (space.id !== 'minhas-metricas') return space

    const needsIcons = !space.widgets.some(
      (widget) => widget.icon !== undefined,
    )
    const needsSections = space.sections === undefined

    if (!needsIcons && !needsSections) return space

    let nextSections = space.sections
    if (needsSections)
      nextSections = DEFAULT_PERSONAL_SECTIONS.map((s) => ({ ...s }))

    const nextWidgets = space.widgets.map((widget) => {
      let nextIcon = widget.icon
      if (needsIcons && nextIcon === undefined)
        nextIcon = defaultIconByWidgetId.get(widget.id)

      let nextSectionId = widget.sectionId
      if (needsSections && nextSectionId === undefined)
        nextSectionId = defaultSectionByWidgetId.get(widget.id)

      return {
        ...widget,
        icon: nextIcon,
        sectionId: nextSectionId,
      }
    })

    return {
      ...space,
      sections: nextSections,
      widgets: nextWidgets,
    }
  })
}
