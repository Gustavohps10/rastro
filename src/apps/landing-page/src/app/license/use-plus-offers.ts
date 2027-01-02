import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { fetchPlusPlansCatalog, type PlusPlansCatalog } from '@/lib/billing'
import {
  type BillingInterval,
  listPlusOffers,
  type PlusOffer,
  type SupportedBillingCurrency,
} from '@/lib/plus-pricing'

export interface PlusOffersState {
  offers: PlusOffer[]
  selected: PlusOffer | null
  trialDays: number
  interval: BillingInterval
  setInterval: (interval: BillingInterval) => void
  loading: boolean
  reload: () => void
}

async function loadCatalog(): Promise<PlusPlansCatalog | null> {
  const catalog = await fetchPlusPlansCatalog()
  if (catalog.isFailure()) return null
  return catalog.success
}

export function usePlusOffers(input: {
  initialCatalog: PlusPlansCatalog | null
  initialInterval: BillingInterval
  currency: SupportedBillingCurrency
}): PlusOffersState {
  const [interval, setInterval] = React.useState(input.initialInterval)
  const query = useQuery({
    queryKey: ['plus-plans'],
    queryFn: loadCatalog,
    initialData: () => {
      if (!input.initialCatalog) return undefined
      return input.initialCatalog
    },
  })

  const controls = {
    interval,
    setInterval,
    loading: query.isFetching,
    reload: () => void query.refetch(),
  }

  if (!query.data)
    return { ...controls, offers: [], selected: null, trialDays: 0 }

  const offers = listPlusOffers(query.data, input.currency)
  const selected = offers.find((offer) => offer.interval === interval)
  if (!selected)
    return {
      ...controls,
      offers,
      selected: null,
      trialDays: query.data.trialDays,
    }

  return { ...controls, offers, selected, trialDays: query.data.trialDays }
}
