import { describe, expect, it } from 'vitest'

import { COLLECTION_CONFIGS } from './module'

describe('sync-store module configuration', () => {
  it('uses relaxed local-first polling intervals across metadata, tasks, and timeEntries', () => {
    const byName = new Map(COLLECTION_CONFIGS.map((cfg) => [cfg.name, cfg]))

    expect(byName.get('metadata')?.interval).toBe(60 * 60 * 12)
    expect(byName.get('tasks')?.interval).toBe(60 * 45)
    expect(byName.get('tasks')?.batch).toBe(100)
    expect(byName.get('timeEntries')?.interval).toBe(60 * 20)
  })
})
