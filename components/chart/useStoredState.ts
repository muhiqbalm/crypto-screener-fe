'use client'

import { useCallback, useEffect, useState } from 'react'

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/**
 * State mirrored to localStorage under `key` (per user): loaded on mount and
 * when the key changes (adjusted during render, no effect loop), saved only
 * after a change, so opening the page never writes anything.
 */
export function useStoredState<T>(
  key: string,
  load: (s: Storage | null, key: string) => T,
  save: (s: Storage | null, key: string, value: T) => void,
): [T, (update: (prev: T) => T) => void] {
  const [state, setState] = useState<{ key: string; value: T; dirty: boolean }>(() => ({
    key,
    value: load(storage(), key),
    dirty: false,
  }))
  if (state.key !== key) setState({ key, value: load(storage(), key), dirty: false })

  useEffect(() => {
    if (state.dirty) save(storage(), state.key, state.value)
  }, [state, save])

  const update = useCallback((fn: (prev: T) => T) => {
    setState((s) => ({ ...s, value: fn(s.value), dirty: true }))
  }, [])

  return [state.value, update]
}
