import { create } from 'zustand'

export interface PendingTimeEntryDraft {
  readonly startDate: string
  readonly endDate: string
  readonly durationSeconds: number
  readonly comments: string
  readonly taskId?: string
}

interface PendingTimeEntryDraftState {
  readonly draft: PendingTimeEntryDraft | null
  readonly setDraft: (draft: PendingTimeEntryDraft) => void
  readonly consumeDraft: () => PendingTimeEntryDraft | null
  readonly clearDraft: () => void
}

export const usePendingTimeEntryDraftStore = create<PendingTimeEntryDraftState>(
  (set, get) => ({
    draft: null,
    setDraft: (draft) => set({ draft }),
    consumeDraft: () => {
      const current = get().draft
      if (!current) return null
      set({ draft: null })
      return current
    },
    clearDraft: () => set({ draft: null }),
  }),
)
