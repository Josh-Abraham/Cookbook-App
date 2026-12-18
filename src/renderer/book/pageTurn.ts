export type TurnDirection = 'forward' | 'back'

/** A move to a later page turns forward, to an earlier page back, and staying put does not turn. */
export function turnDirection(from: number, to: number): TurnDirection | null {
  if (to === from) return null
  return to > from ? 'forward' : 'back'
}
