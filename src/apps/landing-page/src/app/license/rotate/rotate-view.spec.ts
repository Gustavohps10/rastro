// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import * as React from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import {
  emailCodeReplies,
  renderLanding,
  stubRastroApi,
} from '@/test-support/landing-render'

import RotateView from './rotate-view'

vi.mock('@/app/components/footer', () => ({ Footer: () => null }))
vi.mock('@/i18n/navigation', () => ({ Link: 'a' }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it.each([
  { stored: 'readable', activationKey: 'RASTRO-KEY-1' },
  { stored: 'unreadable', activationKey: null },
])('replaces a $stored key with the new token', async ({ activationKey }) => {
  const requests = stubRastroApi({
    ...emailCodeReplies,
    '/billing/licenses/recover': {
      status: 200,
      body: {
        status: 'recovered',
        email: 'ana@example.com',
        emailDispatched: true,
        verificationToken: 'token-2',
        licenses: [
          {
            licenseId: 'lic-1',
            activationKey,
            status: 'active',
            paidThrough: 1_800_000_000_000,
          },
        ],
      },
    },
    '/billing/licenses/rotate': {
      status: 200,
      body: {
        licenseId: 'lic-1',
        newActivationKey: 'RASTRO-KEY-2',
        paidThrough: 1_800_000_000_000,
        status: 'active',
        revokedDevicesCount: 1,
      },
    },
  })
  renderLanding(
    React.createElement(RotateView, {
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
  fireEvent.click(
    await screen.findByRole('button', { name: /revogar e gerar/i }),
  )
  fireEvent.click(
    await screen.findByRole('button', { name: /confirmar revogação/i }),
  )

  expect(await screen.findByText('RASTRO-KEY-2')).toBeTruthy()
  expect(
    requests.find((request) => request.path === '/billing/licenses/rotate')
      ?.body.verificationToken,
  ).toBe('token-2')
})
