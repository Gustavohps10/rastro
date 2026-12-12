import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type WidgetPosition = 'top' | 'bottom' | 'left' | 'right'

interface TimerSettingsState {
  timerDirection: 'up' | 'down'
  widgetPosition: WidgetPosition
  selectedDisplayId: number | null
  selectedWorkspaceId: string | null // <-- NOVO: Guarda o último workspace utilizado
  hiddenBlocks: string[]
  startMinimized: boolean
  mainWindowWidgetPosition: WidgetPosition
  miniMode: boolean

  setTimerDirection: (direction: 'up' | 'down') => void
  setWidgetPosition: (val: WidgetPosition) => void
  setMainWindowWidgetPosition: (val: WidgetPosition) => void
  setSelectedDisplayId: (val: number | null) => void
  setSelectedWorkspaceId: (val: string | null) => void // <-- NOVO
  setStartMinimized: (val: boolean) => void
  setMiniMode: (val: boolean) => void
  toggleHiddenBlock: (id: string) => void
}

export const useTimerSettings = create<TimerSettingsState>()(
  persist(
    (set) => ({
      timerDirection: 'up',
      widgetPosition: 'bottom',
      selectedDisplayId: null,
      selectedWorkspaceId: null,
      hiddenBlocks: [],
      startMinimized: false,
      mainWindowWidgetPosition: 'bottom',
      miniMode: false,

      setTimerDirection: (direction) => set({ timerDirection: direction }),
      setWidgetPosition: (val) => set({ widgetPosition: val }),
      setMainWindowWidgetPosition: (val) =>
        set({ mainWindowWidgetPosition: val }),
      setSelectedDisplayId: (val) => set({ selectedDisplayId: val }),
      setSelectedWorkspaceId: (val) => set({ selectedWorkspaceId: val }),
      setStartMinimized: (val) => set({ startMinimized: val }),
      setMiniMode: (val) => set({ miniMode: val }),

      toggleHiddenBlock: (id) =>
        set((state) => ({
          hiddenBlocks: state.hiddenBlocks.includes(id)
            ? state.hiddenBlocks.filter((b) => b !== id)
            : [...state.hiddenBlocks, id],
        })),
    }),

    {
      name: 'rastro-timer-preferences',
    },
  ),
)

export const useCurrentWidgetPosition = () => {
  const isWidgetWindow =
    typeof window !== 'undefined' && window.location.hash.includes('/widgets/')
  const widgetPosition = useTimerSettings((s) =>
    isWidgetWindow ? s.widgetPosition : s.mainWindowWidgetPosition,
  )
  const setWidgetPosition = useTimerSettings((s) =>
    isWidgetWindow ? s.setWidgetPosition : s.setMainWindowWidgetPosition,
  )
  return [widgetPosition, setWidgetPosition] as const
}
