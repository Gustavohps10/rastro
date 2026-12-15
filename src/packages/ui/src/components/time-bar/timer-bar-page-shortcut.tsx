import { AudioLines, Fingerprint, Hourglass } from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { useHostBridge } from '@/hooks'
import { cn } from '@/lib/utils'

export const timerBarPages = {
  overview: {
    id: 'overview',
    label: 'Entrada de Tempo',
    route: 'time-entries',
    icon: Hourglass,
    testId: 'timerbar-overview-button',
  },
  punch: {
    id: 'punch',
    label: 'Ponto',
    route: 'punch',
    icon: Fingerprint,
    testId: 'timerbar-punch-button',
  },
  observers: {
    id: 'observers',
    label: 'Timeline',
    route: 'watch',
    icon: AudioLines,
    testId: 'timerbar-observers-button',
  },
}

export function TimerBarPageShortcut({
  page,
  isMini,
}: {
  page: keyof typeof timerBarPages
  isMini: boolean
}) {
  const { workspaceId } = useParams<{ workspaceId: string }>()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const bridge = useHostBridge()
  const { label, route, icon: Icon, testId } = timerBarPages[page]

  function openPage() {
    if (!workspaceId) return
    const targetPath = `/workspaces/${workspaceId}/${route}`

    if (pathname.includes('/widgets/')) {
      void bridge.system?.navigateMainWindow?.({ body: { path: targetPath } })
      return
    }

    navigate(targetPath)
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn(
        'text-muted-foreground hover:text-foreground shrink-0 rounded-md p-0',
        isMini ? 'size-6' : 'size-7',
      )}
      aria-label={label}
      title={label}
      data-testid={testId}
      data-no-drag
      onClick={openPage}
    >
      <Icon className="size-4" />
    </Button>
  )
}
