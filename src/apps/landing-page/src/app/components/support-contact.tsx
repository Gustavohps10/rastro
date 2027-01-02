import { useTranslations } from 'next-intl'

import { getSupplierDetails, getSupportEmail } from '@/lib/site-config'

import { legalLinkClassName } from './legal-link-class'

/** Public support channel. Without a configured email, GitHub is the only one. */
export function SupportContact() {
  const t = useTranslations('support')
  const email = getSupportEmail()

  if (!email)
    return (
      <p>
        {t.rich('github', {
          issues: (label) => (
            <a
              href="https://github.com/Gustavohps10/rastro/issues"
              target="_blank"
              rel="noreferrer"
              className={legalLinkClassName}
            >
              {label}
            </a>
          ),
        })}
      </p>
    )

  return (
    <p>
      {t.rich('email', {
        email: () => (
          <a href={`mailto:${email}`} className={legalLinkClassName}>
            {email}
          </a>
        ),
      })}
    </p>
  )
}

/** Renders only what was configured. Nothing is filled in on its own. */
export function SupplierIdentification() {
  const t = useTranslations('support')
  const { name, taxId, address } = getSupplierDetails()

  if (!name && !taxId && !address) return null

  return (
    <address className="text-muted-foreground text-xs leading-relaxed not-italic">
      {name && <p>{name}</p>}
      {taxId && <p>{t('taxId', { taxId })}</p>}
      {address && <p>{address}</p>}
    </address>
  )
}
