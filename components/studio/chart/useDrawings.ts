'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  canUndo,
  commitHistory,
  createHistory,
  DEFAULT_DRAWING_COLOR,
  loadDrawings,
  saveDrawings,
  undoHistory,
  type Drawing,
  type DrawingHistory,
} from '@/lib/studio/drawings/model'

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/**
 * Drawings of one chart (user + symbol + timeframe): undo history kept in
 * state, persisted to localStorage on every change, reloaded when the key
 * changes (another coin or timeframe).
 */
export function useDrawings(storageKey: string) {
  const [state, setState] = useState<{ key: string; hist: DrawingHistory }>(() => ({
    key: storageKey,
    hist: createHistory(loadDrawings(storage(), storageKey)),
  }))
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [color, setColor] = useState<string>(DEFAULT_DRAWING_COLOR)

  // Another coin / timeframe: load its drawings (state adjusted during render, no effect loop).
  if (state.key !== storageKey) {
    setState({ key: storageKey, hist: createHistory(loadDrawings(storage(), storageKey)) })
    setSelectedId(null)
  }

  useEffect(() => {
    saveDrawings(storage(), state.key, state.hist.present)
  }, [state])

  const commit = useCallback((update: (prev: Drawing[]) => Drawing[]) => {
    setState((s) => ({ ...s, hist: commitHistory(s.hist, update(s.hist.present)) }))
  }, [])

  const undo = useCallback(() => {
    setState((s) => ({ ...s, hist: undoHistory(s.hist) }))
  }, [])

  const add = useCallback((d: Drawing) => commit((prev) => [...prev, d]), [commit])
  const replace = useCallback((d: Drawing) => commit((prev) => prev.map((x) => (x.id === d.id ? d : x))), [commit])
  const remove = useCallback((id: string) => commit((prev) => prev.filter((x) => x.id !== id)), [commit])
  const clear = useCallback(() => commit((prev) => (prev.length === 0 ? prev : [])), [commit])

  return {
    drawings: state.hist.present,
    canUndo: canUndo(state.hist),
    selectedId,
    setSelectedId,
    color,
    setColor,
    add,
    replace,
    remove,
    clear,
    undo,
  }
}
