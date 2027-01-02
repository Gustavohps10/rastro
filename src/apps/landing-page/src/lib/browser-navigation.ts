export function openCheckout(checkoutUrl: string): void {
  window.location.assign(checkoutUrl)
}

/** Leaves without keeping the current address in the browser history. */
export function replaceLocation(path: string): void {
  window.location.replace(path)
}
