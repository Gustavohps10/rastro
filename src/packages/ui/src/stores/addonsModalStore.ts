import { create } from 'zustand'

import type { SidebarSection } from '@/components/addons-manager/addons-manager-view'

interface AddonsModalState {
  isOpen: boolean
  activeSection: SidebarSection
  focusedFailureAddonId: string | null
  openModal: (
    section?: SidebarSection,
    focusedFailureAddonId?: string | null,
  ) => void
  setActiveSection: (section: SidebarSection) => void
  setFocusedFailureAddonId: (addonId: string | null) => void
  closeModal: () => void
  toggleModal: () => void
}

export const useAddonsModalStore = create<AddonsModalState>((set) => ({
  isOpen: false,
  activeSection: 'browse',
  focusedFailureAddonId: null,
  openModal: (section = 'browse', focusedFailureAddonId = null) => {
    set({
      isOpen: true,
      activeSection: section,
      focusedFailureAddonId,
    })
  },
  setActiveSection: (section) => {
    set({ activeSection: section })
  },
  setFocusedFailureAddonId: (addonId) => {
    set({ focusedFailureAddonId: addonId })
  },
  closeModal: () => {
    set({ isOpen: false, focusedFailureAddonId: null })
  },
  toggleModal: () => {
    set((state) => {
      if (state.isOpen) {
        return { isOpen: false, focusedFailureAddonId: null }
      }

      return {
        isOpen: true,
        activeSection: 'browse',
        focusedFailureAddonId: null,
      }
    })
  },
}))
