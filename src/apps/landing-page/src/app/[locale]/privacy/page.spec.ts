// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { createTranslator } from 'next-intl'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderLanding } from '@/test-support/landing-render'

import ptBr from '../../../../messages/pt-br.json'
import PrivacyPage from './page'

vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: 'privacy') =>
    createTranslator({ locale: 'pt-br', messages: ptBr, namespace }),
}))
vi.mock('@/app/components/footer', () => ({ Footer: () => null }))
vi.mock('@/app/components/navbar', () => ({ Navbar: () => null }))

afterEach(cleanup)

describe('privacy page', () => {
  it('tells that the Google Meet credentials pass through our server', async () => {
    renderLanding(await PrivacyPage())

    const title = screen.queryByRole('heading', { name: /google meet/i })
    expect(title?.textContent).toBe(
      'Conexão com o Google Meet, se você usar o addon',
    )
    expect(title?.closest('li')?.textContent).toContain(
      'passam pelo nosso servidor',
    )
  })
})
