import { ElectronAPI } from '@electron-toolkit/preload'

import type { IHostBridge } from '@rastrokit/application'

declare global {
  interface ImportMetaEnv {
    readonly VITE_REACT_SCAN?: string
  }

  interface Window {
    electron: ElectronAPI
    api: IHostBridge
  }
}
