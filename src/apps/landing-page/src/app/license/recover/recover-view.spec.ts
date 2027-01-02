// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import * as React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  type ApiReply,
  emailCodeReplies,
  renderLanding,
  stubRastroApi,
} from '@/test-support/landing-render'

import RecoverView from './recover-view'

vi.mock('@/app/components/footer', () => ({ Footer: () => null }))
vi.mock('@/i18n/navigation', () => ({ Link: 'a' }))

const license = {
  licenseId: 'lic-1',
  activationKey: 'RASTRO-KEY-1',
  status: 'active',
  paidThrough: 1_800_000_000_000,
  maxDevices: 2,
}

async function recoverWith(reply: ApiReply) {
  stubRastroApi({
    ...emailCodeReplies,
    '/billing/licenses/recover': reply,
  })
  renderLanding(
    React.createElement(RecoverView, {
      navbar: null,
      initialGoogleConfig: null,
    }),
  )
  fireEvent.change(screen.getByLabelText(/e-mail cadastrado/i), {
    target: { value: 'ana@example.com' },
  })
  fireEvent.click(screen.getByRole('button', { name: /enviar código/i }))
  const code = await screen.findByLabelText('Código de 6 dígitos')
  fireEvent.change(code, { target: { value: '123456' } })
  const form = code.closest('form')
  if (form) fireEvent.submit(form)
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('recover view', () => {
  it('shows the translated empty result when there is no active license', async () => {
    await recoverWith({
      status: 404,
      body: { code: 'NO_ACTIVE_LICENSES_FOUND' },
    })

    await waitFor(() =>
      expect(document.body.textContent).toContain(
        'Nenhuma assinatura ativa encontrada',
      ),
    )
    expect(document.body.textContent).not.toContain('RECOVERY_FAILED')
  })

  it('does not claim that an email was sent when the dispatch failed', async () => {
    await recoverWith({
      status: 200,
      body: {
        status: 'recovered',
        email: 'ana@example.com',
        emailDispatched: false,
        verificationToken: 'token-2',
        licenses: [license],
      },
    })

    expect(await screen.findByText('RASTRO-KEY-1')).toBeTruthy()
    expect(document.body.textContent).not.toContain('enviamos uma cópia')
    expect(document.body.textContent).toContain('Não foi possível enviar')
  })

  it('offers a new key when the stored one cannot be read', async () => {
    await recoverWith({
      status: 200,
      body: {
        status: 'recovered',
        email: 'ana@example.com',
        emailDispatched: false,
        verificationToken: 'token-2',
        licenses: [{ ...license, activationKey: null }],
      },
    })

    const rotateLink = await screen.findByText('Gerar nova chave')
    expect(rotateLink.closest('a')?.getAttribute('href')).toBe(
      '/license/rotate',
    )
    expect(screen.queryByRole('button', { name: 'Copiar' })).toBeNull()
  })

  it('only marks the key as copied after the clipboard accepts it', async () => {
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(() => ({
          then: (ignored: () => void, reject?: (reason: Error) => void) =>
            reject?.(new Error('denied')),
        })),
      },
    })
    await recoverWith({
      status: 200,
      body: {
        status: 'recovered',
        email: 'ana@example.com',
        emailDispatched: true,
        verificationToken: 'token-2',
        licenses: [license],
      },
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Copiar' }))

    expect(await screen.findByText(/selecione a chave/i)).toBeTruthy()
    expect(screen.queryByText('Copiada!')).toBeNull()
  })
})
