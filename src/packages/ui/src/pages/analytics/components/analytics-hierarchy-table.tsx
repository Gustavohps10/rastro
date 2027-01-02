import type {
  AnalyticsDatasetCellValue,
  AnalyticsDatasetRow,
  AnalyticsQueryResult,
} from '@rastrokit/application'
import { Fragment, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

interface Branch {
  key: string
  path: AnalyticsDatasetCellValue[]
  row?: AnalyticsDatasetRow
  children: Branch[]
}

interface AnalyticsHierarchyBranchRowProps {
  branch: Branch
  metrics: AnalyticsQueryResult['columns']
  collapsed: Set<string>
  onToggleCollapse: (key: string) => void
}

function AnalyticsHierarchyBranchRow({
  branch,
  metrics,
  collapsed,
  onToggleCollapse,
}: AnalyticsHierarchyBranchRowProps) {
  const label = branch.path.find(
    (value, index) => index === branch.path.length - 1,
  )
  const nested = branch.children.length > 0
  const isCollapsed = collapsed.has(branch.key)
  let title = 'Total'
  if (branch.path.length > 0) title = String(label)

  return (
    <Fragment>
      <TableRow>
        <TableCell style={{ paddingLeft: 12 + branch.path.length * 16 }}>
          {nested && (
            <Button
              size="sm"
              variant="ghost"
              aria-expanded={!isCollapsed}
              onClick={() => onToggleCollapse(branch.key)}
            >
              {isCollapsed ? '+' : '−'}
            </Button>
          )}
          {title}
        </TableCell>
        {metrics.map((column) => (
          <TableCell key={column.name}>
            {branch.row === undefined ? '—' : String(branch.row[column.name])}
          </TableCell>
        ))}
      </TableRow>
      {!isCollapsed &&
        branch.children.map((child) => (
          <AnalyticsHierarchyBranchRow
            key={child.key}
            branch={child}
            metrics={metrics}
            collapsed={collapsed}
            onToggleCollapse={onToggleCollapse}
          />
        ))}
    </Fragment>
  )
}

/** Builds only the visual hierarchy. Every subtotal comes from native GROUP BY ROLLUP. */

export function AnalyticsHierarchyTable({
  data,
  hierarchy,
}: {
  data: Pick<AnalyticsQueryResult, 'columns' | 'rows' | 'groupingColumn'>
  hierarchy: string[]
}) {
  const [collapsed, setCollapsed] = useState(new Set<string>())
  const root: Branch = { key: '[]', path: [], children: [] }
  const branches = new Map<string, Branch>([[root.key, root]])
  const metrics = data.columns.filter(
    (column) =>
      column.type === 'number' &&
      column.name !== data.groupingColumn &&
      !hierarchy.includes(column.name),
  )

  for (const row of data.rows) {
    const markerName = data.groupingColumn
    if (markerName === undefined) continue
    const marker = row[markerName]
    if (typeof marker !== 'number') continue
    const rolled = marker.toString(2).split('1').length - 1
    const depth = hierarchy.length - rolled
    let parent = root
    const path: AnalyticsDatasetCellValue[] = []

    for (const column of hierarchy.slice(0, depth)) {
      const value = row[column]
      if (value === undefined) continue
      path.push(value)
      const key = JSON.stringify(path)
      let branch = branches.get(key)

      if (branch === undefined) {
        branch = { key, path: [...path], children: [] }
        branches.set(key, branch)
        parent.children.push(branch)
      }

      parent = branch
    }

    parent.row = row
  }

  const handleToggleCollapse = (branchKey: string) => {
    setCollapsed((previous) => {
      const next = new Set(previous)

      if (next.has(branchKey)) {
        next.delete(branchKey)
        return next
      }

      next.add(branchKey)
      return next
    })
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{hierarchy.join(' › ')}</TableHead>
            {metrics.map((column) => (
              <TableHead key={column.name}>{column.label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {root.row !== undefined && (
            <AnalyticsHierarchyBranchRow
              branch={root}
              metrics={metrics}
              collapsed={collapsed}
              onToggleCollapse={handleToggleCollapse}
            />
          )}
          {root.row === undefined &&
            root.children.map((child) => (
              <AnalyticsHierarchyBranchRow
                key={child.key}
                branch={child}
                metrics={metrics}
                collapsed={collapsed}
                onToggleCollapse={handleToggleCollapse}
              />
            ))}
        </TableBody>
      </Table>
    </div>
  )
}
