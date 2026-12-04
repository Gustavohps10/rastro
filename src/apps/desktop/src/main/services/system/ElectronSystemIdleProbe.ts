import { powerMonitor } from 'electron'

import type { ISystemIdleProbe } from './SystemIdleMonitor'

/**
 * Electron powerMonitor-backed probe for system inactivity and sleep/lock transitions.
 */
export class ElectronSystemIdleProbe implements ISystemIdleProbe {
  getIdleSeconds(): number {
    return powerMonitor.getSystemIdleTime()
  }

  subscribePowerEvents(handlers: {
    onIdleSignal: () => void
    onActiveSignal: () => void
  }): () => void {
    const handleSuspend = () => {
      handlers.onIdleSignal()
    }
    const handleLockScreen = () => {
      handlers.onIdleSignal()
    }
    const handleResume = () => {
      handlers.onActiveSignal()
    }
    const handleUnlockScreen = () => {
      handlers.onActiveSignal()
    }

    powerMonitor.on('suspend', handleSuspend)
    powerMonitor.on('lock-screen', handleLockScreen)
    powerMonitor.on('resume', handleResume)
    powerMonitor.on('unlock-screen', handleUnlockScreen)

    return () => {
      powerMonitor.off('suspend', handleSuspend)
      powerMonitor.off('lock-screen', handleLockScreen)
      powerMonitor.off('resume', handleResume)
      powerMonitor.off('unlock-screen', handleUnlockScreen)
    }
  }
}
