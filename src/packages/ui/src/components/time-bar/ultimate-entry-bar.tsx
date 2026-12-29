'use client'

import {
  closestCenter,
  DndContext,
  DraggableAttributes,
  DraggableSyntheticListeners,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  restrictToHorizontalAxis,
  restrictToParentElement,
  restrictToVerticalAxis,
} from '@dnd-kit/modifiers'
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2Icon,
  Coffee,
  FlaskConical,
  GripHorizontal,
  GripVertical,
  ListTodo,
  Pause,
  PenTool,
  Play,
  Square,
  Users,
  X,
} from 'lucide-react'
import * as LucideIcons from 'lucide-react'
import React, {
  Children,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { toast } from 'sonner'

import { TaskLookup } from '@/components/task-lookup'
import { TaskPopover } from '@/components/task-popover'
import { TimerDisplay } from '@/components/time-bar/timer-display'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  type AddonConnectionView,
  useDataSourceConnections,
} from '@/contexts/DataSourceConnectionsContext'
import { useHostBridge } from '@/hooks'
import {
  useCurrentWidgetPosition,
  useTimerSettings,
} from '@/hooks/use-timer-settings'
import { cn } from '@/lib/utils'
import { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import { requestEntryPersistence } from '@/local-runtime/persistence-client'
import { extractPureTaskId } from '@/pages/time-entries/lib/time-entries-utils'
import { useSyncStore } from '@/stores/syncStore'
import { useTimeEntryStore } from '@/stores/timeEntryStore'

import { AgentActionsButton } from './agent-actions-button'
import {
  getTimerBarVisibilityOptions,
  TimerSettings,
} from './details/timer-settings'
import { TimerBarPageShortcut } from './timer-bar-page-shortcut'
import { useActiveTimerState } from './useActiveTimer'

const mockActivities: Array<{
  id: string
  name: string
  icon: React.ElementType
}> = [
  { id: 'dev', name: 'Desenvolvimento', icon: Code2Icon },
  { id: 'teste', name: 'Teste', icon: FlaskConical },
  { id: 'design', name: 'Design', icon: PenTool },
  { id: 'meeting', name: 'Meeting', icon: Users },
  { id: 'break', name: 'Break', icon: Coffee },
]

const STORAGE_KEY = 'rastro:widget:block-order'
const WIDGET_FREE_DRAG_STORAGE_KEY = 'rastro:widget:free-offset'
const WORKSPACE_DOCK_DRAG_STORAGE_KEY = 'rastro:workspace:dock-offset'

type WidgetPosition = 'top' | 'bottom' | 'left' | 'right'
type FreeOffset = { x: number; y: number }
type FreeOffsets = Record<WidgetPosition, FreeOffset>

const DEFAULT_FREE_OFFSETS: FreeOffsets = {
  top: { x: 0, y: 0 },
  bottom: { x: 0, y: 0 },
  left: { x: 0, y: 0 },
  right: { x: 0, y: 0 },
}

function loadFreeOffsets(isWidget: boolean): FreeOffsets {
  if (typeof window === 'undefined') return DEFAULT_FREE_OFFSETS
  const storageKey = isWidget
    ? WIDGET_FREE_DRAG_STORAGE_KEY
    : WORKSPACE_DOCK_DRAG_STORAGE_KEY
  try {
    const raw = window.localStorage.getItem(storageKey)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === 'object') {
      return { ...DEFAULT_FREE_OFFSETS, ...parsed }
    }
  } catch {}
  return DEFAULT_FREE_OFFSETS
}

const getDragBoundaryElement = (element: HTMLElement): HTMLElement | null =>
  element.closest<HTMLElement>('[data-widget-drag-boundary]') ??
  element.parentElement

const clamp = (val: number, min: number, max: number) => {
  const actualMin = Math.min(min, max)
  const actualMax = Math.max(min, max)
  return Math.max(actualMin, Math.min(actualMax, val))
}

// ---------------------------------------------------------------------------
// 1. CONTEXT API
export type ConnectionWithSync = AddonConnectionView

export interface UltimateTimeTrackerContextType {
  isVertical: boolean
  isMini: boolean
  hiddenBlockIds: string[]
  widgetPosition: string
  isExpanded: boolean
  setIsExpanded: React.Dispatch<React.SetStateAction<boolean>>
  widgetHandleRef: React.RefObject<HTMLDivElement | null>

  taskId: string
  setTaskId: (taskId: string) => void | Promise<void>
  selectedTask: SyncTaskRxDBDTO | null
  setSelectedTask: React.Dispatch<React.SetStateAction<SyncTaskRxDBDTO | null>>
  isTaskLookupOpen: boolean
  setIsTaskLookupOpen: React.Dispatch<React.SetStateAction<boolean>>
  activities: Array<{ id: string; name: string; icon: React.ElementType }>
  handleSelectTask: (task: SyncTaskRxDBDTO) => void
  description: string
  setDescription: (description: string) => void | Promise<void>
  selectedActivity: string
  setSelectedActivity: (activityId: string) => void | Promise<void>

  isEditingVertical: boolean
  setIsEditingVertical: React.Dispatch<React.SetStateAction<boolean>>
  isRunning: boolean
  isIdle: boolean
  initialSeconds: number
  setInitialSeconds: (seconds: number) => void
  timerError: string | null
  setTimerError: (error: string | null) => void

  handleStart: () => void
  handlePause: () => void
  handleStop: () => void

  selectedConnectionId: string
  setSelectedConnectionId: (connectionId: string) => void | Promise<void>
  syncConnections: ConnectionWithSync[]

  isRemote?: boolean
}

export const UltimateTimeTrackerContext =
  createContext<UltimateTimeTrackerContextType | null>(null)

export const useOptionalTrackerContext = () => {
  return useContext(UltimateTimeTrackerContext)
}

export const useTrackerContext = () => {
  const context = useContext(UltimateTimeTrackerContext)
  if (!context) {
    throw new Error(
      'UltimateTimeTracker compound components must be used within <UltimateTimeTracker>',
    )
  }
  return context
}

// ---------------------------------------------------------------------------
// 2. ROOT COMPONENT
// ---------------------------------------------------------------------------
export interface WidgetRawKeyInputPayload {
  vkCode: number
  key: string
  ctrlKey?: boolean
  shiftKey?: boolean
  altKey?: boolean
}

const ARROW_KEY_MAP: Record<number, string> = {
  37: 'ArrowLeft',
  38: 'ArrowUp',
  39: 'ArrowRight',
  40: 'ArrowDown',
}

/**
 * Applies a raw low-level key event from the Windows overlay hook onto the
 * currently focused widget input/textarea element.
 */
export function applyWidgetRawKeyInput(
  activeEl: HTMLInputElement | HTMLTextAreaElement,
  data: WidgetRawKeyInputPayload,
): void {
  const start = activeEl.selectionStart ?? activeEl.value.length
  const end = activeEl.selectionEnd ?? activeEl.value.length

  if (
    (data.ctrlKey && data.vkCode === 65) ||
    (data.vkCode === 65 && data.key === '\u0001')
  ) {
    activeEl.select()
    return
  }

  if (
    (data.ctrlKey && data.vkCode === 67) ||
    (data.vkCode === 67 && data.key === '\u0003')
  ) {
    const selected = activeEl.value.slice(start, end)

    if (selected) {
      navigator.clipboard?.writeText(selected).catch(() => undefined)
    }

    return
  }

  if (
    (data.ctrlKey && data.vkCode === 88) ||
    (data.vkCode === 88 && data.key === '\u0018')
  ) {
    const selected = activeEl.value.slice(start, end)

    if (!selected) return

    navigator.clipboard?.writeText(selected).catch(() => undefined)
    activeEl.setRangeText('', start, end, 'end')
    activeEl.dispatchEvent(new Event('input', { bubbles: true }))
    return
  }

  if (
    (data.ctrlKey && data.vkCode === 86) ||
    (data.vkCode === 86 && data.key === '\u0016')
  ) {
    navigator.clipboard
      ?.readText()
      .then((text) => {
        if (!text) return

        const currentActive = document.activeElement
        if (
          !(currentActive instanceof HTMLInputElement) &&
          !(currentActive instanceof HTMLTextAreaElement)
        ) {
          return
        }

        const clipboardData = new DataTransfer()
        clipboardData.setData('text/plain', text)

        const pasteEvent = new ClipboardEvent('paste', {
          clipboardData,
          bubbles: true,
          cancelable: true,
        })
        const notCancelled = currentActive.dispatchEvent(pasteEvent)

        if (!notCancelled) return

        const selStart =
          currentActive.selectionStart ?? currentActive.value.length
        const selEnd = currentActive.selectionEnd ?? currentActive.value.length
        currentActive.setRangeText(text, selStart, selEnd, 'end')
        currentActive.dispatchEvent(new Event('input', { bubbles: true }))
      })
      .catch(() => undefined)
    return
  }

  if (data.vkCode === 8) {
    const keyEvent = new KeyboardEvent('keydown', {
      key: 'Backspace',
      code: 'Backspace',
      bubbles: true,
      cancelable: true,
    })
    const notCancelled = activeEl.dispatchEvent(keyEvent)

    if (!notCancelled) return

    if (start !== end) {
      activeEl.setRangeText('', start, end, 'end')
      activeEl.dispatchEvent(new Event('input', { bubbles: true }))
      return
    }

    if (start > 0) {
      activeEl.setRangeText('', start - 1, start, 'end')
      activeEl.dispatchEvent(new Event('input', { bubbles: true }))
    }

    return
  }

  if (data.vkCode === 46) {
    const keyEvent = new KeyboardEvent('keydown', {
      key: 'Delete',
      code: 'Delete',
      bubbles: true,
      cancelable: true,
    })
    const notCancelled = activeEl.dispatchEvent(keyEvent)

    if (!notCancelled) return

    if (start !== end) {
      activeEl.setRangeText('', start, end, 'end')
      activeEl.dispatchEvent(new Event('input', { bubbles: true }))
      return
    }

    if (end < activeEl.value.length) {
      activeEl.setRangeText('', start, start + 1, 'end')
      activeEl.dispatchEvent(new Event('input', { bubbles: true }))
    }

    return
  }

  if (data.vkCode === 13) {
    activeEl.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    )
    return
  }

  if (data.vkCode === 27) {
    activeEl.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        bubbles: true,
        cancelable: true,
      }),
    )
    activeEl.blur()
    return
  }

  if (data.vkCode === 36) {
    activeEl.setSelectionRange(0, 0)
    return
  }

  if (data.vkCode === 35) {
    const len = activeEl.value.length
    activeEl.setSelectionRange(len, len)
    return
  }

  const arrowKey = ARROW_KEY_MAP[data.vkCode]
  if (arrowKey) {
    const keyEvent = new KeyboardEvent('keydown', {
      key: arrowKey,
      code: arrowKey,
      bubbles: true,
      cancelable: true,
    })
    const notCancelled = activeEl.dispatchEvent(keyEvent)

    if (!notCancelled) return

    if (arrowKey === 'ArrowLeft') {
      const nextPos = start !== end ? start : Math.max(0, start - 1)
      activeEl.setSelectionRange(nextPos, nextPos)
      return
    }

    if (arrowKey === 'ArrowRight') {
      const nextPos =
        start !== end ? end : Math.min(activeEl.value.length, end + 1)
      activeEl.setSelectionRange(nextPos, nextPos)
    }

    return
  }

  if (!data.key || data.key.charCodeAt(0) < 32) return

  activeEl.setRangeText(data.key, start, end, 'end')
  activeEl.dispatchEvent(new Event('input', { bubbles: true }))
}

export const UltimateTimeTracker = ({
  children,
}: {
  children?: React.ReactNode
}) => {
  const [taskId, setTaskId] = useState<string>('')
  const [selectedTask, setSelectedTask] = useState<SyncTaskRxDBDTO | null>(null)
  const [isTaskLookupOpen, setIsTaskLookupOpen] = useState(false)
  const [description, setDescription] = useState<string>('')
  const [selectedActivity, setSelectedActivity] = useState<string>('')
  const [activities, setActivities] = useState<
    Array<{ id: string; name: string; icon: React.ElementType }>
  >([])
  const [selectedConnectionId, setSelectedConnectionId] = useState<string>('')
  const { dataSourceConnections: syncConnections } = useDataSourceConnections()

  const [isEditingVertical, setIsEditingVertical] = useState(false)
  const [isExpanded, setIsExpanded] = useState(false)
  const [initialSeconds, setInitialSeconds] = useState(0)
  const [timerError, setTimerError] = useState<string | null>(null)

  const [freeOffsets, setFreeOffsets] =
    useState<FreeOffsets>(DEFAULT_FREE_OFFSETS)

  const { hiddenBlocks, miniMode, timerDirection } = useTimerSettings()
  const isWidgetWindow =
    typeof window !== 'undefined' && window.location.hash.includes('/widgets/')
  const hiddenBlockIds = getTimerBarVisibilityOptions(isWidgetWindow)
    .map(({ id }) => id)
    .filter((id) => hiddenBlocks.includes(id))
  const hasHiddenBlocks = hiddenBlockIds.length > 0

  useEffect(() => {
    if (!hasHiddenBlocks) setIsExpanded(false)
  }, [hasHiddenBlocks])

  const isMini = isWidgetWindow && Boolean(miniMode)
  const [widgetPosition] = useCurrentWidgetPosition()
  const db = useSyncStore((s) => s.db)
  const bridge = useHostBridge()
  const setActive = useTimeEntryStore((s) => s.setActive)

  useEffect(() => {
    if (!db) return
    let connectionId = selectedConnectionId
    if (selectedTask) connectionId = selectedTask.connectionInstanceId
    const query = db.metadata.find({
      selector: { connectionInstanceId: connectionId },
      limit: 1,
    })
    const subscription = query.$.subscribe((documents) => {
      const loaded: Array<{
        id: string
        name: string
        icon: React.ElementType
      }> = []
      const icons: Record<string, React.ElementType> = LucideIcons.icons

      for (const document of documents) {
        for (const activity of document.activities) {
          let Icon: React.ElementType = Code2Icon
          const configuredIcon = icons[activity.icon]
          if (configuredIcon) Icon = configuredIcon
          loaded.push({ id: activity.id, name: activity.name, icon: Icon })
        }
      }

      setActivities(loaded)
      if (
        selectedActivity &&
        !loaded.some((activity) => activity.id === selectedActivity)
      )
        setSelectedActivity('')
    })
    return () => subscription.unsubscribe()
  }, [db, selectedTask, selectedConnectionId, selectedActivity])

  useEffect(() => {
    const isWidgetWindow = window.location.hash.includes('/widgets/')
    if (!isWidgetWindow) return

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.matches?.('input, textarea')) {
        bridge.system.startKeyboardInterception()
      }
    }

    const handleFocusOut = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.matches?.('input, textarea')) {
        bridge.system.stopKeyboardInterception()
      }
    }

    window.addEventListener('focusin', handleFocusIn)
    window.addEventListener('focusout', handleFocusOut)

    // Ouve os caracteres interceptados pelo C++
    const cleanupKeyListener = bridge.events.on<WidgetRawKeyInputPayload>(
      'widget:raw-key-input',
      (data) => {
        const activeEl = document.activeElement

        if (
          !(activeEl instanceof HTMLInputElement) &&
          !(activeEl instanceof HTMLTextAreaElement)
        ) {
          return
        }

        applyWidgetRawKeyInput(activeEl, data)
      },
    )

    return () => {
      window.removeEventListener('focusin', handleFocusIn)
      window.removeEventListener('focusout', handleFocusOut)
      cleanupKeyListener()
    }
  }, [bridge])

  const activeEntry = useTimeEntryStore((s) => s.active)

  const playCurrentTimeEntry = useTimeEntryStore((s) => s.playCurrentTimeEntry)
  const pauseCurrentTimeEntry = useTimeEntryStore(
    (s) => s.pauseCurrentTimeEntry,
  )
  const stopCurrentTimeEntry = useTimeEntryStore((s) => s.stopCurrentTimeEntry)
  const createNewTimeEntry = useTimeEntryStore((s) => s.createNewTimeEntry)

  useEffect(() => {
    setFreeOffsets(loadFreeOffsets(isWidgetWindow))
  }, [isWidgetWindow])

  const prevActiveRef = useRef(activeEntry)

  useEffect(() => {
    if (activeEntry) {
      if (activeEntry.task?.id !== undefined)
        setTaskId(activeEntry.task?.id || '')
      if (activeEntry.taskData !== undefined)
        setSelectedTask(activeEntry.taskData || null)
      if (activeEntry.comments !== undefined)
        setDescription(activeEntry.comments || '')
      if (activeEntry.activity?.id) setSelectedActivity(activeEntry.activity.id)
      if (activeEntry.connectionInstanceId)
        setSelectedConnectionId(activeEntry.connectionInstanceId)
    } else if (prevActiveRef.current) {
      setTaskId('')
      setSelectedTask(null)
      setDescription('')
      setInitialSeconds(0)
      setTimerError(null)
    }
    prevActiveRef.current = activeEntry
  }, [activeEntry])

  const isRunning = activeEntry?.timeStatus === 'running'
  const isIdle = !activeEntry
  const isVertical = widgetPosition === 'left' || widgetPosition === 'right'

  const cardRef = useRef<HTMLDivElement | null>(null)
  const widgetHandleRef = useRef<HTMLDivElement | null>(null)

  const currentOffsetRef = useRef<FreeOffset>({ x: 0, y: 0 })
  const freeOffsetsRef = useRef<FreeOffsets>(DEFAULT_FREE_OFFSETS)
  const isDraggingWidgetRef = useRef(false)

  // -- INÍCIO DA LÓGICA DE BLINDAGEM DE HOVER / IPC OTIMIZADA --
  useEffect(() => {
    const isWidgetWindow = window.location.hash.includes('/widgets/')
    if (!isWidgetWindow) return

    let isCurrentlyIgnored: boolean | null = null
    let lastInteractiveTarget: Element | null = null

    const setIgnoreState = (shouldIgnore: boolean) => {
      if (shouldIgnore === isCurrentlyIgnored) return
      isCurrentlyIgnored = shouldIgnore

      bridge.system.setIgnoreMouseEvents({
        body: { ignore: shouldIgnore, forward: true },
      })
    }

    const isInteractiveElement = (target: EventTarget | null): boolean => {
      if (!target || !(target instanceof Element)) return false
      return Boolean(
        target.closest(
          '[data-widget-card], [data-widget-interactive], [data-radix-popper-content-wrapper], [role="dialog"], [role="menu"], [role="tooltip"], [data-radix-portal]',
        ),
      )
    }

    const hasOpenOverlays = (): boolean =>
      Boolean(
        document.querySelector(
          '[data-radix-popper-content-wrapper], [role="dialog"], [role="menu"]',
        ),
      )

    const isPointStillInteractive = (
      clientX: number,
      clientY: number,
    ): boolean => {
      if (typeof document.elementFromPoint !== 'function') return false
      if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return false
      if (clientX === 0 && clientY === 0) return false

      const underPointer = document.elementFromPoint(clientX, clientY)
      return isInteractiveElement(underPointer)
    }

    const onGlobalPointerMove = (e: PointerEvent) => {
      if (isDraggingWidgetRef.current) return

      const isInteractive = isInteractiveElement(e.target)
      lastInteractiveTarget = null
      if (isInteractive && e.target instanceof Element) {
        lastInteractiveTarget = e.target
      }

      setIgnoreState(!isInteractive)
    }

    const onCardPointerLeave = (e: PointerEvent) => {
      if (isDraggingWidgetRef.current) return
      if (e.relatedTarget && isInteractiveElement(e.relatedTarget)) return
      if (isPointStillInteractive(e.clientX, e.clientY)) return
      if (hasOpenOverlays()) return

      lastInteractiveTarget = null
      setIgnoreState(true)
    }

    const onWindowPointerLeave = (e: Event) => {
      if (isDraggingWidgetRef.current) return
      if (
        e instanceof MouseEvent &&
        isPointStillInteractive(e.clientX, e.clientY)
      ) {
        return
      }

      lastInteractiveTarget = null
      setIgnoreState(true)
    }

    const onWindowBlur = () => {
      if (isDraggingWidgetRef.current) return
      lastInteractiveTarget = null
      setIgnoreState(true)
    }

    const cardEl = cardRef.current
    cardEl?.addEventListener('pointerleave', onCardPointerLeave)
    window.addEventListener('pointermove', onGlobalPointerMove, {
      passive: true,
    })
    window.addEventListener('pointerleave', onWindowPointerLeave)
    window.addEventListener('blur', onWindowBlur)

    // Monitora portals do Radix UI (Popovers/Tooltips/Dialogs) abertos ou fechados no body
    const observer = new MutationObserver(() => {
      if (isDraggingWidgetRef.current) return
      if (hasOpenOverlays()) return
      if (cardRef.current?.matches(':hover')) return
      if (lastInteractiveTarget && lastInteractiveTarget.isConnected) return

      lastInteractiveTarget = null
      setIgnoreState(true)
    })

    observer.observe(document.body, { childList: true, subtree: true })

    // Estado inicial: janela ignora cliques até o mouse entrar em elemento interativo
    setIgnoreState(true)

    return () => {
      cardEl?.removeEventListener('pointerleave', onCardPointerLeave)
      window.removeEventListener('pointermove', onGlobalPointerMove)
      window.removeEventListener('pointerleave', onWindowPointerLeave)
      window.removeEventListener('blur', onWindowBlur)
      observer.disconnect()
      setIgnoreState(true)
    }
  }, [])
  // -- FIM DA LÓGICA DE BLINDAGEM DE HOVER / IPC OTIMIZADA --

  const dragStateRef = useRef<{
    initialRect: DOMRect
    parentRect: DOMRect
    initialClientX: number
    initialClientY: number
    animationFrameId: number | null
    latestOffset: FreeOffset
  } | null>(null)

  useEffect(() => {
    freeOffsetsRef.current = freeOffsets
    currentOffsetRef.current = freeOffsets[
      widgetPosition as WidgetPosition
    ] ?? { x: 0, y: 0 }
  }, [freeOffsets, widgetPosition])

  useLayoutEffect(() => {
    const element = cardRef.current
    if (!element || isDraggingWidgetRef.current) return

    const offset = freeOffsets[widgetPosition as WidgetPosition] ?? {
      x: 0,
      y: 0,
    }
    const newX = isWidgetWindow ? offset.x : isVertical ? 0 : offset.x
    const newY = isWidgetWindow ? offset.y : isVertical ? offset.y : 0

    element.style.transform = `translate3d(${newX}px, ${newY}px, 0)`
  }, [freeOffsets, widgetPosition, isVertical, isWidgetWindow])

  useEffect(() => {
    const element = cardRef.current
    const dragHandle = widgetHandleRef.current
    if (!element || !dragHandle) return

    const getClampedDelta = (
      initialRect: DOMRect,
      parentRect: DOMRect,
      rawDx: number,
      rawDy: number,
    ) => {
      const padding = 8
      const minDx = parentRect.left - initialRect.left + padding
      const maxDx = parentRect.right - initialRect.right - padding
      const minDy = parentRect.top - initialRect.top + padding
      const maxDy = parentRect.bottom - initialRect.bottom - padding

      return {
        dx: clamp(rawDx, minDx, maxDx),
        dy: clamp(rawDy, minDy, maxDy),
      }
    }

    const scheduleTransform = (offset: FreeOffset) => {
      const dragState = dragStateRef.current
      if (!dragState) return

      if (dragState.animationFrameId !== null) {
        cancelAnimationFrame(dragState.animationFrameId)
      }

      dragState.animationFrameId = requestAnimationFrame(() => {
        element.style.transform = `translate3d(${offset.x}px, ${offset.y}px, 0)`

        if (dragStateRef.current) {
          dragStateRef.current.animationFrameId = null
        }
      })
    }

    let activePointerId: number | null = null

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerId !== activePointerId) return
      const dragState = dragStateRef.current
      if (!dragState) return

      const rawDx = event.clientX - dragState.initialClientX
      const rawDy = event.clientY - dragState.initialClientY

      const { dx, dy } = getClampedDelta(
        dragState.initialRect,
        dragState.parentRect,
        rawDx,
        rawDy,
      )

      const currentOffset = currentOffsetRef.current
      const nextOffset: FreeOffset = isWidgetWindow
        ? {
            x: currentOffset.x + dx,
            y: currentOffset.y + dy,
          }
        : isVertical
          ? {
              x: 0,
              y: currentOffset.y + dy,
            }
          : {
              x: currentOffset.x + dx,
              y: 0,
            }

      dragState.latestOffset = nextOffset
      scheduleTransform(nextOffset)
    }

    const endDrag = (event?: PointerEvent) => {
      const dragState = dragStateRef.current
      if (!dragState) return
      const pointerId = activePointerId
      activePointerId = null
      dragStateRef.current = null
      isDraggingWidgetRef.current = false

      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', finishDrag)
      window.removeEventListener('pointercancel', cancelDrag)
      window.removeEventListener('blur', onBlur)
      dragHandle.removeEventListener('lostpointercapture', cancelDrag)

      if (dragState.animationFrameId !== null)
        cancelAnimationFrame(dragState.animationFrameId)
      if (pointerId !== null && dragHandle.hasPointerCapture(pointerId))
        dragHandle.releasePointerCapture(pointerId)

      const nextOffset = dragState.latestOffset
      const nextOffsets: FreeOffsets = {
        ...freeOffsetsRef.current,
        [widgetPosition]: nextOffset,
      }
      currentOffsetRef.current = nextOffset
      freeOffsetsRef.current = nextOffsets
      element.style.transform = `translate3d(${nextOffset.x}px, ${nextOffset.y}px, 0)`
      element.style.transition = ''
      element.classList.remove('z-30', 'shadow-xl')

      if (isWidgetWindow) {
        let finalTarget: Element | null = null
        if (event && typeof document.elementFromPoint === 'function')
          finalTarget = document.elementFromPoint(event.clientX, event.clientY)
        const isStillInteractive = Boolean(
          finalTarget?.closest(
            '[data-widget-card], [data-widget-interactive], [data-radix-popper-content-wrapper], [role="dialog"], [role="menu"]',
          ),
        )
        if (!isStillInteractive)
          bridge.system.setIgnoreMouseEvents({
            body: { ignore: true, forward: true },
          })
      }
      setFreeOffsets(nextOffsets)
      const storageKey = isWidgetWindow
        ? WIDGET_FREE_DRAG_STORAGE_KEY
        : WORKSPACE_DOCK_DRAG_STORAGE_KEY
      window.localStorage.setItem(storageKey, JSON.stringify(nextOffsets))
    }

    const finishDrag = (event: PointerEvent) => {
      if (event.pointerId !== activePointerId) return
      onPointerMove(event)
      endDrag(event)
    }
    const cancelDrag = (event: PointerEvent) => {
      if (event.pointerId !== activePointerId) return
      endDrag()
    }
    const onBlur = () => endDrag()
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === 'mouse') return

      if (activePointerId !== null) return
      const target = event.target
      if (!(target instanceof Element)) return
      if (
        target.closest(
          'button, input, select, [role="button"], [data-no-drag], a, textarea',
        )
      ) {
        return
      }

      activePointerId = event.pointerId
      dragHandle.setPointerCapture(activePointerId)

      const initialRect = element.getBoundingClientRect()
      const boundary = getDragBoundaryElement(element)
      const parentRect = boundary
        ? boundary.getBoundingClientRect()
        : new DOMRect(0, 0, window.innerWidth, window.innerHeight)

      dragStateRef.current = {
        initialRect,
        parentRect,
        initialClientX: event.clientX,
        initialClientY: event.clientY,
        latestOffset: currentOffsetRef.current,
        animationFrameId: null,
      }

      isDraggingWidgetRef.current = true
      element.style.transition = 'none'
      element.classList.add('z-30', 'shadow-xl')

      window.addEventListener('pointermove', onPointerMove)
      window.addEventListener('pointerup', finishDrag)
      window.addEventListener('pointercancel', cancelDrag)
      window.addEventListener('blur', onBlur)
      dragHandle.addEventListener('lostpointercapture', cancelDrag)

      event.preventDefault()
    }

    dragHandle.addEventListener('pointerdown', onPointerDown)

    return () => {
      dragHandle.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', finishDrag)
      window.removeEventListener('pointercancel', cancelDrag)
      window.removeEventListener('blur', onBlur)
      dragHandle.removeEventListener('lostpointercapture', cancelDrag)

      if (dragStateRef.current?.animationFrameId !== null) {
        cancelAnimationFrame(dragStateRef.current?.animationFrameId ?? -1)
      }
      dragStateRef.current = null
      isDraggingWidgetRef.current = false
    }
  }, [isVertical, widgetPosition, isWidgetWindow])

  useEffect(() => {
    const element = cardRef.current
    if (!element) return

    let animationFrameId: number | null = null

    const clampCurrentOffsetToViewport = () => {
      animationFrameId = null

      if (isDraggingWidgetRef.current) return

      const rect = element.getBoundingClientRect()
      const boundary = getDragBoundaryElement(element)
      if (!boundary) return

      const pRect = boundary.getBoundingClientRect()
      const current = currentOffsetRef.current

      const baseLeft = rect.left - current.x
      const baseTop = rect.top - current.y

      const minX = pRect.left - baseLeft
      const maxX = pRect.right - (baseLeft + rect.width)
      const minY = pRect.top - baseTop
      const maxY = pRect.bottom - (baseTop + rect.height)

      const nextOffset: FreeOffset = isWidgetWindow
        ? {
            x: clamp(current.x, minX, maxX),
            y: clamp(current.y, minY, maxY),
          }
        : {
            x: isVertical ? 0 : clamp(current.x, minX, maxX),
            y: isVertical ? clamp(current.y, minY, maxY) : 0,
          }

      if (nextOffset.x === current.x && nextOffset.y === current.y) {
        return
      }

      const nextOffsets: FreeOffsets = {
        ...freeOffsetsRef.current,
        [widgetPosition as WidgetPosition]: nextOffset,
      }

      currentOffsetRef.current = nextOffset
      freeOffsetsRef.current = nextOffsets

      setFreeOffsets(nextOffsets)

      const storageKey = isWidgetWindow
        ? WIDGET_FREE_DRAG_STORAGE_KEY
        : WORKSPACE_DOCK_DRAG_STORAGE_KEY

      window.localStorage.setItem(storageKey, JSON.stringify(nextOffsets))
    }

    let timeoutId: ReturnType<typeof setTimeout>
    const scheduleClamp = () => {
      clearTimeout(timeoutId)
      timeoutId = setTimeout(() => {
        if (animationFrameId !== null) return
        animationFrameId = requestAnimationFrame(clampCurrentOffsetToViewport)
      }, 150)
    }

    window.addEventListener('resize', scheduleClamp)
    const observer = new ResizeObserver(scheduleClamp)
    observer.observe(element)

    scheduleClamp()

    return () => {
      clearTimeout(timeoutId)
      window.removeEventListener('resize', scheduleClamp)
      observer.disconnect()

      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId)
      }
    }
  }, [isVertical, widgetPosition, isWidgetWindow])

  const handleSelectTask = useCallback(
    async (task: SyncTaskRxDBDTO) => {
      const pureId = extractPureTaskId(task.sourceId || task.id)
      const connId = task.connectionInstanceId || selectedConnectionId
      const previousConnectionId =
        selectedTask?.connectionInstanceId || selectedConnectionId
      const sourceChanged = Boolean(
        previousConnectionId && connId && previousConnectionId !== connId,
      )

      if (sourceChanged) {
        setSelectedActivity('')
      }

      setSelectedTask(task)
      setTaskId(pureId)
      if (connId) {
        setSelectedConnectionId(connId)
      }

      if (!activeEntry || !db) {
        bridge.events.emit('tracker:draft-sync', {
          taskId: pureId,
          selectedTask: task,
          selectedConnectionId: connId,
        })
        return
      }

      const doc = await db.timeEntries.findOne(activeEntry.id).exec()
      if (doc) {
        const edit = await requestEntryPersistence(bridge, db, {
          action: 'editRecord',
          entryId: doc.id,
          changes: {
            task: { id: pureId },
            taskData: task,
            connectionInstanceId: connId,
            dataSourceId: task.dataSourceId || activeEntry.dataSourceId,
            updatedAt: new Date().toISOString(),
          },
        })
        if (edit.isFailure()) {
          toast.error(edit.failure.messageKey)
          return
        }
        const updatedJson = edit.success
        if (!updatedJson) return
        setActive(updatedJson)
        bridge.events.emit('time-entry:sync', updatedJson)
      }
    },
    [activeEntry, db, selectedConnectionId, bridge, setActive],
  )

  const isRemote = Boolean(
    (activeEntry?.remoteId &&
      activeEntry.remoteId.trim() !== '' &&
      !activeEntry.remoteId.startsWith('local-')) ||
    activeEntry?.syncStatus === 'synced',
  )

  const handleTaskIdChange = useCallback(
    async (newTaskId: string) => {
      const cleanId = extractPureTaskId(newTaskId)
      if (!cleanId && isRemote) {
        toast.error(
          'Registros sincronizados com o servidor não podem ficar sem tarefa',
        )
        return
      }
      setTaskId(newTaskId)
      setSelectedTask(null)
      if (!activeEntry || !db) {
        bridge.events.emit('tracker:draft-sync', { taskId: newTaskId })
        return
      }

      const doc = await db.timeEntries.findOne(activeEntry.id).exec()
      if (doc) {
        const edit = await requestEntryPersistence(bridge, db, {
          action: 'editRecord',
          entryId: doc.id,
          changes: {
            task: { id: newTaskId },
            updatedAt: new Date().toISOString(),
          },
        })
        if (edit.isFailure()) {
          toast.error(edit.failure.messageKey)
          return
        }
        const updatedJson = edit.success
        if (!updatedJson) return
        setActive(updatedJson)
        bridge.events.emit('time-entry:sync', updatedJson)
      }
    },
    [activeEntry, db, isRemote, bridge, setActive],
  )

  const handleDescriptionChange = useCallback(
    async (desc: string) => {
      setDescription(desc)
      if (!activeEntry || !db) {
        bridge.events.emit('tracker:draft-sync', { description: desc })
        return
      }

      const doc = await db.timeEntries.findOne(activeEntry.id).exec()
      if (doc) {
        const edit = await requestEntryPersistence(bridge, db, {
          action: 'editRecord',
          entryId: doc.id,
          changes: {
            comments: desc,
            updatedAt: new Date().toISOString(),
          },
        })
        if (edit.isFailure()) {
          toast.error(edit.failure.messageKey)
          return
        }
        const updatedJson = edit.success
        if (!updatedJson) return
        setActive(updatedJson)
        bridge.events.emit('time-entry:sync', updatedJson)
      }
    },
    [activeEntry, db, bridge, setActive],
  )

  const handleActivityChange = useCallback(
    async (actId: string) => {
      if (!actId && isRemote) {
        toast.error(
          'Registros sincronizados com o servidor não podem ficar sem atividade',
        )
        return
      }
      setSelectedActivity(actId)
      if (activeEntry && db) {
        const doc = await db.timeEntries.findOne(activeEntry.id).exec()
        if (doc) {
          const edit = await requestEntryPersistence(bridge, db, {
            action: 'editRecord',
            entryId: doc.id,
            changes: {
              activity: { id: actId },
              updatedAt: new Date().toISOString(),
            },
          })
          if (edit.isFailure()) {
            toast.error(edit.failure.messageKey)
            return
          }
          const updatedJson = edit.success
          if (!updatedJson) return
          setActive(updatedJson)
          bridge.events.emit('time-entry:sync', updatedJson)
        }
        return
      }
      bridge.events.emit('tracker:draft-sync', {
        selectedActivity: actId,
      })
    },
    [activeEntry, db, isRemote, bridge, setActive],
  )

  const handleConnectionChange = useCallback(
    async (connId: string) => {
      setSelectedConnectionId(connId)
      if (activeEntry && db) {
        const doc = await db.timeEntries.findOne(activeEntry.id).exec()
        if (doc) {
          const edit = await requestEntryPersistence(bridge, db, {
            action: 'editRecord',
            entryId: doc.id,
            changes: {
              connectionInstanceId: connId,
              updatedAt: new Date().toISOString(),
            },
          })
          if (edit.isFailure()) {
            toast.error(edit.failure.messageKey)
            return
          }
          const updatedJson = edit.success
          if (!updatedJson) return
          setActive(updatedJson)
          bridge.events.emit('time-entry:sync', updatedJson)
        }
        return
      }
      bridge.events.emit('tracker:draft-sync', {
        selectedConnectionId: connId,
      })
    },
    [activeEntry, db, bridge, setActive],
  )

  useEffect(() => {
    interface TrackerDraftSyncEvent {
      taskId?: string
      selectedTask?: SyncTaskRxDBDTO
      selectedConnectionId?: string
      description?: string
      selectedActivity?: string
    }

    const unsub = bridge.events.on<TrackerDraftSyncEvent>(
      'tracker:draft-sync',
      (data) => {
        if (!data) return
        if (data.taskId !== undefined) setTaskId(data.taskId)
        if (data.selectedTask !== undefined) setSelectedTask(data.selectedTask)
        if (data.description !== undefined) setDescription(data.description)
        if (data.selectedActivity !== undefined)
          setSelectedActivity(data.selectedActivity)
        if (data.selectedConnectionId !== undefined)
          setSelectedConnectionId(data.selectedConnectionId)
      },
    )

    return () => {
      unsub()
    }
  }, [bridge])

  const handleStart = useCallback(async () => {
    if (!db) return
    if (activeEntry && activeEntry.timeStatus === 'paused') {
      await playCurrentTimeEntry(db)
      return
    }

    if (timerError !== null) return

    let connectionInstanceId = selectedConnectionId
    if (selectedTask?.connectionInstanceId) {
      connectionInstanceId = selectedTask.connectionInstanceId
    }
    let dataSourceId = ''
    if (selectedTask?.dataSourceId) {
      dataSourceId = selectedTask.dataSourceId
    }
    if (!dataSourceId && connectionInstanceId) {
      const matched = syncConnections.find(
        (c) => c.connectionId === connectionInstanceId,
      )
      if (matched) {
        dataSourceId = matched.dataSourceId
      }
    }
    const currentActivity = activities.find((a) => a.id === selectedActivity)
    const currentConnection = syncConnections.find(
      (c) => c.connectionId === connectionInstanceId,
    )
    let authUserId: string | undefined = undefined
    let authUserName: string | undefined = undefined
    if (currentConnection) {
      if (currentConnection.identity) {
        authUserId = currentConnection.identity.providerSubjectId
        authUserName = currentConnection.identity.displayName
      }
      if (!authUserId && currentConnection.member) {
        authUserId = String(currentConnection.member.id)
        authUserName = String(currentConnection.member.name)
      }
    }

    await createNewTimeEntry(db, {
      taskId,
      activityId: selectedActivity,
      activityName: currentActivity?.name,
      dataSourceId,
      connectionInstanceId,
      userId: authUserId,
      userName: authUserName,
      type: timerDirection === 'up' ? 'increasing' : 'decreasing',
      comments: description,
      mode: timerDirection === 'up' ? 'countup' : 'countdown',
      manualInitialSeconds: initialSeconds,
    })
  }, [
    db,
    activities,
    activeEntry,
    taskId,
    selectedTask,
    selectedActivity,
    description,
    playCurrentTimeEntry,
    createNewTimeEntry,
    selectedConnectionId,
    syncConnections,
    timerDirection,
    initialSeconds,
    timerError,
  ])

  const handlePause = useCallback(async () => {
    if (!db) return
    await pauseCurrentTimeEntry(db)
  }, [db, pauseCurrentTimeEntry])

  const handleStop = useCallback(async () => {
    if (!db) return
    await stopCurrentTimeEntry(db)
    setTaskId('')
    setSelectedTask(null)
    setDescription('')
    setIsEditingVertical(false)
  }, [db, stopCurrentTimeEntry])

  const defaultContent = (
    <>
      <UltimateTimeTracker.Handle />
      <UltimateTimeTracker.Blocks>
        <UltimateTimeTracker.Block id="agent-actions">
          <UltimateTimeTracker.AgentActionsBlock />
        </UltimateTimeTracker.Block>

        <UltimateTimeTracker.Block id="timer">
          <UltimateTimeTracker.TimerBlock />
        </UltimateTimeTracker.Block>

        <UltimateTimeTracker.Block id="task">
          <UltimateTimeTracker.TaskBlock />
        </UltimateTimeTracker.Block>

        <UltimateTimeTracker.Block id="observers">
          <UltimateTimeTracker.ObserversBlock />
        </UltimateTimeTracker.Block>

        <UltimateTimeTracker.Block id="tools">
          <UltimateTimeTracker.ToolsBlock />
        </UltimateTimeTracker.Block>
      </UltimateTimeTracker.Blocks>
      <UltimateTimeTracker.InlineInput />
    </>
  )

  const content = children
    ? Children.toArray(children).filter((child) => {
        if (!isValidElement(child)) return true
        return child.type !== UltimateTimeTracker.Expander
      })
    : defaultContent

  const contextValue: UltimateTimeTrackerContextType = {
    isVertical,
    isMini,
    hiddenBlockIds,
    widgetPosition,
    isExpanded,
    setIsExpanded,
    widgetHandleRef,
    taskId,
    setTaskId: handleTaskIdChange,
    selectedTask,
    setSelectedTask,
    isTaskLookupOpen,
    setIsTaskLookupOpen,
    activities,
    handleSelectTask,
    description,
    setDescription: handleDescriptionChange,
    selectedActivity,
    setSelectedActivity: handleActivityChange,
    isEditingVertical,
    setIsEditingVertical,
    isRunning,
    isIdle,
    initialSeconds,
    setInitialSeconds,
    timerError,
    setTimerError,
    handleStart,
    handlePause,
    handleStop,
    selectedConnectionId,
    setSelectedConnectionId: handleConnectionChange,
    syncConnections,
    isRemote,
  }

  return (
    <UltimateTimeTrackerContext.Provider value={contextValue}>
      <Card
        ref={cardRef}
        data-widget-card="true"
        data-orientation={isVertical ? 'vertical' : 'horizontal'}
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        className={cn(
          'group border-border/60 bg-card pointer-events-auto relative inline-flex w-fit items-stretch gap-0 overflow-hidden rounded-lg border p-0 shadow-md transition-transform duration-150 ease-out select-none',
          isVertical
            ? isMini
              ? 'h-fit w-12 flex-col'
              : 'h-fit w-14 flex-col'
            : isMini
              ? 'h-fit flex-row'
              : 'h-fit flex-row',
        )}
      >
        <CardContent
          className={cn(
            'flex transition-all',
            isVertical
              ? isMini
                ? 'min-h-0 w-full [scrollbar-width:none] flex-col items-center justify-start gap-1 overflow-x-hidden overflow-y-auto px-0.5 pt-1 pb-1 [&::-webkit-scrollbar]:hidden'
                : 'min-h-0 w-full [scrollbar-width:none] flex-col items-center justify-start gap-1 overflow-x-hidden overflow-y-auto px-1 pt-2 pb-2 [&::-webkit-scrollbar]:hidden'
              : isMini
                ? 'flex-row items-center gap-1 py-2.5 pr-1.5 pl-0.5'
                : 'flex-row items-center gap-1 py-2 pr-2 pl-1',
          )}
        >
          {content}
        </CardContent>

        <UltimateTimeTracker.Expander />
      </Card>
      <TaskLookup
        open={isTaskLookupOpen}
        onOpenChange={setIsTaskLookupOpen}
        onSelect={handleSelectTask}
      />
    </UltimateTimeTrackerContext.Provider>
  )
}

// ---------------------------------------------------------------------------
// 3. COMPOUND COMPONENTS (Módulos que compõem o Tracker)
// ---------------------------------------------------------------------------

UltimateTimeTracker.Handle = function TrackerHandle() {
  const { isVertical, isMini, widgetHandleRef } = useTrackerContext()

  return (
    <div
      ref={widgetHandleRef}
      data-widget-handle="true"
      className={cn(
        'text-muted-foreground/30 hover:text-muted-foreground global-drag-handle flex shrink-0 cursor-grab touch-none items-center justify-center transition-colors select-none active:cursor-grabbing',
        isMini
          ? isVertical
            ? 'w-full py-0.5'
            : 'h-full px-1'
          : isVertical
            ? 'w-full py-1.5'
            : 'h-full px-2',
      )}
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      title="Arraste para mover"
    >
      {isVertical ? (
        <GripHorizontal className={cn(isMini ? 'h-2.5 w-2.5' : 'h-4 w-4')} />
      ) : (
        <GripVertical className={cn(isMini ? 'h-2.5 w-2.5' : 'h-4 w-4')} />
      )}
    </div>
  )
}

function DragHandle({
  isVertical,
  listeners,
  attributes,
}: {
  isVertical: boolean
  listeners?: DraggableSyntheticListeners
  attributes?: DraggableAttributes
}) {
  return (
    <div
      {...listeners}
      {...attributes}
      data-no-drag
      className={cn(
        'group/handle hover:text-primary flex cursor-grab items-center justify-center transition-colors active:cursor-grabbing',
        isVertical ? 'w-full py-0.5' : 'h-full px-0.5',
      )}
    >
      <div
        className={cn(
          'bg-border/70 group-hover/handle:bg-primary rounded-full transition-colors',
          isVertical ? 'h-[2px] w-4' : 'h-4 w-[2px]',
        )}
      />
    </div>
  )
}

function SortableItem({
  id,
  isVertical,
  children,
}: {
  id: string
  isVertical: boolean
  children: React.ReactNode
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id })

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    zIndex: isDragging ? 50 : 1,
  } as React.CSSProperties

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-timerbar-block={id}
      className={cn(
        'group/block relative flex shrink-0 items-center justify-center gap-1 select-none',
        isVertical ? 'w-full flex-col' : 'h-full flex-row',
      )}
    >
      <DragHandle
        listeners={listeners}
        attributes={attributes}
        isVertical={isVertical}
      />
      {children}
    </div>
  )
}

interface TrackerBlockProps {
  id: string
  isHidden?: boolean
  children?: React.ReactNode
}

function mergeBlockOrders(
  declaredIds: string[],
  savedOrder: string[],
): string[] {
  const result: string[] = []
  const savedValid = savedOrder.filter((id) => declaredIds.includes(id))

  for (const declaredId of declaredIds) {
    if (savedValid.includes(declaredId)) {
      if (!result.includes(declaredId)) {
        const indexInSaved = savedValid.indexOf(declaredId)
        for (let i = 0; i <= indexInSaved; i++) {
          const item = savedValid[i]
          if (!result.includes(item)) result.push(item)
        }
      }
    }
    if (!result.includes(declaredId)) result.push(declaredId)
  }

  for (const item of savedValid) {
    if (!result.includes(item)) result.push(item)
  }

  return result
}

UltimateTimeTracker.Blocks = function TrackerBlocks({
  children,
}: {
  children: React.ReactNode
}) {
  const { isVertical, isExpanded, hiddenBlockIds } = useTrackerContext()

  const childrenArray = React.Children.toArray(children)

  const isTrackerBlock = (
    child: React.ReactNode,
  ): child is React.ReactElement<TrackerBlockProps> => {
    return (
      React.isValidElement<TrackerBlockProps>(child) &&
      child.props !== null &&
      typeof child.props === 'object' &&
      'id' in child.props
    )
  }

  const blockChildren = childrenArray.filter(isTrackerBlock)
  const childIds = blockChildren.map((c) => c.props.id)

  const [blocksOrder, setBlocksOrder] = useState<string[]>(() => {
    let saved: string[] = []
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (raw) saved = JSON.parse(raw)
    } catch {}

    return mergeBlockOrders(childIds, saved)
  })

  useEffect(() => {
    setBlocksOrder((prev) => {
      const merged = mergeBlockOrders(childIds, prev)
      if (
        merged.length === prev.length &&
        merged.every((id, idx) => id === prev[idx])
      ) {
        return prev
      }
      return merged
    })
  }, [childIds.join(',')])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 3 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const handleDragEnd = (event: any) => {
    const { active, over } = event
    if (over && active.id !== over.id) {
      setBlocksOrder((items) => {
        const oldIndex = items.indexOf(active.id)
        const newIndex = items.indexOf(over.id)
        const newOrder = arrayMove(items, oldIndex, newIndex)
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(newOrder))
        }
        return newOrder
      })
    }
  }

  const visibleChildIds = blockChildren
    .filter((c) => !c.props.isHidden)
    .map((c) => c.props.id)

  let visibleBlocks = blocksOrder.filter((id) => visibleChildIds.includes(id))
  if (!isExpanded) {
    visibleBlocks = visibleBlocks.filter((id) => !hiddenBlockIds.includes(id))
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      modifiers={[
        restrictToParentElement,
        isVertical ? restrictToVerticalAxis : restrictToHorizontalAxis,
      ]}
    >
      <SortableContext
        items={visibleBlocks}
        strategy={
          isVertical
            ? verticalListSortingStrategy
            : horizontalListSortingStrategy
        }
      >
        {visibleBlocks.map((id) => {
          const child = blockChildren.find((c) => c.props.id === id)
          return child || null
        })}
      </SortableContext>
    </DndContext>
  )
}

UltimateTimeTracker.Block = function TrackerBlock({
  id,
  isHidden,
  children,
}: TrackerBlockProps) {
  const { isVertical } = useTrackerContext()
  if (isHidden) return null

  return (
    <SortableItem id={id} isVertical={isVertical}>
      {children}
    </SortableItem>
  )
}

UltimateTimeTracker.Expander = function Expander() {
  const { isVertical, isMini, hiddenBlockIds, isExpanded, setIsExpanded } =
    useTrackerContext()
  if (hiddenBlockIds.length === 0) return null

  return (
    <div
      data-no-drag
      data-testid="timerbar-expander"
      onClick={() => setIsExpanded(!isExpanded)}
      className={cn(
        'bg-muted/20 hover:bg-muted/70 text-muted-foreground hover:text-foreground z-10 m-0 flex shrink-0 cursor-pointer items-center justify-center p-0 transition-colors',
        isVertical
          ? cn('w-full', isMini ? 'h-3' : 'h-4')
          : cn('self-stretch', isMini ? 'w-3' : 'w-4'),
      )}
      title={isExpanded ? 'Recolher itens' : 'Expandir itens'}
    >
      {isVertical ? (
        isExpanded ? (
          <ChevronUp className={cn(isMini ? 'h-2 w-2' : 'h-3 w-3')} />
        ) : (
          <ChevronDown className={cn(isMini ? 'h-2 w-2' : 'h-3 w-3')} />
        )
      ) : isExpanded ? (
        <ChevronLeft className={cn(isMini ? 'h-2 w-2' : 'h-3 w-3')} />
      ) : (
        <ChevronRight className={cn(isMini ? 'h-2 w-2' : 'h-3 w-3')} />
      )}
    </div>
  )
}
UltimateTimeTracker.InlineInput = function TrackerInlineInput() {
  return null
}

// ---------------------------------------------------------------------------
// 4. BLOCOS DE UI INTERNOS (Consumindo Context)
// ---------------------------------------------------------------------------

UltimateTimeTracker.TaskBlock = function TaskBlock() {
  const {
    isVertical,
    isMini,
    taskId,
    setTaskId,
    selectedTask,
    selectedActivity,
    setSelectedActivity,
    isEditingVertical,
    setIsEditingVertical,
    description,
    setDescription,
    widgetPosition,
    setIsTaskLookupOpen,
    activities,
    selectedConnectionId,
    setSelectedConnectionId,
    syncConnections,
    isRemote,
  } = useTrackerContext()

  const selectedAct = activities.find((a) => a.id === selectedActivity)
  const ActivityIcon = selectedAct?.icon || Code2Icon

  const [committedTaskId, setCommittedTaskId] = React.useState(taskId)
  const [committedTask, setCommittedTask] = React.useState(selectedTask)

  React.useEffect(() => {
    setCommittedTaskId(taskId)
    setCommittedTask(selectedTask)
  }, [selectedTask])

  React.useEffect(() => {
    if (!isEditingVertical) {
      setCommittedTaskId(taskId)
      setCommittedTask(selectedTask)
    }
  }, [isEditingVertical, taskId, selectedTask])

  const handleBlurInput = useCallback(() => {
    setCommittedTaskId(taskId)
    setCommittedTask(selectedTask)
  }, [taskId, selectedTask])

  const formattedLabel = React.useMemo(() => {
    if (!committedTaskId) return null
    const formattedId = /^\d+$/.test(committedTaskId)
      ? `#${committedTaskId}`
      : committedTaskId
    return {
      short: formattedId,
      full: committedTask?.title
        ? `${formattedId} - ${committedTask.title}`
        : formattedId,
    }
  }, [committedTaskId, committedTask])

  const popoverSide = isVertical
    ? widgetPosition === 'left'
      ? 'right'
      : 'left'
    : widgetPosition === 'bottom'
      ? 'top'
      : 'bottom'

  return (
    <div
      className="flex shrink-0 flex-col items-center justify-center gap-0.5"
      data-no-drag
    >
      <TaskPopover
        open={isEditingVertical}
        onOpenChange={setIsEditingVertical}
        isRemote={isRemote}
        side={popoverSide}
        sideOffset={12}
        trigger={
          <div className="relative flex cursor-pointer">
            <Button
              data-testid="timerbar-task-popover-trigger"
              variant={isEditingVertical ? 'secondary' : 'ghost'}
              size="icon"
              className={cn(
                'text-muted-foreground hover:text-foreground shrink-0 rounded-md transition-colors',
                isMini ? 'size-6' : 'size-7',
              )}
              title={formattedLabel?.full || 'Detalhes da Tarefa'}
            >
              {isEditingVertical ? (
                <X className="size-4" />
              ) : (
                <ListTodo className="size-4" />
              )}
            </Button>
            {(() => {
              const conn = syncConnections.find(
                (c) => c.connectionId === selectedConnectionId,
              )
              if (conn?.addon?.logo) {
                return (
                  <div className="bg-background border-border/50 pointer-events-none absolute -top-0.5 -right-0.5 rounded-full border p-[1.5px] shadow-sm">
                    <img
                      src={conn.addon.logo}
                      className={cn(
                        isMini ? 'h-1.5 w-1.5' : 'h-2 w-2',
                        'object-contain',
                      )}
                      alt=""
                    />
                  </div>
                )
              }
              return null
            })()}
          </div>
        }
      />

      {formattedLabel && (
        <span
          data-testid="timerbar-task-badge"
          onClick={() => setIsEditingVertical(true)}
          title={formattedLabel.full}
          className={cn(
            'text-primary/90 hover:text-primary cursor-pointer truncate text-center font-mono leading-none font-semibold tracking-tight transition-colors',
            isMini ? 'max-w-[44px] text-[9px]' : 'max-w-[64px] text-[10px]',
          )}
        >
          {formattedLabel.short}
        </span>
      )}
    </div>
  )
}

UltimateTimeTracker.TimerBlock = function TimerBlock() {
  const {
    isVertical,
    initialSeconds,
    setInitialSeconds,
    timerError,
    setTimerError,
  } = useTrackerContext()
  const timerDirection = useTimerSettings((state) => state.timerDirection)
  const timer = useActiveTimerState()
  let mode: 'countup' | 'countdown' =
    timerDirection === 'up' ? 'countup' : 'countdown'
  let displayInitialSeconds = initialSeconds

  if (timer) {
    mode = timer.mode
    displayInitialSeconds = timer.baseSeconds
  }

  const secondsPerFocusLevel = 30 * 60
  let focusSeconds = 0
  if (timer?.mode === 'countup') focusSeconds = timer.currentSeconds
  if (timer?.mode === 'countdown') focusSeconds = timer.elapsedSeconds
  const focusLevel = Math.floor(focusSeconds / secondsPerFocusLevel)

  return (
    <div
      data-no-drag
      className={cn(
        'flex shrink-0 items-center justify-center gap-1.5',
        isVertical && 'w-full flex-col',
      )}
    >
      <div
        className={cn('flex items-center gap-1', isVertical && 'flex-col')}
        title={timerError ?? undefined}
      >
        {timer && focusLevel > 0 && (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            role="img"
            aria-label="Foco extremo"
            data-focus-level={focusLevel}
            data-focus-running={timer.status === 'running'}
            className="timerbar-focus-flame size-3.5 shrink-0"
            style={{ animationDuration: `${0.55 + 1.1 / focusLevel}s` }}
          >
            <title>Foco extremo</title>
            <path
              className="timerbar-flame-outer"
              d="M12 2C14 6 18 7.5 18 13C20 12 20.3 10.5 20 9.5C22 12 22 14 21 17C20 21 16 23 12 23C7.5 23 4 20 4 16C4 12 6 9 8 7C8 10 9 11 10 10C12 8 12.5 5 12 2Z"
              fill="currentColor"
              fillOpacity=".32"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path
              className="timerbar-flame-ember"
              d="M12 12C14 14 16 15 16 18C16 20.2 14 22 12 22C9.7 22 8 20.2 8 18C8 16 10 14.5 12 12Z"
              fill="currentColor"
            />
          </svg>
        )}
        <TimerDisplay
          orientation={isVertical ? 'vertical' : 'horizontal'}
          editable
          mode={mode}
          initialValue={displayInitialSeconds}
          onInitialSecondsChange={setInitialSeconds}
          onError={setTimerError}
          hasError={timerError !== null}
          max={24 * 60 * 60}
          status={timer?.status}
          seconds={
            timer?.status === 'paused' ? timer.currentSeconds : undefined
          }
          className={
            isVertical
              ? '[&_input]:text-[11px] [&>div]:text-[11px]'
              : 'text-xs [&_input]:text-xs'
          }
        />
      </div>
      <UltimateTimeTracker.ActionsBlock />
    </div>
  )
}

UltimateTimeTracker.OverviewBlock = function OverviewBlock() {
  const { isMini } = useTrackerContext()
  return <TimerBarPageShortcut page="overview" isMini={isMini} />
}

UltimateTimeTracker.PunchBlock = function PunchBlock() {
  const { isMini } = useTrackerContext()
  return <TimerBarPageShortcut page="punch" isMini={isMini} />
}

UltimateTimeTracker.ActionsBlock = function ActionsBlock() {
  const {
    isVertical,
    isMini,
    isIdle,
    isRunning,
    timerError,
    handleStart,
    handlePause,
    handleStop,
  } = useTrackerContext()
  const isReady = useTimeEntryStore((state) => state.isReady)
  const StartPauseIcon = isRunning ? Pause : Play
  const actionLabel = isRunning
    ? 'Pausar foco'
    : isIdle
      ? 'Iniciar foco'
      : 'Retomar foco'
  const buttonClass = cn(
    'shrink-0 rounded-md p-0',
    isMini ? 'size-6' : 'size-7',
  )

  return (
    <div className={cn('flex items-center gap-1', isVertical && 'flex-col')}>
      <Button
        variant={isRunning ? 'secondary' : 'default'}
        size="icon"
        className={buttonClass}
        disabled={!isReady || (isIdle && timerError !== null)}
        onClick={isRunning ? handlePause : handleStart}
        aria-label={actionLabel}
        title={actionLabel}
        data-testid={isRunning ? 'timerbar-pause-btn' : 'timerbar-start-btn'}
      >
        <StartPauseIcon className="size-4 fill-current" />
      </Button>
      {!isIdle && (
        <Button
          variant="destructive"
          size="icon"
          className={buttonClass}
          disabled={!isReady}
          onClick={handleStop}
          aria-label="Parar e registrar lançamento"
          title="Parar e registrar lançamento"
          data-testid="timerbar-stop-btn"
        >
          <Square className="size-4 fill-current" />
        </Button>
      )}
    </div>
  )
}

UltimateTimeTracker.ToolsBlock = function ToolsBlock() {
  const { isMini } = useTrackerContext()

  return (
    <div data-no-drag className="bg-muted/40 flex shrink-0 rounded-md">
      {/* <TimerHistory isMini={isMini} /> */}
      <TimerSettings isMini={isMini} />
    </div>
  )
}

UltimateTimeTracker.ObserversBlock = function ObserversBlock() {
  const { isMini } = useTrackerContext()
  return <TimerBarPageShortcut page="observers" isMini={isMini} />
}

UltimateTimeTracker.AgentActionsBlock = function AgentActionsBlock() {
  const { isVertical, isMini } = useTrackerContext()
  return <AgentActionsButton isVertical={isVertical} isMini={isMini} />
}
