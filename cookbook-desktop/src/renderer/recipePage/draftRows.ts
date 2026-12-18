import { newRow } from './recipeDraft'
import type { EditDraft } from './recipeDraft'

export type RowField = 'ingredients' | 'instructions'

export function withRowText(draft: EditDraft, field: RowField, key: string, text: string): EditDraft {
  return { ...draft, [field]: draft[field].map((row) => (row.key === key ? { ...row, text } : row)) }
}

export function withoutRow(draft: EditDraft, field: RowField, key: string): EditDraft {
  return { ...draft, [field]: draft[field].filter((row) => row.key !== key) }
}

export type RowDirection = 'up' | 'down'

/** Swaps the row with its neighbour; a row already at that end stays put. */
export function withRowMoved(draft: EditDraft, field: RowField, key: string, direction: RowDirection): EditDraft {
  const rows = draft[field]
  const from = rows.findIndex((row) => row.key === key)
  const to = direction === 'up' ? from - 1 : from + 1
  const moved = rows[from]
  const neighbour = rows[to]
  if (moved === undefined || neighbour === undefined) return draft
  const next = [...rows]
  next[to] = moved
  next[from] = neighbour
  return { ...draft, [field]: next }
}

export function withBlankRow(draft: EditDraft, field: RowField): EditDraft {
  return { ...draft, [field]: [...draft[field], newRow('')] }
}
