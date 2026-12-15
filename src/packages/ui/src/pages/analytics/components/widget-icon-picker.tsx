import { ChevronsUpDown, icons, SmilePlus } from 'lucide-react'
import { useMemo, useState } from 'react'

import { resolveLucideIcon } from '@/components/mapping-config-modal'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

const POPULAR_ANALYTICS_ICON_NAMES: string[] = [
  'Clock',
  'Timer',
  'Calendar',
  'TrendingUp',
  'Flame',
  'Briefcase',
  'SquareCheck',
  'Brain',
  'Zap',
  'Target',
  'Activity',
  'BarChart3',
  'LineChart',
  'PieChart',
  'Grid3x3',
  'Table2',
  'Layers',
  'Award',
  'CircleCheck',
  'Gauge',
  'Users',
  'FolderKanban',
  'Bug',
  'Rocket',
]

const ALL_ICON_NAMES = Object.keys(icons)

interface WidgetIconPickerProps {
  value?: string
  onChange: (icon: string | undefined) => void
}

export function WidgetIconPicker({ value, onChange }: WidgetIconPickerProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [showAll, setShowAll] = useState(false)

  const SelectedIcon = resolveLucideIcon(value)

  const filteredIcons = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (query.length === 0) {
      if (showAll) return ALL_ICON_NAMES
      return POPULAR_ANALYTICS_ICON_NAMES
    }

    return ALL_ICON_NAMES.filter((name) => name.toLowerCase().includes(query))
  }, [search, showAll])

  const visibleIcons = useMemo(() => {
    if (search.trim().length > 0) return filteredIcons.slice(0, 96)
    if (showAll) return filteredIcons

    return filteredIcons
  }, [filteredIcons, search, showAll])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="h-9 w-full justify-between gap-2 px-3 text-xs font-normal"
          title="Escolher ícone do gráfico"
          aria-label="Escolher ícone do gráfico"
        >
          <span className="flex min-w-0 items-center gap-2">
            {SelectedIcon !== undefined && (
              <>
                <SelectedIcon className="size-4 shrink-0" />
                <span className="truncate font-medium">{value}</span>
              </>
            )}
            {SelectedIcon === undefined && (
              <>
                <SmilePlus className="text-muted-foreground size-4 shrink-0" />
                <span className="text-muted-foreground truncate">
                  Selecionar ícone...
                </span>
              </>
            )}
          </span>
          <ChevronsUpDown className="text-muted-foreground size-3.5 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold">Ícone do gráfico</span>
          {value !== undefined && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-[11px]"
              onClick={() => {
                onChange(undefined)
                setOpen(false)
              }}
            >
              Remover
            </Button>
          )}
        </div>

        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar ícone (ex: Clock, Flame...)"
          className="h-7 text-xs"
        />

        <div className="grid max-h-44 grid-cols-6 gap-1 overflow-y-auto pt-1">
          {visibleIcons.map((iconName) => {
            const IconComponent = resolveLucideIcon(iconName)
            if (IconComponent === undefined) return null

            let variant: 'default' | 'outline' = 'outline'
            if (value === iconName) variant = 'default'

            return (
              <Button
                key={iconName}
                type="button"
                size="icon"
                variant={variant}
                className="size-8"
                title={iconName}
                aria-label={iconName}
                onClick={() => {
                  onChange(iconName)
                  setOpen(false)
                }}
              >
                <IconComponent className="size-3.5" />
              </Button>
            )
          })}
        </div>

        {search.trim().length === 0 && !showAll && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 w-full text-[11px]"
            onClick={() => setShowAll(true)}
          >
            Ver todos os {ALL_ICON_NAMES.length} ícones
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}
