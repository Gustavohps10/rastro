import { z } from 'zod'

const licenseEmailSchema = z.email()

export interface ErrorTranslator {
  (key: string): string
  has(key: string): boolean
}

/** Returns the normalized address, or null when it cannot receive an email. */
export function normalizeLicenseEmail(value: string): string | null {
  const parsed = licenseEmailSchema.safeParse(value.trim().toLowerCase())
  if (!parsed.success) return null
  return parsed.data
}

/** Every known API code has its own text; unknown codes are never displayed. */
export function resolveLicenseErrorMessage(
  errorCode: string,
  t: ErrorTranslator,
): string {
  const key = `errors.${errorCode}`
  if (!t.has(key)) return t('errors.generic')
  return t(key)
}

/** Situations the person solves in the customer portal. */
export function isSolvedInBillingPortal(errorCode: string): boolean {
  return (
    errorCode === 'ACTIVE_LICENSE_ALREADY_EXISTS' ||
    errorCode === 'SUBSCRIPTION_PAYMENT_PENDING'
  )
}
