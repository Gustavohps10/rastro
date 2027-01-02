import { z } from 'zod'

const billingPortalUrlSchema = z.url({
  protocol: /^https$/,
  hostname: /^billing\.stripe\.com$/,
})
const supportEmailSchema = z.email()

export interface SupplierDetails {
  name: string | null
  taxId: string | null
  address: string | null
}

// NEXT_PUBLIC_* values are inlined at build time, so each name must be written
// in full. An absent or invalid value hides the matching element.

export function getBillingPortalUrl(): string | null {
  const parsed = billingPortalUrlSchema.safeParse(
    process.env.NEXT_PUBLIC_BILLING_PORTAL_URL?.trim(),
  )
  if (!parsed.success) return null
  return parsed.data
}

export function getSupportEmail(): string | null {
  const parsed = supportEmailSchema.safeParse(
    process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim(),
  )
  if (!parsed.success) return null
  return parsed.data
}

function readOptionalText(value: string | undefined): string | null {
  const text = value?.trim()
  if (!text) return null
  return text
}

export function getSupplierDetails(): SupplierDetails {
  return {
    name: readOptionalText(process.env.NEXT_PUBLIC_SUPPLIER_NAME),
    taxId: readOptionalText(process.env.NEXT_PUBLIC_SUPPLIER_TAX_ID),
    address: readOptionalText(process.env.NEXT_PUBLIC_SUPPLIER_ADDRESS),
  }
}
