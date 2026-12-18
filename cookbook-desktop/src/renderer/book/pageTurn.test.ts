import { describe, expect, it } from 'vitest'
import { turnDirection } from './pageTurn'

describe('turnDirection', () => {
  it('turns forward to a later page, back to an earlier one, and not at all when staying', () => {
    expect(turnDirection(3, 9)).toBe('forward')
    expect(turnDirection(9, 3)).toBe('back')
    expect(turnDirection(4, 4)).toBeNull()
  })
})
