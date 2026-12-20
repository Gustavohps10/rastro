import { ViewModel } from '@rastrokit/shared/view-models'
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
  queryCache: new QueryCache({
    onSettled: (data) => {
      const response = data as ViewModel<unknown>
      if (response?.isSuccess === false && response?.statusCode === 401) {
        window.dispatchEvent(new Event('force-logout'))
      }
    },
  }),
  mutationCache: new MutationCache({
    onSettled: (data) => {
      const response = data as ViewModel<unknown>
      if (response?.isSuccess === false && response?.statusCode === 401) {
        window.dispatchEvent(new Event('force-logout'))
      }
    },
  }),
})
