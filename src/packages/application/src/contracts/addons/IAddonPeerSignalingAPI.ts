import type { AppError, Either } from '@rastrokit/shared/helpers'

export interface AddonPeerDescription {
  readonly sdp: string
  readonly proof: string
}

export type AddonPeerSignalCommand =
  | {
      readonly action: 'create' | 'join' | 'approve' | 'status' | 'remove'
      readonly pairId: string
    }
  | {
      readonly action: 'offer' | 'answer'
      readonly pairId: string
      readonly signalId: string
      readonly description: AddonPeerDescription
    }

export interface AddonPeerSignalState {
  readonly approved: boolean
  readonly joined: boolean
  readonly signal: {
    readonly id: string
    readonly offer: string
    readonly answer: string | null
  } | null
}

export interface IAddonPeerSignalingAPI {
  exchange(
    command: AddonPeerSignalCommand,
  ): Promise<Either<AppError, AddonPeerSignalState>>
}
