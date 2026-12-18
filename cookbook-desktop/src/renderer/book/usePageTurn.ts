import { useState } from 'react'
import { turnDirection } from './pageTurn'
import type { TurnDirection } from './pageTurn'

interface PageTurn {
  readonly position: number
  readonly direction: TurnDirection | null
  readonly count: number
}

/** Follows the book position; each change of position starts a new turn, whose count keys the leaf and the page fade-in so they replay. */
export function usePageTurn(position: number): PageTurn {
  const [turn, setTurn] = useState<PageTurn>({ position, direction: null, count: 0 })
  if (turn.position === position) return turn
  const next = { position, direction: turnDirection(turn.position, position), count: turn.count + 1 }
  setTurn(next)
  return next
}
