import type { ISystemEventEmitter } from '@rastrokit/shared/transport'

export interface ISystemIdleProbe {
  getIdleSeconds(): number
  subscribePowerEvents(handlers: {
    onIdleSignal: () => void
    onActiveSignal: () => void
  }): () => void
}

export interface SystemIdleMonitorConfig {
  idleThresholdSeconds: number
  pollIntervalMs: number
}

/**
 * Monitors OS inactivity and emits canonical `system:idle` and `system:active`
 * events on state transitions.
 */
export class SystemIdleMonitor {
  private timer: NodeJS.Timeout | null = null
  private unsubscribePowerEvents: (() => void) | null = null
  private isIdle = false
  private idleStartedAtMs: number | null = null

  constructor(
    private readonly probe: ISystemIdleProbe,
    private readonly systemEventEmitter: ISystemEventEmitter,
    private readonly now: () => number,
    private readonly config: SystemIdleMonitorConfig,
  ) {}

  start(): void {
    if (this.timer !== null) return

    this.unsubscribePowerEvents = this.probe.subscribePowerEvents({
      onIdleSignal: () => this.enterIdle(this.now()),
      onActiveSignal: () => this.exitIdle(this.now()),
    })

    this.timer = setInterval(() => {
      this.evaluate()
    }, this.config.pollIntervalMs)
  }

  evaluate(): void {
    const idleSeconds = this.probe.getIdleSeconds()
    const currentMs = this.now()

    if (!this.isIdle && idleSeconds >= this.config.idleThresholdSeconds) {
      const startedAt = currentMs - idleSeconds * 1000
      this.enterIdle(startedAt)
      return
    }

    if (this.isIdle && idleSeconds < this.config.idleThresholdSeconds) {
      this.exitIdle(currentMs)
    }
  }

  dispose(): void {
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }

    if (this.unsubscribePowerEvents !== null) {
      this.unsubscribePowerEvents()
      this.unsubscribePowerEvents = null
    }

    this.isIdle = false
    this.idleStartedAtMs = null
  }

  private enterIdle(startedAtMs: number): void {
    if (this.isIdle) return

    this.isIdle = true
    this.idleStartedAtMs = startedAtMs
    const idleMinutes = Math.max(
      1,
      Math.round((this.now() - startedAtMs) / 60000),
    )
    this.systemEventEmitter.emit('system:idle', { idleMinutes })
  }

  private exitIdle(resumedAtMs: number): void {
    if (!this.isIdle) return

    const startedAtMs = this.idleStartedAtMs
    this.isIdle = false
    this.idleStartedAtMs = null

    if (startedAtMs === null) {
      this.systemEventEmitter.emit('system:active', { idleMinutes: 0 })
      return
    }

    const idleMinutes = Math.max(
      1,
      Math.round((resumedAtMs - startedAtMs) / 60000),
    )
    this.systemEventEmitter.emit('system:active', { idleMinutes })
  }
}
