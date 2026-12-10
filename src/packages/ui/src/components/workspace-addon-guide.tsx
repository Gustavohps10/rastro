import { BookOpen, CircleHelp, Compass, ExternalLink } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import type { Step, TooltipRenderProps } from 'react-joyride'
import { EVENTS, ORIGIN, useJoyride } from 'react-joyride'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useSettingsModalStore } from '@/stores/settingsModalStore'

const OFFICIAL_DOCS_URL = 'https://www.rastrokit.dev/docs'

const steps: Step[] = [
  {
    target: '[data-testid="trail-explore-addons-btn"]',
    placement: 'left',
    title: 'Conecte seu primeiro addon',
    content:
      'Abra o catálogo para instalar um addon. Depois, abra as configurações dele para conectá-lo a um workspace.',
  },
]

function AddonGuideTooltip({
  step,
  tooltipProps,
  skipProps,
  primaryProps,
}: TooltipRenderProps) {
  const titleId = useId()
  const descriptionId = useId()

  return (
    <div
      {...tooltipProps}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="bg-popover text-popover-foreground flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-4 rounded-lg border p-4 shadow-lg"
    >
      <div className="flex flex-col gap-2">
        <h2 id={titleId} className="text-sm font-semibold">
          {step.title}
        </h2>
        <p id={descriptionId} className="text-muted-foreground text-sm">
          {step.content}
        </p>
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" {...skipProps} />
        <Button type="button" size="sm" {...primaryProps} />
      </div>
    </div>
  )
}

export function HelpGuidePopover() {
  const [isOpen, setIsOpen] = useState(false)
  const openSettings = useSettingsModalStore((state) => state.openModal)
  const shouldOpenCatalog = useRef(false)

  const { controls, Tour } = useJoyride({
    continuous: true,
    steps,
    tooltipComponent: AddonGuideTooltip,
    locale: { last: 'Abrir catálogo', skip: 'Agora não' },
    options: {
      skipBeacon: true,
      skipScroll: true,
      blockTargetInteraction: true,
      arrowColor: 'var(--popover)',
      zIndex: 120,
    },
    onEvent(event) {
      if (event.type === EVENTS.STEP_AFTER) {
        shouldOpenCatalog.current = event.origin === ORIGIN.BUTTON_PRIMARY
        return
      }

      if (event.type !== EVENTS.TOUR_END || !shouldOpenCatalog.current) return

      shouldOpenCatalog.current = false
      openSettings('addons-browse')
    },
  })

  const handleStartGuide = () => {
    setIsOpen(false)
    controls.reset(true)
  }

  return (
    <>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <TooltipProvider delayDuration={300}>
          <Tooltip>
            <TooltipTrigger asChild>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="text-muted-foreground/70 hover:text-foreground hover:bg-muted/80 pointer-events-auto flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm transition-colors"
                  aria-label="Ajuda e Documentação"
                  data-testid="titlebar-help-btn"
                >
                  <CircleHelp className="h-4 w-4" />
                </button>
              </PopoverTrigger>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-[10px]">
              Ajuda e Documentação
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>

        <PopoverContent
          align="end"
          sideOffset={8}
          className="z-[110] w-64 p-1.5"
        >
          <div className="flex flex-col gap-0.5">
            <button
              type="button"
              onClick={handleStartGuide}
              className="hover:bg-accent hover:text-accent-foreground flex w-full cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-xs transition-colors"
            >
              <Compass className="text-muted-foreground size-4 shrink-0" />
              <div className="flex min-w-0 flex-col">
                <span className="font-medium">Me guie</span>
                <span className="text-muted-foreground text-[11px]">
                  Tour rápido para conectar addons
                </span>
              </div>
            </button>

            <a
              href={OFFICIAL_DOCS_URL}
              target="_blank"
              rel="noreferrer"
              onClick={() => setIsOpen(false)}
              className="hover:bg-accent hover:text-accent-foreground flex w-full items-center justify-between gap-2 rounded-sm px-2.5 py-2 text-xs transition-colors"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <BookOpen className="text-muted-foreground size-4 shrink-0" />
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Documentação oficial</span>
                  <span className="text-muted-foreground text-[11px]">
                    Abrir guias no site do Rastro
                  </span>
                </div>
              </div>
              <ExternalLink className="text-muted-foreground size-3.5 shrink-0" />
            </a>
          </div>
        </PopoverContent>
      </Popover>
      {Tour}
    </>
  )
}
