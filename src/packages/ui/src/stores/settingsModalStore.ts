import { create } from 'zustand'

export type SettingsTab =
  'about' | 'general' | 'appearance' | 'updates' | 'license' | 'system-data'

export interface SettingsModalState {
  isOpen: boolean
  activeTab: SettingsTab
  openModal: (tab?: SettingsTab) => void
  closeModal: () => void
  setActiveTab: (tab: SettingsTab) => void
}

export const useSettingsModalStore = create<SettingsModalState>((set) => ({
  isOpen: false,
  activeTab: 'about',
  openModal: (tab = 'about') =>
    set({
      isOpen: true,
      activeTab: tab,
    }),
  closeModal: () => set({ isOpen: false }),
  setActiveTab: (tab: SettingsTab) => set({ activeTab: tab }),
}))
