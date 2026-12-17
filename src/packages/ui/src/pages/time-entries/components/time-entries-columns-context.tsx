import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from 'react'

import type { CreateColumnsOptions } from './time-entries-table-columns'

interface ColumnsOptionsStore {
  getValue: () => CreateColumnsOptions
  subscribe: (listener: () => void) => () => void
  setValue: (next: CreateColumnsOptions) => void
  notify: () => void
}

function createColumnsOptionsStore(
  initialValue: CreateColumnsOptions,
): ColumnsOptionsStore {
  let current = initialValue
  const listeners = new Set<() => void>()

  return {
    getValue: () => current,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    setValue: (next) => {
      current = next
    },
    notify: () => {
      for (const listener of listeners) {
        listener()
      }
    },
  }
}

const TimeEntriesColumnsStoreContext =
  createContext<ColumnsOptionsStore | null>(null)

export interface TimeEntriesColumnsProviderProps {
  value: CreateColumnsOptions
  children: React.ReactNode
}

export function TimeEntriesColumnsProvider({
  value,
  children,
}: TimeEntriesColumnsProviderProps) {
  const storeRef = useRef<ColumnsOptionsStore | null>(null)

  if (!storeRef.current) {
    storeRef.current = createColumnsOptionsStore(value)
  }

  const prevValueRef = useRef<CreateColumnsOptions>(value)
  const hasMountedRef = useRef(false)
  const hasChanged = prevValueRef.current !== value

  if (hasChanged) {
    storeRef.current.setValue(value)
    prevValueRef.current = value
  }

  useLayoutEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      return
    }

    storeRef.current?.notify()
  }, [value])

  return (
    <TimeEntriesColumnsStoreContext.Provider value={storeRef.current}>
      {children}
    </TimeEntriesColumnsStoreContext.Provider>
  )
}

function useColumnsOptionsStore(): ColumnsOptionsStore {
  const store = useContext(TimeEntriesColumnsStoreContext)
  if (!store) throw new Error('TIME_ENTRIES_COLUMNS_PROVIDER_MISSING')
  return store
}

export function useTimeEntriesColumnsSelector<T>(
  selector: (options: CreateColumnsOptions) => T,
): T {
  const store = useColumnsOptionsStore()

  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getValue()),
    () => selector(store.getValue()),
  )
}

export function useTimeEntriesColumnsOptions(): CreateColumnsOptions {
  const store = useColumnsOptionsStore()

  return useSyncExternalStore(store.subscribe, store.getValue, store.getValue)
}

export function useTimeEntriesColumnsActions(): CreateColumnsOptions {
  const store = useColumnsOptionsStore()
  return store.getValue()
}
