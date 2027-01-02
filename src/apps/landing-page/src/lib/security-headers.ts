import type { NextConfig } from 'next'

type HeaderRules = Awaited<ReturnType<NonNullable<NextConfig['headers']>>>

export const securityHeaderRules: HeaderRules = [
  {
    source: '/:path*',
    headers: [
      {
        key: 'Content-Security-Policy',
        value: [
          "frame-ancestors 'none'",
          "base-uri 'self'",
          "object-src 'none'",
          "form-action 'self'",
        ].join('; '),
      },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=()',
      },
    ],
  },
  {
    // The address carries the authorization code. The last matching rule wins.
    source: '/oauth/:path*',
    headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
  },
]
