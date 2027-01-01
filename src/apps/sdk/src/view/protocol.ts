import type {
  AddonViewJsonObject,
  AddonViewJsonValue,
} from '../contracts/contributions/views'

export interface AddonViewThemeSnapshot {
  readonly colorScheme: 'dark' | 'light'
  readonly variables: Readonly<Record<string, string>>
}

export interface AddonViewContextSnapshot {
  readonly workspaceId: string
  readonly addonId: string
  readonly viewId: string
  readonly locale: string
}

export interface AddonViewRpcError {
  readonly statusCode: number
  readonly messageKey: string
  readonly message?: string
}

export type AddonViewRpcResult =
  | { readonly ok: true; readonly data: AddonViewJsonValue }
  | { readonly ok: false; readonly error: AddonViewRpcError }

export type AddonViewCoreAction =
  | { readonly action: 'openExternal'; readonly url: string }
  | {
      readonly action: 'toast'
      readonly toastType: 'info' | 'success' | 'warning' | 'error'
      readonly message: string
      readonly title?: string
    }
  | {
      readonly action: 'startTimer'
      readonly comments: string
      readonly taskId?: string
    }

export type HostToViewMessage =
  | {
      readonly channel: 'rastro:view:init'
      readonly nonce: string
      readonly context: AddonViewContextSnapshot
      readonly theme: AddonViewThemeSnapshot
    }
  | {
      readonly channel: 'rastro:view:theme'
      readonly nonce: string
      readonly theme: AddonViewThemeSnapshot
    }
  | {
      readonly channel: 'rastro:view:context'
      readonly nonce: string
      readonly context: AddonViewContextSnapshot
    }
  | {
      readonly channel: 'rastro:view:rpc-response'
      readonly nonce: string
      readonly requestId: string
      readonly result: AddonViewRpcResult
    }

export type ViewToHostMessage =
  | {
      readonly channel: 'rastro:view:ready'
    }
  | {
      readonly channel: 'rastro:view:rpc-request'
      readonly nonce: string
      readonly requestId: string
      readonly method: string
      readonly params: AddonViewJsonObject
    }
  | {
      readonly channel: 'rastro:view:core-action'
      readonly nonce: string
      readonly payload: AddonViewCoreAction
    }

export const RASTRO_VIEW_THEME_VARIABLES: readonly string[] = [
  '--background',
  '--foreground',
  '--card',
  '--card-foreground',
  '--popover',
  '--popover-foreground',
  '--primary',
  '--primary-foreground',
  '--secondary',
  '--secondary-foreground',
  '--muted',
  '--muted-foreground',
  '--accent',
  '--accent-foreground',
  '--destructive',
  '--destructive-foreground',
  '--border',
  '--input',
  '--ring',
  '--radius',
  '--spacing',
  '--font-mono',
  '--sidebar',
  '--sidebar-foreground',
  '--sidebar-border',
]
