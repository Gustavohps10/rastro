'use client'

import * as React from 'react'

export interface OAuthAutoRedirectProps {
  deepLinkUrl: string
}

export function OAuthAutoRedirect({ deepLinkUrl }: OAuthAutoRedirectProps) {
  React.useEffect(() => {
    window.location.assign(deepLinkUrl)
  }, [deepLinkUrl])

  return null
}
