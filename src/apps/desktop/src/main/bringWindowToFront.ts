import type { BrowserWindow } from 'electron'

export type FocusableWindow = Pick<
  BrowserWindow,
  'isDestroyed' | 'isMinimized' | 'isVisible' | 'restore' | 'show' | 'focus'
>

/** Mostra a janela para que um pedido da pessoa não fique atrás ou minimizado. */
export function bringWindowToFront(window: FocusableWindow | null): void {
  if (window === null || window.isDestroyed()) return

  if (window.isMinimized()) window.restore()
  if (!window.isVisible()) window.show()
  window.focus()
}
