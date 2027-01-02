import { type BillingInterval, findBillingInterval } from './plus-pricing'

const STORAGE_KEY = 'rastro_plus_chosen_interval'

/** Keeps the choice in the address, so a reload or another language has it. */
export function showIntervalInAddress(interval: BillingInterval): void {
  const address = new URL(window.location.href)
  address.searchParams.set('interval', interval)
  window.history.replaceState(null, '', address)
}

/** Stripe returns to a fixed address, so the choice waits in this tab. */
export function rememberCheckoutInterval(interval: BillingInterval): void {
  window.sessionStorage.setItem(STORAGE_KEY, interval)
}

export function readCheckoutInterval(): BillingInterval | null {
  return findBillingInterval(window.sessionStorage.getItem(STORAGE_KEY))
}
