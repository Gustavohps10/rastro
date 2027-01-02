import React from 'react'

import { Dialog, DialogContent } from '@/components/ui/dialog'

import {
  addonHasCapability,
  AddonsManagerView,
  SafeAddonLogo,
  type SidebarSection,
} from './addons-manager-view'

export { addonHasCapability, SafeAddonLogo, type SidebarSection }

export interface AddonsManagerModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeSection?: SidebarSection
  onSectionChange?: (section: SidebarSection) => void
  focusedFailureAddonId?: string | null
}

export function AddonsManagerModal({
  open,
  onOpenChange,
  activeSection,
  onSectionChange,
  focusedFailureAddonId,
}: AddonsManagerModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="addons-manager-modal"
        className="flex h-[82vh] max-h-[820px] min-h-[520px] w-[92vw] min-w-0 flex-row gap-0 overflow-hidden rounded-lg border p-0 shadow-2xl sm:max-w-[1080px]"
      >
        <AddonsManagerView
          activeSection={activeSection}
          onSectionChange={onSectionChange}
          focusedFailureAddonId={focusedFailureAddonId}
        />
      </DialogContent>
    </Dialog>
  )
}
