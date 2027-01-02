import { describe, expect, it, vi } from 'vitest'

import { bringWindowToFront } from './bringWindowToFront'

function createWindow(state: { isMinimized: boolean; isVisible: boolean }) {
  return {
    isDestroyed: vi.fn(() => false),
    isMinimized: vi.fn(() => state.isMinimized),
    isVisible: vi.fn(() => state.isVisible),
    restore: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
  }
}

describe('bringWindowToFront', () => {
  it('restaura e foca a janela iniciada minimizada', () => {
    const window = createWindow({ isMinimized: true, isVisible: true })

    bringWindowToFront(window)

    expect(window.restore).toHaveBeenCalledTimes(1)
    expect(window.show).not.toHaveBeenCalled()
    expect(window.focus).toHaveBeenCalledTimes(1)
  })

  it('mostra a janela escondida', () => {
    const window = createWindow({ isMinimized: false, isVisible: false })

    bringWindowToFront(window)

    expect(window.show).toHaveBeenCalledTimes(1)
    expect(window.focus).toHaveBeenCalledTimes(1)
  })

  it('ignora janela ausente ou destruída', () => {
    const window = createWindow({ isMinimized: true, isVisible: false })
    window.isDestroyed.mockReturnValue(true)

    bringWindowToFront(null)
    bringWindowToFront(window)

    expect(window.focus).not.toHaveBeenCalled()
  })
})
