export function validateLicenseEmail(val: string): boolean {
  const trimmed = val.trim()

  if (!trimmed.includes('@')) return false
  if (!trimmed.includes('.')) return false

  return trimmed.length >= 5
}

export function resolveLicenseErrorMessage(
  errorCode: string | undefined,
  t: (key: string) => string,
): string {
  if (!errorCode) return t('errors.generic')

  if (
    errorCode === 'RATE_LIMIT_EXCEEDED' ||
    errorCode === 'MAX_ATTEMPTS_EXCEEDED'
  ) {
    return t('errors.rateLimit')
  }

  if (errorCode === 'NETWORK_ERROR') {
    return t('errors.network')
  }

  if (errorCode === 'INVALID_CODE') {
    return t('errors.invalidCode')
  }

  if (errorCode === 'ACTIVE_LICENSE_ALREADY_EXISTS') {
    return t('errors.alreadySubscribed')
  }

  if (errorCode === 'GOOGLE_EMAIL_NOT_VERIFIED') {
    return t('googleAuth.emailNotVerified')
  }

  return errorCode
}
