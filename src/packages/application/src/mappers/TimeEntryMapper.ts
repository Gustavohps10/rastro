import { TimeEntry } from '@rastrokit/domain'

import { TimeEntryDTO } from '@/dtos'

export type HydratableTimeEntryDTO = TimeEntryDTO & { id: string }

export const TimeEntryMapper = {
  toEntity(dto: HydratableTimeEntryDTO): TimeEntry {
    return TimeEntry.hydrate({
      id: dto.id,
      task: { id: dto.task.id },
      activity: { ...dto.activity },
      user: { ...dto.user },
      timeSpent: dto.timeSpent,
      createdAt: dto.createdAt,
      updatedAt: dto.updatedAt,
      startDate: dto.startDate,
      endDate: dto.endDate,
      comments: dto.comments,
    })
  },

  toDto(
    entity: TimeEntry,
    base: TimeEntryDTO,
    fallbackCorrelationId?: string,
  ): TimeEntryDTO {
    let correlationId = base.correlationId
    if (!correlationId) correlationId = fallbackCorrelationId

    return {
      ...base,
      correlationId,
      task: entity.task,
      activity: entity.activity,
      user: entity.user,
      startDate: entity.startDate,
      endDate: entity.endDate,
      timeSpent: entity.timeSpent,
      comments: entity.comments,
      updatedAt: entity.updatedAt,
    }
  },
}
