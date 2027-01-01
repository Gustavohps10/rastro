import { describe, expect, it } from 'vitest'

import { resolveLucideIcon } from './lucide-icon'

describe('resolveLucideIcon', () => {
  it.each([
    'Hourglass',
    'Layers',
    'Link2',
    'ListTodo',
    'FolderGit2',
    'GitPullRequest',
    'GitMerge',
    'Code2',
    'MonitorCog',
    'Puzzle',
    'CalendarCheck',
    'HelpCircle',
    'CircleHelp',
    'calendar-check',
  ])('resolves %s', (name) => {
    expect(resolveLucideIcon(name)).toBeDefined()
  })

  it('leaves unknown names to the caller', () => {
    expect(resolveLucideIcon('NotAnIcon')).toBeUndefined()
    expect(resolveLucideIcon()).toBeUndefined()
  })
})
