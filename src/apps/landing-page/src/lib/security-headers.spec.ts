import { expect, it } from 'vitest'

import nextConfig from '../../next.config'

it('protects every page against framing and content sniffing', async () => {
  const rules = await nextConfig.headers?.()
  const everyPage = rules?.find((rule) => rule.source === '/:path*')
  const values = new Map(
    everyPage?.headers.map((header) => [header.key, header.value]),
  )

  expect(values.get('Content-Security-Policy')).toContain(
    "frame-ancestors 'none'",
  )
  expect(values.get('X-Frame-Options')).toBe('DENY')
  expect(values.get('X-Content-Type-Options')).toBe('nosniff')
  expect(values.get('Permissions-Policy')).not.toContain('clipboard-write')
  expect(
    rules
      ?.find((rule) => rule.source === '/oauth/:path*')
      ?.headers.find((header) => header.key === 'Referrer-Policy')?.value,
  ).toBe('no-referrer')
})
