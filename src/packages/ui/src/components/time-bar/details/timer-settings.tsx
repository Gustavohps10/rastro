'use client'

import { DisplayInfo } from '@rastrokit/application'
import {
  Clock3,
  ClockArrowDown,
  ClockArrowUp,
  Columns,
  Eye,
  EyeOff,
  LayoutGrid,
  LayoutTemplate,
  ListTodo,
  Minus,
  Monitor,
  Rows,
  Settings2Icon,
  X,
} from 'lucide-react'
import React, { memo, useEffect, useState } from 'react'

import { ModeToggle } from '@/components/mode-toggle'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { useHostBridge } from '@/hooks'
import {
  useCurrentWidgetPosition,
  useTimerSettings,
} from '@/hooks/use-timer-settings'
import { cn } from '@/lib/utils'
import { useTimeEntryStore } from '@/stores/timeEntryStore'

import { timerBarPages } from '../timer-bar-page-shortcut'

const taskVisibility = {
  id: 'task',
  label: 'Seletor de tarefas',
  icon: ListTodo,
}
const settingsVisibility = {
  id: 'tools',
  label: 'Configurações',
  icon: Settings2Icon,
}
const workspaceVisibilityOptions = [
  taskVisibility,
  timerBarPages.observers,
  settingsVisibility,
]
const widgetVisibilityOptions = [
  { id: 'workspace', label: 'Avatar do workspace', icon: LayoutGrid },
  taskVisibility,
  ...Object.values(timerBarPages),
  settingsVisibility,
]

export function getTimerBarVisibilityOptions(isWidgetWindow: boolean) {
  return isWidgetWindow ? widgetVisibilityOptions : workspaceVisibilityOptions
}

type WidgetPosition = 'top' | 'bottom' | 'left' | 'right'

const POSITION_LABEL: Record<WidgetPosition, string> = {
  top: 'Topo',
  bottom: 'Rodapé',
  left: 'Esquerda',
  right: 'Direita',
}

function PositionCompass({
  value,
  onChange,
}: {
  value: WidgetPosition
  onChange: (value: WidgetPosition) => void
}) {
  return (
    <div className="flex items-center gap-4">
      <div className="bg-muted/30 border-border relative flex h-14 w-14 shrink-0 flex-col items-center justify-between rounded-md border p-1">
        <button
          type="button"
          onClick={() => onChange('top')}
          className={cn(
            'flex h-3.5 w-6 items-center justify-center rounded-[3px] transition-colors',
            value === 'top'
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'bg-border/50 text-muted-foreground hover:bg-border/80 hover:text-foreground',
          )}
        >
          <Minus className="h-3 w-3" />
        </button>

        <div className="flex w-full items-center justify-between">
          <button
            type="button"
            onClick={() => onChange('left')}
            className={cn(
              'flex h-6 w-3.5 items-center justify-center rounded-[3px] transition-colors',
              value === 'left'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'bg-border/50 text-muted-foreground hover:bg-border/80 hover:text-foreground',
            )}
          >
            <Minus className="h-3 w-3 rotate-90" />
          </button>

          {/* Central Dot */}
          <div className="bg-border/50 h-2 w-2 rounded-full" />

          <button
            type="button"
            onClick={() => onChange('right')}
            className={cn(
              'flex h-6 w-3.5 items-center justify-center rounded-[3px] transition-colors',
              value === 'right'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'bg-border/50 text-muted-foreground hover:bg-border/80 hover:text-foreground',
            )}
          >
            <Minus className="h-3 w-3 rotate-90" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onChange('bottom')}
          className={cn(
            'flex h-3.5 w-6 items-center justify-center rounded-[3px] transition-colors',
            value === 'bottom'
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'bg-border/50 text-muted-foreground hover:bg-border/80 hover:text-foreground',
          )}
        >
          <Minus className="h-3 w-3" />
        </button>
      </div>
      <span className="text-muted-foreground text-[11px] font-medium">
        {POSITION_LABEL[value]}
      </span>
    </div>
  )
}

export interface TimerSettingsProps {
  isMini?: boolean
}

export const TimerSettings = memo(({ isMini }: TimerSettingsProps) => {
  const bridge = useHostBridge()
  const isWidgetWindow =
    typeof window !== 'undefined' && window.location.hash.includes('/widgets/')
  const visibilityOptions = getTimerBarVisibilityOptions(isWidgetWindow)
  const {
    timerDirection,
    setTimerDirection,
    selectedDisplayId,
    setSelectedDisplayId,
    hiddenBlocks,
    toggleHiddenBlock,
    startMinimized,
    setStartMinimized,
    miniMode,
    setMiniMode,
  } = useTimerSettings()
  const [widgetPosition, setWidgetPosition] = useCurrentWidgetPosition()

  const [isOpen, setIsOpen] = useState(false)
  const isRunning = useTimeEntryStore(
    (state) => state.active?.timeStatus === 'running',
  )
  const [displays, setDisplays] = useState<DisplayInfo[]>([])
  const [initialLoad, setInitialLoad] = useState(true)
  // Sync initial settings from OS on startup
  useEffect(() => {
    bridge.system.getSettings().then((settings) => {
      if (settings && typeof settings.startMinimized === 'boolean') {
        setStartMinimized(settings.startMinimized)
      }
    })
  }, [bridge, setStartMinimized])

  useEffect(() => {
    if (!isWidgetWindow) return

    bridge.system.getDisplays().then((list) => {
      setDisplays(list)

      if (list.length > 0 && initialLoad) {
        const savedDisplay = list.find((d) => d.id === selectedDisplayId)
        const primaryDisplay = list.find((d) => d.isPrimary)
        const fallbackDisplay = list.length > 0 ? list[0] : null
        const displayToUse = savedDisplay ?? primaryDisplay ?? fallbackDisplay

        if (displayToUse) {
          if (displayToUse.id !== selectedDisplayId) {
            setSelectedDisplayId(displayToUse.id)
          }

          bridge.system.moveToDisplay({
            body: { displayId: displayToUse.id, windowType: 'widget' },
          })
          setInitialLoad(false)
        }
      }
    })
  }, [bridge, selectedDisplayId, setSelectedDisplayId, initialLoad])

  const handleDisplayChange = async (displayIdStr: string) => {
    const displayId = Number(displayIdStr)
    setSelectedDisplayId(displayId)

    await bridge.system.moveToDisplay({
      body: { displayId, windowType: 'widget' },
    })
  }

  const handleStartMinimizedChange = async (checked: boolean) => {
    setStartMinimized(checked)
    await bridge.system.saveSettings({ startMinimized: checked })
  }

  const handleHideWidget = async () => {
    await bridge.system.hideWindow('widget')
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Configurações"
          className={cn(
            'text-muted-foreground hover:bg-muted/70 hover:text-foreground rounded-md p-0 transition-colors',
            isMini ? 'size-6' : 'size-7',
          )}
        >
          <Settings2Icon className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={10}
        className="bg-card max-h-[min(400px,var(--radix-popover-content-available-height))] w-[270px] overflow-y-auto overscroll-contain rounded-lg p-0 shadow-xl"
      >
        <div className="bg-card border-border/50 sticky top-0 z-10 flex items-center justify-between border-b px-3 py-2">
          <div className="flex items-center gap-1.5">
            <div className="bg-primary/10 text-primary rounded-md p-1">
              <Settings2Icon className="h-3 w-3" />
            </div>
            <p className="text-[13px] font-semibold">Preferências</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-5 w-5 rounded-md"
            onClick={() => setIsOpen(false)}
          >
            <X className="text-muted-foreground hover:text-foreground h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="space-y-2 p-2">
          <section className="bg-muted/30 border-border/50 space-y-2 rounded-lg border p-2">
            <div className="text-foreground/90 flex items-center gap-1.5 text-xs font-semibold">
              <Clock3 className="text-muted-foreground size-3.5" />
              <span>Modo do timer</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                variant={timerDirection === 'up' ? 'secondary' : 'ghost'}
                aria-pressed={timerDirection === 'up'}
                disabled={isRunning}
                className="h-6 justify-start gap-1.5 px-2 text-[11px]"
                onClick={() => setTimerDirection('up')}
              >
                <ClockArrowUp className="size-3" /> Normal
              </Button>
              <Button
                variant={timerDirection === 'down' ? 'secondary' : 'ghost'}
                aria-pressed={timerDirection === 'down'}
                disabled={isRunning}
                className="h-6 justify-start gap-1.5 px-2 text-[11px]"
                onClick={() => setTimerDirection('down')}
              >
                <ClockArrowDown className="size-3" /> Pomodoro
              </Button>
            </div>
          </section>

          {isWidgetWindow ? (
            <div
              className="bg-muted/30 border-border/50 rounded-lg border p-2"
              data-testid="widget-orientation-section"
            >
              <div className="mb-2 flex items-center gap-1.5">
                <Columns className="text-muted-foreground h-3.5 w-3.5" />
                <span className="text-foreground/90 text-xs font-semibold">
                  Orientação da Barra
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="orientation-horizontal-btn"
                  onClick={() => setWidgetPosition('bottom')}
                  className={cn(
                    'flex items-center justify-center gap-2 rounded-md border p-2 text-xs font-medium transition-all',
                    widgetPosition === 'bottom' || widgetPosition === 'top'
                      ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                      : 'border-border/50 bg-background/50 text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                  )}
                >
                  <Rows className="h-4 w-4" />
                  Horizontal
                </button>
                <button
                  type="button"
                  data-testid="orientation-vertical-btn"
                  onClick={() => setWidgetPosition('left')}
                  className={cn(
                    'flex items-center justify-center gap-2 rounded-md border p-2 text-xs font-medium transition-all',
                    widgetPosition === 'left' || widgetPosition === 'right'
                      ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                      : 'border-border/50 bg-background/50 text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                  )}
                >
                  <Columns className="h-4 w-4" />
                  Vertical
                </button>
              </div>

              <div className="border-border/40 mt-2.5 border-t pt-2">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label
                      htmlFor="minimode-switch"
                      className="text-foreground/90 cursor-pointer text-xs font-medium"
                    >
                      Modo Mini
                    </Label>
                    <p className="text-muted-foreground text-[10px]">
                      Exibe o widget com tamanho compacto
                    </p>
                  </div>
                  <Switch
                    id="minimode-switch"
                    data-testid="minimode-switch"
                    checked={miniMode}
                    onCheckedChange={setMiniMode}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-muted/30 border-border/50 rounded-lg border p-2">
              <div className="mb-2 flex items-center gap-1.5">
                <LayoutTemplate className="text-muted-foreground h-3.5 w-3.5" />
                <span className="text-foreground/90 text-xs font-semibold">
                  Ancoragem
                </span>
              </div>
              <PositionCompass
                value={widgetPosition as WidgetPosition}
                onChange={setWidgetPosition}
              />
            </div>
          )}

          <section
            aria-label="Visualização"
            className="bg-muted/30 border-border/50 rounded-lg border p-2"
          >
            <div className="mb-2 flex items-center gap-2 px-2">
              <Eye className="text-muted-foreground h-3.5 w-3.5" />
              <span className="text-foreground/90 text-xs font-semibold">
                Visualização
              </span>
            </div>
            <div className="space-y-0.5">
              {visibilityOptions.map(({ id, label, icon: Icon }) => {
                const isHidden = hiddenBlocks.includes(id)
                return (
                  <Button
                    key={id}
                    type="button"
                    variant="ghost"
                    aria-label={`Exibir ${label} na barra`}
                    aria-pressed={!isHidden}
                    className="h-8 w-full justify-start gap-2 px-2 text-[11px]"
                    onClick={() => toggleHiddenBlock(id)}
                  >
                    <Icon
                      className="text-muted-foreground size-3.5"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate text-left">
                      {label}
                    </span>
                    <span
                      className={cn(
                        'grid size-5 shrink-0 place-items-center rounded',
                        isHidden
                          ? 'text-muted-foreground'
                          : 'bg-primary/10 text-primary',
                      )}
                      aria-hidden
                    >
                      {isHidden ? (
                        <EyeOff className="size-3.5" />
                      ) : (
                        <Eye className="size-3.5" />
                      )}
                    </span>
                  </Button>
                )
              })}
            </div>
          </section>

          {isWidgetWindow && (
            <div className="bg-muted/30 border-border/50 space-y-3 rounded-lg border p-2">
              <div>
                <div className="mb-2 flex items-center gap-1.5">
                  <Monitor className="text-muted-foreground h-3.5 w-3.5" />
                  <span className="text-foreground/90 text-xs font-semibold">
                    Sistema
                  </span>
                </div>

                {displays.length > 1 && (
                  <div className="mb-3">
                    <div className="mb-1.5 flex items-center gap-1.5">
                      <span className="text-muted-foreground text-[9px] font-semibold tracking-wider">
                        Selecionar Monitor
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {displays.map((display, index) => {
                        const isSelected = selectedDisplayId === display.id
                        return (
                          <button
                            key={display.id}
                            onClick={() =>
                              handleDisplayChange(display.id.toString())
                            }
                            className={cn(
                              'flex flex-col items-center justify-center gap-1 rounded-md border p-2 transition-all',
                              isSelected
                                ? 'border-primary bg-primary/10 text-primary shadow-sm'
                                : 'border-border/50 bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground',
                            )}
                          >
                            <Monitor className="mb-0.5 h-4 w-4" />
                            <span className="text-foreground text-[11px] leading-none font-medium">
                              Tela {index + 1}
                            </span>
                            <span className="mt-0.5 w-full truncate text-center text-[9px] leading-none opacity-60">
                              {display.isPrimary
                                ? 'Principal'
                                : `${display.label || 'Secundário'}`}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                <div
                  className={cn(
                    'space-y-2.5',
                    displays.length > 1 && 'border-border/50 border-t py-2.5',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <Label
                      className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium"
                      htmlFor="start-minimized"
                    >
                      Tema Claro/Escuro
                    </Label>
                    <ModeToggle className="shrink-0 cursor-pointer rounded-md border-transparent bg-transparent p-1.5 text-zinc-500 transition-all hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800" />
                  </div>
                </div>

                <div
                  className={cn(
                    'space-y-2.5',
                    displays.length > 1 && 'border-border/50 border-t pt-2.5',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <Label
                      className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium"
                      htmlFor="start-minimized"
                    >
                      Iniciar minimizado
                    </Label>
                    <Switch
                      id="start-minimized"
                      className="scale-75"
                      checked={startMinimized}
                      onCheckedChange={handleStartMinimizedChange}
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 w-full text-[11px]"
                    onClick={handleHideWidget}
                  >
                    Esconder Widget
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
})

TimerSettings.displayName = 'TimerSettings'
