'use client'

import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import {
  draggable,
  dropTargetForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter'
import { preserveOffsetOnSource } from '@atlaskit/pragmatic-drag-and-drop/element/preserve-offset-on-source'
import { setCustomNativeDragPreview } from '@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview'
import {
  attachClosestEdge,
  type Edge,
  extractClosestEdge,
} from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge'
import { Clock, GripVertical, History, Users } from 'lucide-react'
import React, {
  memo,
  type MutableRefObject,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import invariant from 'tiny-invariant'

import { SafeAddonLogo } from '@/components/addons-manager/addons-manager-view'
import { isSafari } from '@/components/dnd/is-safari'
import { Badge } from '@/components/ui/badge'

import {
  getCardData,
  getCardDropTargetData,
  isCardData,
  isDraggingACard,
  type TCard,
} from './data'
import { isShallowEqual } from './is-shallow-equal'

type TCardState =
  | { type: 'idle' }
  | { type: 'is-dragging' }
  | { type: 'is-dragging-and-left-self' }
  | {
      type: 'is-over'
      dragging: DOMRect
      closestEdge: Edge
    }
  | {
      type: 'preview'
      container: HTMLElement
      dragging: DOMRect
    }

const idle: TCardState = { type: 'idle' }

const innerStyles: { [Key in TCardState['type']]?: string } = {
  idle: 'transition-[border-color,box-shadow,background-color] duration-150 hover:border-primary/40 hover:shadow-sm',
  'is-dragging': 'opacity-40',
}

const outerStyles: { [Key in TCardState['type']]?: string } = {
  'is-dragging-and-left-self': 'hidden',
}

function formatCompactDuration(seconds: number): string {
  if (seconds <= 0) return '0m'

  const hours = Math.floor(seconds / 3600)
  const minutes = Math.round((seconds % 3600) / 60)

  if (hours === 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`

  return `${hours}h ${minutes}m`
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function CardShadow({ dragging }: { dragging: DOMRect }) {
  return (
    <div
      className="bg-muted/50 border-border/70 shrink-0 rounded-md border border-dashed"
      style={{ height: dragging.height }}
    />
  )
}

export const CardDisplay = memo(function CardDisplay({
  card,
  onTaskClick,
  locked = false,
  state,
  outerRef,
  innerRef,
  handleRef,
}: {
  card: TCard
  onTaskClick?: (task: TCard['task']) => void
  locked?: boolean
  state: TCardState
  outerRef?: React.MutableRefObject<HTMLDivElement | null>
  innerRef?: MutableRefObject<HTMLDivElement | null>
  handleRef?: MutableRefObject<HTMLDivElement | null>
}) {
  const { task, providerLogoUrl } = card

  const totalSpentSeconds = useMemo(() => {
    if (task.timeEntries && task.timeEntries.length > 0) {
      return task.timeEntries.reduce(
        (acc, entry) => acc + (entry.timeSpent ?? 0),
        0,
      )
    }

    if (typeof task.spentHours === 'number' && task.spentHours > 0) {
      return Math.round(task.spentHours * 3600)
    }

    return 0
  }, [task.timeEntries, task.spentHours])

  const participantsCount = task.participants?.length ?? 0
  const journalsCount = task.statusChanges?.length ?? 0
  const assigneeName = task.assignedTo?.name ?? null

  return (
    <div
      ref={outerRef}
      className={`flex shrink-0 flex-col gap-1.5 ${outerStyles[state.type] ?? ''}`}
    >
      {state.type === 'is-over' && state.closestEdge === 'top' ? (
        <CardShadow dragging={state.dragging} />
      ) : null}

      <div
        ref={innerRef}
        data-testid={`kanban-card-${task.sourceId}`}
        role="button"
        tabIndex={0}
        onClick={() => onTaskClick?.(task)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onTaskClick?.(task)
          }
        }}
        className={`group/card bg-background/95 text-card-foreground border-border/70 cursor-pointer rounded-md border p-3 shadow-2xs select-none ${innerStyles[state.type] ?? ''}`}
        style={
          state.type === 'preview'
            ? {
                width: state.dragging.width,
                height: state.dragging.height,
                transform: !isSafari() ? 'rotate(1.5deg)' : undefined,
              }
            : undefined
        }
      >
        {/* Linha 1: Identidade à esquerda (Drag + Ícone do Provedor + #ID) e Status neutro à direita */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {!locked && (
              <div
                ref={handleRef}
                onClick={(event) => event.stopPropagation()}
                className="text-muted-foreground/40 group-hover/card:text-muted-foreground hover:text-foreground -ml-1 cursor-grab p-0.5 transition-colors active:cursor-grabbing"
                aria-label="Arrastar tarefa"
              >
                <GripVertical className="size-3.5" />
              </div>
            )}

            <div
              data-testid={`kanban-card-provider-icon-${task.sourceId}`}
              className="bg-muted/60 border-border/60 flex size-4.5 shrink-0 items-center justify-center overflow-hidden rounded-sm border p-0.5"
              title={task.dataSourceId}
            >
              <SafeAddonLogo
                src={providerLogoUrl}
                alt={task.dataSourceId}
                className="size-full object-contain"
                fallbackIconClassName="size-2.5 text-muted-foreground"
              />
            </div>

            <span className="text-muted-foreground shrink-0 font-mono text-[11px] font-medium tabular-nums">
              #{task.sourceId}
            </span>
          </div>

          {task.status?.name && (
            <Badge
              variant="secondary"
              className="bg-muted/70 text-foreground/90 border-border/60 h-5 max-w-[136px] shrink-0 truncate rounded-sm border px-1.5 text-[10px] font-medium"
            >
              {task.status.name}
            </Badge>
          )}
        </div>

        {/* Linha 2: Título (conteúdo principal) e Projeto */}
        <div className="mt-2 space-y-1">
          <h4 className="text-foreground line-clamp-2 text-[13px] leading-[1.35] font-medium">
            {task.title}
          </h4>

          {task.projectName && (
            <p className="text-muted-foreground/80 truncate text-[11px]">
              {task.projectName}
            </p>
          )}
        </div>

        {/* Linha 3: Rodapé espaçado (Responsável + Participantes | Prioridade + Journals + Tempo) */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {assigneeName ? (
              <>
                <span className="bg-primary/15 text-primary flex size-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold">
                  {getInitials(assigneeName)}
                </span>
                <span className="text-muted-foreground truncate text-[11px]">
                  {assigneeName}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground/60 truncate text-[11px] italic">
                Sem responsável
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {task.priority?.name && (
              <Badge
                variant="outline"
                className="bg-muted/40 text-muted-foreground border-border/60 h-4.5 max-w-[84px] truncate rounded-sm px-1.5 text-[10px] font-normal"
              >
                {task.priority.name}
              </Badge>
            )}

            {participantsCount > 0 && (
              <span
                className="text-muted-foreground flex items-center gap-0.5 font-mono text-[10px] tabular-nums"
                title={`${participantsCount} relacionado(s)`}
              >
                <Users className="size-3 opacity-70" />
                {participantsCount}
              </span>
            )}

            {journalsCount > 0 && (
              <span
                className="text-muted-foreground flex items-center gap-0.5 font-mono text-[10px] tabular-nums"
                title={`${journalsCount} journal(s)`}
              >
                <History className="size-3 opacity-70" />
                {journalsCount}
              </span>
            )}

            {totalSpentSeconds > 0 && (
              <span className="text-muted-foreground flex items-center gap-0.5 font-mono text-[10px] tabular-nums">
                <Clock className="size-3 opacity-70" />
                {formatCompactDuration(totalSpentSeconds)}
              </span>
            )}
          </div>
        </div>
      </div>

      {state.type === 'is-over' && state.closestEdge === 'bottom' ? (
        <CardShadow dragging={state.dragging} />
      ) : null}
    </div>
  )
})

export const Card = memo(function Card({
  card,
  columnId,
  onTaskClick,
  locked = false,
}: {
  card: TCard
  columnId: string
  onTaskClick?: (task: TCard['task']) => void
  locked?: boolean
}) {
  const outerRef = useRef<HTMLDivElement | null>(null)
  const innerRef = useRef<HTMLDivElement | null>(null)
  const handleRef = useRef<HTMLDivElement | null>(null)
  const [state, setState] = useState<TCardState>(idle)

  useEffect(() => {
    if (locked) return

    const outer = outerRef.current
    const inner = innerRef.current
    const handle = handleRef.current
    invariant(outer && inner && handle)

    return combine(
      draggable({
        element: inner,
        dragHandle: handle,
        getInitialData: ({ element }) =>
          getCardData({
            card,
            columnId,
            rect: element.getBoundingClientRect(),
          }),
        onGenerateDragPreview({ nativeSetDragImage, location, source }) {
          const data = source.data
          invariant(isCardData(data))
          setCustomNativeDragPreview({
            nativeSetDragImage,
            getOffset: preserveOffsetOnSource({
              element: inner,
              input: location.current.input,
            }),
            render({ container }) {
              setState({
                type: 'preview',
                container,
                dragging: inner.getBoundingClientRect(),
              })
            },
          })
        },
        onDragStart() {
          setState({ type: 'is-dragging' })
        },
        onDrop() {
          setState(idle)
        },
      }),
      dropTargetForElements({
        element: outer,
        getIsSticky: () => true,
        canDrop: isDraggingACard,
        getData: ({ element, input }) => {
          const data = getCardDropTargetData({ card, columnId })
          return attachClosestEdge(data, {
            element,
            input,
            allowedEdges: ['top', 'bottom'],
          })
        },
        onDragEnter({ source, self }) {
          if (!isCardData(source.data)) return
          if (source.data.card.task.id === card.task.id) return

          const closestEdge = extractClosestEdge(self.data)
          if (!closestEdge) return

          setState({ type: 'is-over', dragging: source.data.rect, closestEdge })
        },
        onDrag({ source, self }) {
          if (!isCardData(source.data)) return
          if (source.data.card.task.id === card.task.id) return

          const closestEdge = extractClosestEdge(self.data)
          if (!closestEdge) return

          const proposed: TCardState = {
            type: 'is-over',
            dragging: source.data.rect,
            closestEdge,
          }
          setState((current) => {
            if (isShallowEqual(proposed, current)) return current
            return proposed
          })
        },
        onDragLeave({ source }) {
          if (!isCardData(source.data)) return
          if (source.data.card.task.id === card.task.id) {
            setState({ type: 'is-dragging-and-left-self' })
            return
          }

          setState(idle)
        },
        onDrop() {
          setState(idle)
        },
      }),
    )
  }, [card, columnId, locked])

  return (
    <>
      <CardDisplay
        outerRef={outerRef}
        innerRef={innerRef}
        handleRef={handleRef}
        state={state}
        card={card}
        locked={locked}
        onTaskClick={onTaskClick}
      />
      {state.type === 'preview'
        ? createPortal(
            <CardDisplay state={state} card={card} onTaskClick={onTaskClick} />,
            state.container,
          )
        : null}
    </>
  )
})
