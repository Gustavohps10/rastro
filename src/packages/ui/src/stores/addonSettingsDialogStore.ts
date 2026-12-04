import type { AddonCapability } from '@rastrokit/sdk'
import type { AddonManifestViewModel } from '@rastrokit/shared/view-models'
import { create } from 'zustand'

export type AddonSettingsInitialCapability = AddonCapability | 'general'

interface AddonSettingsDialogState {
  isOpen: boolean
  addon: AddonManifestViewModel | null
  initialCapability: AddonSettingsInitialCapability | null
  open: (
    addon: AddonManifestViewModel,
    initialCapability?: AddonSettingsInitialCapability | null,
  ) => void
  close: () => void
}

export const useAddonSettingsDialogStore = create<AddonSettingsDialogState>(
  (set) => ({
    isOpen: false,
    addon: null,
    initialCapability: null,
    open: (addon, initialCapability = null) =>
      set({ isOpen: true, addon, initialCapability }),
    close: () => set({ isOpen: false, addon: null, initialCapability: null }),
  }),
)
