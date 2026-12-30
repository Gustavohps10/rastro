import { MAX_TIME_ENTRY_COMMENT_LENGTH } from '@rastrokit/domain'
import { describe, expect, it } from 'vitest'

import { HydratableTimeEntryDTO, TimeEntryMapper } from './TimeEntryMapper'

describe('TimeEntryMapper', () => {
  it('maps persisted/remote DTO to entity via hydrate and maps updated entity back to DTO', () => {
    const oversizedComment = 'a'.repeat(MAX_TIME_ENTRY_COMMENT_LENGTH + 100)
    const dto: HydratableTimeEntryDTO = {
      id: '227383',
      task: { id: '81779' },
      activity: { id: '9', name: 'Desenvolvimento' },
      user: { id: '1', name: 'Gustavo' },
      timeSpent: 1.5,
      startDate: new Date('2026-12-22T15:00:00.000Z'),
      endDate: new Date('2026-12-22T16:30:00.000Z'),
      createdAt: new Date('2026-12-23T02:26:23.000Z'),
      updatedAt: new Date('2026-12-23T02:26:23.000Z'),
      comments: oversizedComment,
    }

    const entity = TimeEntryMapper.toEntity(dto)

    expect(entity.id).toBe('227383')
    expect(entity.comments).toBe(oversizedComment)

    const updated = entity.updateComments('Comentário corrigido')
    expect(updated.isSuccess()).toBe(true)

    const payload = TimeEntryMapper.toDto(entity, dto, 'R7K2M9W4')
    expect(payload.id).toBe('227383')
    expect(payload.comments).toBe('Comentário corrigido')
    expect(payload.correlationId).toBe('R7K2M9W4')
  })
})
