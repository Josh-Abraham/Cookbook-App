import { useEffect, useState } from 'react'
import type { RecipeSearchHitView } from '../../ipc/contract'
import { describeError } from '../shared/describeError'

const SEARCH_DELAY_MS = 150

interface SettledSearch {
  readonly query: string
  readonly hits: readonly RecipeSearchHitView[]
}

export interface Search {
  readonly query: string
  readonly searching: boolean
  /** The hits for the current query, or null while they are still on their way. */
  readonly hits: readonly RecipeSearchHitView[] | null
  readonly setQuery: (query: string) => void
  readonly clear: () => void
}

/** Searches shortly after typing stops; a slower answer to an older query is dropped. */
export function useSearch(onError: (text: string) => void): Search {
  const [query, setQuery] = useState('')
  const [settled, setSettled] = useState<SettledSearch | null>(null)
  const trimmed = query.trim()

  useEffect(() => {
    if (trimmed === '') return
    let current = true
    const timer = setTimeout(() => {
      void window.api.recipes.search(trimmed).then((result) => {
        if (!current) return
        if (result.ok) setSettled({ query: trimmed, hits: result.value })
        else onError(describeError(result.error))
      })
    }, SEARCH_DELAY_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [trimmed, onError])

  return {
    query,
    searching: trimmed !== '',
    hits: settled !== null && settled.query === trimmed ? settled.hits : null,
    setQuery,
    clear: () => setQuery(''),
  }
}
