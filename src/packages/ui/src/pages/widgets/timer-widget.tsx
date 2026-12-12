import { LayoutGridIcon } from 'lucide-react'

import {
  UltimateTimeTracker,
  useTrackerContext,
} from '@/components/time-bar/ultimate-entry-bar'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { cn } from '@/lib/utils'

function WorkspaceAvatarBlock() {
  const { workspace } = useWorkspace()
  const { isMini } = useTrackerContext()
  const label = workspace?.name ?? 'Workspace atual'

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        'flex shrink-0 items-center justify-center',
        isMini ? 'size-6' : 'size-7',
      )}
    >
      <Avatar className="size-6 rounded-md">
        <AvatarImage src={workspace?.avatarUrl} alt="" />
        <AvatarFallback className="bg-primary/20 text-primary rounded-md">
          <LayoutGridIcon className="size-4" />
        </AvatarFallback>
      </Avatar>
    </span>
  )
}

export function TimerWidget() {
  return (
    <UltimateTimeTracker>
      <UltimateTimeTracker.Handle />

      <UltimateTimeTracker.Blocks>
        <UltimateTimeTracker.Block id="workspace">
          <WorkspaceAvatarBlock />
        </UltimateTimeTracker.Block>

        <UltimateTimeTracker.Block id="agent-actions">
          <UltimateTimeTracker.AgentActionsBlock />
        </UltimateTimeTracker.Block>

        <UltimateTimeTracker.Block id="timer">
          <UltimateTimeTracker.TimerBlock />
        </UltimateTimeTracker.Block>

        <UltimateTimeTracker.Block id="task">
          <UltimateTimeTracker.TaskBlock />
        </UltimateTimeTracker.Block>

        <UltimateTimeTracker.Block id="overview">
          <UltimateTimeTracker.OverviewBlock />
        </UltimateTimeTracker.Block>

        <UltimateTimeTracker.Block id="punch">
          <UltimateTimeTracker.PunchBlock />
        </UltimateTimeTracker.Block>

        <UltimateTimeTracker.Block id="observers">
          <UltimateTimeTracker.ObserversBlock />
        </UltimateTimeTracker.Block>

        <UltimateTimeTracker.Block id="tools">
          <UltimateTimeTracker.ToolsBlock />
        </UltimateTimeTracker.Block>
      </UltimateTimeTracker.Blocks>

      <UltimateTimeTracker.InlineInput />
      <UltimateTimeTracker.Expander />
    </UltimateTimeTracker>
  )
}
